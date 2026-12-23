use std::io::{Read, Write};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use proto_ble::{build_ble_gatt_wire_frame, decode_ble_wire_frame, DecodedBlePacket};
use proto_can::{
    build_can_wire_frame, decode_can_with_dbc, default_automotive_dbc, parse_can_wire_frame,
    parse_dbc, DbcDatabase, DecodedCanFrame,
};
use proto_core::mock::MockSignalState;
use proto_core::{
    list_available_ports, Direction, ProtocolKind, RawFrame, RingBuffer, SerialPortInfo,
    StreamStats, TransportConfig, WaveformSample,
};
use proto_modbus::{
    build_rtu_read_response, decode_rtu_frame, decode_tcp_frame, DecodedModbusFrame,
};
use proto_mqtt::{build_mqtt_publish, decode_mqtt_packet, DecodedMqttPacket};
use proto_script::{
    decode_custom_frame, evaluate_rules, AutoReplyRule, CustomFrameResult, CustomFrameSchema,
};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::sync::mpsc;

#[derive(Debug, Clone, Serialize)]
pub struct BatchPayload {
    pub frames: Vec<RawFrame>,
    pub waveform: Vec<WaveformSample>,
    pub registers: Vec<u16>,
    pub stats: StreamStats,
}

pub struct AppState {
    pub running: Arc<AtomicBool>,
    pub mock_rate_hz: Arc<AtomicU32>,
    pub next_frame_id: Arc<AtomicU64>,
    pub tx_sender: Arc<Mutex<Option<mpsc::UnboundedSender<Vec<u8>>>>>,
    pub rules: Arc<Mutex<Vec<AutoReplyRule>>>,
    pub dbc_db: Arc<Mutex<DbcDatabase>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            mock_rate_hz: Arc::new(AtomicU32::new(60)),
            next_frame_id: Arc::new(AtomicU64::new(1)),
            tx_sender: Arc::new(Mutex::new(None)),
            rules: Arc::new(Mutex::new(Vec::new())),
            dbc_db: Arc::new(Mutex::new(parse_dbc(default_automotive_dbc()))),
        }
    }
}

fn parse_hex_string(hex: &str) -> Result<Vec<u8>, String> {
    let cleaned: String = hex.chars().filter(|c| !c.is_whitespace()).collect();
    if cleaned.is_empty() {
        return Err("Hex payload is empty".into());
    }
    if cleaned.len() % 2 != 0 {
        return Err("Hex string must have an even number of characters".into());
    }
    (0..cleaned.len())
        .step_by(2)
        .map(|i| {
            u8::from_str_radix(&cleaned[i..i + 2], 16)
                .map_err(|e| format!("Invalid hex byte '{}': {}", &cleaned[i..i + 2], e))
        })
        .collect()
}

fn now_us() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_micros() as u64
}

#[tauri::command]
fn get_serial_ports() -> Vec<SerialPortInfo> {
    list_available_ports()
}

#[tauri::command]
fn decode_modbus_hex(hex: String, is_tcp: bool) -> Result<DecodedModbusFrame, String> {
    let bytes = parse_hex_string(&hex)?;
    Ok(if is_tcp {
        decode_tcp_frame(&bytes)
    } else {
        decode_rtu_frame(&bytes)
    })
}

#[tauri::command]
fn set_automation_rules(
    state: State<'_, AppState>,
    rules: Vec<AutoReplyRule>,
) -> Result<(), String> {
    if let Ok(mut guard) = state.rules.lock() {
        *guard = rules;
    }
    Ok(())
}

#[tauri::command]
fn decode_custom_frame_hex(
    hex: String,
    schema: CustomFrameSchema,
) -> Result<CustomFrameResult, String> {
    let bytes = parse_hex_string(&hex)?;
    Ok(decode_custom_frame(&bytes, &schema))
}

#[tauri::command]
fn set_dbc_content(state: State<'_, AppState>, dbc_text: String) -> Result<usize, String> {
    let db = parse_dbc(&dbc_text);
    let count = db.messages.len();
    if let Ok(mut guard) = state.dbc_db.lock() {
        *guard = db;
    }
    Ok(count)
}

#[tauri::command]
fn decode_can_hex(state: State<'_, AppState>, hex: String) -> Result<DecodedCanFrame, String> {
    let bytes = parse_hex_string(&hex)?;
    let frame = parse_can_wire_frame(&bytes).ok_or_else(|| "Invalid CAN wire frame".to_string())?;
    let db = state
        .dbc_db
        .lock()
        .map_err(|_| "Failed to lock DBC database".to_string())?;
    Ok(decode_can_with_dbc(&frame, &db))
}

#[tauri::command]
fn decode_mqtt_hex(hex: String) -> Result<DecodedMqttPacket, String> {
    let bytes = parse_hex_string(&hex)?;
    Ok(decode_mqtt_packet(&bytes))
}

#[tauri::command]
fn decode_ble_hex(hex: String) -> Result<DecodedBlePacket, String> {
    let bytes = parse_hex_string(&hex)?;
    Ok(decode_ble_wire_frame(&bytes))
}

#[tauri::command]
async fn run_stress_burst(
    app: AppHandle,
    state: State<'_, AppState>,
    hex: String,
    count: u32,
    interval_ms: u64,
    protocol: ProtocolKind,
) -> Result<u32, String> {
    let bytes = parse_hex_string(&hex)?;
    let clamped_count = count.clamp(1, 2_000);
    let tx_opt = state.tx_sender.lock().ok().and_then(|g| g.clone());
    let id_counter = state.next_frame_id.clone();

    tokio::spawn(async move {
        let (summary, crc_valid) = match protocol {
            ProtocolKind::ModbusRtu => {
                let d = decode_rtu_frame(&bytes);
                (Some(format!("[Burst] {}", d.summary)), d.crc_valid)
            }
            ProtocolKind::ModbusTcp => {
                let d = decode_tcp_frame(&bytes);
                (Some(format!("[Burst] {}", d.summary)), d.crc_valid)
            }
            ProtocolKind::Mqtt => (
                Some(format!("[Burst] {}", decode_mqtt_packet(&bytes).summary)),
                None,
            ),
            _ => (Some(format!("[Burst TX] {}B", bytes.len())), None),
        };

        for _ in 0..clamped_count {
            if let Some(tx) = &tx_opt {
                let _ = tx.send(bytes.clone());
            }
            let frame = RawFrame {
                id: id_counter.fetch_add(1, Ordering::Relaxed),
                timestamp_us: now_us(),
                direction: Direction::Tx,
                protocol,
                bytes: bytes.clone(),
                summary: summary.clone(),
                crc_valid,
            };
            let _ = app.emit("wirelens://tx", &frame);
            if interval_ms > 0 {
                tokio::time::sleep(Duration::from_millis(interval_ms)).await;
            }
        }
    });

    Ok(clamped_count)
}

#[tauri::command]
fn set_mock_rate(state: State<'_, AppState>, rate_hz: u32) -> Result<(), String> {
    let clamped = rate_hz.clamp(1, 10_000);
    state.mock_rate_hz.store(clamped, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
fn stop_session(state: State<'_, AppState>) -> Result<(), String> {
    state.running.store(false, Ordering::SeqCst);
    if let Ok(mut guard) = state.tx_sender.lock() {
        *guard = None;
    }
    Ok(())
}

#[tauri::command]
fn send_raw_hex(
    app: AppHandle,
    state: State<'_, AppState>,
    hex: String,
    protocol: ProtocolKind,
) -> Result<RawFrame, String> {
    let bytes = parse_hex_string(&hex)?;
    if let Ok(guard) = state.tx_sender.lock() {
        if let Some(tx) = guard.as_ref() {
            let _ = tx.send(bytes.clone());
        }
    }

    let (summary, crc_valid) = match protocol {
        ProtocolKind::ModbusRtu => {
            let d = decode_rtu_frame(&bytes);
            (Some(d.summary), d.crc_valid)
        }
        ProtocolKind::ModbusTcp => {
            let d = decode_tcp_frame(&bytes);
            (Some(d.summary), d.crc_valid)
        }
        ProtocolKind::CanBus => {
            let summary = parse_can_wire_frame(&bytes).and_then(|cf| {
                state
                    .dbc_db
                    .lock()
                    .ok()
                    .map(|db| decode_can_with_dbc(&cf, &db).summary)
            });
            (summary, None)
        }
        ProtocolKind::Mqtt => (Some(decode_mqtt_packet(&bytes).summary), None),
        ProtocolKind::BleGatt => (Some(decode_ble_wire_frame(&bytes).summary), None),
        ProtocolKind::Raw => (None, None),
    };

    let frame = RawFrame {
        id: state.next_frame_id.fetch_add(1, Ordering::Relaxed),
        timestamp_us: now_us(),
        direction: Direction::Tx,
        protocol,
        summary,
        crc_valid,
        bytes,
    };

    let _ = app.emit("wirelens://tx", &frame);
    Ok(frame)
}

#[tauri::command]
async fn start_session(
    app: AppHandle,
    state: State<'_, AppState>,
    config: TransportConfig,
    protocol: ProtocolKind,
) -> Result<(), String> {
    // Stop any previous session first
    state.running.store(false, Ordering::SeqCst);
    tokio::time::sleep(Duration::from_millis(40)).await;

    state.running.store(true, Ordering::SeqCst);
    let running = state.running.clone();
    let mock_rate = state.mock_rate_hz.clone();
    let frame_id_counter = state.next_frame_id.clone();

    let (tx_out, mut tx_rx) = mpsc::unbounded_channel::<Vec<u8>>();
    let tx_out_for_rules = tx_out.clone();
    let rules_arc = state.rules.clone();
    let dbc_arc = state.dbc_db.clone();
    if let Ok(mut guard) = state.tx_sender.lock() {
        *guard = Some(tx_out);
    }

    match config {
        TransportConfig::Mock { rate_hz } => {
            mock_rate.store(rate_hz.clamp(1, 10_000), Ordering::Relaxed);
            tokio::spawn(async move {
                let mut sim = MockSignalState::default();
                let mut ring = RingBuffer::<RawFrame>::new(2_048);
                let mut stats = StreamStats::default();
                let mut last_tick = Instant::now();
                let mut last_fps_check = Instant::now();
                let mut frames_since_fps = 0u64;
                let mut accumulator = 0.0_f64;

                let mut emit_interval = tokio::time::interval(Duration::from_millis(33));

                while running.load(Ordering::Relaxed) {
                    emit_interval.tick().await;
                    let now = Instant::now();
                    let dt = now.duration_since(last_tick).as_secs_f64();
                    last_tick = now;

                    let rate = mock_rate.load(Ordering::Relaxed) as f64;
                    accumulator += rate * dt;
                    let to_generate = (accumulator.floor() as usize).min(2_000);
                    accumulator -= to_generate as f64;

                    let mut waveform_batch = Vec::with_capacity(4);
                    let mut latest_regs = Vec::new();

                    // Handle user-sent TX commands in mock mode as an interactive Modbus Slave responder
                    while let Ok(sent) = tx_rx.try_recv() {
                        stats.tx_frames += 1;
                        stats.tx_bytes += sent.len() as u64;

                        // If valid Modbus RTU request (FC03/04/06/10), synthesize a real Slave response
                        if sent.len() >= 8 && proto_modbus::verify_crc16(&sent) {
                            let unit_id = sent[0];
                            let fc = sent[1];
                            let rsp_bytes = match fc {
                                0x03 | 0x04 => {
                                    let qty = u16::from_be_bytes([sent[4], sent[5]]).clamp(1, 8) as usize;
                                    let pt = sim.next_point();
                                    Some(build_rtu_read_response(unit_id, fc, &pt.registers[..qty]))
                                }
                                0x06 => Some(sent.clone()), // FC06 normal response echoes the request
                                0x10 => {
                                    let mut ack = sent[..6].to_vec();
                                    proto_modbus::append_crc16(&mut ack);
                                    Some(ack)
                                }
                                _ => None,
                            };
                            if let Some(rsp) = rsp_bytes {
                                let decoded_rsp = decode_rtu_frame(&rsp);
                                stats.total_frames += 1;
                                stats.rx_frames += 1;
                                stats.rx_bytes += rsp.len() as u64;
                                ring.push(RawFrame {
                                    id: frame_id_counter.fetch_add(1, Ordering::Relaxed),
                                    timestamp_us: now_us(),
                                    direction: Direction::Rx,
                                    protocol,
                                    bytes: rsp,
                                    summary: Some(format!("[Slave RSP] {}", decoded_rsp.summary)),
                                    crc_valid: decoded_rsp.crc_valid,
                                });
                            }
                        }
                    }

                    for i in 0..to_generate {
                        let pt = sim.next_point();
                        let (bytes, summary, crc_valid) = match protocol {
                            ProtocolKind::CanBus => {
                                let mut payload = [0u8; 8];
                                if sim.tick % 2 == 0 {
                                    // 0x100 BMS_Status: Voltage(0.1V), Current(0.1A), SOC(0.5%), Temp(C)
                                    let v = ((360.0 + pt.channels[3]) * 10.0) as u16;
                                    let c = ((pt.channels[1] - 100.0) * 10.0) as i16;
                                    payload[0..2].copy_from_slice(&v.to_le_bytes());
                                    payload[2..4].copy_from_slice(&c.to_le_bytes());
                                    payload[4] = 168; // 84.0% SOC
                                    payload[5] = pt.channels[0] as i8 as u8;
                                    let wire = build_can_wire_frame(0x100, false, false, &payload);
                                    let summary = parse_can_wire_frame(&wire).and_then(|cf| {
                                        dbc_arc.lock().ok().map(|db| decode_can_with_dbc(&cf, &db).summary)
                                    });
                                    (wire, summary, None)
                                } else {
                                    // 0x200 Motor_Telemetry: RPM, Torque(0.1Nm), InverterTemp
                                    let rpm = pt.channels[2].max(0.0) as u16;
                                    let torque = ((pt.channels[0] - 20.0) * 40.0) as i16;
                                    payload[0..2].copy_from_slice(&rpm.to_le_bytes());
                                    payload[2..4].copy_from_slice(&torque.to_le_bytes());
                                    payload[4] = (pt.channels[0] + 12.0) as i8 as u8;
                                    let wire = build_can_wire_frame(0x200, false, false, &payload);
                                    let summary = parse_can_wire_frame(&wire).and_then(|cf| {
                                        dbc_arc.lock().ok().map(|db| decode_can_with_dbc(&cf, &db).summary)
                                    });
                                    (wire, summary, None)
                                }
                            }
                            ProtocolKind::Mqtt => {
                                let json = format!(
                                    r#"{{"temp":{:.1},"kpa":{:.1},"rpm":{:.0},"v":{:.2}}}"#,
                                    pt.channels[0], pt.channels[1], pt.channels[2], pt.channels[3]
                                );
                                let wire = build_mqtt_publish(
                                    "factory/line1/telemetry",
                                    json.as_bytes(),
                                    0,
                                    false,
                                );
                                let decoded = decode_mqtt_packet(&wire);
                                (wire, Some(decoded.summary), None)
                            }
                            ProtocolKind::BleGatt => {
                                let mac = [0xD4, 0x36, 0x39, 0xA1, 0x02, 0xF8];
                                let rssi = (-54i8).saturating_add(((sim.tick % 9) as i8) - 4);
                                let wire = if sim.tick % 3 == 0 {
                                    let temp_centi = (pt.channels[0] * 100.0) as i16;
                                    build_ble_gatt_wire_frame(
                                        mac,
                                        rssi,
                                        0x2A6E,
                                        &temp_centi.to_le_bytes(),
                                    )
                                } else if sim.tick % 3 == 1 {
                                    let hum_centi = ((pt.channels[1] - 40.0).clamp(0.0, 100.0) * 100.0) as u16;
                                    build_ble_gatt_wire_frame(
                                        mac,
                                        rssi,
                                        0x2A6F,
                                        &hum_centi.to_le_bytes(),
                                    )
                                } else {
                                    let batt = ((pt.channels[3] - 20.0) * 15.0).clamp(10.0, 100.0) as u8;
                                    build_ble_gatt_wire_frame(mac, rssi, 0x2A19, &[batt])
                                };
                                let decoded = decode_ble_wire_frame(&wire);
                                (wire, Some(decoded.summary), None)
                            }
                            _ => {
                                let mut b =
                                    build_rtu_read_response(sim.slave_id, 0x03, &pt.registers);
                                if pt.inject_crc_error {
                                    if let Some(last) = b.last_mut() {
                                        *last ^= 0xFF;
                                    }
                                }
                                let decoded = decode_rtu_frame(&b);
                                if decoded.crc_valid == Some(false) {
                                    stats.crc_errors += 1;
                                }
                                (b, Some(decoded.summary), decoded.crc_valid)
                            }
                        };

                        stats.total_frames += 1;
                        stats.rx_frames += 1;
                        stats.rx_bytes += bytes.len() as u64;
                        frames_since_fps += 1;

                        let frame = RawFrame {
                            id: frame_id_counter.fetch_add(1, Ordering::Relaxed),
                            timestamp_us: pt.timestamp_us,
                            direction: Direction::Rx,
                            protocol,
                            bytes: bytes.clone(),
                            summary,
                            crc_valid,
                        };
                        ring.push(frame);

                        // Evaluate automation rules on last frame of tick to avoid flooding
                        if i == to_generate - 1 {
                            if let Ok(mut rules_guard) = rules_arc.lock() {
                                let triggered = evaluate_rules(&mut rules_guard, &bytes);
                                for m in triggered {
                                    let _ = tx_out_for_rules.send(m.reply_bytes.clone());
                                    let _ = app.emit(
                                        "wirelens://tx",
                                        &RawFrame {
                                            id: frame_id_counter.fetch_add(1, Ordering::Relaxed),
                                            timestamp_us: now_us(),
                                            direction: Direction::Tx,
                                            protocol,
                                            bytes: m.reply_bytes,
                                            summary: Some(format!("[Auto-Rule] {}", m.rule_name)),
                                            crc_valid: None,
                                        },
                                    );
                                }
                            }
                        }

                        // Downsample waveform to at most 2 points per 33ms tick (60Hz smooth)
                        if i == to_generate - 1 || (to_generate > 2 && i == to_generate / 2) {
                            waveform_batch.push(WaveformSample {
                                timestamp_ms: pt.timestamp_ms,
                                channels: pt.channels.to_vec(),
                            });
                            latest_regs = pt.registers.to_vec();
                        }
                    }

                    let fps_elapsed = now.duration_since(last_fps_check).as_secs_f64();
                    if fps_elapsed >= 0.5 {
                        stats.frames_per_sec = frames_since_fps as f64 / fps_elapsed;
                        frames_since_fps = 0;
                        last_fps_check = now;
                    }
                    stats.dropped_frames = ring.dropped_count();

                    // Cap frames sent to UI per 33ms tick so DOM stays silky smooth
                    let frames_for_ui = ring.drain_up_to(120);
                    let _ = ring.drain_all();

                    if !frames_for_ui.is_empty() || !waveform_batch.is_empty() {
                        let payload = BatchPayload {
                            frames: frames_for_ui,
                            waveform: waveform_batch,
                            registers: latest_regs,
                            stats: stats.clone(),
                        };
                        let _ = app.emit("wirelens://batch", &payload);
                    }
                }
            });
            Ok(())
        }
        TransportConfig::Serial(cfg) => {
            let mut port = serialport::new(&cfg.port_name, cfg.baud_rate)
                .timeout(Duration::from_millis(50))
                .open()
                .map_err(|e| format!("Failed to open serial port {}: {}", cfg.port_name, e))?;

            std::thread::spawn(move || {
                let mut buf = [0u8; 1024];
                let mut stats = StreamStats::default();
                while running.load(Ordering::Relaxed) {
                    while let Ok(out_bytes) = tx_rx.try_recv() {
                        if port.write_all(&out_bytes).is_ok() {
                            stats.tx_frames += 1;
                            stats.tx_bytes += out_bytes.len() as u64;
                        }
                    }
                    match port.read(&mut buf) {
                        Ok(n) if n > 0 => {
                            let bytes = buf[..n].to_vec();
                            let decoded = if protocol == ProtocolKind::ModbusRtu {
                                Some(decode_rtu_frame(&bytes))
                            } else {
                                None
                            };
                            stats.total_frames += 1;
                            stats.rx_frames += 1;
                            stats.rx_bytes += n as u64;
                            let regs = decoded
                                .as_ref()
                                .map(|d| d.registers.clone())
                                .unwrap_or_default();
                            let frame = RawFrame {
                                id: frame_id_counter.fetch_add(1, Ordering::Relaxed),
                                timestamp_us: now_us(),
                                direction: Direction::Rx,
                                protocol,
                                bytes,
                                summary: decoded.as_ref().map(|d| d.summary.clone()),
                                crc_valid: decoded.as_ref().and_then(|d| d.crc_valid),
                            };
                            let payload = BatchPayload {
                                frames: vec![frame],
                                waveform: vec![],
                                registers: regs,
                                stats: stats.clone(),
                            };
                            let _ = app.emit("wirelens://batch", &payload);
                        }
                        _ => {}
                    }
                }
            });
            Ok(())
        }
        TransportConfig::Tcp(cfg) => {
            let addr = format!("{}:{}", cfg.host, cfg.port);
            let stream = TcpStream::connect(&addr)
                .await
                .map_err(|e| format!("TCP connect {} failed: {}", addr, e))?;

            tokio::spawn(async move {
                let (mut reader, mut writer) = stream.into_split();
                let mut buf = [0u8; 2048];
                let mut stats = StreamStats::default();

                loop {
                    if !running.load(Ordering::Relaxed) {
                        break;
                    }
                    tokio::select! {
                        Some(out_bytes) = tx_rx.recv() => {
                            if writer.write_all(&out_bytes).await.is_ok() {
                                stats.tx_frames += 1;
                                stats.tx_bytes += out_bytes.len() as u64;
                            }
                        }
                        res = reader.read(&mut buf) => {
                            match res {
                                Ok(0) => break,
                                Ok(n) => {
                                    let bytes = buf[..n].to_vec();
                                    let decoded = if protocol == ProtocolKind::ModbusTcp {
                                        Some(decode_tcp_frame(&bytes))
                                    } else {
                                        None
                                    };
                                    stats.total_frames += 1;
                                    stats.rx_frames += 1;
                                    stats.rx_bytes += n as u64;
                                    let frame = RawFrame {
                                        id: frame_id_counter.fetch_add(1, Ordering::Relaxed),
                                        timestamp_us: now_us(),
                                        direction: Direction::Rx,
                                        protocol,
                                        bytes,
                                        summary: decoded.as_ref().map(|d| d.summary.clone()),
                                        crc_valid: decoded.as_ref().and_then(|d| d.crc_valid),
                                    };
                                    let payload = BatchPayload {
                                        frames: vec![frame],
                                        waveform: vec![],
                                        registers: vec![],
                                        stats: stats.clone(),
                                    };
                                    let _ = app.emit("wirelens://batch", &payload);
                                }
                                Err(_) => break,
                            }
                        }
                    }
                }
            });
            Ok(())
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            get_serial_ports,
            start_session,
            stop_session,
            set_mock_rate,
            send_raw_hex,
            decode_modbus_hex,
            set_automation_rules,
            decode_custom_frame_hex,
            run_stress_burst,
            set_dbc_content,
            decode_can_hex,
            decode_mqtt_hex,
            decode_ble_hex,
        ])
        .run(tauri::generate_context!())
        .expect("error while running WireLens");
}

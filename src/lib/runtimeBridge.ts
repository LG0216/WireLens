import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import {
  crc16Modbus,
  decodeModbusRtuLocal,
  parseHexInput,
} from "./modbusClient";
import { isTauriRuntime, useSessionStore } from "../store/useSessionStore";
import type {
  AutoReplyRule,
  BatchPayload,
  DecodedBlePacket,
  DecodedCanFrame,
  DecodedMqttPacket,
  ProtocolKind,
  RawFrame,
  SerialPortInfo,
} from "../types/protocol";

let browserTimer: number | null = null;
let browserTick = 0;
let browserFrameId = 1;
let browserTotalFrames = 0;
let browserRxBytes = 0;
let browserTxFrames = 0;
let browserTxBytes = 0;
let browserCrcErrors = 0;
let browserLastFpsTs = performance.now();
let browserFramesInWindow = 0;
let browserMeasuredFps = 0;

function float32ToRegs(val: number): [number, number] {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, val, false);
  const view = new DataView(buf);
  return [view.getUint16(0, false), view.getUint16(2, false)];
}

function buildMockModbusRtuFrame(regs: number[], corruptCrc: boolean): number[] {
  const frame = [0x01, 0x03, regs.length * 2];
  for (const r of regs) {
    frame.push((r >> 8) & 0xff, r & 0xff);
  }
  const crc = crc16Modbus(frame);
  frame.push(crc & 0xff, ((crc >> 8) & 0xff) ^ (corruptCrc ? 0xff : 0x00));
  return frame;
}

export async function refreshSerialPorts(): Promise<void> {
  if (!isTauriRuntime()) {
    useSessionStore.getState().setAvailablePorts([
      { name: "COM3", port_type: "USB", description: "Preview Virtual Port" },
    ]);
    return;
  }
  try {
    const ports = await invoke<SerialPortInfo[]>("get_serial_ports");
    useSessionStore.getState().setAvailablePorts(ports);
  } catch (err) {
    useSessionStore.getState().setErrorMessage(String(err));
  }
}

export async function subscribeEvents(): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  const unlistenBatch = await listen<BatchPayload>("wirelens://batch", (event) => {
    useSessionStore.getState().ingestBatch(event.payload);
  });
  const unlistenTx = await listen<RawFrame>("wirelens://tx", (event) => {
    useSessionStore.getState().appendTxFrame(event.payload);
  });
  return () => {
    unlistenBatch();
    unlistenTx();
  };
}

export async function startSession(): Promise<void> {
  const state = useSessionStore.getState();
  state.setErrorMessage(null);

  if (isTauriRuntime()) {
    const config =
      state.transportKind === "mock"
        ? { kind: "mock", rate_hz: state.mockRateHz }
        : state.transportKind === "serial"
          ? {
              kind: "serial",
              port_name: state.serialPort,
              baud_rate: state.baudRate,
              data_bits: 8,
              stop_bits: 1,
              parity: "none",
            }
          : {
              kind: "tcp",
              host: state.tcpHost,
              port: state.tcpPort,
            };

    try {
      await invoke("start_session", { config, protocol: state.protocol });
      state.setConnected(true);
    } catch (err) {
      state.setErrorMessage(String(err));
      state.setConnected(false);
    }
    return;
  }

  // Browser preview fallback (zero-hardware JS simulator)
  if (state.transportKind !== "mock") {
    state.setErrorMessage(
      "Serial/TCP hardware transports require the native Tauri desktop app (`npm run tauri dev`). Switched to Mock Simulator."
    );
    state.setTransportKind("mock");
  }

  if (browserTimer !== null) {
    window.clearInterval(browserTimer);
  }
  browserLastFpsTs = performance.now();
  browserFramesInWindow = 0;
  let lastTickTs = performance.now();
  let accumulator = 0;

  browserTimer = window.setInterval(() => {
    const st = useSessionStore.getState();
    const now = performance.now();
    const dt = (now - lastTickTs) / 1000;
    lastTickTs = now;

    accumulator += st.mockRateHz * dt;
    const toGen = Math.min(Math.floor(accumulator), 800);
    accumulator -= toGen;

    const frames: RawFrame[] = [];
    const waveform = [];
    let latestRegs: number[] = [];

    for (let i = 0; i < toGen; i++) {
      browserTick += 1;
      const t = browserTick * 0.04;
      const temp = 42.0 + 12.5 * Math.sin(t * 0.7) + 1.8 * Math.cos(t * 3.1);
      const pressure =
        101.3 + 24.0 * Math.sin(t * 0.45 + Math.PI / 4) + 3.0 * Math.sin(t * 1.9);
      const rpm = 1480.0 + 320.0 * Math.sin(t * 0.3) + 45.0 * Math.cos(t * 5.0);
      const voltage = 24.0 + 0.65 * Math.cos(t * 1.1) + 0.15 * Math.sin(t * 7.3);

      const channels = [temp, pressure, rpm, voltage];
      const regs = channels.flatMap((v) => float32ToRegs(v));
      const corrupt = browserTick % 250 === 0;
      const bytes = buildMockModbusRtuFrame(regs, corrupt);
      const decoded = decodeModbusRtuLocal(bytes);

      browserTotalFrames += 1;
      browserRxBytes += bytes.length;
      browserFramesInWindow += 1;
      if (corrupt) browserCrcErrors += 1;

      if (i >= toGen - 40) {
        frames.push({
          id: browserFrameId++,
          timestamp_us: Date.now() * 1000 + i,
          direction: "rx",
          protocol: st.protocol,
          bytes,
          summary: decoded.summary,
          crc_valid: decoded.crc_valid,
        });
      }

      if (i === toGen - 1 || (toGen > 2 && i === Math.floor(toGen / 2))) {
        waveform.push({ timestamp_ms: Date.now(), channels });
        latestRegs = regs;
      }
    }

    const fpsElapsed = (now - browserLastFpsTs) / 1000;
    if (fpsElapsed >= 0.5) {
      browserMeasuredFps = browserFramesInWindow / fpsElapsed;
      browserFramesInWindow = 0;
      browserLastFpsTs = now;
    }

    if (frames.length > 0 || waveform.length > 0) {
      st.ingestBatch({
        frames,
        waveform,
        registers: latestRegs,
        stats: {
          total_frames: browserTotalFrames,
          rx_frames: browserTotalFrames - browserTxFrames,
          tx_frames: browserTxFrames,
          rx_bytes: browserRxBytes,
          tx_bytes: browserTxBytes,
          frames_per_sec: browserMeasuredFps,
          dropped_frames: 0,
          crc_errors: browserCrcErrors,
        },
      });
    }
  }, 33);

  state.setConnected(true);
}

export async function stopSession(): Promise<void> {
  const state = useSessionStore.getState();
  if (isTauriRuntime()) {
    try {
      await invoke("stop_session");
    } catch (err) {
      state.setErrorMessage(String(err));
    }
  } else if (browserTimer !== null) {
    window.clearInterval(browserTimer);
    browserTimer = null;
  }
  state.setConnected(false);
}

export async function updateMockRate(rateHz: number): Promise<void> {
  useSessionStore.getState().setMockRateHz(rateHz);
  if (isTauriRuntime()) {
    try {
      await invoke("set_mock_rate", { rateHz });
    } catch {
      // ignore if session not active
    }
  }
}

export async function sendHexFrame(
  hex: string,
  protocol: ProtocolKind
): Promise<void> {
  const state = useSessionStore.getState();
  state.setErrorMessage(null);

  if (isTauriRuntime()) {
    try {
      await invoke("send_raw_hex", { hex, protocol });
    } catch (err) {
      state.setErrorMessage(String(err));
    }
    return;
  }

  try {
    const bytes = parseHexInput(hex);
    const decoded =
      protocol === "modbus_rtu" ? decodeModbusRtuLocal(bytes) : null;
    browserTxFrames += 1;
    browserTxBytes += bytes.length;
    browserTotalFrames += 1;
    state.appendTxFrame({
      id: browserFrameId++,
      timestamp_us: Date.now() * 1000,
      direction: "tx",
      protocol,
      bytes,
      summary: decoded?.summary ?? `Raw TX (${bytes.length} bytes)`,
      crc_valid: decoded?.crc_valid ?? null,
    });
  } catch (err) {
    state.setErrorMessage(String(err));
  }
}

export async function syncAutomationRules(
  rules: AutoReplyRule[]
): Promise<void> {
  useSessionStore.getState().setAutomationRules(rules);
  if (isTauriRuntime()) {
    try {
      await invoke("set_automation_rules", { rules });
    } catch (err) {
      useSessionStore.getState().setErrorMessage(String(err));
    }
  }
}

export async function runStressBurst(
  hex: string,
  count: number,
  intervalMs: number,
  protocol: ProtocolKind
): Promise<void> {
  const state = useSessionStore.getState();
  state.setErrorMessage(null);

  if (isTauriRuntime()) {
    try {
      await invoke("run_stress_burst", {
        hex,
        count,
        intervalMs,
        protocol,
      });
    } catch (err) {
      state.setErrorMessage(String(err));
    }
    return;
  }

  // Browser fallback burst
  const clamped = Math.max(1, Math.min(500, count));
  for (let i = 0; i < clamped; i++) {
    await sendHexFrame(hex, protocol);
    if (intervalMs > 0) {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }
}

export async function syncDbcContent(dbcText: string): Promise<number> {
  useSessionStore.getState().setDbcText(dbcText);
  if (isTauriRuntime()) {
    try {
      return await invoke<number>("set_dbc_content", { dbcText });
    } catch (err) {
      useSessionStore.getState().setErrorMessage(String(err));
    }
  }
  return (dbcText.match(/^BO_\s+/gm) ?? []).length;
}

export async function decodeCanHex(hex: string): Promise<DecodedCanFrame | null> {
  if (isTauriRuntime()) {
    try {
      return await invoke<DecodedCanFrame>("decode_can_hex", { hex });
    } catch {
      return null;
    }
  }
  return null;
}

export async function decodeMqttHex(
  hex: string
): Promise<DecodedMqttPacket | null> {
  if (isTauriRuntime()) {
    try {
      return await invoke<DecodedMqttPacket>("decode_mqtt_hex", { hex });
    } catch {
      return null;
    }
  }
  // Lightweight browser fallback decoder for MQTT PUBLISH
  const bytes = parseHexInput(hex);
  if (bytes.length < 2) return null;
  const ptype = bytes[0] >> 4;
  if (ptype === 3 && bytes.length > 4) {
    const topicLen = (bytes[2] << 8) | bytes[3];
    const topic = new TextDecoder().decode(
      new Uint8Array(bytes.slice(4, 4 + topicLen))
    );
    const payload = new TextDecoder().decode(
      new Uint8Array(bytes.slice(4 + topicLen))
    );
    return {
      packet_type: "PUBLISH",
      qos: (bytes[0] >> 1) & 0x03,
      retain: (bytes[0] & 1) !== 0,
      topic,
      payload_text: payload,
      summary: `PUB ${topic}`,
    };
  }
  return {
    packet_type: `TYPE_${ptype}`,
    qos: 0,
    retain: false,
    topic: null,
    payload_text: null,
    summary: `MQTT (${bytes.length}B)`,
  };
}

export async function decodeBleHex(
  hex: string
): Promise<DecodedBlePacket | null> {
  if (isTauriRuntime()) {
    try {
      return await invoke<DecodedBlePacket>("decode_ble_hex", { hex });
    } catch {
      return null;
    }
  }
  return null;
}

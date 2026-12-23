use serde::{Deserialize, Serialize};

use crate::frame::CanFrame;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbcSignal {
    pub name: String,
    pub start_bit: u16,
    pub length: u16,
    /// true = little-endian (Intel @1), false = big-endian (Motorola @0)
    pub little_endian: bool,
    pub signed: bool,
    pub factor: f64,
    pub offset: f64,
    pub unit: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbcMessage {
    pub id: u32,
    pub name: String,
    pub dlc: u8,
    pub signals: Vec<DbcSignal>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DbcDatabase {
    pub messages: Vec<DbcMessage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedCanSignal {
    pub name: String,
    pub raw_value: i64,
    pub physical_value: f64,
    pub unit: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedCanFrame {
    pub arb_id: u32,
    pub arb_id_hex: String,
    pub message_name: Option<String>,
    pub dlc: u8,
    pub summary: String,
    pub signals: Vec<DecodedCanSignal>,
}

pub fn default_automotive_dbc() -> &'static str {
    r#"BO_ 256 BMS_Status: 8 BMS
 SG_ PackVoltage : 0|16@1+ (0.1,0) [0|800] "V"
 SG_ PackCurrent : 16|16@1- (0.1,0) [-500|500] "A"
 SG_ PackSOC : 32|8@1+ (0.5,0) [0|100] "%"
 SG_ PackTemp : 40|8@1- (1,0) [-40|125] "°C"

BO_ 512 Motor_Telemetry: 8 MCU
 SG_ MotorRPM : 0|16@1+ (1,0) [0|15000] "rpm"
 SG_ MotorTorque : 16|16@1- (0.1,0) [-400|400] "Nm"
 SG_ InverterTemp : 32|8@1- (1,0) [-40|150] "°C"
"#
}

/// Lightweight standard DBC parser supporting BO_ message and SG_ signal definitions.
pub fn parse_dbc(content: &str) -> DbcDatabase {
    let mut messages: Vec<DbcMessage> = Vec::new();

    for raw_line in content.lines() {
        let line = raw_line.trim();
        if let Some(rest) = line.strip_prefix("BO_ ") {
            // Format: BO_ <id> <name>: <dlc> <sender>
            let parts: Vec<&str> = rest.split_whitespace().collect();
            if parts.len() >= 3 {
                if let Ok(id) = parts[0].parse::<u32>() {
                    let name = parts[1].trim_end_matches(':').to_string();
                    let dlc = parts[2].parse::<u8>().unwrap_or(8);
                    messages.push(DbcMessage {
                        id: id & 0x1FFF_FFFF,
                        name,
                        dlc,
                        signals: Vec::new(),
                    });
                }
            }
        } else if let Some(rest) = line.strip_prefix("SG_ ") {
            // Format: SG_ <name> : <start>|<len>@<endian><sign> (<factor>,<offset>) [<min>|<max>] "<unit>"
            if let Some(msg) = messages.last_mut() {
                if let Some((left, right)) = rest.split_once(':') {
                    let sig_name = left.trim().split_whitespace().next().unwrap_or("Sig").to_string();
                    let tokens: Vec<&str> = right.trim().split_whitespace().collect();
                    if tokens.len() >= 2 {
                        if let Some((start_bit, length, little_endian, signed)) =
                            parse_bit_spec(tokens[0])
                        {
                            let (factor, offset) = parse_scale_offset(tokens[1]).unwrap_or((1.0, 0.0));
                            let unit = extract_quoted_unit(right).unwrap_or_default();
                            msg.signals.push(DbcSignal {
                                name: sig_name,
                                start_bit,
                                length,
                                little_endian,
                                signed,
                                factor,
                                offset,
                                unit,
                            });
                        }
                    }
                }
            }
        }
    }

    DbcDatabase { messages }
}

fn parse_bit_spec(spec: &str) -> Option<(u16, u16, bool, bool)> {
    let (start_s, after_pipe) = spec.split_once('|')?;
    let (len_s, endian_sign) = after_pipe.split_once('@')?;
    let start_bit = start_s.parse::<u16>().ok()?;
    let length = len_s.parse::<u16>().ok()?;
    let little_endian = endian_sign.starts_with('1');
    let signed = endian_sign.ends_with('-');
    Some((start_bit, length, little_endian, signed))
}

fn parse_scale_offset(token: &str) -> Option<(f64, f64)> {
    let inner = token.trim_start_matches('(').trim_end_matches(')');
    let (f_s, o_s) = inner.split_once(',')?;
    Some((f_s.parse::<f64>().ok()?, o_s.parse::<f64>().ok()?))
}

fn extract_quoted_unit(s: &str) -> Option<String> {
    let first = s.find('"')?;
    let rest = &s[first + 1..];
    let second = rest.find('"')?;
    Some(rest[..second].to_string())
}

fn extract_raw_bits(data: &[u8], start_bit: u16, length: u16, little_endian: bool) -> u64 {
    let mut raw: u64 = 0;
    if length == 0 || length > 64 {
        return 0;
    }
    if little_endian {
        for i in 0..length {
            let bit_pos = (start_bit + i) as usize;
            let byte_idx = bit_pos / 8;
            let bit_in_byte = bit_pos % 8;
            if byte_idx < data.len() && ((data[byte_idx] >> bit_in_byte) & 1) != 0 {
                raw |= 1u64 << i;
            }
        }
    } else {
        // Motorola big-endian
        let mut byte_idx = (start_bit / 8) as usize;
        let mut bit_in_byte = (start_bit % 8) as i32;
        for _ in 0..length {
            raw <<= 1;
            if byte_idx < data.len() && ((data[byte_idx] >> bit_in_byte) & 1) != 0 {
                raw |= 1;
            }
            bit_in_byte -= 1;
            if bit_in_byte < 0 {
                byte_idx += 1;
                bit_in_byte = 7;
            }
        }
    }
    raw
}

fn sign_extend(raw: u64, length: u16) -> i64 {
    if length == 0 || length >= 64 {
        return raw as i64;
    }
    let sign_bit = 1u64 << (length - 1);
    if (raw & sign_bit) != 0 {
        let mask = !((1u64 << length) - 1);
        (raw | mask) as i64
    } else {
        raw as i64
    }
}

pub fn decode_can_with_dbc(frame: &CanFrame, db: &DbcDatabase) -> DecodedCanFrame {
    let arb_id_hex = format!("0x{:03X}", frame.arb_id);
    if let Some(msg) = db.messages.iter().find(|m| m.id == frame.arb_id) {
        let signals: Vec<DecodedCanSignal> = msg
            .signals
            .iter()
            .map(|sig| {
                let raw_u = extract_raw_bits(&frame.data, sig.start_bit, sig.length, sig.little_endian);
                let raw_i = if sig.signed {
                    sign_extend(raw_u, sig.length)
                } else {
                    raw_u as i64
                };
                let physical = raw_i as f64 * sig.factor + sig.offset;
                DecodedCanSignal {
                    name: sig.name.clone(),
                    raw_value: raw_i,
                    physical_value: physical,
                    unit: sig.unit.clone(),
                }
            })
            .collect();

        let preview = signals
            .iter()
            .take(2)
            .map(|s| format!("{}={:.1}{}", s.name, s.physical_value, s.unit))
            .collect::<Vec<_>>()
            .join(" ");

        DecodedCanFrame {
            arb_id: frame.arb_id,
            arb_id_hex: arb_id_hex.clone(),
            message_name: Some(msg.name.clone()),
            dlc: frame.dlc,
            summary: format!("{} {} {}", arb_id_hex, msg.name, preview),
            signals,
        }
    } else {
        DecodedCanFrame {
            arb_id: frame.arb_id,
            arb_id_hex: arb_id_hex.clone(),
            message_name: None,
            dlc: frame.dlc,
            summary: format!("CAN {} [{}B]", arb_id_hex, frame.dlc),
            signals: vec![],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_default_dbc_and_decodes_bms_signals() {
        let db = parse_dbc(default_automotive_dbc());
        assert_eq!(db.messages.len(), 2);

        // Voltage = 385.5V -> 3855 (0x0F0F LE), Current = -42.0A -> -420 (0xFE5C LE), SOC = 85% -> 170, Temp = 34C
        let mut data = vec![0u8; 8];
        data[0..2].copy_from_slice(&3855u16.to_le_bytes());
        data[2..4].copy_from_slice(&(-420i16).to_le_bytes());
        data[4] = 170;
        data[5] = 34;

        let frame = CanFrame {
            arb_id: 0x100,
            is_extended: false,
            is_fd: false,
            dlc: 8,
            data,
        };
        let decoded = decode_can_with_dbc(&frame, &db);
        assert_eq!(decoded.message_name.as_deref(), Some("BMS_Status"));
        assert!((decoded.signals[0].physical_value - 385.5).abs() < 1e-5);
        assert!((decoded.signals[1].physical_value - (-42.0)).abs() < 1e-5);
        assert!((decoded.signals[2].physical_value - 85.0).abs() < 1e-5);
    }
}

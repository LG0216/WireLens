use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedMqttPacket {
    pub packet_type: String,
    pub qos: u8,
    pub retain: bool,
    pub topic: Option<String>,
    pub payload_text: Option<String>,
    pub summary: String,
}

fn encode_remaining_length(mut len: usize, out: &mut Vec<u8>) {
    loop {
        let mut byte = (len % 128) as u8;
        len /= 128;
        if len > 0 {
            byte |= 0x80;
        }
        out.push(byte);
        if len == 0 {
            break;
        }
    }
}

fn decode_remaining_length(bytes: &[u8]) -> Option<(usize, usize)> {
    let mut multiplier = 1usize;
    let mut value = 0usize;
    for (idx, &b) in bytes.iter().take(4).enumerate() {
        value += ((b & 0x7F) as usize) * multiplier;
        if (b & 0x80) == 0 {
            return Some((value, idx + 1));
        }
        multiplier *= 128;
    }
    None
}

pub fn build_mqtt_publish(topic: &str, payload: &[u8], qos: u8, retain: bool) -> Vec<u8> {
    let header = 0x30 | ((qos & 0x03) << 1) | if retain { 1 } else { 0 };
    let topic_bytes = topic.as_bytes();
    let rem_len = 2 + topic_bytes.len() + if qos > 0 { 2 } else { 0 } + payload.len();

    let mut out = Vec::with_capacity(2 + rem_len);
    out.push(header);
    encode_remaining_length(rem_len, &mut out);
    out.extend_from_slice(&(topic_bytes.len() as u16).to_be_bytes());
    out.extend_from_slice(topic_bytes);
    if qos > 0 {
        out.extend_from_slice(&1u16.to_be_bytes()); // Packet ID
    }
    out.extend_from_slice(payload);
    out
}

pub fn decode_mqtt_packet(bytes: &[u8]) -> DecodedMqttPacket {
    if bytes.len() < 2 {
        return DecodedMqttPacket {
            packet_type: "Invalid".into(),
            qos: 0,
            retain: false,
            topic: None,
            payload_text: None,
            summary: format!("Truncated MQTT packet ({}B)", bytes.len()),
        };
    }

    let first = bytes[0];
    let ptype_code = first >> 4;
    let qos = (first >> 1) & 0x03;
    let retain = (first & 0x01) != 0;

    let packet_type = match ptype_code {
        1 => "CONNECT",
        2 => "CONNACK",
        3 => "PUBLISH",
        4 => "PUBACK",
        8 => "SUBSCRIBE",
        9 => "SUBACK",
        12 => "PINGREQ",
        13 => "PINGRESP",
        14 => "DISCONNECT",
        _ => "UNKNOWN",
    }
    .to_string();

    if ptype_code == 3 {
        if let Some((rem_len, var_len_bytes)) = decode_remaining_length(&bytes[1..]) {
            let start = 1 + var_len_bytes;
            if start + 2 <= bytes.len() {
                let topic_len = u16::from_be_bytes([bytes[start], bytes[start + 1]]) as usize;
                let topic_end = start + 2 + topic_len;
                if topic_end <= bytes.len() {
                    let topic = String::from_utf8_lossy(&bytes[start + 2..topic_end]).to_string();
                    let payload_start = topic_end + if qos > 0 { 2 } else { 0 };
                    let payload_end = (start + rem_len).min(bytes.len());
                    let payload_text = if payload_start <= payload_end {
                        Some(String::from_utf8_lossy(&bytes[payload_start..payload_end]).to_string())
                    } else {
                        None
                    };
                    let preview = payload_text
                        .as_deref()
                        .unwrap_or("")
                        .chars()
                        .take(36)
                        .collect::<String>();
                    return DecodedMqttPacket {
                        packet_type,
                        qos,
                        retain,
                        topic: Some(topic.clone()),
                        payload_text,
                        summary: format!("PUB {} {}", topic, preview),
                    };
                }
            }
        }
    }

    DecodedMqttPacket {
        summary: format!("MQTT {} ({}B)", packet_type, bytes.len()),
        packet_type,
        qos,
        retain,
        topic: None,
        payload_text: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mqtt_publish_round_trip() {
        let pkt = build_mqtt_publish("factory/line1/temp", br#"{"temp":42.5}"#, 0, false);
        let decoded = decode_mqtt_packet(&pkt);
        assert_eq!(decoded.packet_type, "PUBLISH");
        assert_eq!(decoded.topic.as_deref(), Some("factory/line1/temp"));
        assert_eq!(decoded.payload_text.as_deref(), Some(r#"{"temp":42.5}"#));
    }
}

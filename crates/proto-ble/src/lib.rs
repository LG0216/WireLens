use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedBleField {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedBlePacket {
    pub kind: String,
    pub mac_address: String,
    pub rssi_dbm: i8,
    pub uuid16_hex: String,
    pub characteristic_name: String,
    pub summary: String,
    pub fields: Vec<DecodedBleField>,
}

/// Wire layout used inside WireLens capture buffers:
/// [0]: kind (0 = ADV, 1 = GATT_NOTIFY)
/// [1..7]: 6-byte MAC address
/// [7]: RSSI (i8, dBm)
/// [8..10]: 16-bit GATT UUID (big-endian)
/// [10..]: GATT payload
pub fn build_ble_gatt_wire_frame(
    mac: [u8; 6],
    rssi_dbm: i8,
    uuid16: u16,
    payload: &[u8],
) -> Vec<u8> {
    let mut out = Vec::with_capacity(10 + payload.len());
    out.push(1); // GATT_NOTIFY
    out.extend_from_slice(&mac);
    out.push(rssi_dbm as u8);
    out.extend_from_slice(&uuid16.to_be_bytes());
    out.extend_from_slice(payload);
    out
}

pub fn uuid16_name(uuid: u16) -> &'static str {
    match uuid {
        0x2A19 => "Battery Level",
        0x2A37 => "Heart Rate Measurement",
        0x2A6E => "Temperature (Env Sensing)",
        0x2A6F => "Humidity (Env Sensing)",
        0x2A6D => "Pressure (Env Sensing)",
        0xFFE1 => "Nordic / Serial UART TX",
        _ => "Custom GATT Characteristic",
    }
}

pub fn decode_ble_wire_frame(bytes: &[u8]) -> DecodedBlePacket {
    if bytes.len() < 10 {
        return DecodedBlePacket {
            kind: "INVALID".into(),
            mac_address: "-".into(),
            rssi_dbm: 0,
            uuid16_hex: "-".into(),
            characteristic_name: "Truncated".into(),
            summary: format!("Invalid BLE frame ({}B)", bytes.len()),
            fields: vec![],
        };
    }

    let kind = if bytes[0] == 0 { "ADV" } else { "GATT_NOTIFY" }.to_string();
    let mac_address = bytes[1..7]
        .iter()
        .map(|b| format!("{:02X}", b))
        .collect::<Vec<_>>()
        .join(":");
    let rssi_dbm = bytes[7] as i8;
    let uuid16 = u16::from_be_bytes([bytes[8], bytes[9]]);
    let uuid16_hex = format!("0x{:04X}", uuid16);
    let char_name = uuid16_name(uuid16).to_string();
    let payload = &bytes[10..];

    let mut fields = vec![
        DecodedBleField {
            name: "MAC Address".into(),
            value: mac_address.clone(),
        },
        DecodedBleField {
            name: "RSSI".into(),
            value: format!("{} dBm", rssi_dbm),
        },
        DecodedBleField {
            name: "GATT UUID".into(),
            value: format!("{} ({})", uuid16_hex, char_name),
        },
    ];

    let decoded_val = match uuid16 {
        0x2A19 if !payload.is_empty() => format!("{}%", payload[0]),
        0x2A6E if payload.len() >= 2 => {
            // Standard BLE Temperature: sint16 in 0.01 °C (LE)
            let raw = i16::from_le_bytes([payload[0], payload[1]]);
            format!("{:.2} °C", raw as f64 * 0.01)
        }
        0x2A6F if payload.len() >= 2 => {
            // Standard BLE Humidity: uint16 in 0.01 % (LE)
            let raw = u16::from_le_bytes([payload[0], payload[1]]);
            format!("{:.2} %RH", raw as f64 * 0.01)
        }
        0x2A37 if payload.len() >= 2 => format!("{} bpm", payload[1]),
        _ => payload
            .iter()
            .map(|b| format!("{:02X}", b))
            .collect::<Vec<_>>()
            .join(" "),
    };

    fields.push(DecodedBleField {
        name: "Decoded Value".into(),
        value: decoded_val.clone(),
    });

    DecodedBlePacket {
        summary: format!("BLE {} {} {} ({}dBm)", uuid16_hex, char_name, decoded_val, rssi_dbm),
        kind,
        mac_address,
        rssi_dbm,
        uuid16_hex,
        characteristic_name: char_name,
        fields,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_ble_env_temperature_notify() {
        // 25.34 C => 2534 (0x09E6 LE)
        let payload = 2534i16.to_le_bytes();
        let wire = build_ble_gatt_wire_frame(
            [0xAA, 0xBB, 0xCC, 0x11, 0x22, 0x33],
            -58,
            0x2A6E,
            &payload,
        );
        let decoded = decode_ble_wire_frame(&wire);
        assert_eq!(decoded.mac_address, "AA:BB:CC:11:22:33");
        assert_eq!(decoded.rssi_dbm, -58);
        assert!(decoded.summary.contains("25.34 °C"));
    }
}

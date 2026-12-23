/// Standard Modbus CRC-16 (polynomial 0xA001, initial value 0xFFFF).
/// Returns CRC in native u16; on the wire in Modbus RTU, low byte is transmitted first.
pub fn crc16_modbus(data: &[u8]) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for &byte in data {
        crc ^= byte as u16;
        for _ in 0..8 {
            if (crc & 0x0001) != 0 {
                crc = (crc >> 1) ^ 0xA001;
            } else {
                crc >>= 1;
            }
        }
    }
    crc
}

pub fn append_crc16(frame: &mut Vec<u8>) {
    let crc = crc16_modbus(frame);
    frame.push((crc & 0xFF) as u8);
    frame.push(((crc >> 8) & 0xFF) as u8);
}

pub fn verify_crc16(frame: &[u8]) -> bool {
    if frame.len() < 4 {
        return false;
    }
    let payload_len = frame.len() - 2;
    let expected = crc16_modbus(&frame[..payload_len]);
    let actual = u16::from_le_bytes([frame[payload_len], frame[payload_len + 1]]);
    expected == actual
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_modbus_rtu_vector() {
        // Slave 1, FC 03 (Read Holding Registers), Addr 0x0000, Qty 0x000A => CRC 0xCDC5 (wire: C5 CD)
        let mut frame = vec![0x01, 0x03, 0x00, 0x00, 0x00, 0x0A];
        assert_eq!(crc16_modbus(&frame), 0xCDC5);
        append_crc16(&mut frame);
        assert_eq!(frame[6], 0xC5);
        assert_eq!(frame[7], 0xCD);
        assert!(verify_crc16(&frame));

        frame[7] ^= 0x01;
        assert!(!verify_crc16(&frame));
    }
}

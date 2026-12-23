use serde::{Deserialize, Serialize};

use crate::crc::{append_crc16, crc16_modbus, verify_crc16};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedField {
    pub name: String,
    pub offset: usize,
    pub length: usize,
    pub hex: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedModbusFrame {
    pub protocol: String,
    pub valid: bool,
    pub crc_valid: Option<bool>,
    pub unit_id: Option<u8>,
    pub function_code: Option<u8>,
    pub function_name: String,
    pub is_exception: bool,
    pub exception_detail: Option<String>,
    pub registers: Vec<u16>,
    pub summary: String,
    pub fields: Vec<DecodedField>,
}

pub fn function_code_name(fc: u8) -> &'static str {
    match fc & 0x7F {
        0x01 => "Read Coils",
        0x02 => "Read Discrete Inputs",
        0x03 => "Read Holding Registers",
        0x04 => "Read Input Registers",
        0x05 => "Write Single Coil",
        0x06 => "Write Single Register",
        0x0F => "Write Multiple Coils",
        0x10 => "Write Multiple Registers",
        _ => "Unknown / Custom Function",
    }
}

pub fn exception_code_name(code: u8) -> &'static str {
    match code {
        0x01 => "Illegal Function",
        0x02 => "Illegal Data Address",
        0x03 => "Illegal Data Value",
        0x04 => "Server Device Failure",
        0x05 => "Acknowledge",
        0x06 => "Server Device Busy",
        _ => "Unknown Exception",
    }
}

fn to_hex(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|b| format!("{:02X}", b))
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn build_rtu_read_request(unit_id: u8, fc: u8, start_addr: u16, quantity: u16) -> Vec<u8> {
    let mut frame = Vec::with_capacity(8);
    frame.push(unit_id);
    frame.push(fc);
    frame.extend_from_slice(&start_addr.to_be_bytes());
    frame.extend_from_slice(&quantity.to_be_bytes());
    append_crc16(&mut frame);
    frame
}

pub fn build_rtu_read_response(unit_id: u8, fc: u8, registers: &[u16]) -> Vec<u8> {
    let byte_count = (registers.len() * 2) as u8;
    let mut frame = Vec::with_capacity(5 + registers.len() * 2);
    frame.push(unit_id);
    frame.push(fc);
    frame.push(byte_count);
    for &reg in registers {
        frame.extend_from_slice(&reg.to_be_bytes());
    }
    append_crc16(&mut frame);
    frame
}

pub fn build_rtu_write_single_register(unit_id: u8, addr: u16, value: u16) -> Vec<u8> {
    let mut frame = Vec::with_capacity(8);
    frame.push(unit_id);
    frame.push(0x06);
    frame.extend_from_slice(&addr.to_be_bytes());
    frame.extend_from_slice(&value.to_be_bytes());
    append_crc16(&mut frame);
    frame
}

pub fn build_rtu_write_multiple_registers(
    unit_id: u8,
    start_addr: u16,
    values: &[u16],
) -> Vec<u8> {
    let qty = values.len() as u16;
    let byte_count = (values.len() * 2) as u8;
    let mut frame = Vec::with_capacity(9 + values.len() * 2);
    frame.push(unit_id);
    frame.push(0x10);
    frame.extend_from_slice(&start_addr.to_be_bytes());
    frame.extend_from_slice(&qty.to_be_bytes());
    frame.push(byte_count);
    for &v in values {
        frame.extend_from_slice(&v.to_be_bytes());
    }
    append_crc16(&mut frame);
    frame
}

pub fn build_tcp_read_request(
    transaction_id: u16,
    unit_id: u8,
    fc: u8,
    start_addr: u16,
    quantity: u16,
) -> Vec<u8> {
    let mut frame = Vec::with_capacity(12);
    frame.extend_from_slice(&transaction_id.to_be_bytes());
    frame.extend_from_slice(&0u16.to_be_bytes()); // Protocol ID = 0
    frame.extend_from_slice(&6u16.to_be_bytes()); // Length = 6 bytes remaining
    frame.push(unit_id);
    frame.push(fc);
    frame.extend_from_slice(&start_addr.to_be_bytes());
    frame.extend_from_slice(&quantity.to_be_bytes());
    frame
}

pub fn build_tcp_write_single_register(
    transaction_id: u16,
    unit_id: u8,
    addr: u16,
    value: u16,
) -> Vec<u8> {
    let mut frame = Vec::with_capacity(12);
    frame.extend_from_slice(&transaction_id.to_be_bytes());
    frame.extend_from_slice(&0u16.to_be_bytes());
    frame.extend_from_slice(&6u16.to_be_bytes());
    frame.push(unit_id);
    frame.push(0x06);
    frame.extend_from_slice(&addr.to_be_bytes());
    frame.extend_from_slice(&value.to_be_bytes());
    frame
}

pub fn decode_rtu_frame(bytes: &[u8]) -> DecodedModbusFrame {
    if bytes.len() < 4 {
        return DecodedModbusFrame {
            protocol: "Modbus RTU".into(),
            valid: false,
            crc_valid: Some(false),
            unit_id: bytes.first().copied(),
            function_code: bytes.get(1).copied(),
            function_name: "Truncated Frame".into(),
            is_exception: false,
            exception_detail: None,
            registers: vec![],
            summary: format!("Invalid RTU frame ({} bytes, min 4)", bytes.len()),
            fields: vec![],
        };
    }

    let crc_ok = verify_crc16(bytes);
    let unit_id = bytes[0];
    let fc = bytes[1];
    let is_exception = (fc & 0x80) != 0;
    let base_fc = fc & 0x7F;
    let fn_name = function_code_name(base_fc).to_string();

    let mut fields = vec![
        DecodedField {
            name: "Slave / Unit ID".into(),
            offset: 0,
            length: 1,
            hex: to_hex(&bytes[0..1]),
            value: format!("{}", unit_id),
        },
        DecodedField {
            name: "Function Code".into(),
            offset: 1,
            length: 1,
            hex: to_hex(&bytes[1..2]),
            value: if is_exception {
                format!("0x{:02X} (Exception for {})", fc, fn_name)
            } else {
                format!("0x{:02X} ({})", fc, fn_name)
            },
        },
    ];

    let payload = &bytes[2..bytes.len() - 2];
    let mut registers = Vec::new();
    let mut exception_detail = None;

    let summary = if is_exception && !payload.is_empty() {
        let ex_code = payload[0];
        let ex_str = format!("0x{:02X} {}", ex_code, exception_code_name(ex_code));
        fields.push(DecodedField {
            name: "Exception Code".into(),
            offset: 2,
            length: 1,
            hex: to_hex(&bytes[2..3]),
            value: ex_str.clone(),
        });
        exception_detail = Some(ex_str.clone());
        format!("Slave {} EX {} ({})", unit_id, fn_name, ex_str)
    } else if (base_fc == 0x03 || base_fc == 0x04) && payload.len() == 4 {
        let addr = u16::from_be_bytes([payload[0], payload[1]]);
        let qty = u16::from_be_bytes([payload[2], payload[3]]);
        fields.push(DecodedField {
            name: "Start Address".into(),
            offset: 2,
            length: 2,
            hex: to_hex(&bytes[2..4]),
            value: format!("{} (0x{:04X})", addr, addr),
        });
        fields.push(DecodedField {
            name: "Quantity".into(),
            offset: 4,
            length: 2,
            hex: to_hex(&bytes[4..6]),
            value: format!("{} regs", qty),
        });
        format!("Slave {} REQ FC{:02X} Addr={} Qty={}", unit_id, base_fc, addr, qty)
    } else if (base_fc == 0x03 || base_fc == 0x04) && !payload.is_empty() {
        let byte_count = payload[0] as usize;
        fields.push(DecodedField {
            name: "Byte Count".into(),
            offset: 2,
            length: 1,
            hex: to_hex(&bytes[2..3]),
            value: format!("{} bytes", byte_count),
        });
        let data_slice = &payload[1..];
        for (idx, chunk) in data_slice.chunks_exact(2).enumerate() {
            let val = u16::from_be_bytes([chunk[0], chunk[1]]);
            registers.push(val);
            fields.push(DecodedField {
                name: format!("Register [{}]", idx),
                offset: 3 + idx * 2,
                length: 2,
                hex: to_hex(chunk),
                value: format!("{} (0x{:04X})", val, val),
            });
        }
        format!(
            "Slave {} RSP FC{:02X} {} regs{}",
            unit_id,
            base_fc,
            registers.len(),
            if crc_ok { "" } else { " [CRC ERR]" }
        )
    } else if base_fc == 0x06 && payload.len() == 4 {
        let addr = u16::from_be_bytes([payload[0], payload[1]]);
        let val = u16::from_be_bytes([payload[2], payload[3]]);
        fields.push(DecodedField {
            name: "Register Address".into(),
            offset: 2,
            length: 2,
            hex: to_hex(&bytes[2..4]),
            value: format!("{} (0x{:04X})", addr, addr),
        });
        fields.push(DecodedField {
            name: "Register Value".into(),
            offset: 4,
            length: 2,
            hex: to_hex(&bytes[4..6]),
            value: format!("{} (0x{:04X})", val, val),
        });
        format!("Slave {} FC06 Write Addr={} Val={}", unit_id, addr, val)
    } else {
        if !payload.is_empty() {
            fields.push(DecodedField {
                name: "Payload".into(),
                offset: 2,
                length: payload.len(),
                hex: to_hex(payload),
                value: format!("{} bytes", payload.len()),
            });
        }
        format!("Slave {} FC{:02X} ({} payload bytes)", unit_id, base_fc, payload.len())
    };

    let crc_offset = bytes.len() - 2;
    let wire_crc = u16::from_le_bytes([bytes[crc_offset], bytes[crc_offset + 1]]);
    let calc_crc = crc16_modbus(&bytes[..crc_offset]);
    fields.push(DecodedField {
        name: "CRC-16 (Modbus)".into(),
        offset: crc_offset,
        length: 2,
        hex: to_hex(&bytes[crc_offset..]),
        value: if crc_ok {
            format!("0x{:04X} (OK)", wire_crc)
        } else {
            format!("0x{:04X} (MISMATCH, expected 0x{:04X})", wire_crc, calc_crc)
        },
    });

    DecodedModbusFrame {
        protocol: "Modbus RTU".into(),
        valid: crc_ok,
        crc_valid: Some(crc_ok),
        unit_id: Some(unit_id),
        function_code: Some(fc),
        function_name: fn_name,
        is_exception,
        exception_detail,
        registers,
        summary,
        fields,
    }
}

pub fn decode_tcp_frame(bytes: &[u8]) -> DecodedModbusFrame {
    if bytes.len() < 8 {
        return DecodedModbusFrame {
            protocol: "Modbus TCP".into(),
            valid: false,
            crc_valid: None,
            unit_id: None,
            function_code: None,
            function_name: "Truncated MBAP".into(),
            is_exception: false,
            exception_detail: None,
            registers: vec![],
            summary: format!("Invalid Modbus TCP frame ({} bytes, min 8)", bytes.len()),
            fields: vec![],
        };
    }

    let tx_id = u16::from_be_bytes([bytes[0], bytes[1]]);
    let proto_id = u16::from_be_bytes([bytes[2], bytes[3]]);
    let length = u16::from_be_bytes([bytes[4], bytes[5]]);
    let unit_id = bytes[6];
    let fc = bytes[7];
    let base_fc = fc & 0x7F;
    let is_exception = (fc & 0x80) != 0;
    let fn_name = function_code_name(base_fc).to_string();

    let fields = vec![
        DecodedField {
            name: "Transaction ID".into(),
            offset: 0,
            length: 2,
            hex: to_hex(&bytes[0..2]),
            value: format!("{}", tx_id),
        },
        DecodedField {
            name: "Protocol ID".into(),
            offset: 2,
            length: 2,
            hex: to_hex(&bytes[2..4]),
            value: format!("{} ({})", proto_id, if proto_id == 0 { "Modbus" } else { "Unknown" }),
        },
        DecodedField {
            name: "MBAP Length".into(),
            offset: 4,
            length: 2,
            hex: to_hex(&bytes[4..6]),
            value: format!("{} bytes", length),
        },
        DecodedField {
            name: "Unit ID".into(),
            offset: 6,
            length: 1,
            hex: to_hex(&bytes[6..7]),
            value: format!("{}", unit_id),
        },
        DecodedField {
            name: "Function Code".into(),
            offset: 7,
            length: 1,
            hex: to_hex(&bytes[7..8]),
            value: format!("0x{:02X} ({})", fc, fn_name),
        },
    ];

    DecodedModbusFrame {
        protocol: "Modbus TCP".into(),
        valid: proto_id == 0,
        crc_valid: None,
        unit_id: Some(unit_id),
        function_code: Some(fc),
        function_name: fn_name,
        is_exception,
        exception_detail: None,
        registers: vec![],
        summary: format!("TCP Tx#{} Unit {} FC{:02X}", tx_id, unit_id, base_fc),
        fields,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rtu_read_response_round_trip() {
        let regs = [0x4228, 0x0000, 0x42CA, 0x999A];
        let frame = build_rtu_read_response(1, 0x03, &regs);
        let decoded = decode_rtu_frame(&frame);
        assert!(decoded.valid);
        assert_eq!(decoded.crc_valid, Some(true));
        assert_eq!(decoded.unit_id, Some(1));
        assert_eq!(decoded.registers, regs);
    }

    #[test]
    fn rtu_exception_frame_decodes_cleanly() {
        let mut frame = vec![0x01, 0x83, 0x02];
        append_crc16(&mut frame);
        let decoded = decode_rtu_frame(&frame);
        assert!(decoded.valid);
        assert!(decoded.is_exception);
        assert!(decoded
            .exception_detail
            .as_deref()
            .unwrap()
            .contains("Illegal Data Address"));
    }

    #[test]
    fn rtu_write_multiple_registers_valid_crc() {
        let frame = build_rtu_write_multiple_registers(1, 0x0002, &[100, 200]);
        assert!(verify_crc16(&frame));
        assert_eq!(frame[1], 0x10);
        assert_eq!(frame[6], 4);
    }
}

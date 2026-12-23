use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CanFrame {
    pub arb_id: u32,
    pub is_extended: bool,
    pub is_fd: bool,
    pub dlc: u8,
    pub data: Vec<u8>,
}

/// Wire representation used inside WireLens capture buffers:
/// [4 bytes big-endian arb_id (bit 31 = extended, bit 30 = FD)][1 byte dlc][payload...]
pub fn build_can_wire_frame(arb_id: u32, is_extended: bool, is_fd: bool, data: &[u8]) -> Vec<u8> {
    let mut id_word = arb_id & 0x1FFF_FFFF;
    if is_extended {
        id_word |= 0x8000_0000;
    }
    if is_fd {
        id_word |= 0x4000_0000;
    }
    let mut out = Vec::with_capacity(5 + data.len());
    out.extend_from_slice(&id_word.to_be_bytes());
    out.push(data.len().min(64) as u8);
    out.extend_from_slice(&data[..data.len().min(64)]);
    out
}

pub fn parse_can_wire_frame(bytes: &[u8]) -> Option<CanFrame> {
    if bytes.len() < 5 {
        return None;
    }
    let id_word = u32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
    let is_extended = (id_word & 0x8000_0000) != 0;
    let is_fd = (id_word & 0x4000_0000) != 0;
    let arb_id = id_word & 0x1FFF_FFFF;
    let dlc = bytes[4];
    let payload_len = (dlc as usize).min(bytes.len() - 5);
    Some(CanFrame {
        arb_id,
        is_extended,
        is_fd,
        dlc,
        data: bytes[5..5 + payload_len].to_vec(),
    })
}

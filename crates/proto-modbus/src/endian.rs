use serde::{Deserialize, Serialize};

/// Industrial 32-bit register word/byte orderings commonly found across PLC/sensor vendors.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ByteOrder {
    /// Big-Endian (standard Modbus network order): [A, B, C, D]
    ABCD,
    /// Little-Endian: [D, C, B, A]
    DCBA,
    /// Mid-Big-Endian (byte-swapped within each 16-bit word): [B, A, D, C]
    BADC,
    /// Mid-Little-Endian (word-swapped): [C, D, A, B]
    CDAB,
}

fn reorder_to_be_bytes(hi_reg: u16, lo_reg: u16, order: ByteOrder) -> [u8; 4] {
    let [a, b] = hi_reg.to_be_bytes();
    let [c, d] = lo_reg.to_be_bytes();
    match order {
        ByteOrder::ABCD => [a, b, c, d],
        ByteOrder::DCBA => [d, c, b, a],
        ByteOrder::BADC => [b, a, d, c],
        ByteOrder::CDAB => [c, d, a, b],
    }
}

pub fn decode_f32(hi_reg: u16, lo_reg: u16, order: ByteOrder) -> f32 {
    f32::from_be_bytes(reorder_to_be_bytes(hi_reg, lo_reg, order))
}

pub fn decode_i32(hi_reg: u16, lo_reg: u16, order: ByteOrder) -> i32 {
    i32::from_be_bytes(reorder_to_be_bytes(hi_reg, lo_reg, order))
}

pub fn decode_u32(hi_reg: u16, lo_reg: u16, order: ByteOrder) -> u32 {
    u32::from_be_bytes(reorder_to_be_bytes(hi_reg, lo_reg, order))
}

pub fn encode_f32(value: f32, order: ByteOrder) -> (u16, u16) {
    let [a, b, c, d] = value.to_be_bytes();
    match order {
        ByteOrder::ABCD => (u16::from_be_bytes([a, b]), u16::from_be_bytes([c, d])),
        ByteOrder::DCBA => (u16::from_be_bytes([d, c]), u16::from_be_bytes([b, a])),
        ByteOrder::BADC => (u16::from_be_bytes([b, a]), u16::from_be_bytes([d, c])),
        ByteOrder::CDAB => (u16::from_be_bytes([c, d]), u16::from_be_bytes([a, b])),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_all_byte_orders() {
        let val = 42.75_f32;
        for order in [
            ByteOrder::ABCD,
            ByteOrder::DCBA,
            ByteOrder::BADC,
            ByteOrder::CDAB,
        ] {
            let (r0, r1) = encode_f32(val, order);
            let decoded = decode_f32(r0, r1, order);
            assert!((decoded - val).abs() < 1e-6, "failed for {:?}", order);
        }
    }
}

pub mod codec;
pub mod crc;
pub mod endian;

pub use codec::{
    build_rtu_read_request, build_rtu_read_response, build_rtu_write_multiple_registers,
    build_rtu_write_single_register, build_tcp_read_request, build_tcp_write_single_register,
    decode_rtu_frame, decode_tcp_frame, DecodedField, DecodedModbusFrame,
};
pub use crc::{append_crc16, crc16_modbus, verify_crc16};
pub use endian::{decode_f32, decode_i32, decode_u32, encode_f32, ByteOrder};

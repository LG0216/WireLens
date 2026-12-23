use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Tx,
    Rx,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProtocolKind {
    ModbusRtu,
    ModbusTcp,
    CanBus,
    Mqtt,
    BleGatt,
    Raw,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RawFrame {
    pub id: u64,
    /// Microseconds since UNIX epoch
    pub timestamp_us: u64,
    pub direction: Direction,
    pub protocol: ProtocolKind,
    pub bytes: Vec<u8>,
    pub summary: Option<String>,
    pub crc_valid: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WaveformSample {
    pub timestamp_ms: f64,
    pub channels: Vec<f64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct StreamStats {
    pub total_frames: u64,
    pub rx_frames: u64,
    pub tx_frames: u64,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub frames_per_sec: f64,
    pub dropped_frames: u64,
    pub crc_errors: u64,
}

use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum TransportError {
    #[error("Failed to open serial port '{port}': {reason}")]
    SerialOpen { port: String, reason: String },
    #[error("TCP connection to {host}:{port} failed: {reason}")]
    TcpConnect {
        host: String,
        port: u16,
        reason: String,
    },
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SerialPortInfo {
    pub name: String,
    pub port_type: String,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SerialConfig {
    pub port_name: String,
    pub baud_rate: u32,
    pub data_bits: u8,
    pub stop_bits: u8,
    pub parity: String, // "none" | "even" | "odd"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TcpConfig {
    pub host: String,
    pub port: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum TransportConfig {
    Mock { rate_hz: u32 },
    Serial(SerialConfig),
    Tcp(TcpConfig),
}

/// Enumerate physical / virtual serial ports on the host OS.
pub fn list_available_ports() -> Vec<SerialPortInfo> {
    match serialport::available_ports() {
        Ok(ports) => ports
            .into_iter()
            .map(|p| {
                let (port_type, description) = match p.port_type {
                    serialport::SerialPortType::UsbPort(usb) => (
                        "USB".to_string(),
                        usb.product
                            .or(usb.manufacturer)
                            .or_else(|| Some(format!("VID:{:04X} PID:{:04X}", usb.vid, usb.pid))),
                    ),
                    serialport::SerialPortType::BluetoothPort => ("Bluetooth".to_string(), None),
                    serialport::SerialPortType::PciPort => ("PCI".to_string(), None),
                    serialport::SerialPortType::Unknown => ("Unknown".to_string(), None),
                };
                SerialPortInfo {
                    name: p.port_name,
                    port_type,
                    description,
                }
            })
            .collect(),
        Err(_) => Vec::new(),
    }
}

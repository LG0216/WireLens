use std::f64::consts::PI;
use std::time::{SystemTime, UNIX_EPOCH};

/// Synthetic industrial sensor state used by the zero-hardware Mock Generator.
#[derive(Debug, Clone)]
pub struct MockSignalState {
    pub tick: u64,
    pub slave_id: u8,
}

impl Default for MockSignalState {
    fn default() -> Self {
        Self {
            tick: 0,
            slave_id: 1,
        }
    }
}

#[derive(Debug, Clone)]
pub struct MockTelemetryPoint {
    pub timestamp_us: u64,
    pub timestamp_ms: f64,
    /// 4 simulated sensor channels: Temperature(C), Pressure(kPa), Motor RPM, Bus Voltage(V)
    pub channels: [f64; 4],
    /// Encoded holding registers (8 x u16 = 4 x f32 in ABCD Big-Endian order)
    pub registers: [u16; 8],
    /// Whether to intentionally inject a corrupted CRC for testing error detection
    pub inject_crc_error: bool,
}

impl MockSignalState {
    pub fn next_point(&mut self) -> MockTelemetryPoint {
        self.tick = self.tick.wrapping_add(1);
        let t = self.tick as f64 * 0.04;

        // Realistic multi-channel industrial signals
        let temp = 42.0 + 12.5 * (t * 0.7).sin() + 1.8 * (t * 3.1).cos();
        let pressure = 101.3 + 24.0 * (t * 0.45 + PI / 4.0).sin() + 3.0 * (t * 1.9).sin();
        let rpm = 1480.0 + 320.0 * (t * 0.3).sin() + 45.0 * (t * 5.0).cos();
        let voltage = 24.0 + 0.65 * (t * 1.1).cos() + 0.15 * (t * 7.3).sin();

        let channels = [temp, pressure, rpm, voltage];
        let mut registers = [0u16; 8];
        for (i, val) in channels.iter().enumerate() {
            let bits = (*val as f32).to_bits();
            registers[i * 2] = ((bits >> 16) & 0xFFFF) as u16;
            registers[i * 2 + 1] = (bits & 0xFFFF) as u16;
        }

        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default();
        let timestamp_us = now.as_micros() as u64;
        let timestamp_ms = now.as_secs_f64() * 1000.0;

        // Inject ~0.4% CRC errors so users can immediately see error highlighting
        let inject_crc_error = self.tick % 250 == 0;

        MockTelemetryPoint {
            timestamp_us,
            timestamp_ms,
            channels,
            registers,
            inject_crc_error,
        }
    }
}

export type Direction = "tx" | "rx";
export type ProtocolKind = "modbus_rtu" | "modbus_tcp" | "raw";
export type ByteOrder = "ABCD" | "DCBA" | "BADC" | "CDAB";
export type RegisterDataType = "float32" | "uint16" | "int16" | "int32";

export interface RawFrame {
  id: number;
  timestamp_us: number;
  direction: Direction;
  protocol: ProtocolKind;
  bytes: number[];
  summary?: string | null;
  crc_valid?: boolean | null;
}

export interface WaveformSample {
  timestamp_ms: number;
  channels: number[];
}

export interface StreamStats {
  total_frames: number;
  rx_frames: number;
  tx_frames: number;
  rx_bytes: number;
  tx_bytes: number;
  frames_per_sec: number;
  dropped_frames: number;
  crc_errors: number;
}

export interface BatchPayload {
  frames: RawFrame[];
  waveform: WaveformSample[];
  registers: number[];
  stats: StreamStats;
}

export interface DecodedField {
  name: string;
  offset: number;
  length: number;
  hex: string;
  value: string;
}

export interface DecodedModbusFrame {
  protocol: string;
  valid: boolean;
  crc_valid: boolean | null;
  unit_id: number | null;
  function_code: number | null;
  function_name: string;
  is_exception: boolean;
  exception_detail: string | null;
  registers: number[];
  summary: string;
  fields: DecodedField[];
}

export interface SerialPortInfo {
  name: string;
  port_type: string;
  description?: string | null;
}

export type TransportKind = "mock" | "serial" | "tcp";

export interface WorkspaceConfig {
  version: string;
  transportKind: TransportKind;
  protocol: ProtocolKind;
  mockRateHz: number;
  serialPort: string;
  baudRate: number;
  tcpHost: string;
  tcpPort: number;
  byteOrder: ByteOrder;
  registerDataType: RegisterDataType;
}

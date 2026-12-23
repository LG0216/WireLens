export type Direction = "tx" | "rx";
export type ProtocolKind =
  | "modbus_rtu"
  | "modbus_tcp"
  | "can_bus"
  | "mqtt"
  | "ble_gatt"
  | "raw";
export type UiLang = "zh" | "en";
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

export type MatchMode = "hex_prefix" | "hex_contains" | "any_rx";

export interface AutoReplyRule {
  id: string;
  name: string;
  enabled: boolean;
  match_mode: MatchMode;
  match_hex: string;
  reply_hex: string;
  append_crc16: boolean;
  hit_count: number;
}

export type CustomFieldType =
  | "u8"
  | "i8"
  | "u16_be"
  | "u16_le"
  | "i16_be"
  | "i16_le"
  | "u32_be"
  | "u32_le"
  | "f32_be"
  | "f32_le"
  | "hex"
  | "ascii";

export interface CustomFieldDef {
  name: string;
  offset: number;
  length: number;
  field_type: CustomFieldType;
  scale: number;
  unit: string;
}

export interface CustomFrameSchema {
  name: string;
  fields: CustomFieldDef[];
}

export interface DecodedCustomField {
  name: string;
  offset: number;
  length: number;
  raw_hex: string;
  formatted_value: string;
  numeric_value: number | null;
  out_of_bounds: boolean;
}

export interface DecodedCanSignal {
  name: string;
  raw_value: number;
  physical_value: number;
  unit: string;
}

export interface DecodedCanFrame {
  arb_id: number;
  arb_id_hex: string;
  message_name: string | null;
  dlc: number;
  summary: string;
  signals: DecodedCanSignal[];
}

export interface DecodedMqttPacket {
  packet_type: string;
  qos: number;
  retain: boolean;
  topic: string | null;
  payload_text: string | null;
  summary: string;
}

export interface DecodedBleField {
  name: string;
  value: string;
}

export interface DecodedBlePacket {
  kind: string;
  mac_address: string;
  rssi_dbm: number;
  uuid16_hex: string;
  characteristic_name: string;
  summary: string;
  fields: DecodedBleField[];
}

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
  automationRules?: AutoReplyRule[];
  customSchema?: CustomFrameSchema;
}

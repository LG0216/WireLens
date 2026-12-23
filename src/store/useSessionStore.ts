import { create } from "zustand";
import type {
  BatchPayload,
  ByteOrder,
  ProtocolKind,
  RawFrame,
  RegisterDataType,
  SerialPortInfo,
  StreamStats,
  TransportKind,
  WaveformSample,
  WorkspaceConfig,
} from "../types/protocol";

const MAX_UI_FRAMES = 50_000;
const MAX_WAVEFORM_POINTS = 360;

export const isTauriRuntime = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

interface SessionState {
  connected: boolean;
  transportKind: TransportKind;
  protocol: ProtocolKind;
  mockRateHz: number;
  serialPort: string;
  baudRate: number;
  tcpHost: string;
  tcpPort: number;
  availablePorts: SerialPortInfo[];

  frames: RawFrame[];
  selectedFrameId: number | null;
  registers: number[];
  waveform: WaveformSample[];
  waveformPaused: boolean;
  stats: StreamStats;

  byteOrder: ByteOrder;
  registerDataType: RegisterDataType;
  errorMessage: string | null;

  setTransportKind: (kind: TransportKind) => void;
  setProtocol: (protocol: ProtocolKind) => void;
  setMockRateHz: (rate: number) => void;
  setSerialPort: (port: string) => void;
  setBaudRate: (baud: number) => void;
  setTcpHost: (host: string) => void;
  setTcpPort: (port: number) => void;
  setAvailablePorts: (ports: SerialPortInfo[]) => void;
  setConnected: (connected: boolean) => void;
  setSelectedFrameId: (id: number | null) => void;
  setByteOrder: (order: ByteOrder) => void;
  setRegisterDataType: (dt: RegisterDataType) => void;
  toggleWaveformPaused: () => void;
  setErrorMessage: (msg: string | null) => void;

  ingestBatch: (batch: BatchPayload) => void;
  appendTxFrame: (frame: RawFrame) => void;
  clearLogs: () => void;
  exportConfig: () => WorkspaceConfig;
  importConfig: (cfg: Partial<WorkspaceConfig>) => void;
}

const initialStats: StreamStats = {
  total_frames: 0,
  rx_frames: 0,
  tx_frames: 0,
  rx_bytes: 0,
  tx_bytes: 0,
  frames_per_sec: 0,
  dropped_frames: 0,
  crc_errors: 0,
};

export const useSessionStore = create<SessionState>((set, get) => ({
  connected: false,
  transportKind: "mock",
  protocol: "modbus_rtu",
  mockRateHz: 120,
  serialPort: "",
  baudRate: 115200,
  tcpHost: "127.0.0.1",
  tcpPort: 502,
  availablePorts: [],

  frames: [],
  selectedFrameId: null,
  registers: [0x4228, 0x0000, 0x42ca, 0x999a, 0x44b9, 0x0000, 0x41c0, 0x0000],
  waveform: [],
  waveformPaused: false,
  stats: { ...initialStats },

  byteOrder: "ABCD",
  registerDataType: "float32",
  errorMessage: null,

  setTransportKind: (transportKind) => set({ transportKind }),
  setProtocol: (protocol) => set({ protocol }),
  setMockRateHz: (mockRateHz) => set({ mockRateHz }),
  setSerialPort: (serialPort) => set({ serialPort }),
  setBaudRate: (baudRate) => set({ baudRate }),
  setTcpHost: (tcpHost) => set({ tcpHost }),
  setTcpPort: (tcpPort) => set({ tcpPort }),
  setAvailablePorts: (availablePorts) =>
    set((s) => ({
      availablePorts,
      serialPort: s.serialPort || availablePorts[0]?.name || "",
    })),
  setConnected: (connected) => set({ connected }),
  setSelectedFrameId: (selectedFrameId) => set({ selectedFrameId }),
  setByteOrder: (byteOrder) => set({ byteOrder }),
  setRegisterDataType: (registerDataType) => set({ registerDataType }),
  toggleWaveformPaused: () => set((s) => ({ waveformPaused: !s.waveformPaused })),
  setErrorMessage: (errorMessage) => set({ errorMessage }),

  ingestBatch: (batch) =>
    set((state) => {
      let nextFrames = state.frames;
      if (batch.frames.length > 0) {
        const combined = state.frames.concat(batch.frames);
        nextFrames =
          combined.length > MAX_UI_FRAMES
            ? combined.slice(combined.length - MAX_UI_FRAMES)
            : combined;
      }

      let nextWaveform = state.waveform;
      if (!state.waveformPaused && batch.waveform.length > 0) {
        const combinedWave = state.waveform.concat(batch.waveform);
        nextWaveform =
          combinedWave.length > MAX_WAVEFORM_POINTS
            ? combinedWave.slice(combinedWave.length - MAX_WAVEFORM_POINTS)
            : combinedWave;
      }

      return {
        frames: nextFrames,
        waveform: nextWaveform,
        registers: batch.registers.length > 0 ? batch.registers : state.registers,
        stats: batch.stats,
      };
    }),

  appendTxFrame: (frame) =>
    set((state) => {
      const combined = state.frames.concat(frame);
      return {
        frames:
          combined.length > MAX_UI_FRAMES
            ? combined.slice(combined.length - MAX_UI_FRAMES)
            : combined,
      };
    }),

  clearLogs: () =>
    set({
      frames: [],
      waveform: [],
      selectedFrameId: null,
      stats: { ...initialStats },
    }),

  exportConfig: () => {
    const s = get();
    return {
      version: "0.1.0",
      transportKind: s.transportKind,
      protocol: s.protocol,
      mockRateHz: s.mockRateHz,
      serialPort: s.serialPort,
      baudRate: s.baudRate,
      tcpHost: s.tcpHost,
      tcpPort: s.tcpPort,
      byteOrder: s.byteOrder,
      registerDataType: s.registerDataType,
    };
  },

  importConfig: (cfg) =>
    set((s) => ({
      transportKind: cfg.transportKind ?? s.transportKind,
      protocol: cfg.protocol ?? s.protocol,
      mockRateHz: cfg.mockRateHz ?? s.mockRateHz,
      serialPort: cfg.serialPort ?? s.serialPort,
      baudRate: cfg.baudRate ?? s.baudRate,
      tcpHost: cfg.tcpHost ?? s.tcpHost,
      tcpPort: cfg.tcpPort ?? s.tcpPort,
      byteOrder: cfg.byteOrder ?? s.byteOrder,
      registerDataType: cfg.registerDataType ?? s.registerDataType,
    })),
}));

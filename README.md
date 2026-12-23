# WireLens

> A modern, cross-platform, high-performance open-source protocol debugging workbench for embedded, IoT, and industrial engineers.

Built with **Rust + Tauri v2 + React + TypeScript**.

## Highlights (v0.1 MVP)

- **Zero-Hardware Mock Mode**: Built-in high-frequency industrial telemetry generator (up to 5,000+ frames/sec) with multi-channel sensor waveforms and periodic CRC error injection — test immediately without a physical board.
- **High-Throughput Batched Pipeline**: Rust async ingestion + fixed-capacity Ring Buffer + 30Hz batched IPC delivery so the UI stays silky smooth even under heavy traffic.
- **Modbus RTU / TCP + Raw Serial/TCP**:
  - Byte-level semantic frame decoder (Slave ID, Function Code, Register offsets, Exception details, CRC-16 verification).
  - Real-time Holding Register table with one-click 32-bit byte-order switching (`ABCD`, `DCBA`, `BADC`, `CDAB`) for `Float32`, `Int32`, `UInt16`, and `Int16`.
- **60fps Real-Time Oscilloscope**: High-DPI HTML5 Canvas multi-channel waveform viewer with channel toggles and freeze/resume.
- **Virtualized Frame Monitor**: Smoothly handles 50,000+ captured frames with instant Hex/ASCII toggle, CRC-error filter, search, and CSV export.
- **Git-Friendly Workspace Config**: Export and import session settings as clean JSON files.

## Quick Start

### Prerequisites
- **Rust** (1.75+)
- **Node.js** (20+)

### Run Frontend Preview (Browser Mock Mode)
```bash
npm install
npm run dev
```

### Run Native Desktop App (Rust + Tauri v2)
```bash
npm install
npm run tauri dev
```

### Run Rust Core Unit Tests
```bash
cargo test -p proto-core -p proto-modbus
```

## Architecture
- `crates/proto-core`: Transport abstractions (Serial, TCP, Mock), `RingBuffer`, frame models, and synthetic telemetry generator.
- `crates/proto-modbus`: Modbus CRC-16, RTU/TCP frame builder & semantic decoder, and 4-mode industrial byte-order (`ABCD`/`DCBA`/`BADC`/`CDAB`) codecs.
- `src-tauri`: Tauri v2 desktop runtime and 30Hz batched streaming bridge.
- `src`: React + TypeScript + Tailwind dark-mode engineering workbench.

## License
MIT

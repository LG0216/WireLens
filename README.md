<div align="center">

# WireLens

**A modern, cross-platform, high-performance open-source protocol debugging workbench for embedded, IoT, and industrial engineers.**

Built with **Rust + Tauri v2 + React + TypeScript**.

[English](./README.md) | [简体中文](./README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/LG0216/WireLens?label=Download%20Windows%20Installer&color=10b981)](https://github.com/LG0216/WireLens/releases/latest)

<br/>

![WireLens Main Workbench — 60fps Oscilloscope, Virtualized Frame Stream & Modbus Registers](./docs/screenshots/workbench.png)

</div>

---

## Screenshots

| Byte-Level Semantic Frame Decoder (CRC-16) | Automation Rules, Stress Burst & Custom Binary Decoder |
| :---: | :---: |
| ![Frame Semantic Decoder](./docs/screenshots/decoder.png) | ![Automation & Custom Binary Decoder](./docs/screenshots/automation.png) |

---

## Download (Ready-to-Use Windows Installer)

No build tools required — download the latest Windows installer directly from GitHub Releases:

* **Windows 10 / 11 (x64)**: Go to [**GitHub Releases (Latest)**](https://github.com/LG0216/WireLens/releases/latest) and download:
  * `WireLens_0.4.0_x64-setup.exe` *(NSIS installer, recommended)*
  * `WireLens_0.4.0_x64_en-US.msi` *(MSI installer)*

> **Zero-Hardware Experience**: Launch WireLens and click **Connect** in **Mock Simulator** mode to experience 60fps multi-channel waveforms, Modbus RTU semantic decoding, and interactive Master/Slave polling immediately without a physical board.

---

## Why WireLens?

| Feature | Traditional Tools (Modbus Poll / XCOM / SSCOM) | WireLens |
| :--- | :--- | :--- |
| **License & Cost** | Closed-source / paid licenses | **100% Free & Open Source (MIT)** |
| **Platform** | Windows-only, legacy UI | **Cross-platform (Windows / macOS / Linux)**, modern dark IDE UI |
| **High-Frequency Traffic** | Freezes or leaks memory under heavy load | **Rust async ingestion + Ring Buffer + 30Hz batched IPC** |
| **Modbus Decoding** | Raw hex inspection & manual CRC calculation | **Byte-level semantic decoder + auto CRC-16 + 4 byte orders (`ABCD/DCBA/BADC/CDAB`)** |
| **Automation & Polling** | Manual clicking | **Visual Master Request Builder + Auto-Poll Scheduler + `Ctrl+K` Command Palette** |
| **Team Collaboration** | Hard to share settings | **Git-friendly JSON Workspace Export / Import** |

---

## Key Features (v0.4.0)

- **Multi-Protocol Support (`Modbus RTU/TCP` · `CAN / CAN-FD (DBC)` · `MQTT v3.1.1` · `BLE GATT` · `Raw Serial/TCP`)**:
  - **BLE GATT Packet Decoder (`proto-ble`)**: Decodes MAC address, RSSI (dBm), and standard GATT Notify characteristics (`0x2A6E` Temperature, `0x2A6F` Humidity, `0x2A19` Battery, `0x2A37` Heart Rate) with zero-hardware BLE sensor simulation.
  - **Interactive Oscilloscope (Zoom, Pan, Crosshair & Export)**: Mouse wheel zoom (`1x–8x`), drag pan, hover crosshair with live multi-channel value tooltip, plus one-click **PNG** and **CSV** waveform export.
  - **CAN / CAN-FD & DBC Signal Decoder (`proto-can`)**: Built-in `.dbc` parser (`BO_`/`SG_`, Intel & Motorola byte orders, scale/offset) with live automotive BMS & Motor telemetry simulation and editable DBC definitions.
  - **MQTT v3.1.1 Packet Inspector (`proto-mqtt`)**: Pure-Rust wire packet decoder for `CONNECT`, `PUBLISH`, `SUBSCRIBE`, `PING`, showing Topic, QoS, Retain, and JSON/UTF-8 payload.
  - **Bilingual UI (`中文` / `EN`)**: One-click language switcher directly in the top bar.
- **Automation Rules & Stress Burst Engine (`proto-script`)**:
  - **Auto-Reply Trigger Rules**: Match incoming frames by Hex prefix, substring, or any Rx frame and automatically send reply payloads (with optional auto CRC-16).
  - **Stress Burst Tester**: Blast up to 2,000 frames at configurable intervals (`0ms`–`1000ms`) to stress-test devices or Mock Slaves.
  - **Custom Binary Frame Decoder**: Define JSON field schemas (`offset`, `u8/i8/u16/i16/u32/f32`, big/little endian, `scale`, `unit`, `hex`, `ascii`) to decode any proprietary serial/TCP protocol in real time.
- **Modbus RTU / TCP + Raw Serial / TCP**:
  - Visual **Modbus Master Request Builder** (`FC03`, `FC04`, `FC06`, `FC10`) with live auto-calculated CRC-16.
  - **Auto-Poll Scheduler** (`100ms` – `5000ms`) for continuous register polling.
  - **Registers & Endianness Inspector**: Real-time decoding for `Float32`, `Int32`, `UInt16`, `Int16` across all 4 industrial byte orders (`ABCD`, `DCBA`, `BADC`, `CDAB`).
  - **Byte-Level Frame Decoder**: Click any captured frame to inspect Slave ID, Function Code, Register offsets, Exception codes, and CRC-16 verification.
- **60fps Real-Time Oscilloscope**: High-DPI HTML5 Canvas multi-channel waveform viewer with channel toggles and freeze/resume.
- **Virtualized Frame Monitor**: Smoothly handles 50,000+ frames with Hex/ASCII toggle, CRC-error filter, live search, and CSV export.
- **Built-in Mock Slave & Telemetry Generator**: Simulate up to 5,000 frames/sec + interactive Slave responses to Master Read/Write requests.
- **Command Palette (`Ctrl+K`)**: Fast keyboard control for connecting, freezing waveforms, switching byte orders, and exporting workspaces.

---

## Build From Source

### Prerequisites
- **Rust** (1.75+)
- **Node.js** (20+)

```bash
# Install frontend dependencies
npm install

# Run Rust core unit tests
cargo test -p proto-core -p proto-modbus

# Run browser preview (zero-hardware Mock mode)
npm run dev

# Run native Tauri desktop app
npm run tauri dev

# Build Windows installers (.exe / .msi)
npm run tauri build
```

---

## Architecture

```text
WireLens/
├── crates/
│   ├── proto-core/     # Transport abstractions (Serial, TCP, Mock), RingBuffer, telemetry engine
│   ├── proto-modbus/   # CRC-16, RTU/TCP codecs, semantic decoder, 4-mode byte-order codecs
│   ├── proto-script/   # Auto-reply rule engine & custom binary frame schema decoder
│   ├── proto-can/      # CAN / CAN-FD frame codec & standard DBC signal decoder
│   ├── proto-mqtt/     # Pure-Rust MQTT v3.1.1 wire packet codec & inspector
│   └── proto-ble/      # BLE GATT advertisement & notification characteristic decoder
├── src-tauri/          # Tauri v2 desktop runtime & 30Hz batched IPC streaming bridge
├── src/                # React + TypeScript + Tailwind dark-mode engineering workbench
└── docs/               # CI workflow template and documentation
```

## Roadmap

- [x] **Phase 1**: Rust core engine, Ring Buffer, high-frequency Mock generator, 60fps Canvas oscilloscope, virtualized log monitor
- [x] **Phase 2**: Modbus Master visual Read/Write builder, Auto-Poll scheduler, Mock Slave responder, `Ctrl+K` command palette, Windows installers
- [x] **Phase 3**: Auto-reply trigger rule engine, stress burst sender, and custom binary frame schema decoder (`v0.2.0`)
- [x] **Phase 4**: **CAN / CAN-FD (DBC)** signal decoder, **MQTT v3.1.1** wire packet inspector, and bilingual **EN / 中文** UI (`v0.3.0`)

## Sister Project

* **[FieldLens](https://github.com/LG0216/FieldLens)** — Modern, ultra-lightweight open-source **OPC-UA, BACnet/IP & Siemens S7** debugging client (UaExpert / Yabe alternative).

## License

[MIT](./LICENSE)
[Linux.do](https://linux.do/) — 友善、开放的技术社区 / A friendly, open tech community.

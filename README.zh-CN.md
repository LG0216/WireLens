<div align="center">

# WireLens

**面向嵌入式、物联网与工业控制工程师的现代跨平台开源协议调试工作台。**

基于 **Rust + Tauri v2 + React + TypeScript** 构建。

[English](./README.md) | [简体中文](./README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/LG0216/WireLens?label=下载%20Windows%20安装包&color=10b981)](https://github.com/LG0216/WireLens/releases/latest)

<br/>

![WireLens 主工作台 — 60fps 实时示波器、虚拟滚动报文流与 Modbus 寄存器字节序面板](./docs/screenshots/workbench.png)

</div>

---

## 界面预览

| 逐字节语义解码器（CRC-16 校验） | 自动化触发规则、突发压测与自定义二进制解码器 |
| :---: | :---: |
| ![逐字节语义解码器](./docs/screenshots/decoder.png) | ![自动化与自定义二进制解码器](./docs/screenshots/automation.png) |

---

## 直接下载（Windows 安装包）

无需配置开发环境，直接前往 GitHub Releases 下载最新安装包即可使用：

* **Windows 10 / 11 (64 位)**：打开 [**GitHub Releases 最新版本**](https://github.com/LG0216/WireLens/releases/latest)，下载以下任意一种安装包：
  * `WireLens_0.4.0_x64-setup.exe` *（NSIS 安装包，推荐）*
  * `WireLens_0.4.0_x64_en-US.msi` *（MSI 安装包）*

> **零硬件 10 秒体验**：安装打开后，保持默认的 **Mock Simulator** 模式，直接点击 **Connect**，无需外接开发板即可体验 60fps 多通道实时波形、Modbus RTU 逐字节语义解析与主从站交互轮询。

---

## 为什么做 WireLens？

| 对比维度 | 传统工具（Modbus Poll / XCOM / SSCOM 等） | WireLens |
| :--- | :--- | :--- |
| **授权与费用** | 闭源收费或功能受限 | **完全免费开源（MIT 协议）** |
| **平台与体验** | 仅限 Windows，界面停留在十年前 | **原生跨平台（Windows / macOS / Linux）**，现代暗色 IDE 质感 |
| **高频通信性能** | 高波特率/刷屏容易卡死、内存泄漏 | **Rust 异步采集 + 环形缓冲区 + 30Hz 批处理推送**，不掉帧 |
| **Modbus 解析** | 靠肉眼数 Hex、手动算 CRC | **逐字节语义拆解 + 自动 CRC-16 校验 + 四种字节序（`ABCD/DCBA/BADC/CDAB`）一键切换** |
| **自动化轮询** | 重复手动点击发送 | **可视化主站读写构造器 + 定时轮询器 + `Ctrl+K` 快捷命令面板** |
| **团队协作** | 换台电脑重新配置参数 | **纯 JSON 工作区配置一键导入导出**，可直接进 Git 共享 |

---

## 核心功能（v0.4.0）

- **多协议工程工作台（`Modbus RTU/TCP` · `CAN / CAN-FD (DBC)` · `MQTT v3.1.1` · `BLE GATT` · `Raw 串口/TCP`）**：
  - **BLE GATT 协议解析（`proto-ble`）**：支持解析 MAC 地址、RSSI（dBm）及标准 GATT 通知特征值（温湿度 `0x2A6E`/`0x2A6F`、电量 `0x2A19`、心率 `0x2A37`），内置零硬件 BLE 传感器模拟流。
  - **交互式示波器（缩放、平移、十字光标与导出）**：支持滚轮/按钮 `1x~8x` 缩放、拖拽平移、悬停十字准星精确读数，以及一键导出高清 **PNG 图片**与 **CSV 时序数据**。
  - **CAN / CAN-FD 与标准 DBC 信号解析（`proto-can`）**：内置标准 `.dbc` 解析器（支持 `BO_`/`SG_`、Intel/Motorola 字节序、比例系数与偏移量），支持在线编辑 `.dbc` 模板，内置电动车 BMS / 电机模拟数据流。
  - **MQTT v3.1.1 抓包与载荷检视（`proto-mqtt`）**：纯 Rust 轻量 MQTT 报文编解码，实时展示 Packet Type、QoS、Retain、Topic 与 JSON/UTF-8 载荷。
  - **中 / 英文界面一键切换**：顶部工具栏支持随时切换简体中文与英文界面。
- **自动化触发规则、压测与自定义解码引擎（`proto-script`）**：
  - **自动应答规则引擎**：支持按 Hex 前缀、包含子串或任意接收帧触发，自动发送应答报文（支持自动追加 CRC-16）。
  - **突发压测发送器（Stress Burst）**：支持按指定间隔（`0ms`~`1000ms`）连续发送最多 2,000 帧，用于设备抗压测试。
  - **自定义私有二进制帧解码器**：通过 JSON 字段模板（偏移、`u8/i8/u16/i16/u32/f32`、大小端、缩放系数 `scale`、单位）实时解析任意私有协议。
- **Modbus RTU / TCP + 通用串口 / TCP 调试**：
  - **可视化主站读写构造器（Master / Poll）**：支持 `FC03`、`FC04`、`FC06`、`FC10`，自动计算 CRC-16 校验码。
  - **定时轮询器（Auto-Poll）**：支持 `100ms` ~ `5000ms` 周期性自动轮询采集。
  - **寄存器与字节序面板**：支持 `Float32`、`Int32`、`UInt16`、`Int16` 实时解析，一键切换工业现场常见的 4 种 32 位字节序（`ABCD`、`DCBA`、`BADC`、`CDAB`）。
  - **逐字节语义解码器**：点击报文流中的任意一帧，即可查看从站地址、功能码、寄存器偏移、异常码与 CRC-16 校验详情。
- **60fps 实时多通道示波器**：基于高 DPI HTML5 Canvas 绘制，支持通道开关、冻结/恢复波形。
- **高性能虚拟滚动报文流**：支持 50,000+ 帧流畅浏览，支持 Hex/ASCII 切换、仅看 CRC 错误帧、关键字过滤与 CSV 导出。
- **内置 Mock 从站与高频模拟器**：最高模拟 5,000 帧/秒遥测流，并支持对主站 `FC03/FC04/FC06/FC10` 请求返回真实响应帧。
- **快捷命令面板（`Ctrl+K`）**：一键连接/断开、冻结波形、清屏、切换字节序与导出工作区配置。

---

## 从源码构建

### 环境要求
- **Rust**（1.75+）
- **Node.js**（20+）

```bash
# 安装前端依赖
npm install

# 运行 Rust 核心单元测试
cargo test -p proto-core -p proto-modbus

# 浏览器快速预览（零硬件 Mock 模式）
npm run dev

# 启动原生 Tauri 桌面应用
npm run tauri dev

# 打包 Windows 安装包（生成 .exe 与 .msi）
npm run tauri build
```

---

## 项目架构

```text
WireLens/
├── crates/
│   ├── proto-core/     # 传输层抽象（Serial/TCP/Mock）、环形缓冲区、遥测模拟器
│   ├── proto-modbus/   # CRC-16、RTU/TCP 编解码、语义解析器、4 种工业字节序编解码
│   ├── proto-script/   # 自动应答触发规则引擎与自定义二进制帧模板解码器
│   ├── proto-can/      # CAN / CAN-FD 帧编解码与标准 DBC 信号解析器
│   ├── proto-mqtt/     # 纯 Rust MQTT v3.1.1 协议编解码与载荷检视器
│   └── proto-ble/      # BLE GATT 广播与通知特征值解析器
├── src-tauri/          # Tauri v2 桌面运行时与 30Hz 批处理 IPC 管道
├── src/                # React + TypeScript + Tailwind 暗色工程工作台
└── docs/               # CI 工作流模板与文档
```

## 演进路线（Roadmap）

- [x] **Phase 1**：Rust 核心引擎、环形缓冲区、高频 Mock 模拟器、60fps Canvas 波形图、虚拟滚动报文流
- [x] **Phase 2**：Modbus 主站可视化读写构造器、定时轮询器、Mock 从站响应闭环、`Ctrl+K` 命令面板、Windows 安装包
- [x] **Phase 3**：自动应答触发规则引擎、突发压测发送器与自定义二进制协议模板解码器（`v0.2.0`）
- [x] **Phase 4**：**CAN / CAN-FD (DBC)** 信号解析、**MQTT v3.1.1** 抓包检视器与 **中 / 英文界面切换**（`v0.3.0`）

## 姊妹开源项目

* **[FieldLens](https://github.com/LG0216/FieldLens)** — 面向工业自动化与楼宇自控的现代开源 **OPC-UA / BACnet / Siemens S7** 调试客户端（UaExpert / Yabe 平替）。

## 开源协议

[MIT](./LICENSE)

[Linux.do](https://linux.do/) — 友善、开放的技术社区 / A friendly, open tech community.

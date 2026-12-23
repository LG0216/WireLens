import React, { useRef } from "react";
import {
  Activity,
  Cpu,
  Download,
  Play,
  RefreshCw,
  Square,
  Upload,
} from "lucide-react";
import { isTauriRuntime, useSessionStore } from "../store/useSessionStore";
import { I18N } from "../lib/i18n";
import {
  refreshSerialPorts,
  startSession,
  stopSession,
  updateMockRate,
} from "../lib/runtimeBridge";
import type { ProtocolKind, TransportKind } from "../types/protocol";

interface TopBarProps {
  onOpenPalette: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onOpenPalette }) => {
  const {
    connected,
    transportKind,
    protocol,
    mockRateHz,
    serialPort,
    baudRate,
    tcpHost,
    tcpPort,
    availablePorts,
    stats,
    lang,
    setTransportKind,
    setProtocol,
    setSerialPort,
    setBaudRate,
    setTcpHost,
    setTcpPort,
    setLang,
    exportConfig,
    importConfig,
  } = useSessionStore();
  const t = I18N[lang];

  const fileInputRef = useRef<HTMLInputElement>(null);
  const nativeEngine = isTauriRuntime();

  const handleExport = () => {
    const json = JSON.stringify(exportConfig(), null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "wirelens-workspace.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        importConfig(parsed);
      } catch {
        useSessionStore.getState().setErrorMessage("Invalid workspace JSON file");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <header className="h-12 bg-slate-900/95 border-b border-slate-800 px-3 flex items-center justify-between gap-3 select-none shrink-0">
      {/* Brand & Engine Mode */}
      <div className="flex items-center gap-2.5">
        <div className="w-7 h-7 rounded-md bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-sm shadow-cyan-500/20">
          <Activity className="w-4 h-4 text-slate-950 stroke-[2.5]" />
        </div>
        <div className="flex flex-col leading-none">
          <span className="font-semibold text-sm tracking-tight text-slate-100">
            WireLens
          </span>
          <span className="text-[10px] text-slate-400 font-mono">v0.4.0</span>
        </div>
        <span
          className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-mono border ${
            nativeEngine
              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
              : "bg-amber-500/10 text-amber-300 border-amber-500/30"
          }`}
        >
          {nativeEngine ? t.rustEngine : t.browserPreview}
        </span>
      </div>

      {/* Transport & Protocol Controls */}
      <div className="flex items-center gap-2 text-xs">
        <select
          disabled={connected}
          value={transportKind}
          onChange={(e) => setTransportKind(e.target.value as TransportKind)}
          className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 focus:outline-none focus:border-cyan-500 disabled:opacity-50"
        >
          <option value="mock">{t.mockMode}</option>
          <option value="serial">{t.serialMode}</option>
          <option value="tcp">{t.tcpMode}</option>
        </select>

        <select
          disabled={connected}
          value={protocol}
          onChange={(e) => setProtocol(e.target.value as ProtocolKind)}
          className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 focus:outline-none focus:border-cyan-500 disabled:opacity-50"
        >
          <option value="modbus_rtu">Modbus RTU</option>
          <option value="modbus_tcp">Modbus TCP</option>
          <option value="can_bus">CAN / CAN-FD (DBC)</option>
          <option value="mqtt">MQTT v3.1.1</option>
          <option value="ble_gatt">BLE GATT (Notify)</option>
          <option value="raw">Raw Hex / ASCII</option>
        </select>

        {transportKind === "mock" && (
          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded px-2.5 py-1">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <input
              type="range"
              min={10}
              max={5000}
              step={10}
              value={mockRateHz}
              onChange={(e) => updateMockRate(Number(e.target.value))}
              className="w-24 accent-cyan-400 cursor-pointer"
            />
            <span className="font-mono text-[11px] text-cyan-300 w-16 text-right">
              {mockRateHz} Hz
            </span>
          </div>
        )}

        {transportKind === "serial" && (
          <div className="flex items-center gap-1.5">
            <select
              disabled={connected}
              value={serialPort}
              onChange={(e) => setSerialPort(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 w-32"
            >
              {availablePorts.length === 0 ? (
                <option value="">{t.noPorts}</option>
              ) : (
                availablePorts.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name} {p.description ? `(${p.description})` : ""}
                  </option>
                ))
              )}
            </select>
            <button
              onClick={() => refreshSerialPorts()}
              title={t.refreshPorts}
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <select
              disabled={connected}
              value={baudRate}
              onChange={(e) => setBaudRate(Number(e.target.value))}
              className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono"
            >
              {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map(
                (b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                )
              )}
            </select>
          </div>
        )}

        {transportKind === "tcp" && (
          <div className="flex items-center gap-1.5">
            <input
              disabled={connected}
              value={tcpHost}
              onChange={(e) => setTcpHost(e.target.value)}
              placeholder="127.0.0.1"
              className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono w-28"
            />
            <input
              disabled={connected}
              type="number"
              value={tcpPort}
              onChange={(e) => setTcpPort(Number(e.target.value))}
              className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono w-16"
            />
          </div>
        )}

        <button
          onClick={() => (connected ? stopSession() : startSession())}
          className={`flex items-center gap-1.5 px-3 py-1 rounded font-medium transition-colors ${
            connected
              ? "bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40"
              : "bg-cyan-500 hover:bg-cyan-400 text-slate-950"
          }`}
        >
          {connected ? (
            <>
              <Square className="w-3.5 h-3.5 fill-current" />
              {t.stop}
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              {t.connect}
            </>
          )}
        </button>
      </div>

      {/* Live Metrics & Workspace I/O */}
      <div className="flex items-center gap-3 text-[11px] font-mono">
        <div className="hidden lg:flex items-center gap-3 bg-slate-950 border border-slate-800 rounded px-2.5 py-1">
          <span className="text-slate-400">
            {t.rateLabel}:{" "}
            <strong className="text-cyan-300">
              {stats.frames_per_sec.toFixed(0)} fps
            </strong>
          </span>
          <span className="text-slate-400">
            {t.totalLabel}:{" "}
            <strong className="text-slate-200">
              {stats.total_frames.toLocaleString()}
            </strong>
          </span>
          <span className="text-slate-400">
            {t.crcErrLabel}:{" "}
            <strong
              className={
                stats.crc_errors > 0 ? "text-rose-400" : "text-emerald-400"
              }
            >
              {stats.crc_errors}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setLang(lang === "zh" ? "en" : "zh")}
            title="Switch Language / 切换中英文"
            className="px-2 py-1 rounded bg-slate-950 border border-slate-800 hover:border-cyan-500/50 text-[10px] font-mono text-cyan-300"
          >
            {lang === "zh" ? "EN" : "中文"}
          </button>
          <button
            onClick={onOpenPalette}
            title={t.commandPaletteTitle}
            className="px-2 py-1 rounded bg-slate-950 border border-slate-800 hover:border-slate-600 text-[10px] font-mono text-slate-400 hover:text-slate-200 mr-1"
          >
            Ctrl+K
          </button>
          <button
            onClick={handleExport}
            title={t.exportWorkspace}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            title={t.importWorkspace}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
      </div>
    </header>
  );
};

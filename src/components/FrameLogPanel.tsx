import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  Download,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { useSessionStore } from "../store/useSessionStore";
import { bytesToAscii, bytesToHex } from "../lib/modbusClient";
import { sendHexFrame } from "../lib/runtimeBridge";
import { I18N } from "../lib/i18n";

const ROW_HEIGHT = 28;
const OVERSCAN = 8;

const PRESET_FRAMES = [
  { label: "FC03 Read Reg 0..8", hex: "01 03 00 00 00 08 44 0C" },
  { label: "FC06 Write Reg 0=100", hex: "01 06 00 00 00 64 88 21" },
  { label: "Exception Sample", hex: "01 83 02 C0 F1" },
];

export const FrameLogPanel: React.FC = () => {
  const {
    frames,
    selectedFrameId,
    protocol,
    lang,
    setSelectedFrameId,
    clearLogs,
  } = useSessionStore();
  const t = I18N[lang];

  const [filterText, setFilterText] = useState("");
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [showAscii, setShowAscii] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [txInput, setTxInput] = useState("01 03 00 00 00 08 44 0C");

  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(400);

  const filteredFrames = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return frames.filter((f) => {
      if (onlyErrors && f.crc_valid !== false) return false;
      if (!q) return true;
      const hex = bytesToHex(f.bytes).toLowerCase();
      const summary = (f.summary ?? "").toLowerCase();
      return hex.includes(q) || summary.includes(q) || String(f.id).includes(q);
    });
  }, [frames, filterText, onlyErrors]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setViewportHeight(el.clientHeight);
    });
    ro.observe(el);
    setViewportHeight(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (autoScroll && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [filteredFrames.length, autoScroll]);

  const totalHeight = filteredFrames.length * ROW_HEIGHT;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2;
  const endIdx = Math.min(filteredFrames.length, startIdx + visibleCount);
  const visibleRows = filteredFrames.slice(startIdx, endIdx);

  const handleExportCsv = () => {
    const header = "id,timestamp_us,direction,protocol,crc_valid,hex,summary\n";
    const body = filteredFrames
      .map(
        (f) =>
          `${f.id},${f.timestamp_us},${f.direction},${f.protocol},${f.crc_valid ?? ""},\"${bytesToHex(f.bytes)}\",\"${(f.summary ?? "").replace(/"/g, '""')}\"`
      )
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wirelens-capture-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatTime = (us: number) => {
    const d = new Date(Math.floor(us / 1000));
    const ms = String(d.getMilliseconds()).padStart(3, "0");
    return `${d.toTimeString().slice(0, 8)}.${ms}`;
  };

  const handleSend = () => {
    if (!txInput.trim()) return;
    sendHexFrame(txInput, protocol);
  };

  return (
    <section className="flex-1 flex flex-col min-h-0 bg-slate-950">
      {/* Toolbar */}
      <div className="h-9 px-3 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={t.filterPlaceholder}
              className="w-full bg-slate-950 border border-slate-800 rounded pl-7 pr-2 py-1 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>
          <button
            onClick={() => setOnlyErrors((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] ${
              onlyErrors
                ? "bg-rose-500/20 border-rose-500/50 text-rose-300"
                : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
            }`}
          >
            <AlertTriangle className="w-3 h-3" />
            {t.crcErrFilter}
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 font-mono mr-2">
            {filteredFrames.length.toLocaleString()} {t.framesUnit}
          </span>
          <button
            onClick={() => setShowAscii((v) => !v)}
            className={`px-2 py-1 rounded border font-mono ${
              showAscii
                ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
                : "bg-slate-950 border-slate-800 text-slate-400"
            }`}
          >
            {showAscii ? "ASCII" : "HEX"}
          </button>
          <button
            onClick={() => setAutoScroll((v) => !v)}
            title={t.autoScrollTitle}
            className={`p-1 rounded border ${
              autoScroll
                ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
                : "bg-slate-950 border-slate-800 text-slate-400"
            }`}
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleExportCsv}
            title={t.exportCsvTitle}
            className="p-1 rounded border border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-100"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={clearLogs}
            title={t.clearLogsTitle}
            className="p-1 rounded border border-slate-800 bg-slate-950 text-slate-400 hover:text-rose-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Table Header */}
      <div className="grid grid-cols-[64px_92px_48px_1fr_220px] gap-2 px-3 py-1 bg-slate-900/40 border-b border-slate-800 text-[10px] font-mono uppercase tracking-wider text-slate-500 shrink-0">
        <span>#</span>
        <span>{t.colTime}</span>
        <span>{t.colDir}</span>
        <span>{showAscii ? t.colAsciiPayload : t.colHexPayload}</span>
        <span>{t.colSummary}</span>
      </div>

      {/* Virtualized Rows */}
      <div
        ref={containerRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          setScrollTop(el.scrollTop);
          const nearBottom =
            el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          if (!nearBottom && autoScroll) setAutoScroll(false);
        }}
        className="flex-1 overflow-y-auto font-mono text-xs relative"
      >
        <div style={{ height: totalHeight, position: "relative" }}>
          {visibleRows.map((frame, i) => {
            const actualIndex = startIdx + i;
            const isSelected = frame.id === selectedFrameId;
            const isErr = frame.crc_valid === false;

            return (
              <div
                key={frame.id}
                onClick={() => setSelectedFrameId(frame.id)}
                style={{
                  position: "absolute",
                  top: actualIndex * ROW_HEIGHT,
                  left: 0,
                  right: 0,
                  height: ROW_HEIGHT,
                }}
                className={`grid grid-cols-[64px_92px_48px_1fr_220px] gap-2 px-3 items-center cursor-pointer border-b border-slate-900/80 transition-colors ${
                  isSelected
                    ? "bg-cyan-500/15 text-cyan-100"
                    : isErr
                      ? "bg-rose-950/35 hover:bg-rose-950/55 text-rose-200"
                      : "hover:bg-slate-900/80 text-slate-300"
                }`}
              >
                <span className="text-slate-500 truncate">{frame.id}</span>
                <span className="text-slate-400">
                  {formatTime(frame.timestamp_us)}
                </span>
                <span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      frame.direction === "tx"
                        ? "bg-blue-500/20 text-blue-300"
                        : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {frame.direction.toUpperCase()}
                  </span>
                </span>
                <span className="truncate text-slate-200">
                  {showAscii
                    ? bytesToAscii(frame.bytes)
                    : bytesToHex(frame.bytes)}
                </span>
                <span
                  className={`truncate text-[11px] ${
                    isErr ? "text-rose-400 font-semibold" : "text-cyan-300/90"
                  }`}
                >
                  {frame.summary ?? "-"}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* TX Quick Sender Bar */}
      <div className="p-2 bg-slate-900/80 border-t border-slate-800 flex flex-col gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-mono text-slate-500 uppercase">
            {t.presetsLabel}
          </span>
          {PRESET_FRAMES.map((p) => (
            <button
              key={p.label}
              onClick={() => setTxInput(p.hex)}
              className="px-2 py-0.5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300"
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            value={txInput}
            onChange={(e) => setTxInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder={t.txPlaceholder}
            className="flex-1 bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
          />
          <button
            onClick={handleSend}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
          >
            <Send className="w-3.5 h-3.5" />
            {t.sendTx}
          </button>
        </div>
      </div>
    </section>
  );
};

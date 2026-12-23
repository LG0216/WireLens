import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  FileSpreadsheet,
  Pause,
  Play,
  RotateCcw,
  Waves,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useSessionStore } from "../store/useSessionStore";
import { I18N } from "../lib/i18n";

const CHANNELS = [
  { name: "Temp", unit: "°C", color: "#22d3ee", min: 20, max: 65 },
  { name: "Pressure", unit: "kPa", color: "#a78bfa", min: 65, max: 140 },
  { name: "Motor RPM", unit: "rpm", color: "#34d399", min: 1000, max: 2000 },
  { name: "Bus Voltage", unit: "V", color: "#fbbf24", min: 22, max: 26 },
];

export const WaveformPanel: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const waveformPaused = useSessionStore((s) => s.waveformPaused);
  const toggleWaveformPaused = useSessionStore((s) => s.toggleWaveformPaused);
  const lang = useSessionStore((s) => s.lang);
  const t = I18N[lang];

  const [visible, setVisible] = useState<boolean[]>([true, true, true, true]);
  const [latestVals, setLatestVals] = useState<number[]>([0, 0, 0, 0]);
  const [zoom, setZoom] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<number>(0);

  const hoverRef = useRef<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ startX: number; startPan: number } | null>(null);
  const zoomRef = useRef(zoom);
  const panRef = useRef(panOffset);
  zoomRef.current = zoom;
  panRef.current = panOffset;

  useEffect(() => {
    let rafId = 0;

    const render = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(100, Math.floor(rect.width));
        const height = Math.max(80, Math.floor(rect.height));

        if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
          canvas.width = width * dpr;
          canvas.height = height * dpr;
        }

        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = "#020617";
          ctx.fillRect(0, 0, width, height);

          // Draw oscilloscope grid
          ctx.strokeStyle = "rgba(51, 65, 85, 0.35)";
          ctx.lineWidth = 1;
          const vLines = 10;
          const hLines = 5;
          for (let i = 1; i < vLines; i++) {
            const x = (width / vLines) * i;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
          }
          for (let j = 1; j < hLines; j++) {
            const y = (height / hLines) * j;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
          }

          const allSamples = useSessionStore.getState().waveform;
          if (allSamples.length > 1) {
            const last = allSamples[allSamples.length - 1];
            if (last?.channels?.length >= 4) {
              setLatestVals(last.channels);
            }

            // Compute zoomed & panned slice
            const windowSize = Math.max(
              10,
              Math.floor(allSamples.length / Math.max(1, zoomRef.current))
            );
            const maxStart = Math.max(0, allSamples.length - windowSize);
            const clampedPan = Math.max(0, Math.min(maxStart, Math.floor(panRef.current)));
            const endIdx = allSamples.length - clampedPan;
            const startIdx = Math.max(0, endIdx - windowSize);
            const samples = allSamples.slice(startIdx, endIdx);

            const padY = 14;
            const usableH = height - padY * 2;
            const stepX = width / Math.max(1, samples.length - 1);

            CHANNELS.forEach((ch, chIdx) => {
              if (!visible[chIdx]) return;
              ctx.strokeStyle = ch.color;
              ctx.lineWidth = 1.75;
              ctx.beginPath();

              for (let i = 0; i < samples.length; i++) {
                const v = samples[i].channels[chIdx] ?? ch.min;
                const norm = Math.max(
                  0,
                  Math.min(1, (v - ch.min) / (ch.max - ch.min))
                );
                const x = i * stepX;
                const y = height - padY - norm * usableH;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              ctx.stroke();
            });

            // Hover crosshair & value readout tooltip
            const hover = hoverRef.current;
            if (hover && samples.length > 1) {
              const sampleIdx = Math.max(
                0,
                Math.min(samples.length - 1, Math.round(hover.x / stepX))
              );
              const snapX = sampleIdx * stepX;
              const sample = samples[sampleIdx];

              ctx.save();
              ctx.strokeStyle = "rgba(34, 211, 238, 0.55)";
              ctx.setLineDash([4, 4]);
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(snapX, 0);
              ctx.lineTo(snapX, height);
              ctx.stroke();
              ctx.setLineDash([]);

              // Highlight dots
              CHANNELS.forEach((ch, chIdx) => {
                if (!visible[chIdx]) return;
                const v = sample.channels[chIdx] ?? ch.min;
                const norm = Math.max(
                  0,
                  Math.min(1, (v - ch.min) / (ch.max - ch.min))
                );
                const y = height - padY - norm * usableH;
                ctx.fillStyle = ch.color;
                ctx.beginPath();
                ctx.arc(snapX, y, 3.5, 0, Math.PI * 2);
                ctx.fill();
              });

              // Tooltip card
              const lines = CHANNELS.map((ch, idx) =>
                visible[idx]
                  ? {
                      color: ch.color,
                      text: `${ch.name}: ${(sample.channels[idx] ?? 0).toFixed(2)} ${ch.unit}`,
                    }
                  : null
              ).filter(Boolean) as { color: string; text: string }[];

              if (lines.length > 0) {
                const boxW = 152;
                const boxH = 14 + lines.length * 16;
                const boxX =
                  snapX + 12 + boxW > width ? snapX - boxW - 12 : snapX + 12;
                const boxY = 10;

                ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
                ctx.strokeStyle = "rgba(51, 65, 85, 0.9)";
                ctx.lineWidth = 1;
                ctx.fillRect(boxX, boxY, boxW, boxH);
                ctx.strokeRect(boxX, boxY, boxW, boxH);

                ctx.font = "11px monospace";
                ctx.textAlign = "left";
                lines.forEach((line, idx) => {
                  ctx.fillStyle = line.color;
                  ctx.fillText(line.text, boxX + 8, boxY + 18 + idx * 16);
                });
              }
              ctx.restore();
            }
          } else {
            ctx.fillStyle = "#475569";
            ctx.font = "12px monospace";
            ctx.textAlign = "center";
            ctx.fillText(
              lang === "zh"
                ? "点击「连接」即可开启 60fps 多通道实时波形（支持滚轮缩放与十字光标）"
                : "Click 'Connect' to start 60fps multi-channel waveform (wheel to zoom, hover for crosshair)",
              width / 2,
              height / 2
            );
          }
        }
      }
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible, lang]);

  const toggleChannel = (idx: number) => {
    setVisible((prev) => prev.map((v, i) => (i === idx ? !v : v)));
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `wirelens-waveform-${Date.now()}.png`;
    a.click();
  };

  const handleExportCsv = () => {
    const samples = useSessionStore.getState().waveform;
    const header = "timestamp_ms,temp_c,pressure_kpa,motor_rpm,bus_voltage_v\n";
    const rows = samples
      .map(
        (s) =>
          `${s.timestamp_ms.toFixed(2)},${(s.channels[0] ?? 0).toFixed(3)},${(s.channels[1] ?? 0).toFixed(3)},${(s.channels[2] ?? 0).toFixed(3)},${(s.channels[3] ?? 0).toFixed(3)}`
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wirelens-waveform-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="flex flex-col bg-slate-950 border-b border-slate-800 h-[260px] shrink-0">
      <div className="h-8 px-3 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between text-xs gap-2">
        <div className="flex items-center gap-2 overflow-hidden">
          <Waves className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="font-medium text-slate-200 shrink-0">
            {t.oscilloscope}
          </span>
          <div className="flex items-center gap-1.5 ml-2 overflow-x-auto">
            {CHANNELS.map((ch, idx) => (
              <button
                key={ch.name}
                onClick={() => toggleChannel(idx)}
                className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono border shrink-0 transition-opacity ${
                  visible[idx]
                    ? "bg-slate-900 border-slate-700 text-slate-200"
                    : "bg-slate-950 border-slate-800 text-slate-500 opacity-50"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: ch.color }}
                />
                <span>{ch.name}:</span>
                <span style={{ color: ch.color }}>
                  {latestVals[idx] ? latestVals[idx].toFixed(1) : "--"}
                  {ch.unit}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setZoom((z) => Math.max(1, +(z / 1.5).toFixed(2)))}
            title="Zoom Out"
            className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
          >
            <ZoomOut className="w-3 h-3" />
          </button>
          <span className="font-mono text-[10px] text-cyan-300 w-9 text-center">
            {zoom.toFixed(1)}x
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(8, +(z * 1.5).toFixed(2)))}
            title="Zoom In"
            className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
          >
            <ZoomIn className="w-3 h-3" />
          </button>
          {(zoom > 1 || panOffset > 0) && (
            <button
              onClick={() => {
                setZoom(1);
                setPanOffset(0);
              }}
              title="Reset Zoom & Pan"
              className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
          <button
            onClick={handleExportPng}
            title="Export Waveform PNG"
            className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 ml-1"
          >
            <Camera className="w-3 h-3" />
          </button>
          <button
            onClick={handleExportCsv}
            title="Export Waveform CSV"
            className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
          >
            <FileSpreadsheet className="w-3 h-3" />
          </button>
          <button
            onClick={toggleWaveformPaused}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] ml-1"
          >
            {waveformPaused ? (
              <>
                <Play className="w-3 h-3" /> {t.resume}
              </>
            ) : (
              <>
                <Pause className="w-3 h-3" /> {t.freeze}
              </>
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 relative overflow-hidden">
        <canvas
          ref={canvasRef}
          onWheel={(e) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.25 : 0.8;
            setZoom((z) => Math.max(1, Math.min(8, +(z * factor).toFixed(2))));
          }}
          onMouseDown={(e) => {
            dragRef.current = { startX: e.clientX, startPan: panOffset };
          }}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            hoverRef.current = {
              x: e.clientX - rect.left,
              y: e.clientY - rect.top,
            };
            if (dragRef.current) {
              const dx = e.clientX - dragRef.current.startX;
              const deltaSamples = Math.round(dx * 0.4);
              setPanOffset(Math.max(0, dragRef.current.startPan + deltaSamples));
            }
          }}
          onMouseUp={() => {
            dragRef.current = null;
          }}
          onMouseLeave={() => {
            hoverRef.current = null;
            dragRef.current = null;
          }}
          className="w-full h-full block cursor-crosshair"
        />
      </div>
    </section>
  );
};

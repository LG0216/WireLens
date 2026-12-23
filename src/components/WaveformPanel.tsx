import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, Waves } from "lucide-react";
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

          // Draw subtle oscilloscope grid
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

          const samples = useSessionStore.getState().waveform;
          if (samples.length > 1) {
            const last = samples[samples.length - 1];
            if (last?.channels?.length >= 4) {
              setLatestVals(last.channels);
            }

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
          } else {
            ctx.fillStyle = "#475569";
            ctx.font = "12px monospace";
            ctx.textAlign = "center";
            ctx.fillText(
              "Click 'Connect' to start real-time 60fps multi-channel waveform",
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
  }, [visible]);

  const toggleChannel = (idx: number) => {
    setVisible((prev) => prev.map((v, i) => (i === idx ? !v : v)));
  };

  return (
    <section className="flex flex-col bg-slate-950 border-b border-slate-800 h-[250px] shrink-0">
      <div className="h-8 px-3 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <Waves className="w-3.5 h-3.5 text-cyan-400" />
          <span className="font-medium text-slate-200">
            {t.oscilloscope}
          </span>
          <div className="flex items-center gap-1.5 ml-3">
            {CHANNELS.map((ch, idx) => (
              <button
                key={ch.name}
                onClick={() => toggleChannel(idx)}
                className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono border transition-opacity ${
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

        <button
          onClick={toggleWaveformPaused}
          className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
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

      <div className="flex-1 relative overflow-hidden">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    </section>
  );
};

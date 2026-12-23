import React, { useEffect, useState } from "react";
import {
  Activity,
  Download,
  Pause,
  Play,
  Search,
  Send,
  Square,
  Trash2,
} from "lucide-react";
import { useSessionStore } from "../store/useSessionStore";
import { sendHexFrame, startSession, stopSession } from "../lib/runtimeBridge";
import { I18N } from "../lib/i18n";
import type { ByteOrder } from "../types/protocol";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
}) => {
  const [query, setQuery] = useState("");
  const {
    connected,
    waveformPaused,
    protocol,
    lang,
    toggleWaveformPaused,
    clearLogs,
    setByteOrder,
    exportConfig,
  } = useSessionStore();
  const t = I18N[lang];

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  if (!open) return null;

  const actions = [
    {
      id: "toggle-conn",
      label: connected ? t.cmdDisconnect : t.cmdConnect,
      hint: t.hintTransport,
      icon: connected ? Square : Play,
      run: () => (connected ? stopSession() : startSession()),
    },
    {
      id: "toggle-wave",
      label: waveformPaused ? t.cmdResumeWave : t.cmdFreezeWave,
      hint: t.hintOscilloscope,
      icon: waveformPaused ? Play : Pause,
      run: () => toggleWaveformPaused(),
    },
    {
      id: "send-fc03",
      label: t.cmdQuickFc03,
      hint: t.hintModbus,
      icon: Send,
      run: () => sendHexFrame("01 03 00 00 00 08 44 0C", protocol),
    },
    {
      id: "clear-logs",
      label: t.cmdClearLogs,
      hint: t.hintMonitor,
      icon: Trash2,
      run: () => clearLogs(),
    },
    ...(["ABCD", "DCBA", "BADC", "CDAB"] as ByteOrder[]).map((order) => ({
      id: `endian-${order}`,
      label: `${t.cmdSwitchEndianPrefix} ${order}`,
      hint: t.hintEndian,
      icon: Activity,
      run: () => setByteOrder(order),
    })),
    {
      id: "export-ws",
      label: t.cmdExportWs,
      hint: t.hintWorkspace,
      icon: Download,
      run: () => {
        const blob = new Blob([JSON.stringify(exportConfig(), null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "wirelens-workspace.json";
        a.click();
        URL.revokeObjectURL(url);
      },
    },
  ];

  const filtered = actions.filter((a) =>
    `${a.label} ${a.hint}`.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-start justify-center pt-20"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-800">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && filtered[0]) {
                filtered[0].run();
                onClose();
              }
            }}
            placeholder={t.palettePlaceholder}
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-800 text-slate-400 rounded">
            ESC
          </kbd>
        </div>

        <div className="max-h-72 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-xs text-slate-500 text-center">
              {t.noMatchingCmds}
            </div>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    item.run();
                    onClose();
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between text-xs text-slate-200 hover:bg-cyan-500/15 hover:text-cyan-200 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-3.5 h-3.5 text-cyan-400" />
                    {item.label}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    {item.hint}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

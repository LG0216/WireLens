import React, { useEffect, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { TopBar } from "./components/TopBar";
import { WaveformPanel } from "./components/WaveformPanel";
import { FrameLogPanel } from "./components/FrameLogPanel";
import { InspectorPanel } from "./components/InspectorPanel";
import { CommandPalette } from "./components/CommandPalette";
import { refreshSerialPorts, subscribeEvents } from "./lib/runtimeBridge";
import { useSessionStore } from "./store/useSessionStore";

export const App: React.FC = () => {
  const errorMessage = useSessionStore((s) => s.errorMessage);
  const setErrorMessage = useSessionStore((s) => s.setErrorMessage);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    refreshSerialPorts();
    let unlisten: (() => void) | null = null;
    subscribeEvents().then((fn) => {
      unlisten = fn;
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (unlisten) unlisten();
    };
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <TopBar onOpenPalette={() => setPaletteOpen(true)} />

      {errorMessage && (
        <div className="bg-rose-950/90 border-b border-rose-500/40 px-3 py-1.5 text-xs text-rose-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-rose-300 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <main className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <WaveformPanel />
          <FrameLogPanel />
        </div>
        <InspectorPanel />
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
};

export default App;

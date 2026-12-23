import React, { useMemo, useState } from "react";
import {
  Binary,
  CheckCircle2,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import { useSessionStore } from "../store/useSessionStore";
import {
  bytesToHex,
  decodeModbusRtuLocal,
  decodeRegisterPairFloat32,
  decodeRegisterPairInt32,
} from "../lib/modbusClient";
import type { ByteOrder, RegisterDataType } from "../types/protocol";

const BYTE_ORDERS: ByteOrder[] = ["ABCD", "DCBA", "BADC", "CDAB"];
const CHANNEL_LABELS = [
  "CH0 · Temperature (°C)",
  "CH1 · Pressure (kPa)",
  "CH2 · Motor Speed (RPM)",
  "CH3 · Bus Voltage (V)",
];

export const InspectorPanel: React.FC = () => {
  const [tab, setTab] = useState<"registers" | "decoder">("registers");
  const {
    frames,
    selectedFrameId,
    registers,
    byteOrder,
    registerDataType,
    setByteOrder,
    setRegisterDataType,
  } = useSessionStore();

  const selectedFrame = useMemo(() => {
    if (selectedFrameId !== null) {
      return frames.find((f) => f.id === selectedFrameId) ?? null;
    }
    return frames[frames.length - 1] ?? null;
  }, [frames, selectedFrameId]);

  const decoded = useMemo(() => {
    if (!selectedFrame) return null;
    return decodeModbusRtuLocal(selectedFrame.bytes);
  }, [selectedFrame]);

  return (
    <aside className="w-[370px] bg-slate-900/50 border-l border-slate-800 flex flex-col shrink-0">
      {/* Tabs */}
      <div className="h-9 px-2 bg-slate-900 border-b border-slate-800 flex items-center gap-1 text-xs shrink-0">
        <button
          onClick={() => setTab("registers")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-medium transition-colors ${
            tab === "registers"
              ? "bg-slate-800 text-cyan-300"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Registers & Endianness
        </button>
        <button
          onClick={() => setTab("decoder")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-medium transition-colors ${
            tab === "decoder"
              ? "bg-slate-800 text-cyan-300"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Binary className="w-3.5 h-3.5" />
          Frame Decoder
        </button>
      </div>

      {tab === "registers" ? (
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
          {/* Endianness & Type Controls */}
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Data Type</span>
              <select
                value={registerDataType}
                onChange={(e) =>
                  setRegisterDataType(e.target.value as RegisterDataType)
                }
                className="bg-slate-900 border border-slate-700 rounded px-2 py-0.5 font-mono text-slate-200"
              >
                <option value="float32">Float32 (2 Regs)</option>
                <option value="int32">Int32 (2 Regs)</option>
                <option value="uint16">UInt16 (1 Reg)</option>
                <option value="int16">Int16 (1 Reg)</option>
              </select>
            </div>

            {(registerDataType === "float32" ||
              registerDataType === "int32") && (
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">32-bit Byte Order</span>
                <div className="flex items-center gap-1">
                  {BYTE_ORDERS.map((order) => (
                    <button
                      key={order}
                      onClick={() => setByteOrder(order)}
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                        byteOrder === order
                          ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-300"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {order}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Live Register Values */}
          <div className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden">
            <div className="px-2.5 py-1.5 bg-slate-900/80 border-b border-slate-800 text-[10px] font-mono uppercase text-slate-400 flex justify-between">
              <span>Holding Registers (40001+)</span>
              <span>{byteOrder}</span>
            </div>

            {registerDataType === "float32" || registerDataType === "int32" ? (
              <div className="divide-y divide-slate-800/80">
                {[0, 1, 2, 3].map((pairIdx) => {
                  const hi = registers[pairIdx * 2] ?? 0;
                  const lo = registers[pairIdx * 2 + 1] ?? 0;
                  const decodedVal =
                    registerDataType === "float32"
                      ? decodeRegisterPairFloat32(hi, lo, byteOrder).toFixed(3)
                      : String(decodeRegisterPairInt32(hi, lo, byteOrder));
                  return (
                    <div
                      key={pairIdx}
                      className="px-2.5 py-2 flex items-center justify-between text-xs"
                    >
                      <div className="flex flex-col">
                        <span className="text-slate-200 font-medium">
                          {CHANNEL_LABELS[pairIdx]}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          Reg {pairIdx * 2}..{pairIdx * 2 + 1} · 0x
                          {hi.toString(16).toUpperCase().padStart(4, "0")} 0x
                          {lo.toString(16).toUpperCase().padStart(4, "0")}
                        </span>
                      </div>
                      <span className="font-mono text-sm text-cyan-300 font-semibold">
                        {decodedVal}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80 font-mono text-xs">
                {registers.map((reg, idx) => {
                  const val =
                    registerDataType === "int16" && reg > 32767
                      ? reg - 65536
                      : reg;
                  return (
                    <div
                      key={idx}
                      className="px-2.5 py-1.5 flex items-center justify-between"
                    >
                      <span className="text-slate-400">
                        4{String(idx + 1).padStart(4, "0")} [Reg {idx}]
                      </span>
                      <span className="text-slate-500">
                        0x{reg.toString(16).toUpperCase().padStart(4, "0")}
                      </span>
                      <span className="text-cyan-300 font-semibold">{val}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
          {!selectedFrame || !decoded ? (
            <div className="text-xs text-slate-500 text-center py-10">
              Select any frame in the log to inspect byte-level semantic fields.
            </div>
          ) : (
            <>
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-100">
                    Frame #{selectedFrame.id} · {decoded.protocol}
                  </span>
                  {decoded.crc_valid !== null && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-mono ${
                        decoded.crc_valid ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {decoded.crc_valid ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" />
                      )}
                      {decoded.crc_valid ? "CRC OK" : "CRC FAIL"}
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-cyan-300">
                  {decoded.summary}
                </div>
                <div className="mt-1 p-2 rounded bg-slate-900 font-mono text-[11px] text-slate-300 break-all">
                  {bytesToHex(selectedFrame.bytes)}
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden">
                <div className="px-2.5 py-1.5 bg-slate-900/80 border-b border-slate-800 text-[10px] font-mono uppercase text-slate-400">
                  Byte-Level Semantic Fields
                </div>
                <div className="divide-y divide-slate-800/70">
                  {decoded.fields.map((field, idx) => (
                    <div
                      key={`${field.name}-${idx}`}
                      className="px-2.5 py-1.5 text-xs flex flex-col gap-0.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-slate-300 font-medium">
                          {field.name}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          offset {field.offset} ({field.length}B)
                        </span>
                      </div>
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="text-amber-300/90">{field.hex}</span>
                        <span className="text-cyan-300">{field.value}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
};

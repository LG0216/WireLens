import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Binary,
  CheckCircle2,
  Play,
  Send,
  SlidersHorizontal,
  Square,
  Timer,
  XCircle,
  Zap,
} from "lucide-react";
import { AutomationPanel } from "./AutomationPanel";
import { useSessionStore } from "../store/useSessionStore";
import {
  buildModbusMasterRequest,
  bytesToHex,
  decodeModbusRtuLocal,
  decodeRegisterPairFloat32,
  decodeRegisterPairInt32,
} from "../lib/modbusClient";
import {
  decodeBleHex,
  decodeCanHex,
  decodeMqttHex,
  sendHexFrame,
  syncDbcContent,
} from "../lib/runtimeBridge";
import { I18N } from "../lib/i18n";
import type {
  ByteOrder,
  DecodedBlePacket,
  DecodedCanFrame,
  DecodedMqttPacket,
  RegisterDataType,
} from "../types/protocol";

const BYTE_ORDERS: ByteOrder[] = ["ABCD", "DCBA", "BADC", "CDAB"];
const CHANNEL_LABELS = [
  "CH0 · Temperature (°C)",
  "CH1 · Pressure (kPa)",
  "CH2 · Motor Speed (RPM)",
  "CH3 · Bus Voltage (V)",
];

export const InspectorPanel: React.FC = () => {
  const [tab, setTab] = useState<"registers" | "master" | "auto" | "decoder">(
    "registers"
  );
  const {
    frames,
    selectedFrameId,
    registers,
    protocol,
    byteOrder,
    registerDataType,
    lang,
    dbcText,
    setByteOrder,
    setRegisterDataType,
  } = useSessionStore();
  const t = I18N[lang];

  const [canDecoded, setCanDecoded] = useState<DecodedCanFrame | null>(null);
  const [mqttDecoded, setMqttDecoded] = useState<DecodedMqttPacket | null>(
    null
  );
  const [bleDecoded, setBleDecoded] = useState<DecodedBlePacket | null>(null);
  const [editingDbc, setEditingDbc] = useState(false);
  const [dbcDraft, setDbcDraft] = useState(dbcText);

  // Modbus Master & Auto-Poll state
  const [unitId, setUnitId] = useState(1);
  const [fc, setFc] = useState<0x03 | 0x04 | 0x06 | 0x10>(0x03);
  const [startAddr, setStartAddr] = useState(0);
  const [quantity, setQuantity] = useState(8);
  const [writeValuesStr, setWriteValuesStr] = useState("100, 200");
  const [pollIntervalMs, setPollIntervalMs] = useState(500);
  const [polling, setPolling] = useState(false);
  const txCounterRef = useRef(1);

  const parsedWriteValues = useMemo(() => {
    return writeValuesStr
      .split(/[,\s]+/)
      .filter(Boolean)
      .map((s) =>
        s.toLowerCase().startsWith("0x")
          ? Number.parseInt(s, 16)
          : Number.parseInt(s, 10)
      )
      .filter((n) => !Number.isNaN(n))
      .map((n) => n & 0xffff);
  }, [writeValuesStr]);

  const masterPreviewBytes = useMemo(() => {
    return buildModbusMasterRequest({
      isTcp: protocol === "modbus_tcp",
      transactionId: txCounterRef.current,
      unitId,
      fc,
      startAddr,
      quantity,
      values: parsedWriteValues,
    });
  }, [protocol, unitId, fc, startAddr, quantity, parsedWriteValues]);

  const masterPreviewHex = useMemo(
    () => bytesToHex(masterPreviewBytes),
    [masterPreviewBytes]
  );

  const sendMasterOnce = () => {
    txCounterRef.current = (txCounterRef.current + 1) & 0xffff;
    const bytes = buildModbusMasterRequest({
      isTcp: protocol === "modbus_tcp",
      transactionId: txCounterRef.current,
      unitId,
      fc,
      startAddr,
      quantity,
      values: parsedWriteValues,
    });
    sendHexFrame(bytesToHex(bytes), protocol);
  };

  useEffect(() => {
    if (!polling) return;
    sendMasterOnce();
    const timer = window.setInterval(sendMasterOnce, Math.max(50, pollIntervalMs));
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [polling, pollIntervalMs, protocol, unitId, fc, startAddr, quantity, writeValuesStr]);

  const selectedFrame = useMemo(() => {
    if (selectedFrameId !== null) {
      return frames.find((f) => f.id === selectedFrameId) ?? null;
    }
    return frames[frames.length - 1] ?? null;
  }, [frames, selectedFrameId]);

  const decoded = useMemo(() => {
    if (!selectedFrame) return null;
    if (
      selectedFrame.protocol === "can_bus" ||
      selectedFrame.protocol === "mqtt" ||
      selectedFrame.protocol === "ble_gatt"
    ) {
      return null;
    }
    return decodeModbusRtuLocal(selectedFrame.bytes);
  }, [selectedFrame]);

  useEffect(() => {
    if (!selectedFrame) {
      setCanDecoded(null);
      setMqttDecoded(null);
      setBleDecoded(null);
      return;
    }
    const hex = bytesToHex(selectedFrame.bytes);
    if (selectedFrame.protocol === "can_bus") {
      decodeCanHex(hex).then(setCanDecoded);
      setMqttDecoded(null);
      setBleDecoded(null);
    } else if (selectedFrame.protocol === "mqtt") {
      decodeMqttHex(hex).then(setMqttDecoded);
      setCanDecoded(null);
      setBleDecoded(null);
    } else if (selectedFrame.protocol === "ble_gatt") {
      decodeBleHex(hex).then(setBleDecoded);
      setCanDecoded(null);
      setMqttDecoded(null);
    } else {
      setCanDecoded(null);
      setMqttDecoded(null);
      setBleDecoded(null);
    }
  }, [selectedFrame, dbcText]);

  return (
    <aside className="w-[370px] bg-slate-900/50 border-l border-slate-800 flex flex-col shrink-0">
      {/* Tabs */}
      <div className="h-9 px-2 bg-slate-900 border-b border-slate-800 flex items-center gap-1 text-xs shrink-0">
        <button
          onClick={() => setTab("registers")}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded font-medium transition-colors ${
            tab === "registers"
              ? "bg-slate-800 text-cyan-300"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          {t.registers}
        </button>
        <button
          onClick={() => setTab("master")}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded font-medium transition-colors ${
            tab === "master"
              ? "bg-slate-800 text-cyan-300"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Timer className="w-3.5 h-3.5" />
          {t.masterPoll}
          {polling && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          )}
        </button>
        <button
          onClick={() => setTab("auto")}
          className={`flex items-center gap-1 px-2 py-1.5 rounded font-medium transition-colors ${
            tab === "auto"
              ? "bg-slate-800 text-cyan-300"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          {t.autoTab}
        </button>
        <button
          onClick={() => setTab("decoder")}
          className={`flex items-center gap-1 px-2 py-1.5 rounded font-medium transition-colors ${
            tab === "decoder"
              ? "bg-slate-800 text-cyan-300"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Binary className="w-3.5 h-3.5" />
          {t.decoderTab}
        </button>
      </div>

      {tab === "auto" ? (
        <AutomationPanel />
      ) : tab === "master" ? (
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 text-xs">
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 flex flex-col gap-2.5">
            <div className="text-[10px] font-mono uppercase text-slate-400">
              Modbus Master Request Builder ({protocol === "modbus_tcp" ? "TCP" : "RTU"})
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-400">Slave / Unit ID</span>
                <input
                  type="number"
                  min={0}
                  max={247}
                  value={unitId}
                  onChange={(e) => setUnitId(Number(e.target.value))}
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-400">Start Address</span>
                <input
                  type="number"
                  min={0}
                  max={65535}
                  value={startAddr}
                  onChange={(e) => setStartAddr(Number(e.target.value))}
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-400">Function Code</span>
              <select
                value={fc}
                onChange={(e) =>
                  setFc(Number(e.target.value) as 0x03 | 0x04 | 0x06 | 0x10)
                }
                className="bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100"
              >
                <option value={0x03}>0x03 — Read Holding Registers</option>
                <option value={0x04}>0x04 — Read Input Registers</option>
                <option value={0x06}>0x06 — Write Single Register</option>
                <option value={0x10}>0x10 — Write Multiple Registers</option>
              </select>
            </label>

            {fc === 0x03 || fc === 0x04 ? (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-400">Quantity (Registers)</span>
                <input
                  type="number"
                  min={1}
                  max={125}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100"
                />
              </label>
            ) : (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-400">
                  {fc === 0x06
                    ? "Register Value (dec or 0x hex)"
                    : "Register Values (comma separated)"}
                </span>
                <input
                  value={writeValuesStr}
                  onChange={(e) => setWriteValuesStr(e.target.value)}
                  placeholder="100, 200, 0x01F4"
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100"
                />
              </label>
            )}

            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-mono uppercase text-slate-500">
                Generated Frame (Auto CRC-16)
              </span>
              <div className="p-2 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] text-cyan-300 break-all">
                {masterPreviewHex}
              </div>
            </div>

            <button
              onClick={sendMasterOnce}
              className="w-full py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              Send Request Once
            </button>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase text-slate-400">
                Auto-Poll Scheduler
              </span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                  polling
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {polling ? "RUNNING" : "IDLE"}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">Interval (ms)</span>
              <select
                value={pollIntervalMs}
                onChange={(e) => setPollIntervalMs(Number(e.target.value))}
                className="bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100"
              >
                {[100, 250, 500, 1000, 2000, 5000].map((ms) => (
                  <option key={ms} value={ms}>
                    {ms} ms
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={() => setPolling((p) => !p)}
              className={`w-full py-1.5 rounded font-medium flex items-center justify-center gap-1.5 border ${
                polling
                  ? "bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/40 text-rose-300"
                  : "bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-500/40 text-emerald-300"
              }`}
            >
              {polling ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Stop Auto-Poll
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Start Auto-Poll
                </>
              )}
            </button>
          </div>
        </div>
      ) : tab === "registers" ? (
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
          {selectedFrame?.protocol === "can_bus" ? (
            <>
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-100">
                    CAN {canDecoded?.arb_id_hex ?? ""} ·{" "}
                    {canDecoded?.message_name ?? "Unknown ID"}
                  </span>
                  <button
                    onClick={() => {
                      setDbcDraft(dbcText);
                      setEditingDbc((v) => !v);
                    }}
                    className="text-[10px] font-mono text-cyan-400 hover:underline"
                  >
                    {editingDbc ? "Cancel" : t.dbcEditor}
                  </button>
                </div>
                <div className="p-2 rounded bg-slate-900 font-mono text-[11px] text-slate-300 break-all">
                  {bytesToHex(selectedFrame.bytes)}
                </div>
              </div>

              {editingDbc ? (
                <div className="flex flex-col gap-1.5">
                  <textarea
                    rows={10}
                    value={dbcDraft}
                    onChange={(e) => setDbcDraft(e.target.value)}
                    className="bg-slate-950 border border-slate-700 rounded p-2 font-mono text-[10px] text-slate-200 focus:outline-none focus:border-cyan-500"
                  />
                  <button
                    onClick={async () => {
                      await syncDbcContent(dbcDraft);
                      setEditingDbc(false);
                    }}
                    className="py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-medium text-xs"
                  >
                    {t.applyDbc}
                  </button>
                </div>
              ) : (
                <div className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-2.5 py-1.5 bg-slate-900/80 border-b border-slate-800 text-[10px] font-mono uppercase text-slate-400">
                    DBC Physical Signals
                  </div>
                  <div className="divide-y divide-slate-800/70">
                    {(canDecoded?.signals ?? []).map((sig) => (
                      <div
                        key={sig.name}
                        className="px-2.5 py-2 flex items-center justify-between text-xs"
                      >
                        <div className="flex flex-col">
                          <span className="text-slate-200 font-medium">
                            {sig.name}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            raw: {sig.raw_value}
                          </span>
                        </div>
                        <span className="font-mono text-sm text-cyan-300 font-semibold">
                          {sig.physical_value.toFixed(2)} {sig.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : selectedFrame?.protocol === "mqtt" ? (
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 flex flex-col gap-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-cyan-300 font-mono">
                  MQTT {mqttDecoded?.packet_type ?? "PACKET"}
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  QoS {mqttDecoded?.qos ?? 0} ·{" "}
                  {mqttDecoded?.retain ? "RETAIN" : "NO-RETAIN"}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-500">
                  {t.mqttTopic}
                </span>
                <div className="p-2 rounded bg-slate-900 font-mono text-xs text-amber-300 break-all">
                  {mqttDecoded?.topic ?? "-"}
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-500">
                  {t.mqttPayload}
                </span>
                <pre className="p-2 rounded bg-slate-900 font-mono text-[11px] text-emerald-300 whitespace-pre-wrap break-all">
                  {mqttDecoded?.payload_text ?? "-"}
                </pre>
              </div>
            </div>
          ) : selectedFrame?.protocol === "ble_gatt" ? (
            <div className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden text-xs">
              <div className="px-2.5 py-2 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between">
                <span className="font-semibold text-cyan-300 font-mono">
                  BLE {bleDecoded?.kind ?? "GATT"}
                </span>
                <span className="font-mono text-[11px] text-emerald-400">
                  {bleDecoded ? `${bleDecoded.rssi_dbm} dBm` : ""}
                </span>
              </div>
              <div className="divide-y divide-slate-800/70">
                {(bleDecoded?.fields ?? []).map((f) => (
                  <div
                    key={f.name}
                    className="px-2.5 py-2 flex items-center justify-between"
                  >
                    <span className="text-slate-400">{f.name}</span>
                    <span className="font-mono text-cyan-300 font-semibold">
                      {f.value}
                    </span>
                  </div>
                ))}
              </div>
              <div className="p-2.5 border-t border-slate-800 bg-slate-900/40 font-mono text-[10px] text-slate-400 break-all">
                {bytesToHex(selectedFrame.bytes)}
              </div>
            </div>
          ) : !selectedFrame || !decoded ? (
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

import React, { useMemo, useState } from "react";
import { Plus, Trash2, Zap } from "lucide-react";
import { useSessionStore } from "../store/useSessionStore";
import { bytesToHex } from "../lib/modbusClient";
import { runStressBurst, syncAutomationRules } from "../lib/runtimeBridge";
import { I18N } from "../lib/i18n";
import type {
  AutoReplyRule,
  CustomFieldDef,
  CustomFrameSchema,
  DecodedCustomField,
  MatchMode,
} from "../types/protocol";

function decodeCustomLocal(
  bytes: number[],
  schema: CustomFrameSchema
): DecodedCustomField[] {
  const u8 = new Uint8Array(bytes);
  const view = new DataView(u8.buffer);

  return schema.fields.map((def: CustomFieldDef) => {
    const len =
      def.field_type === "u8" || def.field_type === "i8"
        ? 1
        : def.field_type.includes("16")
          ? 2
          : def.field_type.includes("32")
            ? 4
            : Math.max(1, def.length);

    if (def.offset + len > bytes.length) {
      return {
        name: def.name,
        offset: def.offset,
        length: len,
        raw_hex: "",
        formatted_value: `OOB (need ${def.offset + len}B)`,
        numeric_value: null,
        out_of_bounds: true,
      };
    }

    const slice = bytes.slice(def.offset, def.offset + len);
    const rawHex = bytesToHex(slice);
    const scale = def.scale === 0 ? 1 : def.scale;
    let num: number | null = null;
    let fmt = "";

    switch (def.field_type) {
      case "u8":
        num = view.getUint8(def.offset) * scale;
        break;
      case "i8":
        num = view.getInt8(def.offset) * scale;
        break;
      case "u16_be":
        num = view.getUint16(def.offset, false) * scale;
        break;
      case "u16_le":
        num = view.getUint16(def.offset, true) * scale;
        break;
      case "i16_be":
        num = view.getInt16(def.offset, false) * scale;
        break;
      case "i16_le":
        num = view.getInt16(def.offset, true) * scale;
        break;
      case "u32_be":
        num = view.getUint32(def.offset, false) * scale;
        break;
      case "u32_le":
        num = view.getUint32(def.offset, true) * scale;
        break;
      case "f32_be":
        num = view.getFloat32(def.offset, false) * scale;
        break;
      case "f32_le":
        num = view.getFloat32(def.offset, true) * scale;
        break;
      case "hex":
        fmt = `0x${rawHex.replace(/\s+/g, "")}`;
        break;
      case "ascii":
        fmt = slice
          .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : "."))
          .join("");
        break;
    }

    if (num !== null) {
      const numStr = Number.isInteger(num) ? String(num) : num.toFixed(3);
      fmt = def.unit ? `${numStr} ${def.unit}` : numStr;
    }

    return {
      name: def.name,
      offset: def.offset,
      length: len,
      raw_hex: rawHex,
      formatted_value: fmt,
      numeric_value: num,
      out_of_bounds: false,
    };
  });
}

export const AutomationPanel: React.FC = () => {
  const {
    automationRules,
    customSchema,
    frames,
    selectedFrameId,
    protocol,
    lang,
    setCustomSchema,
  } = useSessionStore();
  const t = I18N[lang];

  const [newName, setNewName] = useState("Custom Trigger");
  const [newMode, setNewMode] = useState<MatchMode>("hex_prefix");
  const [newMatchHex, setNewMatchHex] = useState("01 03");
  const [newReplyHex, setNewReplyHex] = useState("01 06 00 00 00 01");
  const [newCrc, setNewCrc] = useState(true);

  const [burstHex, setBurstHex] = useState("01 03 00 00 00 08 44 0C");
  const [burstCount, setBurstCount] = useState(50);
  const [burstInterval, setBurstInterval] = useState(10);
  const [burstBusy, setBurstBusy] = useState(false);

  const [schemaJson, setSchemaJson] = useState(() =>
    JSON.stringify(customSchema, null, 2)
  );
  const [editingSchema, setEditingSchema] = useState(false);

  const selectedFrame = useMemo(() => {
    if (selectedFrameId !== null) {
      return frames.find((f) => f.id === selectedFrameId) ?? null;
    }
    return frames[frames.length - 1] ?? null;
  }, [frames, selectedFrameId]);

  const customDecoded = useMemo(() => {
    if (!selectedFrame) return [];
    return decodeCustomLocal(selectedFrame.bytes, customSchema);
  }, [selectedFrame, customSchema]);

  const handleToggleRule = (id: string) => {
    const next = automationRules.map((r) =>
      r.id === id ? { ...r, enabled: !r.enabled } : r
    );
    syncAutomationRules(next);
  };

  const handleDeleteRule = (id: string) => {
    syncAutomationRules(automationRules.filter((r) => r.id !== id));
  };

  const handleAddRule = () => {
    if (!newName.trim() || !newReplyHex.trim()) return;
    const rule: AutoReplyRule = {
      id: `rule-${Date.now()}`,
      name: newName.trim(),
      enabled: true,
      match_mode: newMode,
      match_hex: newMatchHex.trim(),
      reply_hex: newReplyHex.trim(),
      append_crc16: newCrc,
      hit_count: 0,
    };
    syncAutomationRules([...automationRules, rule]);
  };

  const handleFireBurst = async () => {
    setBurstBusy(true);
    try {
      await runStressBurst(burstHex, burstCount, burstInterval, protocol);
    } finally {
      setBurstBusy(false);
    }
  };

  const handleSaveSchema = () => {
    try {
      const parsed = JSON.parse(schemaJson) as CustomFrameSchema;
      if (!parsed.name || !Array.isArray(parsed.fields)) {
        throw new Error("Schema must have 'name' and 'fields' array");
      }
      setCustomSchema(parsed);
      setEditingSchema(false);
    } catch (err) {
      useSessionStore.getState().setErrorMessage(String(err));
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 text-xs">
      {/* Auto-Reply Rules */}
      <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase text-slate-400">
            {t.autoRulesTitle}
          </span>
          <span className="text-[10px] font-mono text-cyan-400">
            {automationRules.filter((r) => r.enabled).length} {t.activeSuffix}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          {automationRules.map((rule) => (
            <div
              key={rule.id}
              className="p-2 rounded bg-slate-900 border border-slate-800 flex flex-col gap-1"
            >
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={() => handleToggleRule(rule.id)}
                    className="accent-cyan-400"
                  />
                  <span className="font-medium text-slate-200">{rule.name}</span>
                </label>
                <button
                  onClick={() => handleDeleteRule(rule.id)}
                  className="text-slate-500 hover:text-rose-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                IF {rule.match_mode}({rule.match_hex || "*"}) → TX{" "}
                <span className="text-cyan-300">{rule.reply_hex}</span>
                {rule.append_crc16 ? " +CRC16" : ""}
              </div>
            </div>
          ))}
        </div>

        {/* Add New Rule */}
        <div className="pt-2 border-t border-slate-800 flex flex-col gap-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t.ruleNamePlaceholder}
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100"
            />
            <select
              value={newMode}
              onChange={(e) => setNewMode(e.target.value as MatchMode)}
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] font-mono text-slate-100"
            >
              <option value="hex_prefix">{t.matchPrefix}</option>
              <option value="hex_contains">{t.matchContains}</option>
              <option value="any_rx">{t.matchAny}</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              value={newMatchHex}
              onChange={(e) => setNewMatchHex(e.target.value)}
              placeholder={t.matchHexPlaceholder}
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-[11px] text-slate-100"
            />
            <input
              value={newReplyHex}
              onChange={(e) => setNewReplyHex(e.target.value)}
              placeholder={t.replyHexPlaceholder}
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-[11px] text-slate-100"
            />
          </div>
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <input
                type="checkbox"
                checked={newCrc}
                onChange={(e) => setNewCrc(e.target.checked)}
                className="accent-cyan-400"
              />
              {t.appendCrc16}
            </label>
            <button
              onClick={handleAddRule}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> {t.addRule}
            </button>
          </div>
        </div>
      </div>

      {/* Stress Burst Sender */}
      <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 flex flex-col gap-2">
        <div className="text-[10px] font-mono uppercase text-slate-400">
          {t.stressBurstTitle}
        </div>
        <input
          value={burstHex}
          onChange={(e) => setBurstHex(e.target.value)}
          className="bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-[11px] text-slate-100"
        />
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-slate-400">{t.burstCount}</span>
            <input
              type="number"
              min={1}
              max={2000}
              value={burstCount}
              onChange={(e) => setBurstCount(Number(e.target.value))}
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-[11px] text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-slate-400">{t.burstInterval}</span>
            <input
              type="number"
              min={0}
              max={1000}
              value={burstInterval}
              onChange={(e) => setBurstInterval(Number(e.target.value))}
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-[11px] text-slate-100"
            />
          </label>
        </div>
        <button
          disabled={burstBusy}
          onClick={handleFireBurst}
          className="w-full py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Zap className="w-3.5 h-3.5" />
          {burstBusy
            ? t.sendingBurst
            : `${t.fireBurstPrefix} ${burstCount} ${t.fireBurstSuffix}`}
        </button>
      </div>

      {/* Custom Binary Frame Schema Decoder */}
      <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase text-slate-400">
            {t.customDecoderTitle}: {customSchema.name}
          </span>
          <button
            onClick={() => {
              setSchemaJson(JSON.stringify(customSchema, null, 2));
              setEditingSchema((v) => !v);
            }}
            className="text-[10px] font-mono text-cyan-400 hover:underline"
          >
            {editingSchema ? t.cancel : t.editJson}
          </button>
        </div>

        {editingSchema ? (
          <div className="flex flex-col gap-1.5">
            <textarea
              rows={8}
              value={schemaJson}
              onChange={(e) => setSchemaJson(e.target.value)}
              className="bg-slate-900 border border-slate-700 rounded p-2 font-mono text-[10px] text-slate-200 focus:outline-none focus:border-cyan-500"
            />
            <button
              onClick={handleSaveSchema}
              className="py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-medium text-[11px]"
            >
              {t.applySchema}
            </button>
          </div>
        ) : !selectedFrame ? (
          <div className="text-[11px] text-slate-500 py-2">
            {t.customDecoderEmpty}
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80 border border-slate-800 rounded overflow-hidden">
            {customDecoded.map((f, idx) => (
              <div
                key={`${f.name}-${idx}`}
                className="px-2 py-1.5 flex items-center justify-between text-[11px]"
              >
                <div className="flex flex-col">
                  <span className="text-slate-300 font-medium">{f.name}</span>
                  <span className="font-mono text-[10px] text-slate-500">
                    @{f.offset} ({f.length}B) {f.raw_hex}
                  </span>
                </div>
                <span
                  className={`font-mono font-semibold ${
                    f.out_of_bounds ? "text-rose-400" : "text-cyan-300"
                  }`}
                >
                  {f.formatted_value}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

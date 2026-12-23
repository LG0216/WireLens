import type { ByteOrder, DecodedField, DecodedModbusFrame } from "../types/protocol";

export function bytesToHex(bytes: number[]): string {
  return bytes.map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
}

export function bytesToAscii(bytes: number[]): string {
  return bytes
    .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : "."))
    .join("");
}

export function parseHexInput(hex: string): number[] {
  const cleaned = hex.replace(/\s+/g, "");
  if (!cleaned || cleaned.length % 2 !== 0) {
    throw new Error("Hex string must have an even number of characters");
  }
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i += 2) {
    const val = Number.parseInt(cleaned.slice(i, i + 2), 16);
    if (Number.isNaN(val)) {
      throw new Error(`Invalid hex byte: ${cleaned.slice(i, i + 2)}`);
    }
    out.push(val);
  }
  return out;
}

export function crc16Modbus(bytes: number[]): number {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      if ((crc & 0x0001) !== 0) {
        crc = (crc >> 1) ^ 0xa001;
      } else {
        crc >>= 1;
      }
    }
  }
  return crc & 0xffff;
}

export function verifyCrc16(bytes: number[]): boolean {
  if (bytes.length < 4) return false;
  const expected = crc16Modbus(bytes.slice(0, -2));
  const actual = bytes[bytes.length - 2] | (bytes[bytes.length - 1] << 8);
  return expected === actual;
}

export function buildModbusMasterRequest(params: {
  isTcp: boolean;
  transactionId?: number;
  unitId: number;
  fc: 0x03 | 0x04 | 0x06 | 0x10;
  startAddr: number;
  quantity: number;
  values: number[];
}): number[] {
  const unit = params.unitId & 0xff;
  const addrHi = (params.startAddr >> 8) & 0xff;
  const addrLo = params.startAddr & 0xff;

  let pdu: number[];
  if (params.fc === 0x03 || params.fc === 0x04) {
    const qty = Math.max(1, Math.min(125, params.quantity));
    pdu = [params.fc, addrHi, addrLo, (qty >> 8) & 0xff, qty & 0xff];
  } else if (params.fc === 0x06) {
    const val = (params.values[0] ?? 0) & 0xffff;
    pdu = [0x06, addrHi, addrLo, (val >> 8) & 0xff, val & 0xff];
  } else {
    const vals = params.values.length > 0 ? params.values : [0];
    const qty = vals.length;
    pdu = [0x10, addrHi, addrLo, (qty >> 8) & 0xff, qty & 0xff, qty * 2];
    for (const v of vals) {
      pdu.push((v >> 8) & 0xff, v & 0xff);
    }
  }

  if (params.isTcp) {
    const txId = (params.transactionId ?? 1) & 0xffff;
    const len = 1 + pdu.length;
    return [
      (txId >> 8) & 0xff,
      txId & 0xff,
      0x00,
      0x00,
      (len >> 8) & 0xff,
      len & 0xff,
      unit,
      ...pdu,
    ];
  }

  const rtu = [unit, ...pdu];
  const crc = crc16Modbus(rtu);
  rtu.push(crc & 0xff, (crc >> 8) & 0xff);
  return rtu;
}

export function reorder32Bit(hiReg: number, loReg: number, order: ByteOrder): Uint8Array {
  const a = (hiReg >> 8) & 0xff;
  const b = hiReg & 0xff;
  const c = (loReg >> 8) & 0xff;
  const d = loReg & 0xff;
  switch (order) {
    case "ABCD":
      return new Uint8Array([a, b, c, d]);
    case "DCBA":
      return new Uint8Array([d, c, b, a]);
    case "BADC":
      return new Uint8Array([b, a, d, c]);
    case "CDAB":
      return new Uint8Array([c, d, a, b]);
  }
}

export function decodeRegisterPairFloat32(hi: number, lo: number, order: ByteOrder): number {
  const buf = reorder32Bit(hi, lo, order);
  return new DataView(buf.buffer).getFloat32(0, false);
}

export function decodeRegisterPairInt32(hi: number, lo: number, order: ByteOrder): number {
  const buf = reorder32Bit(hi, lo, order);
  return new DataView(buf.buffer).getInt32(0, false);
}

const FN_NAMES: Record<number, string> = {
  0x01: "Read Coils",
  0x02: "Read Discrete Inputs",
  0x03: "Read Holding Registers",
  0x04: "Read Input Registers",
  0x05: "Write Single Coil",
  0x06: "Write Single Register",
  0x0f: "Write Multiple Coils",
  0x10: "Write Multiple Registers",
};

const EX_NAMES: Record<number, string> = {
  0x01: "Illegal Function",
  0x02: "Illegal Data Address",
  0x03: "Illegal Data Value",
  0x04: "Server Device Failure",
  0x05: "Acknowledge",
  0x06: "Server Device Busy",
};

export function decodeModbusRtuLocal(bytes: number[]): DecodedModbusFrame {
  if (bytes.length < 4) {
    return {
      protocol: "Modbus RTU",
      valid: false,
      crc_valid: false,
      unit_id: bytes[0] ?? null,
      function_code: bytes[1] ?? null,
      function_name: "Truncated Frame",
      is_exception: false,
      exception_detail: null,
      registers: [],
      summary: `Invalid RTU frame (${bytes.length} bytes)`,
      fields: [],
    };
  }

  const crcOk = verifyCrc16(bytes);
  const unitId = bytes[0];
  const fc = bytes[1];
  const isException = (fc & 0x80) !== 0;
  const baseFc = fc & 0x7f;
  const fnName = FN_NAMES[baseFc] ?? "Unknown Function";

  const fields: DecodedField[] = [
    {
      name: "Slave / Unit ID",
      offset: 0,
      length: 1,
      hex: bytesToHex(bytes.slice(0, 1)),
      value: `${unitId}`,
    },
    {
      name: "Function Code",
      offset: 1,
      length: 1,
      hex: bytesToHex(bytes.slice(1, 2)),
      value: isException
        ? `0x${fc.toString(16).toUpperCase()} (Exception: ${fnName})`
        : `0x${fc.toString(16).toUpperCase().padStart(2, "0")} (${fnName})`,
    },
  ];

  const payload = bytes.slice(2, -2);
  const registers: number[] = [];
  let exceptionDetail: string | null = null;
  let summary = `Slave ${unitId} FC${baseFc.toString(16).toUpperCase().padStart(2, "0")}`;

  if (isException && payload.length >= 1) {
    const code = payload[0];
    exceptionDetail = `0x${code.toString(16).toUpperCase().padStart(2, "0")} ${EX_NAMES[code] ?? "Unknown"}`;
    fields.push({
      name: "Exception Code",
      offset: 2,
      length: 1,
      hex: bytesToHex(bytes.slice(2, 3)),
      value: exceptionDetail,
    });
    summary = `Slave ${unitId} EX ${fnName} (${exceptionDetail})`;
  } else if ((baseFc === 0x03 || baseFc === 0x04) && payload.length === 4) {
    const addr = (payload[0] << 8) | payload[1];
    const qty = (payload[2] << 8) | payload[3];
    fields.push(
      {
        name: "Start Address",
        offset: 2,
        length: 2,
        hex: bytesToHex(bytes.slice(2, 4)),
        value: `${addr} (0x${addr.toString(16).toUpperCase().padStart(4, "0")})`,
      },
      {
        name: "Quantity",
        offset: 4,
        length: 2,
        hex: bytesToHex(bytes.slice(4, 6)),
        value: `${qty} regs`,
      }
    );
    summary = `Slave ${unitId} REQ FC${baseFc.toString(16).toUpperCase().padStart(2, "0")} Addr=${addr} Qty=${qty}`;
  } else if ((baseFc === 0x03 || baseFc === 0x04) && payload.length >= 1) {
    const byteCount = payload[0];
    fields.push({
      name: "Byte Count",
      offset: 2,
      length: 1,
      hex: bytesToHex(bytes.slice(2, 3)),
      value: `${byteCount} bytes`,
    });
    for (let i = 1; i + 1 < payload.length; i += 2) {
      const regVal = (payload[i] << 8) | payload[i + 1];
      const idx = (i - 1) / 2;
      registers.push(regVal);
      fields.push({
        name: `Register [${idx}]`,
        offset: 2 + i,
        length: 2,
        hex: bytesToHex(payload.slice(i, i + 2)),
        value: `${regVal} (0x${regVal.toString(16).toUpperCase().padStart(4, "0")})`,
      });
    }
    summary = `Slave ${unitId} RSP FC${baseFc.toString(16).toUpperCase().padStart(2, "0")} ${registers.length} regs${crcOk ? "" : " [CRC ERR]"}`;
  } else if (baseFc === 0x06 && payload.length === 4) {
    const addr = (payload[0] << 8) | payload[1];
    const val = (payload[2] << 8) | payload[3];
    fields.push(
      {
        name: "Register Address",
        offset: 2,
        length: 2,
        hex: bytesToHex(bytes.slice(2, 4)),
        value: `${addr} (0x${addr.toString(16).toUpperCase().padStart(4, "0")})`,
      },
      {
        name: "Register Value",
        offset: 4,
        length: 2,
        hex: bytesToHex(bytes.slice(4, 6)),
        value: `${val} (0x${val.toString(16).toUpperCase().padStart(4, "0")})`,
      }
    );
    summary = `Slave ${unitId} FC06 Write Addr=${addr} Val=${val}`;
  }

  const crcOffset = bytes.length - 2;
  const wireCrc = bytes[crcOffset] | (bytes[crcOffset + 1] << 8);
  const calcCrc = crc16Modbus(bytes.slice(0, crcOffset));
  fields.push({
    name: "CRC-16 (Modbus)",
    offset: crcOffset,
    length: 2,
    hex: bytesToHex(bytes.slice(crcOffset)),
    value: crcOk
      ? `0x${wireCrc.toString(16).toUpperCase().padStart(4, "0")} (OK)`
      : `0x${wireCrc.toString(16).toUpperCase().padStart(4, "0")} (Expected 0x${calcCrc.toString(16).toUpperCase().padStart(4, "0")})`,
  });

  return {
    protocol: "Modbus RTU",
    valid: crcOk,
    crc_valid: crcOk,
    unit_id: unitId,
    function_code: fc,
    function_name: fnName,
    is_exception: isException,
    exception_detail: exceptionDetail,
    registers,
    summary,
    fields,
  };
}

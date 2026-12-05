/**
 * Part 17 — browser-only PCAP / PCAPNG decoder.
 *
 * This is a real binary parser operating on ArrayBuffer data. It does not call
 * external services, shell out to packet tools, or execute packet payloads.
 * Only metadata required for a defensive investigation workspace is decoded.
 */

import {
  PCAP_HEX_BYTES,
  PCAP_MAX_PACKETS,
  PCAP_MAX_PACKET_BYTES,
  type CapturedPacket,
  type CaptureFormat,
  type CaptureParseResult,
  type DnsDetails,
  type DnsQuestion,
  type HttpDetails,
  type IcmpDetails,
  type ParseIssue,
  type TcpDetails,
  type TcpFlagBits,
  type TlsDetails,
  type TransportProtocol,
} from "./types";

export interface CaptureValidation {
  format: CaptureFormat | null;
  valid: boolean;
  reason: string;
}

export interface ParseProgress {
  phase: string;
  processedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface ParseCaptureOptions {
  onProgress?: (progress: ParseProgress) => void;
  yieldEvery?: number;
}

interface ParsedFrame {
  transport: TransportProtocol;
  networkProtocol: string;
  sourceIp: string;
  destinationIp: string;
  sourcePort: number | null;
  destinationPort: number | null;
  payload: Uint8Array;
  layers: string[];
  warnings: string[];
  tcp?: TcpDetails;
  udp?: { length: number };
  dns?: DnsDetails;
  http?: HttpDetails;
  tls?: TlsDetails;
  icmp?: IcmpDetails;
  arp?: {
    operation: string;
    senderMac: string;
    senderIp: string;
    targetMac: string;
    targetIp: string;
  };
  dhcp?: {
    operation: string;
    messageType: string;
    transactionId: string;
    serverIp: string;
    hostname: string;
    leaseSeconds: number;
  };
}

interface PacketContext {
  number: number;
  timestamp: string;
  timestampEpoch: number;
  hasTimestamp: boolean;
  capturedLength: number;
  originalLength: number;
  linkType: number;
  interfaceId: number;
}

interface PcapngInterface {
  linkType: number;
  snapLen: number;
  timestampResolution: number;
  timestampUnitSeconds: number;
}

const CLASSIC_MAGICS = [
  { bytes: [0xd4, 0xc3, 0xb2, 0xa1], littleEndian: true, nanoseconds: false },
  { bytes: [0xa1, 0xb2, 0xc3, 0xd4], littleEndian: false, nanoseconds: false },
  { bytes: [0x4d, 0x3c, 0xb2, 0xa1], littleEndian: true, nanoseconds: true },
  { bytes: [0xa1, 0xb2, 0x3c, 0x4d], littleEndian: false, nanoseconds: true },
] as const;

const LINKTYPE_NAMES: Record<number, string> = {
  0: "Null / loopback",
  1: "Ethernet",
  12: "Raw IP",
  101: "Raw IP",
  105: "IEEE 802.11",
  113: "Linux cooked capture",
  276: "Linux cooked capture v2",
};

const DNS_TYPES: Record<number, string> = {
  1: "A",
  2: "NS",
  5: "CNAME",
  6: "SOA",
  12: "PTR",
  15: "MX",
  16: "TXT",
  28: "AAAA",
  33: "SRV",
  65: "HTTPS",
};

const DNS_RCODES: Record<number, string> = {
  0: "NOERROR",
  1: "FORMERR",
  2: "SERVFAIL",
  3: "NXDOMAIN",
  4: "NOTIMP",
  5: "REFUSED",
  6: "YXDOMAIN",
  7: "YXRRSET",
  8: "NXRRSET",
  9: "NOTAUTH",
  10: "NOTZONE",
};

const DNS_OPCODES: Record<number, string> = {
  0: "QUERY",
  1: "IQUERY",
  2: "STATUS",
  4: "NOTIFY",
  5: "UPDATE",
};

const TLS_VERSIONS: Record<number, string> = {
  0x0300: "SSL 3.0",
  0x0301: "TLS 1.0",
  0x0302: "TLS 1.1",
  0x0303: "TLS 1.2",
  0x0304: "TLS 1.3",
};

const TLS_RECORD_TYPES: Record<number, TlsDetails["recordType"]> = {
  20: "Change Cipher Spec",
  21: "Alert",
  22: "Handshake",
  23: "Application Data",
};

const TLS_HANDSHAKE_TYPES: Record<number, string> = {
  0: "Hello Request",
  1: "Client Hello",
  2: "Server Hello",
  4: "New Session Ticket",
  8: "Encrypted Extensions",
  11: "Certificate",
  12: "Server Key Exchange",
  14: "Server Hello Done",
  16: "Client Key Exchange",
  20: "Finished",
};

const ICMP_LABELS: Record<number, string> = {
  0: "Echo Reply",
  3: "Destination Unreachable",
  5: "Redirect",
  8: "Echo Request",
  9: "Router Advertisement",
  10: "Router Solicitation",
  11: "Time Exceeded",
  12: "Parameter Problem",
  13: "Timestamp Request",
  14: "Timestamp Reply",
};

function asUint8Array(data: ArrayBuffer | Uint8Array): Uint8Array {
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}

function matchesMagic(bytes: Uint8Array, offset: number, magic: readonly number[]): boolean {
  if (offset + magic.length > bytes.length) return false;
  return magic.every((value, index) => bytes[offset + index] === value);
}

function isPcapngMagic(bytes: Uint8Array, offset = 0): boolean {
  return matchesMagic(bytes, offset, [0x0a, 0x0d, 0x0d, 0x0a]);
}

export function validateCaptureHeader(data: ArrayBuffer | Uint8Array): CaptureValidation {
  const bytes = asUint8Array(data);
  if (bytes.length < 12) {
    return { format: null, valid: false, reason: "File is too small to contain a capture header." };
  }
  if (isPcapngMagic(bytes)) {
    const littleEndian = bytes[8] === 0x4d && bytes[9] === 0x3c && bytes[10] === 0x2b && bytes[11] === 0x1a;
    const bigEndian = bytes[8] === 0x1a && bytes[9] === 0x2b && bytes[10] === 0x3c && bytes[11] === 0x4d;
    if (!littleEndian && !bigEndian) {
      return { format: null, valid: false, reason: "PCAPNG byte-order magic is missing or invalid." };
    }
    return { format: "pcapng", valid: true, reason: "" };
  }
  const classic = CLASSIC_MAGICS.find((item) => matchesMagic(bytes, 0, item.bytes));
  if (!classic) {
    return {
      format: null,
      valid: false,
      reason: "Unrecognized capture header. Expected classic PCAP or PCAPNG (SHB) magic bytes.",
    };
  }
  if (bytes.length < 24) {
    return { format: "pcap", valid: false, reason: "Classic PCAP global header is truncated." };
  }
  return { format: "pcap", valid: true, reason: "" };
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function progress(options: ParseCaptureOptions, phase: string, processed: number, total: number): void {
  options.onProgress?.({
    phase,
    processedBytes: Math.min(processed, total),
    totalBytes: total,
    percent: total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0,
  });
}

function clampText(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function hexBytes(bytes: Uint8Array, max = PCAP_HEX_BYTES): string {
  const lines: string[] = [];
  const limit = Math.min(bytes.length, max);
  for (let offset = 0; offset < limit; offset += 16) {
    const row: string[] = [];
    for (let index = offset; index < Math.min(offset + 16, limit); index += 1) {
      row.push(bytes[index].toString(16).toUpperCase().padStart(2, "0"));
    }
    lines.push(row.join(" "));
  }
  if (bytes.length > limit) lines.push(`… ${bytes.length - limit} more bytes not shown`);
  return lines.join("\n");
}

function formatIpv4(view: DataView, offset: number, length: number): string {
  if (offset + 4 > length) return "";
  return [view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3)].join(".");
}

function formatIpv6(view: DataView, offset: number, length: number): string {
  if (offset + 16 > length) return "";
  const groups: string[] = [];
  for (let index = 0; index < 16; index += 2) {
    groups.push(((view.getUint8(offset + index) << 8) | view.getUint8(offset + index + 1)).toString(16));
  }
  const allZero = groups.every((group) => group === "0");
  if (allZero) return "::";
  if (groups[0] === "0" && groups.slice(1).every((group) => group === "0") && view.getUint8(offset + 15) === 1) {
    return "::1";
  }
  return groups.join(":");
}

function formatMac(bytes: Uint8Array, offset: number): string {
  if (offset + 6 > bytes.length) return "";
  return Array.from(bytes.slice(offset, offset + 6))
    .map((byte) => byte.toString(16).toUpperCase().padStart(2, "0"))
    .join(":");
}

function asciiText(bytes: Uint8Array, start: number, end: number): string {
  const limit = Math.min(end, bytes.length, start + 8192);
  let result = "";
  for (let index = start; index < limit; index += 1) {
    const byte = bytes[index];
    result += byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : ".";
  }
  return result;
}

function epochToIso(epochSeconds: number): string {
  if (!Number.isFinite(epochSeconds) || epochSeconds <= 0) return "";
  const millis = epochSeconds * 1000;
  if (!Number.isFinite(millis) || millis > 8.64e15) return "";
  const date = new Date(millis);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function decodeDnsName(
  view: DataView,
  offset: number,
  base: number,
  end: number,
): { name: string; next: number } {
  const labels: string[] = [];
  let cursor = offset;
  let jumps = 0;
  let totalLength = 0;
  while (cursor < end && jumps < 32) {
    const length = view.getUint8(cursor);
    if ((length & 0xc0) === 0xc0) {
      if (cursor + 1 >= end) break;
      const pointer = ((length & 0x3f) << 8) | view.getUint8(cursor + 1);
      const target = base + pointer;
      if (target < base || target >= end) break;
      cursor = target;
      jumps += 1;
      continue;
    }
    cursor += 1;
    if (length === 0) break;
    if (length > 63 || cursor + length > end) break;
    const label = asciiText(new Uint8Array(view.buffer, view.byteOffset, view.byteLength), cursor, cursor + length);
    labels.push(label);
    totalLength += length + 1;
    if (totalLength > 253) break;
    cursor += length;
  }
  return { name: clampText(labels.join("."), 253), next: cursor };
}

function parseDns(payload: Uint8Array): DnsDetails | undefined {
  if (payload.length < 12) return undefined;
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const flags = view.getUint16(2);
  const questionCount = view.getUint16(4);
  const answerCount = view.getUint16(6);
  const questions: DnsQuestion[] = [];
  const answers: string[] = [];
  let cursor = 12;

  for (let index = 0; index < Math.min(questionCount, 10); index += 1) {
    if (cursor + 4 > payload.length) break;
    const nameResult = decodeDnsName(view, cursor, 0, payload.length);
    cursor = nameResult.next;
    if (cursor + 4 > payload.length) break;
    const typeCode = view.getUint16(cursor);
    cursor += 4;
    questions.push({ name: nameResult.name, type: DNS_TYPES[typeCode] || `TYPE${typeCode}` });
  }

  for (let index = 0; index < Math.min(answerCount, 20); index += 1) {
    if (cursor + 10 > payload.length) break;
    const nameResult = decodeDnsName(view, cursor, 0, payload.length);
    cursor = nameResult.next;
    if (cursor + 10 > payload.length) break;
    const typeCode = view.getUint16(cursor);
    const dataLength = view.getUint16(cursor + 8);
    cursor += 10;
    const dataEnd = Math.min(cursor + dataLength, payload.length);
    const typeName = DNS_TYPES[typeCode] || `TYPE${typeCode}`;
    if (typeCode === 1 && dataLength === 4) {
      answers.push(`A ${formatIpv4(view, cursor, payload.length)}`);
    } else if (typeCode === 28 && dataLength === 16) {
      answers.push(`AAAA ${formatIpv6(view, cursor, payload.length)}`);
    } else if ([2, 5, 12].includes(typeCode)) {
      answers.push(`${typeName} ${decodeDnsName(view, cursor, 0, dataEnd).name}`);
    } else if (typeCode === 16) {
      let textCursor = cursor;
      const parts: string[] = [];
      while (textCursor + 1 <= dataEnd) {
        const partLength = view.getUint8(textCursor);
        textCursor += 1;
        if (partLength > dataEnd - textCursor) break;
        parts.push(asciiText(payload, textCursor, textCursor + partLength));
        textCursor += partLength;
      }
      answers.push(`TXT ${clampText(parts.join("").replace(/"/g, "'"), 160)}`);
    } else if (typeCode === 15 && dataLength >= 2) {
      answers.push(`MX ${view.getUint16(cursor + 2)} ${decodeDnsName(view, cursor + 2, 0, dataEnd).name}`);
    } else {
      answers.push(`${typeName} (${dataLength} bytes)`);
    }
    cursor = dataEnd;
  }

  const query = questions[0];
  return {
    transactionId: view.getUint16(0),
    isResponse: (flags & 0x8000) !== 0,
    opcode: DNS_OPCODES[(flags >> 11) & 0x0f] || `OPCODE${(flags >> 11) & 0x0f}`,
    responseCode: DNS_RCODES[flags & 0x0f] || `RCODE${flags & 0x0f}`,
    questions,
    answers: answers.filter(Boolean),
    queryName: query?.name || "",
    queryType: query?.type || "",
    authoritative: (flags & 0x0400) !== 0,
    truncated: (flags & 0x0200) !== 0,
  };
}

function parseHttp(payload: Uint8Array): HttpDetails | undefined {
  if (!payload.length) return undefined;
  const text = asciiText(payload, 0, Math.min(payload.length, 4096));
  const lines = text.split("\r\n");
  const first = lines[0] || "";
  const isResponse = /^HTTP\/\d(?:\.\d)?\s+\d{3}/i.test(first);
  const isRequest = /^[A-Z]+\s+\S+\s+HTTP\/\d(?:\.\d)?$/i.test(first);
  if (!isRequest && !isResponse) return undefined;

  const details: HttpDetails = {
    method: "",
    path: "",
    version: "",
    status: "",
    host: "",
    userAgent: "",
    contentType: "",
    credentialIndicator: "",
  };

  if (isRequest) {
    const parts = first.split(" ");
    details.method = clampText(parts[0], 16);
    details.path = clampText(parts[1], 512);
    details.version = clampText(parts[2], 16);
  } else {
    const parts = first.split(" ");
    details.version = clampText(parts[0], 16);
    details.status = clampText(parts[1], 16);
  }

  const headerEnd = Math.min(lines.length, 80);
  for (let index = 1; index < headerEnd; index += 1) {
    const line = lines[index];
    if (!line || line === ".") break;
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const name = line.slice(0, separator).trim().toLowerCase();
    const value = clampText(line.slice(separator + 1).trim(), 200);
    if (name === "host" && !details.host) details.host = value;
    if (name === "user-agent" && !details.userAgent) details.userAgent = value;
    if (name === "content-type" && !details.contentType) details.contentType = value;
    if ((name === "authorization" || name === "proxy-authorization") && !details.credentialIndicator) {
      details.credentialIndicator = `${name} header present (value not parsed)`;
    }
  }

  if (!details.credentialIndicator && /(?:password|passwd|pwd)\s*=/i.test(text)) {
    details.credentialIndicator = "credential-like form field name present (value not parsed)";
  }
  return details;
}

function parseTls(payload: Uint8Array): TlsDetails | undefined {
  if (payload.length < 5) return undefined;
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const recordType = view.getUint8(0);
  const recordName = TLS_RECORD_TYPES[recordType];
  if (!recordName) return undefined;
  const versionCode = view.getUint16(1);
  const details: TlsDetails = {
    recordType: recordName,
    version: TLS_VERSIONS[versionCode] || `0x${versionCode.toString(16).padStart(4, "0")}`,
    handshakeType: "",
    serverName: "",
    cipherSuites: 0,
  };

  if (recordType !== 22 || payload.length < 9 || view.getUint8(5) !== 1) return details;
  details.handshakeType = TLS_HANDSHAKE_TYPES[1];
  const handshakeLength = (view.getUint8(6) << 16) | (view.getUint8(7) << 8) | view.getUint8(8);
  const bodyStart = 9;
  const bodyEnd = Math.min(payload.length, bodyStart + handshakeLength);
  let cursor = bodyStart + 2 + 32;
  if (cursor >= bodyEnd) return details;
  const sessionIdLength = view.getUint8(cursor);
  cursor += 1 + sessionIdLength;
  if (cursor + 2 > bodyEnd) return details;
  const cipherLength = view.getUint16(cursor);
  details.cipherSuites = Math.floor(cipherLength / 2);
  cursor += 2 + cipherLength;
  if (cursor >= bodyEnd) return details;
  const compressionLength = view.getUint8(cursor);
  cursor += 1 + compressionLength;
  if (cursor + 2 > bodyEnd) return details;
  const extensionsLength = view.getUint16(cursor);
  cursor += 2;
  const extensionEnd = Math.min(bodyEnd, cursor + extensionsLength);
  while (cursor + 4 <= extensionEnd) {
    const extensionType = view.getUint16(cursor);
    const extensionLength = view.getUint16(cursor + 2);
    cursor += 4;
    const valueEnd = Math.min(extensionEnd, cursor + extensionLength);
    if (extensionType === 0 && cursor + 5 <= valueEnd) {
      const listLength = view.getUint16(cursor);
      const listEnd = Math.min(valueEnd, cursor + 2 + listLength);
      let nameCursor = cursor + 2;
      if (nameCursor + 3 <= listEnd) {
        const nameType = view.getUint8(nameCursor);
        nameCursor += 1;
        const nameLength = view.getUint16(nameCursor);
        nameCursor += 2;
        if (nameType === 0 && nameCursor + nameLength <= listEnd) {
          details.serverName = clampText(asciiText(payload, nameCursor, nameCursor + nameLength), 253);
        }
      }
      break;
    }
    cursor = valueEnd;
  }
  return details;
}

function parseDhcp(payload: Uint8Array) {
  if (payload.length < 240) return undefined;
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const operation = view.getUint8(0) === 1 ? "Boot Request" : view.getUint8(0) === 2 ? "Boot Reply" : "Unknown";
  const transactionId = Array.from(payload.slice(4, 8))
    .map((byte) => byte.toString(16).toUpperCase().padStart(2, "0"))
    .join("");
  if (view.getUint32(236) !== 0x63825363) {
    return { operation, messageType: "", transactionId, serverIp: "", hostname: "", leaseSeconds: 0 };
  }
  let cursor = 240;
  const result = { operation, messageType: "", transactionId, serverIp: "", hostname: "", leaseSeconds: 0 };
  while (cursor < payload.length) {
    const code = view.getUint8(cursor);
    cursor += 1;
    if (code === 255) break;
    if (cursor >= payload.length) break;
    const length = view.getUint8(cursor);
    cursor += 1;
    const end = Math.min(cursor + length, payload.length);
    if (code === 53 && end > cursor) {
      const messageTypes = ["", "Discover", "Offer", "Request", "Decline", "ACK", "NAK", "Release", "Inform"];
      result.messageType = messageTypes[view.getUint8(cursor)] || `Type ${view.getUint8(cursor)}`;
    }
    if (code === 12 && end > cursor) result.hostname = clampText(asciiText(payload, cursor, end), 128);
    if (code === 51 && end - cursor >= 4) result.leaseSeconds = view.getUint32(cursor);
    if (code === 54 && end - cursor >= 4) result.serverIp = formatIpv4(view, cursor, payload.length);
    cursor = end;
  }
  return result;
}

function detectDns(payload: Uint8Array) {
  if (payload.length < 12) return false;
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const flags = view.getUint16(2);
  const questions = view.getUint16(4);
  const answers = view.getUint16(6);
  const opcode = (flags >> 11) & 0x0f;
  return opcode <= 5 && questions <= 100 && answers <= 100 && (flags & 0x8000 || questions > 0);
}

function looksLikeHttp(payload: Uint8Array) {
  const text = asciiText(payload, 0, Math.min(payload.length, 32));
  return /^(?:[A-Z]+\s+\S+\s+HTTP\/|HTTP\/)/i.test(text);
}

function linkTypeLabel(linkType: number): string {
  return LINKTYPE_NAMES[linkType] || `DLT ${linkType}`;
}

function parseEthernet(bytes: Uint8Array, view: DataView) {
  const layers: string[] = ["Ethernet"];
  const warnings: string[] = [];
  if (bytes.length < 14) return { networkOffset: 0, ethertype: 0, layers, warnings };
  layers.push(`Ethernet ${formatMac(bytes, 6)} → ${formatMac(bytes, 0)}`);
  let ethertype = view.getUint16(12);
  let offset = 14;
  let vlanCount = 0;
  while ((ethertype === 0x8100 || ethertype === 0x88a8) && offset + 4 <= bytes.length && vlanCount < 2) {
    const vlanId = view.getUint16(offset) & 0x0fff;
    layers.push(`802.1Q VLAN ${vlanId}`);
    ethertype = view.getUint16(offset + 2);
    offset += 4;
    vlanCount += 1;
  }
  return { networkOffset: offset, ethertype, layers, warnings };
}

function parseFrame(frame: Uint8Array, linkType: number): ParsedFrame {
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  const warnings: string[] = [];
  const layers: string[] = [linkTypeLabel(linkType)];
  const result: ParsedFrame = {
    transport: "Other",
    networkProtocol: "",
    sourceIp: "",
    destinationIp: "",
    sourcePort: null,
    destinationPort: null,
    payload: new Uint8Array(0),
    layers,
    warnings,
  };

  let networkOffset = 0;
  let ethertype = 0;

  if (linkType === 1) {
    const ethernet = parseEthernet(frame, view);
    networkOffset = ethernet.networkOffset;
    ethertype = ethernet.ethertype;
    layers.push(...ethernet.layers);
    warnings.push(...ethernet.warnings);
  } else if (linkType === 0 || linkType === 108) {
    networkOffset = 4;
    layers.push("Loopback header");
  } else if (linkType === 113) {
    if (frame.length >= 16) ethertype = view.getUint16(14);
    networkOffset = 16;
    layers.push("Linux cooked header");
  } else if (linkType === 276) {
    if (frame.length >= 2) ethertype = view.getUint16(0);
    networkOffset = 20;
    layers.push("Linux cooked v2 header");
  } else if (linkType === 101 || linkType === 12) {
    ethertype = 0x0800;
    layers.push("Raw IP");
  } else {
    warnings.push(`Link type ${linkType} is not decoded; only raw bytes are available.`);
    return result;
  }

  if (networkOffset >= frame.length) {
    warnings.push("Frame ends before a network-layer header is present.");
    return result;
  }

  const version = frame[networkOffset] >> 4;
  if (ethertype === 0x0806 || (ethertype === 0 && version === 0 && frame.length - networkOffset >= 28)) {
    if (frame.length - networkOffset < 28) {
      warnings.push("ARP header is truncated.");
      return result;
    }
    const operationCode = view.getUint16(networkOffset + 6);
    result.transport = "ARP";
    result.networkProtocol = "ARP";
    result.arp = {
      operation: operationCode === 1 ? "Request" : operationCode === 2 ? "Reply" : `Opcode ${operationCode}`,
      senderMac: formatMac(frame, networkOffset + 8),
      senderIp: formatIpv4(view, networkOffset + 14, frame.length),
      targetMac: formatMac(frame, networkOffset + 18),
      targetIp: formatIpv4(view, networkOffset + 24, frame.length),
    };
    result.sourceIp = result.arp.senderIp;
    result.destinationIp = result.arp.targetIp;
    layers.push("ARP");
    return result;
  }

  let ipProtocol = 0;
  let upperOffset = networkOffset;
  let upperEnd = frame.length;

  if (version === 4) {
    if (frame.length - networkOffset < 20) {
      warnings.push("IPv4 header is truncated.");
      return result;
    }
    const headerLength = (frame[networkOffset] & 0x0f) * 4;
    if (headerLength < 20 || networkOffset + headerLength > frame.length) {
      warnings.push("IPv4 header length is invalid.");
      return result;
    }
    const totalLength = view.getUint16(networkOffset + 2);
    ipProtocol = view.getUint8(networkOffset + 9);
    result.sourceIp = formatIpv4(view, networkOffset + 12, frame.length);
    result.destinationIp = formatIpv4(view, networkOffset + 16, frame.length);
    result.networkProtocol = "IPv4";
    upperOffset = networkOffset + headerLength;
    upperEnd = totalLength > 0 ? Math.min(frame.length, networkOffset + totalLength) : frame.length;
    if (totalLength > frame.length - networkOffset) {
      warnings.push("IPv4 total length exceeds captured bytes; decoded available bytes only.");
    }
    layers.push(`IPv4 (TTL ${view.getUint8(networkOffset + 8)})`);
  } else if (version === 6) {
    if (frame.length - networkOffset < 40) {
      warnings.push("IPv6 header is truncated.");
      return result;
    }
    const payloadLength = view.getUint16(networkOffset + 4);
    let nextHeader = view.getUint8(networkOffset + 6);
    result.sourceIp = formatIpv6(view, networkOffset + 8, frame.length);
    result.destinationIp = formatIpv6(view, networkOffset + 24, frame.length);
    result.networkProtocol = "IPv6";
    upperOffset = networkOffset + 40;
    upperEnd = payloadLength > 0 ? Math.min(frame.length, upperOffset + payloadLength) : frame.length;
    layers.push("IPv6");
    let extensionHops = 0;
    while ([0, 43, 44, 60].includes(nextHeader) && extensionHops < 8 && upperOffset + 2 <= upperEnd) {
      layers.push(`IPv6 extension header ${nextHeader}`);
      if (nextHeader === 44) {
        if (upperOffset + 8 > upperEnd) break;
        nextHeader = view.getUint8(upperOffset);
        upperOffset += 8;
      } else {
        const extensionLength = (view.getUint8(upperOffset + 1) + 1) * 8;
        nextHeader = view.getUint8(upperOffset);
        upperOffset += extensionLength;
      }
      extensionHops += 1;
    }
    ipProtocol = nextHeader;
  } else if (ethertype === 0x0806) {
    warnings.push("ARP payload is too short to decode.");
    return result;
  } else {
    warnings.push("Unsupported or malformed network-layer header.");
    return result;
  }

  if (upperOffset >= upperEnd) {
    return result;
  }

  if (ipProtocol === 6) {
    if (upperEnd - upperOffset < 20) {
      warnings.push("TCP header is truncated.");
      return result;
    }
    const dataOffset = (frame[upperOffset + 12] >> 4) * 4;
    if (dataOffset < 20 || upperOffset + dataOffset > upperEnd) {
      warnings.push("TCP data offset is invalid.");
      return result;
    }
    const flagsByte = frame[upperOffset + 13];
    const flagBits: TcpFlagBits = {
      fin: (flagsByte & 0x01) !== 0,
      syn: (flagsByte & 0x02) !== 0,
      rst: (flagsByte & 0x04) !== 0,
      psh: (flagsByte & 0x08) !== 0,
      ack: (flagsByte & 0x10) !== 0,
      urg: (flagsByte & 0x20) !== 0,
      ece: (flagsByte & 0x40) !== 0,
      cwr: (flagsByte & 0x80) !== 0,
      ns: false,
    };
    const flags = [
      flagBits.fin ? "FIN" : "",
      flagBits.syn ? "SYN" : "",
      flagBits.rst ? "RST" : "",
      flagBits.psh ? "PSH" : "",
      flagBits.ack ? "ACK" : "",
      flagBits.urg ? "URG" : "",
      flagBits.ece ? "ECE" : "",
      flagBits.cwr ? "CWR" : "",
      flagBits.ns ? "NS" : "",
    ].filter(Boolean);
    const payloadStart = upperOffset + dataOffset;
    const payloadLength = Math.max(0, upperEnd - payloadStart);
    result.transport = "TCP";
    result.networkProtocol = result.networkProtocol || "TCP";
    result.sourcePort = view.getUint16(upperOffset);
    result.destinationPort = view.getUint16(upperOffset + 2);
    result.payload = frame.slice(payloadStart, payloadStart + Math.min(payloadLength, 8192));
    result.tcp = {
      flags,
      flagBits,
      dataOffset,
      window: view.getUint16(upperOffset + 14),
      sequence: view.getUint32(upperOffset + 4),
      acknowledgement: view.getUint32(upperOffset + 8),
      payloadLength,
    };
    layers.push(`TCP ${result.sourcePort} → ${result.destinationPort}${flags.length ? ` [${flags.join(",")}]` : ""}`);
    if (looksLikeHttp(result.payload)) {
      result.http = parseHttp(result.payload);
      if (result.http) layers.push("HTTP metadata");
    }
    if ([443, 8443, 9443, 993, 995].includes(result.destinationPort || 0) || [443, 8443, 9443].includes(result.sourcePort || 0)) {
      result.tls = parseTls(result.payload);
      if (result.tls) layers.push(`TLS ${result.tls.recordType}`);
    }
  } else if (ipProtocol === 17) {
    if (upperEnd - upperOffset < 8) {
      warnings.push("UDP header is truncated.");
      return result;
    }
    const udpLength = view.getUint16(upperOffset + 4);
    result.transport = "UDP";
    result.networkProtocol = result.networkProtocol || "UDP";
    result.sourcePort = view.getUint16(upperOffset);
    result.destinationPort = view.getUint16(upperOffset + 2);
    result.udp = { length: udpLength };
    const payloadStart = upperOffset + 8;
    const payloadEnd = udpLength >= 8 ? Math.min(upperEnd, upperOffset + udpLength) : upperEnd;
    result.payload = frame.slice(payloadStart, Math.max(payloadStart, payloadEnd));
    layers.push(`UDP ${result.sourcePort} → ${result.destinationPort}`);
    if (result.sourcePort === 53 || result.destinationPort === 53 || result.sourcePort === 5353 || result.destinationPort === 5353 || detectDns(result.payload)) {
      result.dns = parseDns(result.payload);
      if (result.dns) layers.push(`DNS ${result.dns.isResponse ? "response" : "query"}`);
    }
    if (result.sourcePort === 67 || result.destinationPort === 67 || result.sourcePort === 68 || result.destinationPort === 68) {
      result.dhcp = parseDhcp(result.payload);
      if (result.dhcp) layers.push("DHCP/BOOTP");
    }
  } else if (ipProtocol === 1) {
    if (upperEnd - upperOffset < 4) {
      warnings.push("ICMP header is truncated.");
      return result;
    }
    const type = frame[upperOffset];
    const code = frame[upperOffset + 1];
    result.transport = "ICMP";
    result.networkProtocol = result.networkProtocol || "ICMP";
    result.icmp = {
      type,
      code,
      label: ICMP_LABELS[type] || `Type ${type}`,
      payloadLength: Math.max(0, upperEnd - upperOffset - 4),
    };
    result.payload = frame.slice(upperOffset + 4, upperEnd);
    layers.push(`ICMP ${result.icmp.label}`);
  } else {
    layers.push(`IP protocol ${ipProtocol}`);
  }

  return result;
}

function serviceOf(frame: ParsedFrame): { protocol: CapturedPacket["protocol"]; service: string; info: string } {
  if (frame.dns) {
    const label = frame.dns.isResponse
      ? `DNS ${frame.dns.responseCode} ${frame.dns.queryName || "—"}`
      : `DNS query ${frame.dns.queryName || "—"}`;
    return { protocol: "DNS", service: frame.dns.queryType || "DNS", info: label };
  }
  if (frame.http) {
    const request = frame.http.method
      ? `${frame.http.method} ${frame.http.path} ${frame.http.version}`
      : `${frame.http.version} ${frame.http.status}`;
    return {
      protocol: "HTTP",
      service: frame.http.method ? "HTTP request" : "HTTP response",
      info: `${request}${frame.http.host ? ` · Host: ${frame.http.host}` : ""}`,
    };
  }
  if (frame.tls) {
    return {
      protocol: "TLS",
      service: "TLS handshake",
      info: `${frame.tls.handshakeType || frame.tls.recordType}${frame.tls.serverName ? ` · SNI ${frame.tls.serverName}` : ""}`,
    };
  }
  if (frame.dhcp) {
    return {
      protocol: "DHCP",
      service: "DHCP",
      info: `${frame.dhcp.operation}${frame.dhcp.messageType ? ` · ${frame.dhcp.messageType}` : ""}`,
    };
  }
  if (frame.arp) {
    return {
      protocol: "ARP",
      service: "ARP",
      info: `${frame.arp.operation} ${frame.arp.senderIp} → ${frame.arp.targetIp}`,
    };
  }
  if (frame.icmp) {
    return {
      protocol: "ICMP",
      service: "ICMP",
      info: `${frame.icmp.label} (code ${frame.icmp.code})`,
    };
  }
  if (frame.transport === "TCP") {
    const port = frame.destinationPort || frame.sourcePort || 0;
    const services: Record<number, string> = {
      20: "FTP data",
      21: "FTP control",
      22: "SSH",
      23: "Telnet",
      25: "SMTP",
      80: "HTTP",
      110: "POP3",
      143: "IMAP",
      443: "HTTPS",
      445: "SMB",
      587: "SMTP submission",
      993: "IMAPS",
      995: "POP3S",
      1433: "MSSQL",
      3306: "MySQL",
      3389: "RDP",
      5432: "PostgreSQL",
      5900: "VNC",
      8080: "HTTP alternate",
      8443: "HTTPS alternate",
    };
    const service = services[port] || "TCP service";
    return {
      protocol: "TCP",
      service,
      info: `${frame.tcp?.flags.join(",") || "TCP"} · ${frame.sourcePort} → ${frame.destinationPort}`,
    };
  }
  if (frame.transport === "UDP") {
    return {
      protocol: "UDP",
      service: "UDP datagram",
      info: `${frame.sourcePort} → ${frame.destinationPort} · ${frame.payload.length} payload bytes`,
    };
  }
  if (frame.networkProtocol === "IPv6") return { protocol: "IPv6", service: "IPv6", info: "IPv6 packet" };
  return { protocol: "Other", service: "Other", info: "Unparsed packet data" };
}

function buildPacket(frame: Uint8Array, context: PacketContext): CapturedPacket {
  const parsed = parseFrame(frame, context.linkType);
  const identity = serviceOf(parsed);
  const parseWarnings = [...parsed.warnings];
  if (context.capturedLength > context.originalLength) {
    parseWarnings.push("Captured length exceeds original length; using captured length.");
  }
  if (context.capturedLength > PCAP_MAX_PACKET_BYTES) {
    parseWarnings.push("Packet exceeds the decoder byte cap; only the first bytes were decoded.");
  }
  const layers = [...parsed.layers, ...(parseWarnings.length ? [`Warnings: ${parseWarnings.length}`] : [])];
  return {
    id: `pkt-${context.number}`,
    number: context.number,
    timestamp: context.timestamp,
    timestampEpoch: context.timestampEpoch,
    hasTimestamp: context.hasTimestamp,
    sourceIp: parsed.sourceIp,
    destinationIp: parsed.destinationIp,
    sourcePort: parsed.sourcePort,
    destinationPort: parsed.destinationPort,
    transport: parsed.transport,
    protocol: identity.protocol,
    service: identity.service,
    length: context.originalLength,
    capturedLength: context.capturedLength,
    flags: parsed.tcp?.flags || [],
    info: clampText(identity.info, 300),
    layers,
    rawHex: hexBytes(frame),
    hexBytes: Math.min(frame.length, PCAP_HEX_BYTES),
    parseWarnings,
    interfaceId: context.interfaceId,
    tcp: parsed.tcp,
    udp: parsed.udp,
    dns: parsed.dns,
    http: parsed.http,
    tls: parsed.tls,
    icmp: parsed.icmp,
    arp: parsed.arp,
    dhcp: parsed.dhcp,
  };
}

interface ClassicHeader {
  littleEndian: boolean;
  nanoseconds: boolean;
  snapLen: number;
  linkType: number;
}

function readClassicHeader(bytes: Uint8Array): ClassicHeader {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = CLASSIC_MAGICS.find((item) => matchesMagic(bytes, 0, item.bytes)) || CLASSIC_MAGICS[0];
  return {
    littleEndian: magic.littleEndian,
    nanoseconds: magic.nanoseconds,
    snapLen: view.getUint32(16, magic.littleEndian),
    linkType: view.getUint32(20, magic.littleEndian),
  };
}

async function parseClassic(
  bytes: Uint8Array,
  options: ParseCaptureOptions,
  issues: ParseIssue[],
): Promise<Omit<CaptureParseResult, "format" | "fileBytes">> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const header = readClassicHeader(bytes);
  const packets: CapturedPacket[] = [];
  let offset = 24;
  let skipped = 0;
  let truncated = false;
  const linkType = header.linkType & 0xffff;
  const yieldEvery = options.yieldEvery ?? 400;

  while (offset + 16 <= bytes.length) {
    const seconds = view.getUint32(offset, header.littleEndian);
    const fraction = view.getUint32(offset + 4, header.littleEndian);
    const capturedLength = view.getUint32(offset + 8, header.littleEndian);
    const originalLength = view.getUint32(offset + 12, header.littleEndian);
    const recordStart = offset;
    offset += 16;

    if (capturedLength === 0 || capturedLength > PCAP_MAX_PACKET_BYTES || offset + capturedLength > bytes.length) {
      issues.push({
        record: packets.length + skipped + 1,
        message: `Packet record at byte ${recordStart} has invalid captured length ${capturedLength}; parsing stopped safely.`,
      });
      skipped += 1;
      truncated = true;
      break;
    }

    const frame = new Uint8Array(bytes.buffer, bytes.byteOffset + offset, capturedLength);
    offset += capturedLength;
    if (packets.length >= PCAP_MAX_PACKETS) {
      truncated = true;
      skipped += 1;
      continue;
    }
    if (capturedLength > header.snapLen && header.snapLen > 0) {
      issues.push({
        record: packets.length + 1,
        message: `Captured length ${capturedLength} exceeds snap length ${header.snapLen}; decoded available bytes.`,
      });
    }

    const divisor = header.nanoseconds ? 1e9 : 1e6;
    const timestampEpoch = seconds + fraction / divisor;
    const timestamp = epochToIso(timestampEpoch);
    packets.push(
      buildPacket(frame, {
        number: packets.length + 1,
        timestamp,
        timestampEpoch,
        hasTimestamp: Boolean(timestamp),
        capturedLength,
        originalLength,
        linkType,
        interfaceId: 0,
      }),
    );

    if (packets.length % yieldEvery === 0) {
      progress(options, "Decoding packet records", offset, bytes.length);
      await yieldToBrowser();
    }
  }

  if (offset < bytes.length && !truncated) {
    issues.push({ record: packets.length + skipped + 1, message: "Trailing bytes do not form a complete packet record." });
    truncated = true;
  }
  progress(options, "Decoding complete", bytes.length, bytes.length);
  return {
    packets,
    issues,
    skipped,
    truncated,
    parsedBytes: offset,
    linkTypes: [linkTypeLabel(linkType)],
    interfaceCount: 1,
  };
}

function parseTimestampResolution(entry: PcapngInterface): number {
  return entry.timestampUnitSeconds || 1e-6;
}

async function parsePcapng(
  bytes: Uint8Array,
  options: ParseCaptureOptions,
  issues: ParseIssue[],
): Promise<Omit<CaptureParseResult, "format" | "fileBytes">> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const packets: CapturedPacket[] = [];
  let offset = 0;
  let skipped = 0;
  let truncated = false;
  let littleEndian = true;
  let sectionCount = 0;
  let interfaces: PcapngInterface[] = [];
  const seenLinkTypes = new Set<string>();
  const yieldEvery = options.yieldEvery ?? 400;

  while (offset + 12 <= bytes.length) {
    const isSection = isPcapngMagic(bytes, offset);
    if (isSection) {
      const little = bytes[offset + 8] === 0x4d && bytes[offset + 9] === 0x3c && bytes[offset + 10] === 0x2b && bytes[offset + 11] === 0x1a;
      const big = bytes[offset + 8] === 0x1a && bytes[offset + 9] === 0x2b && bytes[offset + 10] === 0x3c && bytes[offset + 11] === 0x4d;
      if (!little && !big) {
        issues.push({ record: packets.length + 1, message: "PCAPNG section byte-order magic is invalid; parsing stopped safely." });
        break;
      }
      littleEndian = little;
      interfaces = [];
      sectionCount += 1;
    }

    const blockType = view.getUint32(offset, littleEndian);
    const blockLength = view.getUint32(offset + 4, littleEndian);
    if (blockLength < 12 || blockLength % 4 !== 0 || offset + blockLength > bytes.length) {
      issues.push({
        record: packets.length + skipped + 1,
        message: `Block at byte ${offset} has invalid length ${blockLength}; parsing stopped safely.`,
      });
      truncated = true;
      break;
    }
    const trailingLength = view.getUint32(offset + blockLength - 4, littleEndian);
    if (trailingLength !== blockLength) {
      issues.push({
        record: packets.length + skipped + 1,
        message: `Block at byte ${offset} has mismatched length fields; parsing stopped safely.`,
      });
      truncated = true;
      break;
    }

    const bodyOffset = offset + 8;
    const bodyEnd = offset + blockLength - 4;

    if (blockType === 0x00000001 && bodyOffset + 8 <= bodyEnd) {
      const linkType = view.getUint16(bodyOffset, littleEndian);
      const snapLen = view.getUint32(bodyOffset + 4, littleEndian);
      const entry: PcapngInterface = {
        linkType,
        snapLen,
        timestampResolution: 6,
        timestampUnitSeconds: 1e-6,
      };
      let cursor = bodyOffset + 8;
      while (cursor + 4 <= bodyEnd) {
        const code = view.getUint16(cursor, littleEndian);
        const length = view.getUint16(cursor + 2, littleEndian);
        cursor += 4;
        const valueEnd = Math.min(cursor + length, bodyEnd);
        if (code === 0) break;
        if (code === 9 && valueEnd > cursor) {
          const raw = view.getUint8(cursor);
          if ((raw & 0x80) === 0) {
            entry.timestampResolution = raw;
            entry.timestampUnitSeconds = 10 ** -raw;
          } else {
            entry.timestampResolution = -(raw & 0x7f);
            entry.timestampUnitSeconds = 2 ** (raw & 0x7f);
          }
        }
        cursor = valueEnd + ((4 - (length % 4)) % 4);
      }
      interfaces.push(entry);
      seenLinkTypes.add(linkTypeLabel(linkType));
    } else if (blockType === 0x00000006 && bodyOffset + 20 <= bodyEnd) {
      const interfaceId = view.getUint32(bodyOffset, littleEndian);
      const timestampHigh = view.getUint32(bodyOffset + 4, littleEndian);
      const timestampLow = view.getUint32(bodyOffset + 8, littleEndian);
      const capturedLength = view.getUint32(bodyOffset + 12, littleEndian);
      const originalLength = view.getUint32(bodyOffset + 16, littleEndian);
      const frameStart = bodyOffset + 20;
      const frameEnd = Math.min(frameStart + capturedLength, bodyEnd);
      const selected = interfaces[interfaceId] || interfaces[0] || { linkType: 1, snapLen: 0, timestampUnitSeconds: 1e-6, timestampResolution: 6 };
      if (interfaces.length === 0) {
        issues.push({ record: packets.length + 1, message: "Enhanced Packet Block found before an Interface Description Block; assumed Ethernet." });
      } else if (!interfaces[interfaceId]) {
        issues.push({ record: packets.length + 1, message: `Packet references unknown interface ${interfaceId}; used interface 0.` });
      }
      if (capturedLength > PCAP_MAX_PACKET_BYTES || capturedLength > frameEnd - frameStart) {
        issues.push({
          record: packets.length + skipped + 1,
          message: `Enhanced Packet Block at byte ${offset} has invalid captured length ${capturedLength}; packet skipped.`,
        });
        skipped += 1;
      } else if (packets.length < PCAP_MAX_PACKETS) {
        const rawTicks = timestampHigh * 4294967296 + timestampLow;
        const timestampEpoch = rawTicks * parseTimestampResolution(selected);
        const timestamp = epochToIso(timestampEpoch);
        const frame = new Uint8Array(bytes.buffer, bytes.byteOffset + frameStart, capturedLength);
        packets.push(
          buildPacket(frame, {
            number: packets.length + 1,
            timestamp,
            timestampEpoch,
            hasTimestamp: Boolean(timestamp),
            capturedLength,
            originalLength,
            linkType: selected.linkType,
            interfaceId,
          }),
        );
      } else {
        truncated = true;
        skipped += 1;
      }
    } else if (blockType === 0x00000003 && bodyOffset + 4 <= bodyEnd) {
      const originalLength = view.getUint32(bodyOffset, littleEndian);
      const frameStart = bodyOffset + 4;
      const frameEnd = Math.min(frameStart + originalLength, bodyEnd);
      const selected = interfaces[0] || { linkType: 1, snapLen: 0, timestampUnitSeconds: 1e-6, timestampResolution: 6 };
      if (originalLength > PCAP_MAX_PACKET_BYTES || originalLength > frameEnd - frameStart) {
        issues.push({
          record: packets.length + skipped + 1,
          message: `Simple Packet Block at byte ${offset} has invalid length ${originalLength}; packet skipped.`,
        });
        skipped += 1;
      } else if (packets.length < PCAP_MAX_PACKETS) {
        const frame = new Uint8Array(bytes.buffer, bytes.byteOffset + frameStart, originalLength);
        packets.push(
          buildPacket(frame, {
            number: packets.length + 1,
            timestamp: "",
            timestampEpoch: 0,
            hasTimestamp: false,
            capturedLength: originalLength,
            originalLength,
            linkType: selected.linkType,
            interfaceId: 0,
          }),
        );
      } else {
        truncated = true;
        skipped += 1;
      }
    }

    offset += blockLength;
    if (packets.length % yieldEvery === 0 && packets.length > 0) {
      progress(options, "Decoding capture blocks", offset, bytes.length);
      await yieldToBrowser();
    }
  }

  if (offset < bytes.length && !truncated) {
    issues.push({ record: packets.length + skipped + 1, message: "Trailing bytes do not form a complete PCAPNG block." });
    truncated = true;
  }
  if (sectionCount === 0) {
    issues.push({ record: 1, message: "No PCAPNG Section Header Block was decoded." });
  }
  progress(options, "Decoding complete", bytes.length, bytes.length);
  return {
    packets,
    issues,
    skipped,
    truncated,
    parsedBytes: offset,
    linkTypes: [...seenLinkTypes],
    interfaceCount: interfaces.length || sectionCount,
  };
}

export async function parseCapture(
  data: ArrayBuffer | Uint8Array,
  options: ParseCaptureOptions = {},
): Promise<CaptureParseResult> {
  const bytes = asUint8Array(data);
  const validation = validateCaptureHeader(bytes);
  if (!validation.valid || !validation.format) {
    return {
      format: "pcap",
      packets: [],
      issues: [{ record: 0, message: validation.reason }],
      skipped: 0,
      truncated: false,
      fileBytes: bytes.length,
      parsedBytes: 0,
      linkTypes: [],
      interfaceCount: 0,
    };
  }
  progress(options, "Validating capture header", 0, bytes.length);
  await yieldToBrowser();
  const issues: ParseIssue[] = [];
  const result =
    validation.format === "pcapng"
      ? await parsePcapng(bytes, options, issues)
      : await parseClassic(bytes, options, issues);
  return {
    format: validation.format,
    ...result,
    fileBytes: bytes.length,
  };
}

export const PCAP_FORMAT_NOTES = [
  "Classic PCAP: microsecond and nanosecond magic variants, little- or big-endian.",
  "PCAPNG: Section Header, Interface Description, Enhanced Packet, and Simple Packet blocks.",
  "Decode support: Ethernet, raw IP, loopback, Linux cooked/cooked v2, IPv4, IPv6, TCP, UDP, ICMP, ARP, DNS, HTTP metadata, TLS handshake metadata, and DHCP/BOOTP.",
  "TLS payloads are never decrypted or reconstructed; only record and handshake metadata are read.",
  "Malformed records are reported as parse issues; packet payload bytes are never executed.",
] as const;

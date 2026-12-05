/**
 * Part 18 — bounded local file inspection.
 *
 * All parsers operate on an in-memory ArrayBuffer. They do not execute file
 * content, load external resources, or decompress object streams.
 */

import type {
  ExifFields,
  FileAnalysis,
  ImageInspection,
  PdfMetadata,
  SignatureMatch,
} from "./types";
import { sha256Bytes } from "./hash";

const MAX_TEXT_METADATA = 240;
const MAX_METADATA_ITEMS = 24;
const MAX_PDF_SCAN_BYTES = 6 * 1024 * 1024;

export function safeDisplay(value: unknown, max = MAX_TEXT_METADATA): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

interface SignatureDefinition {
  label: string;
  mime?: string;
  offset?: number;
  bytes: number[];
}

const SIGNATURE_DEFINITIONS: SignatureDefinition[] = [
  { label: "JPEG image (SOI)", mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { label: "PNG image", mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { label: "GIF image", mime: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] },
  { label: "PDF document", mime: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { label: "ZIP archive", mime: "application/zip", bytes: [0x50, 0x4b, 0x03, 0x04] },
  { label: "Empty ZIP archive", mime: "application/zip", bytes: [0x50, 0x4b, 0x05, 0x06] },
  { label: "GZIP container", mime: "application/gzip", bytes: [0x1f, 0x8b] },
  { label: "BZIP2 container", mime: "application/x-bzip2", bytes: [0x42, 0x5a, 0x68] },
  { label: "XZ container", mime: "application/x-xz", bytes: [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00] },
  { label: "7-Zip archive", mime: "application/x-7z-compressed", bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c] },
  { label: "RAR archive", mime: "application/vnd.rar", bytes: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07] },
  { label: "ELF executable/object", mime: "application/x-elf", bytes: [0x7f, 0x45, 0x4c, 0x46] },
  { label: "PE/DOS executable stub", mime: "application/x-dosexec", bytes: [0x4d, 0x5a] },
  { label: "TIFF image (little-endian)", mime: "image/tiff", bytes: [0x49, 0x49, 0x2a, 0x00] },
  { label: "TIFF image (big-endian)", mime: "image/tiff", bytes: [0x4d, 0x4d, 0x00, 0x2a] },
  { label: "BMP image", mime: "image/bmp", bytes: [0x42, 0x4d] },
  { label: "WebP image", mime: "image/webp", offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] },
  { label: "MP4/ISO BMFF container", mime: "video/mp4", offset: 4, bytes: [0x66, 0x74, 0x79, 0x70] },
  { label: "SQLite database", mime: "application/vnd.sqlite3", bytes: [0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00] },
  { label: "OLE compound document", mime: "application/x-ole-storage", bytes: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] },
  { label: "XML declaration", mime: "application/xml", bytes: [0x3c, 0x3f, 0x78, 0x6d, 0x6c] },
  { label: "HTML markup", mime: "text/html", bytes: [0x3c, 0x21, 0x44, 0x4f, 0x43, 0x54, 0x59, 0x50, 0x45] },
];

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(" ");
}

export function detectSignatures(bytes: Uint8Array): SignatureMatch[] {
  const matches: SignatureMatch[] = [];
  for (const definition of SIGNATURE_DEFINITIONS) {
    const offset = definition.offset ?? 0;
    const start = offset;
    const end = start + definition.bytes.length;
    if (end > bytes.length) continue;
    let equal = true;
    for (let index = 0; index < definition.bytes.length; index += 1) {
      if (bytes[start + index] !== definition.bytes[index]) {
        equal = false;
        break;
      }
    }
    if (!equal) continue;
    matches.push({
      label: definition.label,
      offset: start,
      bytes: toHex(bytes.subarray(start, end)),
    });
    if (matches.length >= MAX_METADATA_ITEMS) break;
  }
  return matches;
}

function signatureMime(matches: SignatureMatch[]): string {
  for (const match of matches) {
    const definition = SIGNATURE_DEFINITIONS.find((item) => item.label === match.label);
    if (definition?.mime) return definition.mime;
  }
  return "";
}

function bytesToLatin1(bytes: Uint8Array): string {
  if (typeof TextDecoder !== "undefined") {
    try {
      return new TextDecoder("iso-8859-1").decode(bytes);
    } catch {
      // Fall through to the manual decoder.
    }
  }
  let text = "";
  for (let index = 0; index < bytes.length; index += 1) {
    text += String.fromCharCode(bytes[index]);
  }
  return text;
}

function u16be(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function u32be(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function u32le(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset + 3] << 24) | (bytes[offset + 2] << 16) | (bytes[offset + 1] << 8) | bytes[offset]) >>> 0;
}

const ORIENTATION_LABELS: Record<number, string> = {
  1: "Normal",
  2: "Mirrored horizontal",
  3: "Rotated 180°",
  4: "Mirrored vertical",
  5: "Mirrored horizontal, rotated 270°",
  6: "Rotated 90° clockwise",
  7: "Mirrored horizontal, rotated 90°",
  8: "Rotated 270° clockwise",
};

type TagValue = string | number | number[];

class TiffReader {
  private readonly view: DataView;
  private readonly little: boolean;
  private readonly visited = new Set<number>();

  constructor(private readonly bytes: Uint8Array, private readonly base: number, length: number) {
    if (base + 6 > bytes.length) throw new Error("Truncated TIFF header.");
    const marker = bytesToLatin1(bytes.subarray(base, base + 2));
    if (marker !== "II" && marker !== "MM") throw new Error("Unsupported TIFF byte order.");
    this.little = marker === "II";
    this.view = new DataView(bytes.buffer, bytes.byteOffset + base, Math.max(0, Math.min(length, bytes.length - base)));
    const magic = this.u16(2);
    if (magic !== 42) throw new Error("Unsupported TIFF magic value.");
  }

  private u16(offset: number): number {
    return this.view.getUint16(offset, this.little);
  }

  private u32(offset: number): number {
    return this.view.getUint32(offset, this.little);
  }

  private i32(offset: number): number {
    return this.view.getInt32(offset, this.little);
  }

  private typeSize(type: number): number {
    return { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 }[type] ?? 0;
  }

  private readAscii(offset: number, count: number): string {
    const end = Math.min(offset + count, this.view.byteLength);
    if (end <= offset) return "";
    const raw = this.bytes.subarray(this.base + offset, this.base + end);
    const zero = raw.indexOf(0);
    const text = bytesToLatin1(zero >= 0 ? raw.subarray(0, zero) : raw);
    return safeDisplay(text);
  }

  private readValue(entryOffset: number): TagValue | null {
    const type = this.u16(entryOffset + 2);
    const count = this.u32(entryOffset + 4);
    if (count === 0 || count > 64) return null;
    const size = this.typeSize(type);
    if (size === 0) return null;
    const total = size * count;
    const inline = total <= 4;
    const valueOffset = inline ? entryOffset + 8 : this.u32(entryOffset + 8);
    if (valueOffset + total > this.view.byteLength) return null;

    if (type === 2) return this.readAscii(valueOffset, count);
    if (type === 5 || type === 10) {
      const values: number[] = [];
      for (let index = 0; index < count; index += 1) {
        const offset = valueOffset + index * 8;
        const numerator = type === 5 ? this.u32(offset) : this.i32(offset);
        const denominator = type === 5 ? this.u32(offset + 4) : this.i32(offset + 4);
        if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
          values.push(0);
        } else {
          values.push(Math.round((numerator / denominator) * 1e6) / 1e6);
        }
      }
      return values;
    }

    const values: number[] = [];
    for (let index = 0; index < count; index += 1) {
      const offset = valueOffset + index * size;
      if (type === 1 || type === 6 || type === 7) values.push(this.view.getUint8(offset));
      else if (type === 3 || type === 8) values.push(this.view.getUint16(offset, this.little));
      else if (type === 4 || type === 9 || type === 11) {
        values.push(type === 9 ? this.i32(offset) : this.u32(offset));
      } else if (type === 12) values.push(this.view.getFloat64(offset, this.little));
      else return null;
    }
    return count === 1 ? values[0] : values;
  }

  firstIfdOffset(): number {
    return this.u32(4);
  }

  readIfd(offset: number, target: ExifFields, depth: number): void {
    if (depth > 2 || offset <= 0 || offset + 2 > this.view.byteLength || this.visited.has(offset)) return;
    this.visited.add(offset);
    const count = Math.min(this.u16(offset), 128);
    for (let index = 0; index < count; index += 1) {
      const entryOffset = offset + 2 + index * 12;
      if (entryOffset + 12 > this.view.byteLength) return;
      const tag = this.u16(entryOffset);
      const value = this.readValue(entryOffset);
      if (value === null) continue;
      this.applyTag(tag, value, target, depth);
    }
  }

  private applyTag(tag: number, value: TagValue, target: ExifFields, depth: number): void {
    const text = typeof value === "string" ? value : undefined;
    const number = typeof value === "number" ? value : undefined;
    switch (tag) {
      case 0x0100: if (number) target.imageWidth = number; break;
      case 0x0101: if (number) target.imageHeight = number; break;
      case 0x010f: if (text) target.make = text; break;
      case 0x0110: if (text) target.model = text; break;
      case 0x0112: if (number) target.orientation = ORIENTATION_LABELS[number] ?? `Unknown (${number})`; break;
      case 0x0131: if (text) target.software = text; break;
      case 0x0132: if (text) target.dateTime = text; break;
      case 0x013b: if (text) target.artist = text; break;
      case 0x8298: if (text) target.copyright = text; break;
      case 0x8769: if (number) this.readIfd(number, target, depth + 1); break;
      case 0x8825: if (number) this.readGpsIfd(number, target); break;
      case 0x829a: if (typeof value === "number") target.exposureTime = `${value} s`; break;
      case 0x829d: if (typeof value === "number") target.fNumber = `f/${value}`; break;
      case 0x8827: if (typeof value === "number") target.iso = String(value); break;
      case 0x9003: if (text) target.dateTimeOriginal = text; break;
      case 0x9004: if (text) target.dateTimeDigitized = text; break;
      case 0x920a: if (typeof value === "number") target.focalLength = `${value} mm`; break;
      case 0xa002: if (number) target.imageWidth = number; break;
      case 0xa003: if (number) target.imageHeight = number; break;
      case 0xa405: if (number) target.focalLength35mm = `${number} mm`; break;
      default: break;
    }
  }

  private readGpsIfd(offset: number, target: ExifFields): void {
    if (offset <= 0 || offset + 2 > this.view.byteLength || this.visited.has(offset)) return;
    this.visited.add(offset);
    const count = Math.min(this.u16(offset), 64);
    const values = new Map<number, TagValue>();
    for (let index = 0; index < count; index += 1) {
      const entryOffset = offset + 2 + index * 12;
      if (entryOffset + 12 > this.view.byteLength) return;
      const value = this.readValue(entryOffset);
      if (value !== null) values.set(this.u16(entryOffset), value);
    }
    const refs = {
      lat: typeof values.get(0x0001) === "string" ? String(values.get(0x0001)) : "N",
      lon: typeof values.get(0x0003) === "string" ? String(values.get(0x0003)) : "E",
    };
    const latitude = toDms(values.get(0x0002), refs.lat);
    const longitude = toDms(values.get(0x0004), refs.lon);
    if (latitude !== undefined) target.gpsLatitude = latitude;
    if (longitude !== undefined) target.gpsLongitude = longitude;
    const altitude = typeof values.get(0x0006) === "number" ? values.get(0x0006) as number : undefined;
    if (altitude !== undefined) {
      target.gpsAltitude = values.get(0x0005) === 1 ? -altitude : altitude;
    }
    if (typeof values.get(0x001d) === "string") target.gpsDate = String(values.get(0x001d));
  }
}

function toDms(value: TagValue | undefined, ref: string): number | undefined {
  if (!Array.isArray(value) || value.length < 3) return undefined;
  const decimal = value[0] + value[1] / 60 + value[2] / 3600;
  if (!Number.isFinite(decimal)) return undefined;
  return /^[SW]$/i.test(ref) ? -decimal : decimal;
}

function parseTiff(bytes: Uint8Array, start: number, length: number): ExifFields {
  const fields: ExifFields = {};
  try {
    const reader = new TiffReader(bytes, start, length);
    reader.readIfd(reader.firstIfdOffset(), fields, 0);
  } catch {
    // Return any fields recovered before the malformed section.
  }
  return fields;
}

function hasAnyValue(fields: ExifFields): boolean {
  return Object.values(fields).some((value) => value !== undefined && value !== "");
}

function parseJpeg(bytes: Uint8Array, exif: ExifFields, checks: string[], warnings: string[]): { width?: number; height?: number; exifPresent: boolean } {
  let offset = 2;
  let segments = 0;
  let width: number | undefined;
  let height: number | undefined;
  let exifPresent = false;
  while (offset + 4 <= bytes.length && segments < 512) {
    if (bytes[offset] !== 0xff) {
      warnings.push("Unexpected byte encountered while walking JPEG segments; parsing stopped.");
      break;
    }
    while (bytes[offset] === 0xff && offset < bytes.length) offset += 1;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xd9) {
      checks.push("JPEG end-of-image marker present.");
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) {
      warnings.push("JPEG segment length is truncated.");
      break;
    }
    const length = u16be(bytes, offset);
    if (length < 2 || offset + length > bytes.length) {
      warnings.push("JPEG segment declares length beyond the file boundary.");
      break;
    }
    const dataStart = offset + 2;
    const dataEnd = offset + length;
    if (marker === 0xe1 && dataStart + 6 <= dataEnd && bytesToLatin1(bytes.subarray(dataStart, dataStart + 5)) === "Exif\0") {
      exifPresent = true;
      Object.assign(exif, parseTiff(bytes, dataStart + 6, dataEnd - dataStart - 6));
    }
    const isSof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf);
    if (isSof && dataStart + 7 <= dataEnd) {
      height = u16be(bytes, dataStart + 1);
      width = u16be(bytes, dataStart + 3);
    }
    if (marker === 0xda) {
      checks.push("Start-of-scan marker reached; entropy-coded data was not decoded.");
      break;
    }
    offset = dataEnd;
    segments += 1;
  }
  return { width, height, exifPresent };
}

function parsePng(bytes: Uint8Array, exif: ExifFields, checks: string[], warnings: string[]): { width?: number; height?: number; exifPresent: boolean } {
  let offset = 8;
  let chunks = 0;
  let width: number | undefined;
  let height: number | undefined;
  let exifPresent = false;
  let sawEnd = false;
  while (offset + 12 <= bytes.length && chunks < 2048) {
    const length = u32be(bytes, offset);
    const type = bytesToLatin1(bytes.subarray(offset + 4, offset + 8));
    if (length > bytes.length - offset - 12) {
      warnings.push(`PNG chunk ${safeDisplay(type, 12)} declares length beyond the file boundary.`);
      break;
    }
    const dataStart = offset + 8;
    if (type === "IHDR" && length >= 8) {
      width = u32be(bytes, dataStart);
      height = u32be(bytes, dataStart + 4);
    }
    if (type === "eXIf" && length >= 8) {
      exifPresent = true;
      Object.assign(exif, parseTiff(bytes, dataStart, length));
    }
    if (type === "IEND") sawEnd = true;
    offset = dataStart + length + 4;
    chunks += 1;
  }
  if (sawEnd) checks.push("PNG IEND chunk present; CRC values were not recomputed.");
  else warnings.push("PNG IEND chunk was not reached; the container may be truncated.");
  return { width, height, exifPresent };
}

function parseWebp(bytes: Uint8Array, exif: ExifFields, checks: string[], warnings: string[]): { width?: number; height?: number; exifPresent: boolean } {
  let offset = 12;
  let width: number | undefined;
  let height: number | undefined;
  let exifPresent = false;
  let chunks = 0;
  while (offset + 8 <= bytes.length && chunks < 256) {
    const type = bytesToLatin1(bytes.subarray(offset, offset + 4));
    const size = u32le(bytes, offset + 4);
    const dataStart = offset + 8;
    if (size > bytes.length - dataStart) {
      warnings.push(`WebP chunk ${safeDisplay(type, 12)} declares size beyond the file boundary.`);
      break;
    }
    if (type === "EXIF") {
      exifPresent = true;
      Object.assign(exif, parseTiff(bytes, dataStart, size));
    } else if (type === "VP8X" && size >= 10) {
      width = 1 + (bytes[dataStart + 4] | (bytes[dataStart + 5] << 8) | (bytes[dataStart + 6] << 16));
      height = 1 + (bytes[dataStart + 7] | (bytes[dataStart + 8] << 8) | (bytes[dataStart + 9] << 16));
    } else if (type === "VP8L" && size >= 5) {
      const b0 = bytes[dataStart + 1];
      const b1 = bytes[dataStart + 2];
      const b2 = bytes[dataStart + 3];
      const b3 = bytes[dataStart + 4];
      width = 1 + ((b1 & 0x3f) << 8 | b0);
      height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    } else if (type === "VP8 " && size >= 10) {
      width = u16be(bytes, dataStart + 6) & 0x3fff;
      height = u16be(bytes, dataStart + 8) & 0x3fff;
    }
    offset = dataStart + size + (size % 2);
    chunks += 1;
  }
  checks.push("WebP RIFF chunk walk completed; payload data was not decoded.");
  return { width, height, exifPresent };
}

function imageFormat(bytes: Uint8Array, matches: SignatureMatch[]): string {
  const labels = matches.map((match) => match.label);
  if (labels.some((label) => label.startsWith("JPEG"))) return "JPEG";
  if (labels.some((label) => label.startsWith("PNG"))) return "PNG";
  if (labels.some((label) => label.startsWith("GIF"))) return "GIF";
  if (labels.some((label) => label.startsWith("WebP"))) return "WebP";
  if (labels.some((label) => label.startsWith("TIFF"))) return "TIFF";
  if (labels.some((label) => label.startsWith("BMP"))) return "BMP";
  if (bytesToLatin1(bytes.subarray(0, 2)) === "II" || bytesToLatin1(bytes.subarray(0, 2)) === "MM") return "TIFF";
  return "";
}

export function inspectImage(bytes: Uint8Array, matches: SignatureMatch[]): ImageInspection | undefined {
  const format = imageFormat(bytes, matches);
  if (!format) return undefined;
  const exif: ExifFields = {};
  const checks: string[] = [];
  const limitations: string[] = [
    "Embedded metadata is producer-controlled; absence does not prove removal or manipulation.",
    "EXIF GPS coordinates are reported only when present and are not independently verified.",
    "Pixel content was not decoded for manipulation or authenticity analysis.",
  ];
  let exifPresent = false;
  let width: number | undefined;
  let height: number | undefined;

  if (format === "JPEG") ({ width, height, exifPresent } = parseJpeg(bytes, exif, checks, limitations));
  else if (format === "PNG") ({ width, height, exifPresent } = parsePng(bytes, exif, checks, limitations));
  else if (format === "WebP") ({ width, height, exifPresent } = parseWebp(bytes, exif, checks, limitations));
  else if (format === "TIFF") {
    Object.assign(exif, parseTiff(bytes, 0, bytes.length));
    exifPresent = hasAnyValue(exif);
    width = exif.imageWidth;
    height = exif.imageHeight;
    checks.push("TIFF image file directory was read without decompressing image strips.");
  } else if (format === "GIF") {
    width = u16be(bytes, 6);
    height = u16be(bytes, 8);
    checks.push("GIF logical screen dimensions read from the header.");
  } else if (format === "BMP") {
    width = bytes.length >= 22 ? (bytes[18] | (bytes[19] << 8) | (bytes[20] << 16) | (bytes[21] << 24)) : undefined;
    height = bytes.length >= 26 ? (bytes[22] | (bytes[23] << 8) | (bytes[24] << 16) | (bytes[25] << 24)) : undefined;
    checks.push("BMP DIB header dimensions read from the file header.");
  }

  const embeddedTimestampCount = [exif.dateTime, exif.dateTimeOriginal, exif.dateTimeDigitized, exif.gpsDate].filter(Boolean).length;
  if (!exifPresent) {
    limitations.push("No EXIF block or readable EXIF fields were found in the inspected segments.");
  }
  return {
    format,
    width,
    height,
    exif,
    exifBlockPresent: exifPresent,
    embeddedTimestampCount,
    structureChecks: checks,
    limitations,
  };
}

function readPdfString(text: string, start: number): { value: string; end: number } | null {
  let index = start;
  while (/\s/.test(text[index] ?? "")) index += 1;
  if (text[index] === "(") {
    let depth = 1;
    let escaped = false;
    let raw = "";
    index += 1;
    while (index < text.length && depth > 0) {
      const char = text[index];
      if (escaped) {
        const map: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
        raw += map[char] ?? char;
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === "(") {
        depth += 1;
        raw += char;
      } else if (char === ")") {
        depth -= 1;
        if (depth > 0) raw += char;
      } else {
        raw += char;
      }
      index += 1;
    }
    if (depth !== 0) return null;
    return { value: decodePdfText(raw), end: index };
  }
  if (text[index] === "<" && text[index + 1] !== "<") {
    const close = text.indexOf(">", index + 1);
    if (close < 0) return null;
    const hex = text.slice(index + 1, close).replace(/\s/g, "");
    if (/^(feff|fffe)/i.test(hex) && hex.length % 4 === 0) {
      const codes: number[] = [];
      for (let pos = 0; pos + 4 <= hex.length && codes.length < 1024; pos += 4) {
        codes.push(parseInt(hex.slice(pos, pos + 4), 16));
      }
      return { value: safeDisplay(String.fromCharCode(...codes)), end: close + 1 };
    }
    let raw = "";
    for (let pos = 0; pos + 1 < hex.length; pos += 2) {
      raw += String.fromCharCode(parseInt(hex.slice(pos, pos + 2), 16));
    }
    return { value: safeDisplay(raw), end: close + 1 };
  }
  let raw = "";
  while (index < text.length && !/[\s<>[\]()/]/.test(text[index])) {
    raw += text[index];
    index += 1;
  }
  return raw ? { value: safeDisplay(raw), end: index } : null;
}

function decodePdfText(value: string): string {
  if (/^[\u0000-\u001f]*\u00fe\u00ff/.test(value) && value.length % 2 === 0) {
    const codes: number[] = [];
    for (let index = 2; index + 1 < value.length && codes.length < 1024; index += 2) {
      codes.push((value.charCodeAt(index) << 8) | value.charCodeAt(index + 1));
    }
    return safeDisplay(String.fromCharCode(...codes));
  }
  return safeDisplay(value);
}

function pdfValue(text: string, key: string): string | undefined {
  const needle = `/${key}`;
  let from = 0;
  while (from < text.length) {
    const index = text.indexOf(needle, from);
    if (index < 0) return undefined;
    const after = index + needle.length;
    if (!/[\s(<]/.test(text[after] ?? "")) {
      from = after;
      continue;
    }
    const parsed = readPdfString(text, after);
    if (parsed?.value) return parsed.value;
    from = after;
  }
  return undefined;
}

export function inspectPdf(bytes: Uint8Array): PdfMetadata {
  const headLength = Math.min(bytes.length, Math.floor(MAX_PDF_SCAN_BYTES * 0.67));
  const tailLength = Math.min(bytes.length - headLength, Math.floor(MAX_PDF_SCAN_BYTES * 0.33));
  const head = bytesToLatin1(bytes.subarray(0, headLength));
  const tail = tailLength > 0 ? bytesToLatin1(bytes.subarray(bytes.length - tailLength)) : "";
  const text = `${head}\n${tail}`;
  const metadata: PdfMetadata = {
    title: pdfValue(text, "Title"),
    author: pdfValue(text, "Author"),
    subject: pdfValue(text, "Subject"),
    creator: pdfValue(text, "Creator"),
    producer: pdfValue(text, "Producer"),
    creationDate: pdfValue(text, "CreationDate"),
    modDate: pdfValue(text, "ModDate"),
    keywords: pdfValue(text, "Keywords"),
    xmpPresent: /xmpmeta|xmlns:xmp=/i.test(text),
    limitation: "Only uncompressed document-information strings in the scanned bytes were read; object streams, XMP packets, signatures, and page content were not parsed.",
  };
  return metadata;
}

export async function analyzeFile(file: File, bytes: Uint8Array, sha256Override?: string): Promise<FileAnalysis> {
  const signatures = detectSignatures(bytes);
  const sniffed = signatureMime(signatures);
  const browserMime = safeDisplay(file.type, 120);
  const genericMime = !browserMime || browserMime === "application/octet-stream";
  const mimeType = genericMime ? sniffed || "application/octet-stream" : browserMime;
  const normalizedName = safeDisplay(file.name || "unnamed-file", 240);
  const dot = normalizedName.lastIndexOf(".");
  const extension = dot > 0 ? normalizedName.slice(dot + 1).toLowerCase() : "";
  const sha256 = sha256Override ?? (await sha256Bytes(bytes));
  const warnings: string[] = [];
  const integrityNotes: string[] = [];

  if (!signatures.length) {
    warnings.push("No known file signature matched the leading bytes. Treat format identification as unverified.");
  }
  if (sniffed && browserMime && browserMime !== sniffed && !genericMime) {
    warnings.push(`Browser-reported MIME (${browserMime}) differs from the detected signature (${sniffed}).`);
  }
  if (extension && sniffed) {
    const expected: Record<string, string[]> = {
      jpg: ["image/jpeg"], jpeg: ["image/jpeg"], png: ["image/png"], gif: ["image/gif"],
      webp: ["image/webp"], tif: ["image/tiff"], tiff: ["image/tiff"], pdf: ["application/pdf"],
      gz: ["application/gzip"], zip: ["application/zip", "application/x-zip-compressed"],
    };
    const allowed = expected[extension];
    if (allowed && !allowed.includes(sniffed)) {
      integrityNotes.push(`Extension .${extension} does not match the detected signature (${sniffed || "unknown"}).`);
    }
  }

  const filesystemModifiedAt = Number.isFinite(file.lastModified) && file.lastModified > 0
    ? new Date(file.lastModified).toISOString()
    : null;
  integrityNotes.push(
    "Filesystem modified time comes from the File API and may reflect local settings, copying, or deliberate alteration.",
  );

  const analysis: FileAnalysis = {
    fileName: normalizedName,
    extension,
    mimeType,
    mimeSource: genericMime ? (sniffed ? "signature" : "unknown") : "browser",
    size: bytes.byteLength,
    filesystemModifiedAt,
    sha256,
    signatures,
    integrityNotes,
    warnings,
  };

  const image = inspectImage(bytes, signatures);
  if (image) analysis.image = image;
  if (signatures.some((match) => match.label === "PDF document") || extension === "pdf") {
    const pdf = inspectPdf(bytes);
    analysis.pdf = pdf;
    if (!signatures.some((match) => match.label === "PDF document")) {
      warnings.push("A .pdf extension was supplied but the PDF header signature was not found.");
    }
    const tail = bytesToLatin1(bytes.subarray(Math.max(0, bytes.length - 2048)));
    if (tail.includes("%%EOF")) integrityNotes.push("PDF end-of-file marker found in the scanned tail.");
    else warnings.push("PDF end-of-file marker was not found in the scanned tail.");
  }
  return analysis;
}

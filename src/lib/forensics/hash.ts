/** Part 18 — local SHA-256 helpers backed by the browser Web Crypto API. */

import { MAX_EVIDENCE_FILE_BYTES } from "./types";

const SHA256_PATTERN = /^[a-fA-F0-9]{64}$/;

export function isSha256(value: string): boolean {
  return SHA256_PATTERN.test(value.trim());
}

export function normalizeSha256(value: string): string {
  return value.trim().toLowerCase();
}

export function formatSha256(value: string): string {
  const normalized = normalizeSha256(value);
  return normalized.length === 64 ? `${normalized.slice(0, 32)}…${normalized.slice(-16)}` : normalized || "—";
}

export async function sha256Bytes(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle.digest !== "function") {
    throw new Error("This browser does not provide the Web Crypto SHA-256 API.");
  }
  const input = bytes instanceof Uint8Array ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes;
  const digest = await subtle.digest("SHA-256", input as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function sha256Text(text: string): Promise<string> {
  return sha256Bytes(new TextEncoder().encode(text));
}

export interface HashedFile {
  bytes: Uint8Array;
  sha256: string;
}

/**
 * Reads the file once into browser memory. Nothing is uploaded or persisted.
 * The size cap prevents an accidental multi-gigabyte allocation.
 */
export async function hashFile(file: File): Promise<HashedFile> {
  if (file.size <= 0) throw new Error("The selected file is empty.");
  if (file.size > MAX_EVIDENCE_FILE_BYTES) {
    throw new Error(
      `File exceeds the ${Math.round(MAX_EVIDENCE_FILE_BYTES / (1024 * 1024))} MB browser analysis limit.`,
    );
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { bytes, sha256: await sha256Bytes(bytes) };
}

export function compareHashes(reference: string, observed: string): "match" | "mismatch" | "invalid_reference" {
  if (!isSha256(reference) || !isSha256(observed)) return "invalid_reference";
  return normalizeSha256(reference) === normalizeSha256(observed) ? "match" : "mismatch";
}

/** Part 18 — local-only case state with bounded, validated browser storage. */

import { z } from "zod";
import {
  CASE_PRIORITIES,
  CASE_STATUSES,
  CUSTODY_ACTIONS,
  EVIDENCE_TYPES,
  HASH_VERIFICATION_STATES,
  INVESTIGATION_TYPES,
  type CustodyEntry,
  type ForensicState,
} from "./types";

const STORAGE_KEY = "forensics:lab:v1";
const MAX_CASES = 200;
const MAX_EVIDENCE = 2000;
const MAX_OBSERVATIONS = 5000;
const MAX_CUSTODY = 10000;

const shortText = (max: number) => z.string().trim().min(1, "Required.").max(max, `Maximum ${max} characters.`);
const noteText = (max: number) => z.string().trim().max(max, `Maximum ${max} characters.`);
const isoDateTime = z.string().refine((value) => /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)), {
  message: "Enter a valid ISO date and time.",
});

const signatureSchema = z.object({
  label: z.string().max(180),
  offset: z.number().int().nonnegative(),
  bytes: z.string().max(500),
});

const exifSchema = z.object({
  make: z.string().optional(), model: z.string().optional(), artist: z.string().optional(),
  copyright: z.string().optional(), dateTime: z.string().optional(), dateTimeOriginal: z.string().optional(),
  dateTimeDigitized: z.string().optional(), orientation: z.string().optional(), exposureTime: z.string().optional(),
  fNumber: z.string().optional(), iso: z.string().optional(), focalLength: z.string().optional(),
  focalLength35mm: z.string().optional(), software: z.string().optional(),
  imageWidth: z.number().optional(), imageHeight: z.number().optional(),
  gpsLatitude: z.number().optional(), gpsLongitude: z.number().optional(), gpsAltitude: z.number().optional(),
  gpsDate: z.string().optional(),
});

const analysisSchema = z.object({
  fileName: z.string().max(240),
  extension: z.string().max(40),
  mimeType: z.string().max(120),
  mimeSource: z.enum(["browser", "signature", "unknown"]),
  size: z.number().nonnegative(),
  filesystemModifiedAt: z.string().nullable(),
  sha256: z.string().regex(/^[a-fA-F0-9]{64}$/),
  signatures: z.array(signatureSchema).max(24),
  image: z.object({
    format: z.string().max(40),
    width: z.number().optional(), height: z.number().optional(),
    exif: exifSchema,
    exifBlockPresent: z.boolean(),
    embeddedTimestampCount: z.number().int().nonnegative(),
    structureChecks: z.array(z.string().max(400)).max(30),
    limitations: z.array(z.string().max(400)).max(30),
  }).optional(),
  pdf: z.object({
    title: z.string().optional(), author: z.string().optional(), subject: z.string().optional(),
    creator: z.string().optional(), producer: z.string().optional(), creationDate: z.string().optional(),
    modDate: z.string().optional(), keywords: z.string().optional(),
    xmpPresent: z.boolean(), limitation: z.string().max(500),
  }).optional(),
  integrityNotes: z.array(z.string().max(500)).max(30),
  warnings: z.array(z.string().max(500)).max(30),
});

const caseSchema = z.object({
  id: shortText(120),
  caseId: shortText(60),
  title: shortText(180),
  description: noteText(5000),
  investigationType: z.enum(INVESTIGATION_TYPES),
  priority: z.enum(CASE_PRIORITIES),
  status: z.enum(CASE_STATUSES),
  examiner: noteText(120),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  notes: noteText(8000),
  simulated: z.boolean(),
});

const observationSchema = z.object({
  id: shortText(120),
  caseId: shortText(120),
  occurredAt: isoDateTime,
  author: noteText(120),
  note: shortText(4000),
  sourceReference: noteText(240),
  createdAt: isoDateTime,
  simulated: z.boolean(),
});

const evidenceSchema = z.object({
  id: shortText(120),
  caseId: shortText(120),
  evidenceId: shortText(60),
  name: shortText(180),
  evidenceType: z.enum(EVIDENCE_TYPES),
  originalFileName: noteText(240),
  fileSize: z.number().nonnegative().nullable(),
  fileFormat: noteText(80),
  mimeType: noteText(120),
  sha256: z.string().regex(/^[a-fA-F0-9]{64}$/),
  acquiredAt: isoDateTime,
  source: noteText(240),
  notes: noteText(6000),
  verification: z.enum(HASH_VERIFICATION_STATES),
  verificationDetail: noteText(500),
  analysis: analysisSchema.nullable(),
  simulated: z.boolean(),
  createdAt: isoDateTime,
});

const custodySchema = z.object({
  id: shortText(120),
  caseId: shortText(120),
  evidenceId: shortText(120),
  action: z.enum(CUSTODY_ACTIONS),
  receivedBy: noteText(120),
  previousCustodian: noteText(120),
  newCustodian: noteText(120),
  occurredAt: isoDateTime,
  notes: noteText(4000),
  createdAt: isoDateTime,
  sequence: z.number().int().nonnegative(),
  previousHash: z.string().max(64),
  recordHash: z.string().max(64),
  simulated: z.boolean(),
});

export const forensicStateSchema = z.object({
  cases: z.array(caseSchema).max(MAX_CASES),
  observations: z.array(observationSchema).max(MAX_OBSERVATIONS),
  evidence: z.array(evidenceSchema).max(MAX_EVIDENCE),
  custody: z.array(custodySchema).max(MAX_CUSTODY),
});

export const EMPTY_FORENSIC_STATE: ForensicState = {
  cases: [],
  observations: [],
  evidence: [],
  custody: [],
};

export function createId(): string {
  const webCrypto = typeof globalThis !== "undefined" ? globalThis.crypto : null;
  if (webCrypto && typeof webCrypto.randomUUID === "function") return webCrypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === "function") webCrypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function createDisplayId(prefix: string, existing: string[]): string {
  const used = new Set(existing);
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const bytes = new Uint8Array(2);
    if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
    else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
    const suffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
    const candidate = `${prefix}-${date}-${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${prefix}-${date}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

export function createCaseId(existing: string[] = []): string {
  return createDisplayId("CASE", existing);
}

export function createEvidenceId(existing: string[] = []): string {
  return createDisplayId("EVD", existing);
}

function dedupeById<T extends { id: string }>(items: T[], limit: number): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (!item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
    if (result.length >= limit) break;
  }
  return result;
}

export function readLocalState(): ForensicState {
  if (typeof window === "undefined") return EMPTY_FORENSIC_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_FORENSIC_STATE;
    const parsed = forensicStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return EMPTY_FORENSIC_STATE;
    return {
      cases: dedupeById(parsed.data.cases, MAX_CASES),
      observations: dedupeById(parsed.data.observations, MAX_OBSERVATIONS),
      evidence: dedupeById(parsed.data.evidence, MAX_EVIDENCE),
      custody: dedupeById(parsed.data.custody, MAX_CUSTODY),
    };
  } catch {
    return EMPTY_FORENSIC_STATE;
  }
}

export function writeLocalState(state: ForensicState): string | null {
  if (typeof window === "undefined") return "Browser storage is unavailable.";
  try {
    const normalized = forensicStateSchema.parse({
      cases: dedupeById(state.cases, MAX_CASES),
      observations: dedupeById(state.observations, MAX_OBSERVATIONS),
      evidence: dedupeById(state.evidence, MAX_EVIDENCE),
      custody: dedupeById(state.custody, MAX_CUSTODY),
    });
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    return null;
  } catch {
    return "Could not save investigation records to this browser. Changes remain in this session only.";
  }
}

export function clearLocalState(): void {
  if (typeof window !== "undefined") window.localStorage.removeItem(STORAGE_KEY);
}

export function mergeForensicStates(base: ForensicState, incoming: ForensicState): ForensicState {
  const merge = <T extends { id: string }>(left: T[], right: T[], limit: number) =>
    dedupeById([...right, ...left], limit);
  return {
    cases: merge(base.cases, incoming.cases, MAX_CASES),
    observations: merge(base.observations, incoming.observations, MAX_OBSERVATIONS),
    evidence: merge(base.evidence, incoming.evidence, MAX_EVIDENCE),
    custody: merge(base.custody, incoming.custody, MAX_CUSTODY),
  };
}

export function custodyNeedsRehash(entry: CustodyEntry): boolean {
  return !/^[a-fA-F0-9]{64}$/.test(entry.recordHash);
}

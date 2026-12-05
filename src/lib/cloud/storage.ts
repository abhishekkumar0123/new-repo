import type { SupabaseClient } from "@supabase/supabase-js";
import {
  analysisRunSchema,
  analyzedFindingSchema,
  cloudStateSchema,
} from "./schema";
import type {
  AnalysisRun,
  AnalyzedFinding,
  CloudState,
  StorageMode,
} from "./types";
import { asArray } from "./utils";

const STORAGE_KEY = "cloud-security:state:v1";
const MAX_FINDINGS = 5000;
const MAX_RUNS = 200;

export const EMPTY_CLOUD_STATE: CloudState = { findings: [], runs: [] };

export const HIDDEN_CLOUD_STORAGE_MESSAGE =
  "Analyses are private to this browser unless you sign in to a site account. Do not upload credentials or sensitive configuration. Raw uploaded JSON is never stored.";

/** UUID strings work both locally and as primary keys in Supabase. */
export function createCloudId() {
  const webCrypto = typeof globalThis !== "undefined" ? globalThis.crypto : null;
  if (webCrypto && typeof webCrypto.randomUUID === "function") {
    return webCrypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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

export function normalizeCloudState(state: CloudState): CloudState {
  return {
    findings: dedupeById(state.findings, MAX_FINDINGS),
    runs: dedupeById(state.runs, MAX_RUNS).sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    ),
  };
}

export function readLocalState(): CloudState {
  if (typeof window === "undefined") return EMPTY_CLOUD_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_CLOUD_STATE;
    const parsed = cloudStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return EMPTY_CLOUD_STATE;
    return normalizeCloudState(parsed.data);
  } catch {
    return EMPTY_CLOUD_STATE;
  }
}

export function writeLocalState(state: CloudState): string | null {
  if (typeof window === "undefined") return "Browser storage is unavailable.";
  try {
    const normalized = cloudStateSchema.parse(normalizeCloudState(state));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    return null;
  } catch {
    return "Could not save to this browser's local storage. Changes remain in this session only.";
  }
}

export function clearLocalState() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be blocked; nothing else to do here.
  }
}

function rowObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function parseFindingRow(row: unknown): AnalyzedFinding | null {
  const object = rowObject(row);
  if (!object) return null;
  const parsed = analyzedFindingSchema.safeParse({
    id: String(object.id ?? ""),
    ruleId: String(object.rule_id ?? ""),
    title: String(object.title ?? ""),
    resource: String(object.resource_name ?? ""),
    provider: String(object.provider ?? ""),
    category: String(object.category ?? ""),
    severity: String(object.severity ?? ""),
    evidence: String(object.evidence ?? ""),
    explanation: String(object.explanation ?? ""),
    remediation: String(object.remediation ?? ""),
    references: asArray(object.references),
    mappings: asArray(object.mappings),
    source: String(object.source_path ?? ""),
    detectedAt: String(object.detected_at ?? new Date().toISOString()),
    status: String(object.status ?? "Open"),
    owner: String(object.owner ?? ""),
    notes: String(object.notes ?? ""),
  });
  return parsed.success ? parsed.data : null;
}

function parseRunRow(row: unknown): AnalysisRun | null {
  const object = rowObject(row);
  if (!object) return null;
  const parsed = analysisRunSchema.safeParse({
    id: String(object.id ?? ""),
    label: String(object.label ?? ""),
    sourceType: String(object.source_type ?? "Pasted JSON"),
    resourceCount: Number(object.resource_count ?? 0),
    findingCount: Number(object.finding_count ?? 0),
    criticalCount: Number(object.critical_count ?? 0),
    highCount: Number(object.high_count ?? 0),
    createdAt: String(object.created_at ?? new Date().toISOString()),
  });
  return parsed.success ? parsed.data : null;
}

export async function getAuthenticatedUser(supabase: SupabaseClient) {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

export async function loadRemoteState(
  supabase: SupabaseClient,
  userId: string,
): Promise<CloudState> {
  const [findingResult, runResult] = await Promise.all([
    supabase
      .from("cloud_posture_findings")
      .select("*")
      .eq("user_id", userId)
      .limit(MAX_FINDINGS),
    supabase
      .from("cloud_posture_runs")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(MAX_RUNS),
  ]);
  const firstError = findingResult.error ?? runResult.error;
  if (firstError) throw new Error(firstError.message);

  return normalizeCloudState({
    findings: (findingResult.data ?? [])
      .map(parseFindingRow)
      .filter((item): item is AnalyzedFinding => item !== null),
    runs: (runResult.data ?? [])
      .map(parseRunRow)
      .filter((item): item is AnalysisRun => item !== null),
  });
}

function findingToRow(finding: AnalyzedFinding, userId: string) {
  return {
    id: finding.id,
    user_id: userId,
    rule_id: finding.ruleId,
    title: finding.title,
    resource_name: finding.resource,
    provider: finding.provider,
    category: finding.category,
    severity: finding.severity,
    evidence: finding.evidence,
    explanation: finding.explanation,
    remediation: finding.remediation,
    references: finding.references,
    mappings: finding.mappings,
    source_path: finding.source,
    detected_at: finding.detectedAt,
    status: finding.status,
    owner: finding.owner,
    notes: finding.notes,
    updated_at: new Date().toISOString(),
  };
}

function runToRow(run: AnalysisRun, userId: string) {
  return {
    id: run.id,
    user_id: userId,
    label: run.label,
    source_type: run.sourceType,
    resource_count: run.resourceCount,
    finding_count: run.findingCount,
    critical_count: run.criticalCount,
    high_count: run.highCount,
    created_at: run.createdAt,
  };
}

export async function upsertRemoteFinding(
  supabase: SupabaseClient,
  userId: string,
  finding: AnalyzedFinding,
) {
  const parsed = analyzedFindingSchema.safeParse(finding);
  if (!parsed.success) throw new Error("Finding failed validation before sync.");
  const { error } = await supabase
    .from("cloud_posture_findings")
    .upsert(findingToRow(parsed.data, userId), { onConflict: "id" });
  if (error) throw new Error(error.message);
}

/** Chunked bulk sync keeps a single analysis run from issuing thousands of requests. */
export async function upsertRemoteFindings(
  supabase: SupabaseClient,
  userId: string,
  findings: AnalyzedFinding[],
) {
  if (findings.length === 0) return;
  const parsed = findings.map((finding) => {
    const result = analyzedFindingSchema.safeParse(finding);
    if (!result.success) throw new Error("A finding failed validation before sync.");
    return result.data;
  });
  const chunkSize = 200;
  for (let index = 0; index < parsed.length; index += chunkSize) {
    const rows = parsed.slice(index, index + chunkSize).map((finding) =>
      findingToRow(finding, userId),
    );
    const { error } = await supabase
      .from("cloud_posture_findings")
      .upsert(rows, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }
}

export async function upsertRemoteRun(
  supabase: SupabaseClient,
  userId: string,
  run: AnalysisRun,
) {
  const parsed = analysisRunSchema.safeParse(run);
  if (!parsed.success) throw new Error("Analysis run failed validation before sync.");
  const { error } = await supabase
    .from("cloud_posture_runs")
    .upsert(runToRow(parsed.data, userId), { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export async function deleteRemoteFinding(
  supabase: SupabaseClient,
  userId: string,
  id: string,
) {
  const { error } = await supabase
    .from("cloud_posture_findings")
    .delete()
    .eq("user_id", userId)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function clearRemoteState(supabase: SupabaseClient, userId: string) {
  const [findingResult, runResult] = await Promise.all([
    supabase.from("cloud_posture_findings").delete().eq("user_id", userId),
    supabase.from("cloud_posture_runs").delete().eq("user_id", userId),
  ]);
  const error = findingResult.error ?? runResult.error;
  if (error) throw new Error(error.message);
}

/**
 * Remote records are authoritative after sign-in. Local records from an
 * anonymous session are intentionally not merged to avoid resurrecting records
 * the user may have deleted on another device.
 */
export function mergeRemoteState(_local: CloudState, remote: CloudState): CloudState {
  return normalizeCloudState(remote);
}

export function storageLabel(mode: StorageMode): string {
  switch (mode) {
    case "supabase":
      return "Account sync";
    case "local":
      return "This browser";
    case "checking":
      return "Checking";
    default:
      return "Unavailable";
  }
}

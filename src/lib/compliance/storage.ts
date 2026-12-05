import type { SupabaseClient } from "@supabase/supabase-js";
import {
  assessmentRecordSchema,
  complianceStateSchema,
  remediationRecordSchema,
  snapshotSchema,
} from "./schema";
import type {
  AssessmentRecord,
  ComplianceSnapshot,
  ComplianceState,
  RemediationRecord,
} from "./types";

const STORAGE_KEY = "compliance-center:state:v1";
const MAX_RECORDS = 1000;
const MAX_HISTORY = 60;

export const EMPTY_COMPLIANCE_STATE: ComplianceState = {
  assessments: [],
  remediations: [],
  history: [],
};

/** UUID strings are used so the same identifier works locally and in Supabase. */
export function createComplianceId() {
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

function dedupeById<T extends { id: string }>(items: T[], limit: number) {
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

export function readLocalState(): ComplianceState {
  if (typeof window === "undefined") return EMPTY_COMPLIANCE_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_COMPLIANCE_STATE;
    const parsed = complianceStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return EMPTY_COMPLIANCE_STATE;
    return {
      assessments: dedupeById(parsed.data.assessments, MAX_RECORDS),
      remediations: dedupeById(parsed.data.remediations, MAX_RECORDS),
      history: dedupeById(parsed.data.history, MAX_HISTORY).sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      ),
    };
  } catch {
    return EMPTY_COMPLIANCE_STATE;
  }
}

export function writeLocalState(state: ComplianceState): string | null {
  if (typeof window === "undefined") return "Browser storage is unavailable.";
  try {
    const normalized = complianceStateSchema.parse({
      assessments: dedupeById(state.assessments, MAX_RECORDS),
      remediations: dedupeById(state.remediations, MAX_RECORDS),
      history: dedupeById(state.history, MAX_HISTORY),
    });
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

type RemoteRows = {
  assessments: AssessmentRecord[];
  remediations: RemediationRecord[];
  history: ComplianceSnapshot[];
};

function rowObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function parseAssessmentRow(row: unknown) {
  const object = rowObject(row);
  if (!object) return null;
  const parsed = assessmentRecordSchema.safeParse({
    id: String(object.id ?? ""),
    frameworkId: String(object.framework_id ?? ""),
    controlId: String(object.control_id ?? ""),
    controlName: String(object.control_name ?? ""),
    controlSummary: String(object.control_summary ?? ""),
    status: String(object.status ?? ""),
    evidenceNotes: String(object.evidence_notes ?? ""),
    owner: String(object.owner ?? ""),
    lastReviewed: String(object.last_reviewed ?? ""),
    remediationNotes: String(object.remediation_notes ?? ""),
    createdAt: String(object.created_at ?? new Date().toISOString()),
    updatedAt: String(object.updated_at ?? new Date().toISOString()),
  });
  return parsed.success ? parsed.data : null;
}

function parseRemediationRow(row: unknown) {
  const object = rowObject(row);
  if (!object) return null;
  const parsed = remediationRecordSchema.safeParse({
    id: String(object.id ?? ""),
    frameworkId: String(object.framework_id ?? ""),
    controlId: String(object.control_id ?? ""),
    findingTitle: String(object.finding_title ?? ""),
    priority: String(object.priority ?? ""),
    description: String(object.description ?? ""),
    action: String(object.action ?? ""),
    owner: String(object.owner ?? ""),
    dueDate: String(object.due_date ?? ""),
    status: String(object.status ?? ""),
    completionNotes: String(object.completion_notes ?? ""),
    createdAt: String(object.created_at ?? new Date().toISOString()),
    updatedAt: String(object.updated_at ?? new Date().toISOString()),
  });
  return parsed.success ? parsed.data : null;
}

function parseSnapshotRow(row: unknown) {
  const object = rowObject(row);
  if (!object) return null;
  const parsed = snapshotSchema.safeParse(object.payload);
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
): Promise<RemoteRows> {
  const [assessmentResult, remediationResult, snapshotResult] =
    await Promise.all([
      supabase
        .from("compliance_assessments")
        .select("*")
        .eq("user_id", userId)
        .limit(MAX_RECORDS),
      supabase
        .from("compliance_remediations")
        .select("*")
        .eq("user_id", userId)
        .limit(MAX_RECORDS),
      supabase
        .from("compliance_snapshots")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(MAX_HISTORY),
    ]);

  const firstError =
    assessmentResult.error ?? remediationResult.error ?? snapshotResult.error;
  if (firstError) throw new Error(firstError.message);

  return {
    assessments: (assessmentResult.data ?? [])
      .map(parseAssessmentRow)
      .filter((item): item is AssessmentRecord => item !== null),
    remediations: (remediationResult.data ?? [])
      .map(parseRemediationRow)
      .filter((item): item is RemediationRecord => item !== null),
    history: (snapshotResult.data ?? [])
      .map(parseSnapshotRow)
      .filter((item): item is ComplianceSnapshot => item !== null),
  };
}

function assessmentToRow(record: AssessmentRecord, userId: string) {
  return {
    id: record.id,
    user_id: userId,
    framework_id: record.frameworkId,
    control_id: record.controlId,
    control_name: record.controlName,
    control_summary: record.controlSummary,
    status: record.status,
    evidence_notes: record.evidenceNotes,
    owner: record.owner,
    last_reviewed: record.lastReviewed || null,
    remediation_notes: record.remediationNotes,
    created_at: record.createdAt,
    updated_at: record.updatedAt,
  };
}

function remediationToRow(record: RemediationRecord, userId: string) {
  return {
    id: record.id,
    user_id: userId,
    framework_id: record.frameworkId,
    control_id: record.controlId,
    finding_title: record.findingTitle,
    priority: record.priority,
    description: record.description,
    action: record.action,
    owner: record.owner,
    due_date: record.dueDate || null,
    status: record.status,
    completion_notes: record.completionNotes,
    created_at: record.createdAt,
    updated_at: record.updatedAt,
  };
}

export async function upsertRemoteAssessment(
  supabase: SupabaseClient,
  userId: string,
  record: AssessmentRecord,
) {
  const { error } = await supabase
    .from("compliance_assessments")
    .upsert(assessmentToRow(record, userId), { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export async function upsertRemoteRemediation(
  supabase: SupabaseClient,
  userId: string,
  record: RemediationRecord,
) {
  const { error } = await supabase
    .from("compliance_remediations")
    .upsert(remediationToRow(record, userId), { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export async function deleteRemoteRemediation(
  supabase: SupabaseClient,
  userId: string,
  id: string,
) {
  const { error } = await supabase
    .from("compliance_remediations")
    .delete()
    .eq("user_id", userId)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteRemoteAssessment(
  supabase: SupabaseClient,
  userId: string,
  id: string,
) {
  const { error } = await supabase
    .from("compliance_assessments")
    .delete()
    .eq("user_id", userId)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function upsertRemoteSnapshot(
  supabase: SupabaseClient,
  userId: string,
  snapshot: ComplianceSnapshot,
) {
  const { error } = await supabase.from("compliance_snapshots").upsert(
    {
      id: snapshot.id,
      user_id: userId,
      label: snapshot.label,
      created_at: snapshot.createdAt,
      payload: snapshot,
    },
    { onConflict: "id" },
  );
  if (error) throw new Error(error.message);
}

export async function deleteRemoteSnapshot(
  supabase: SupabaseClient,
  userId: string,
  id: string,
) {
  const { error } = await supabase
    .from("compliance_snapshots")
    .delete()
    .eq("user_id", userId)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export function mergeRemoteState(
  local: ComplianceState,
  remote: RemoteRows,
): ComplianceState {
  return {
    assessments: remote.assessments,
    remediations: remote.remediations,
    history: dedupeById(
      [...remote.history, ...local.history].sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      ),
      MAX_HISTORY,
    ),
  };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  checklistProgressSchema,
  incidentRecordSchema,
  incidentStateSchema,
  timelineEntrySchema,
} from "./schema";
import type {
  ChecklistProgress,
  IncidentRecord,
  IncidentState,
  IncidentTimelineEntry,
} from "./types";

const STORAGE_KEY = "incident-response:center:v1";
const MAX_INCIDENTS = 500;
const MAX_TIMELINE = 5000;
const MAX_CHECKLISTS = 1000;

export const EMPTY_INCIDENT_STATE: IncidentState = {
  incidents: [],
  timeline: [],
  checklists: [],
};

export function createId() {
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

export function createIncidentId(existingIds: string[] = []) {
  const used = new Set(existingIds);
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const bytes = new Uint8Array(2);
    const webCrypto = typeof globalThis !== "undefined" ? globalThis.crypto : null;
    if (webCrypto && typeof webCrypto.getRandomValues === "function") {
      webCrypto.getRandomValues(bytes);
    } else {
      for (let index = 0; index < bytes.length; index += 1) {
        bytes[index] = Math.floor(Math.random() * 256);
      }
    }
    const suffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
    const candidate = `INC-${date}-${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return `INC-${date}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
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

export function readLocalState(): IncidentState {
  if (typeof window === "undefined") return EMPTY_INCIDENT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_INCIDENT_STATE;
    const parsed = incidentStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return EMPTY_INCIDENT_STATE;
    return {
      incidents: dedupeById(parsed.data.incidents, MAX_INCIDENTS).sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      ),
      timeline: dedupeById(parsed.data.timeline, MAX_TIMELINE).sort(
        (a, b) =>
          Date.parse(b.occurredAt || b.createdAt) -
          Date.parse(a.occurredAt || a.createdAt),
      ),
      checklists: dedupeById(parsed.data.checklists, MAX_CHECKLISTS),
    };
  } catch {
    return EMPTY_INCIDENT_STATE;
  }
}

export function writeLocalState(state: IncidentState): string | null {
  if (typeof window === "undefined") return "Browser storage is unavailable.";
  try {
    const normalized = incidentStateSchema.parse({
      incidents: dedupeById(state.incidents, MAX_INCIDENTS),
      timeline: dedupeById(state.timeline, MAX_TIMELINE),
      checklists: dedupeById(state.checklists, MAX_CHECKLISTS),
    });
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    return null;
  } catch {
    return "Could not save to this browser's local storage. Changes remain in this session only.";
  }
}

type RemoteRows = {
  incidents: IncidentRecord[];
  timeline: IncidentTimelineEntry[];
  checklists: ChecklistProgress[];
};

function rowObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item ?? "")).filter(Boolean) : [];
}

function parseIncidentRow(row: unknown) {
  const object = rowObject(row);
  if (!object) return null;
  const parsed = incidentRecordSchema.safeParse({
    id: String(object.id ?? ""),
    incidentId: String(object.incident_id ?? ""),
    title: String(object.title ?? ""),
    description: String(object.description ?? ""),
    category: String(object.category ?? ""),
    severity: String(object.severity ?? ""),
    status: String(object.status ?? ""),
    detectionSource: String(object.detection_source ?? ""),
    affectedAssets: asStringArray(object.affected_assets),
    ips: asStringArray(object.ips),
    domains: asStringArray(object.domains),
    urls: asStringArray(object.urls),
    hashes: asStringArray(object.hashes),
    cves: asStringArray(object.cves),
    assignedAnalyst: String(object.assigned_analyst ?? ""),
    investigationNotes: String(object.investigation_notes ?? ""),
    resolutionSummary: String(object.resolution_summary ?? ""),
    playbookId: String(object.playbook_id ?? ""),
    createdAt: String(object.created_at ?? ""),
    updatedAt: String(object.updated_at ?? ""),
  });
  return parsed.success ? parsed.data : null;
}

function parseTimelineRow(row: unknown) {
  const object = rowObject(row);
  if (!object) return null;
  const parsed = timelineEntrySchema.safeParse({
    id: String(object.id ?? ""),
    incidentId: String(object.incident_id ?? ""),
    type: String(object.type ?? ""),
    note: String(object.note ?? ""),
    author: String(object.author ?? ""),
    occurredAt: String(object.occurred_at ?? ""),
    createdAt: String(object.created_at ?? ""),
  });
  return parsed.success ? parsed.data : null;
}

function parseChecklistRow(row: unknown) {
  const object = rowObject(row);
  if (!object) return null;
  const parsed = checklistProgressSchema.safeParse({
    id: String(object.id ?? ""),
    incidentId: String(object.incident_id ?? ""),
    playbookId: String(object.playbook_id ?? ""),
    steps: Array.isArray(object.steps) ? object.steps : [],
    updatedAt: String(object.updated_at ?? ""),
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
): Promise<RemoteRows> {
  const [incidentResult, timelineResult, checklistResult] = await Promise.all([
    supabase
      .from("security_incidents")
      .select("*")
      .eq("user_id", userId)
      .limit(MAX_INCIDENTS),
    supabase
      .from("security_incident_timeline")
      .select("*")
      .eq("user_id", userId)
      .order("occurred_at", { ascending: false })
      .limit(MAX_TIMELINE),
    supabase
      .from("security_incident_checklists")
      .select("*")
      .eq("user_id", userId)
      .limit(MAX_CHECKLISTS),
  ]);

  const firstError =
    incidentResult.error ?? timelineResult.error ?? checklistResult.error;
  if (firstError) throw new Error(firstError.message);

  return {
    incidents: (incidentResult.data ?? [])
      .map(parseIncidentRow)
      .filter((item): item is IncidentRecord => item !== null),
    timeline: (timelineResult.data ?? [])
      .map(parseTimelineRow)
      .filter((item): item is IncidentTimelineEntry => item !== null),
    checklists: (checklistResult.data ?? [])
      .map(parseChecklistRow)
      .filter((item): item is ChecklistProgress => item !== null),
  };
}

function incidentToRow(record: IncidentRecord, userId: string) {
  return {
    id: record.id,
    user_id: userId,
    incident_id: record.incidentId,
    title: record.title,
    description: record.description,
    category: record.category,
    severity: record.severity,
    status: record.status,
    detection_source: record.detectionSource,
    affected_assets: record.affectedAssets,
    ips: record.ips,
    domains: record.domains,
    urls: record.urls,
    hashes: record.hashes,
    cves: record.cves,
    assigned_analyst: record.assignedAnalyst,
    investigation_notes: record.investigationNotes,
    resolution_summary: record.resolutionSummary,
    playbook_id: record.playbookId || null,
    created_at: record.createdAt,
    updated_at: record.updatedAt,
  };
}

function timelineToRow(entry: IncidentTimelineEntry, userId: string) {
  return {
    id: entry.id,
    user_id: userId,
    incident_id: entry.incidentId,
    type: entry.type,
    note: entry.note,
    author: entry.author,
    occurred_at: entry.occurredAt,
    created_at: entry.createdAt,
  };
}

function checklistToRow(progress: ChecklistProgress, userId: string) {
  return {
    id: progress.id,
    user_id: userId,
    incident_id: progress.incidentId,
    playbook_id: progress.playbookId,
    steps: progress.steps,
    updated_at: progress.updatedAt,
  };
}

export async function upsertRemoteIncident(
  supabase: SupabaseClient,
  userId: string,
  record: IncidentRecord,
) {
  const { error } = await supabase
    .from("security_incidents")
    .upsert(incidentToRow(record, userId), { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export async function deleteRemoteIncident(
  supabase: SupabaseClient,
  userId: string,
  id: string,
) {
  const { error } = await supabase
    .from("security_incidents")
    .delete()
    .eq("user_id", userId)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function upsertRemoteTimeline(
  supabase: SupabaseClient,
  userId: string,
  entry: IncidentTimelineEntry,
) {
  const { error } = await supabase
    .from("security_incident_timeline")
    .upsert(timelineToRow(entry, userId), { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export async function deleteRemoteTimeline(
  supabase: SupabaseClient,
  userId: string,
  id: string,
) {
  const { error } = await supabase
    .from("security_incident_timeline")
    .delete()
    .eq("user_id", userId)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function upsertRemoteChecklist(
  supabase: SupabaseClient,
  userId: string,
  progress: ChecklistProgress,
) {
  const { error } = await supabase
    .from("security_incident_checklists")
    .upsert(checklistToRow(progress, userId), { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export async function deleteRemoteChecklist(
  supabase: SupabaseClient,
  userId: string,
  id: string,
) {
  const { error } = await supabase
    .from("security_incident_checklists")
    .delete()
    .eq("user_id", userId)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export function mergeRemoteState(
  local: IncidentState,
  remote: RemoteRows,
): IncidentState {
  return {
    incidents: dedupeById([...remote.incidents, ...local.incidents], MAX_INCIDENTS).sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    ),
    timeline: dedupeById([...remote.timeline, ...local.timeline], MAX_TIMELINE).sort(
      (a, b) =>
        Date.parse(b.occurredAt || b.createdAt) -
        Date.parse(a.occurredAt || a.createdAt),
    ),
    checklists: dedupeById(
      [...remote.checklists, ...local.checklists],
      MAX_CHECKLISTS,
    ),
  };
}

import {
  ALERT_STATUSES,
  type AlertRecord,
  type AlertStatus,
  type DetectionFinding,
} from "./types";

const STORAGE_KEY = "siem-analyzer:alerts:v1";
const MAX_ALERT_ENTRIES = 500;
const MAX_NOTE_LENGTH = 4000;

export interface AlertOverride {
  status: AlertStatus;
  notes: string;
  updatedAt: string;
}

export type AlertOverrideMap = Record<string, AlertOverride>;

function hash(text: string): string {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(36);
}

export function alertIdFor(findingId: string): string {
  return `ALR-${hash(findingId).toUpperCase().slice(0, 8)}`;
}

export function readAlertOverrides(): AlertOverrideMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: AlertOverrideMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const candidate = value as Record<string, unknown>;
      const status = candidate.status;
      if (typeof status !== "string" || !ALERT_STATUSES.includes(status as AlertStatus)) continue;
      result[key] = {
        status: status as AlertStatus,
        notes: typeof candidate.notes === "string" ? candidate.notes.slice(0, MAX_NOTE_LENGTH) : "",
        updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : "",
      };
      if (Object.keys(result).length >= MAX_ALERT_ENTRIES) break;
    }
    return result;
  } catch {
    return {};
  }
}

export function writeAlertOverrides(overrides: AlertOverrideMap): string | null {
  if (typeof window === "undefined") return "Browser storage is unavailable.";
  try {
    const capped: AlertOverrideMap = {};
    for (const [key, value] of Object.entries(overrides).slice(0, MAX_ALERT_ENTRIES)) {
      capped[key] = { ...value, notes: value.notes.slice(0, MAX_NOTE_LENGTH) };
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(capped));
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Unable to save alert notes locally.";
  }
}

export function clearAlertOverrides(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be disabled; in-memory state continues to work.
  }
}

export function alertsFromFindings(
  findings: DetectionFinding[],
  overrides: AlertOverrideMap,
): AlertRecord[] {
  return findings.map((finding) => {
    const override = overrides[finding.findingId];
    const timestamp = new Date().toISOString();
    return {
      id: alertIdFor(finding.findingId),
      findingId: finding.findingId,
      ruleId: finding.ruleId,
      ruleName: finding.ruleName,
      source: finding.source,
      severity: finding.severity,
      triggeredAt: finding.triggeredAt,
      createdAt: override?.updatedAt || timestamp,
      updatedAt: override?.updatedAt || timestamp,
      eventIds: [...new Set(finding.matches.flatMap((match) => match.eventIds))],
      title: finding.ruleName,
      explanation: finding.why,
      matchedFields: [...new Set(finding.matches.flatMap((match) => match.matchedFields))],
      why: finding.why,
      investigation: finding.investigation,
      mitreIds: finding.mitreIds,
      status: override?.status || "New",
      notes: override?.notes || "",
    };
  });
}

export const STORAGE_DISCLOSURE =
  "Only alert status and analyst notes are stored in this browser. Raw log records stay in memory for this session and are never uploaded or persisted by this lab.";

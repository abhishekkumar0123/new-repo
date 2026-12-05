/**
 * Part 16 — SIEM analyzer data model.
 *
 * All events, detections, and analytics are derived from user-provided input.
 * No sample counters, simulated feeds, or backend services are involved.
 */

export const SIEM_SEVERITIES = ["Critical", "High", "Medium", "Low"] as const;
export type SiemSeverity = (typeof SIEM_SEVERITIES)[number];

export const ALERT_STATUSES = ["New", "Investigating", "False Positive", "Resolved"] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export const LOG_FORMATS = [
  "json",
  "jsonl",
  "csv",
  "syslog",
  "auth",
  "linux",
  "windows",
  "web",
  "text",
] as const;
export type LogFormat = (typeof LOG_FORMATS)[number];

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_EVENTS = 10000;
export const MAX_LINE_LENGTH = 20000;

export type FieldValue = string | number | boolean | null;

export interface NormalizedEvent {
  /** Stable in-session identifier (not persisted with raw logs). */
  id: string;
  lineNumber: number;
  format: LogFormat;
  /** ISO 8601 when a timestamp was parsed; empty string otherwise. */
  timestamp: string;
  rawTimestamp: string;
  sourceIp: string;
  destinationIp: string;
  username: string;
  eventType: string;
  hostname: string;
  process: string;
  eventId: string;
  severity: SiemSeverity;
  /** Original record as plain text. Never rendered as HTML. */
  raw: string;
  /** Flattened, stringified fields used by detection and Sigma matching. */
  fields: Record<string, string>;
  parseWarnings: string[];
}

export interface ParseIssue {
  line: number;
  message: string;
}

export interface ParseResult {
  events: NormalizedEvent[];
  issues: ParseIssue[];
  detectedFormat: LogFormat;
  skipped: number;
  truncated: boolean;
}

export interface DetectionMatch {
  eventIds: string[];
  matchedFields: string[];
  matchedValues: string[];
  explanation: string;
}

export interface DetectionFinding {
  /** Deterministic key based on the rule and matched event IDs. */
  findingId: string;
  ruleId: string;
  ruleName: string;
  source: "built-in" | "sigma";
  severity: SiemSeverity;
  triggeredAt: string;
  why: string;
  investigation: string[];
  mitreIds: string[];
  matches: DetectionMatch[];
}

export interface AlertRecord {
  id: string;
  findingId: string;
  ruleId: string;
  ruleName: string;
  source: "built-in" | "sigma";
  severity: SiemSeverity;
  triggeredAt: string;
  createdAt: string;
  updatedAt: string;
  eventIds: string[];
  title: string;
  explanation: string;
  matchedFields: string[];
  why: string;
  investigation: string[];
  mitreIds: string[];
  status: AlertStatus;
  notes: string;
}

export interface SigmaLogSource {
  category: string;
  product: string;
  service: string;
  definition: string;
}

export interface SigmaRule {
  title: string;
  id: string;
  name: string;
  description: string;
  status: string;
  level: SiemSeverity;
  sigmaLevel: string;
  logsource: SigmaLogSource;
  detection: Record<string, unknown>;
  condition: string | string[];
  tags: string[];
  falsepositives: string[];
  fields: string[];
  references: string[];
  author: string;
  unsupported: string[];
  warnings: string[];
  rawYaml: string;
}

export interface SigmaResult {
  rule: SigmaRule | null;
  error: string;
}

export interface SigmaMatchResult {
  eventIds: string[];
  matchedFields: string[];
  evaluated: number;
}

export type WorkspaceTab = "dashboard" | "logs" | "detections" | "sigma" | "alerts";

export interface AnalyticsResult {
  totalEvents: number;
  parsedTimestamps: number;
  bySeverity: Array<{ label: SiemSeverity; count: number }>;
  byType: Array<{ label: string; count: number }>;
  topSourceIps: Array<{ label: string; count: number }>;
  failedAuthTrend: Array<{ bucket: string; count: number }>;
  eventTimeline: Array<{ bucket: string; count: number }>;
  detectionCounts: Array<{ label: string; count: number }>;
  alertsBySeverity: Array<{ label: SiemSeverity; count: number }>;
  alertsByStatus: Array<{ label: AlertStatus; count: number }>;
}

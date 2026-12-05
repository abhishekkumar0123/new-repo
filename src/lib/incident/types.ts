export const INCIDENT_SEVERITIES = ["Critical", "High", "Medium", "Low"] as const;
export type IncidentSeverity = (typeof INCIDENT_SEVERITIES)[number];

export const INCIDENT_STATUSES = [
  "New",
  "Investigating",
  "Contained",
  "Eradicated",
  "Recovered",
  "Closed",
] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const INCIDENT_CATEGORIES = [
  "Phishing",
  "Malware",
  "Ransomware",
  "Brute Force",
  "Suspicious Login",
  "Account Compromise",
  "Data Exfiltration",
  "Suspicious Network Traffic",
  "Web Application Attack",
  "Vulnerability Exploitation",
  "Other",
] as const;
export type IncidentCategory = (typeof INCIDENT_CATEGORIES)[number];

export const TIMELINE_TYPES = [
  "Creation",
  "Detection",
  "Observation",
  "Investigation",
  "Containment",
  "Recovery",
  "Resolution",
  "Note",
] as const;
export type TimelineType = (typeof TIMELINE_TYPES)[number];

export const PLAYBOOK_IDS = [
  "phishing-email-investigation",
  "malware-infection",
  "ransomware-incident",
  "brute-force-attack",
  "suspicious-login",
  "account-compromise",
  "data-exfiltration",
  "suspicious-network-traffic",
  "web-application-attack",
  "vulnerability-exploitation",
] as const;
export type PlaybookId = (typeof PLAYBOOK_IDS)[number];

export interface MitreTechniqueRef {
  id: string;
  name: string;
  /** Human-readable ATT&CK tactics verified from the official STIX phases. */
  tactics: string[];
  url: string;
  isSubtechnique: boolean;
}

export interface PlaybookStep {
  id: string;
  title: string;
  detail: string;
}

export interface PlaybookReference {
  label: string;
  url: string;
}

export interface SOCPlaybook {
  id: PlaybookId;
  title: string;
  category: IncidentCategory;
  overview: string;
  detectionIndicators: string[];
  initialTriage: string[];
  investigationChecklist: PlaybookStep[];
  evidenceCollection: string[];
  containment: string[];
  eradication: string[];
  recovery: string[];
  postIncidentReview: string[];
  mitreTechniques: MitreTechniqueRef[];
  tools: string[];
  references: PlaybookReference[];
}

export interface IncidentRecord {
  id: string;
  incidentId: string;
  title: string;
  description: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  status: IncidentStatus;
  detectionSource: string;
  affectedAssets: string[];
  ips: string[];
  domains: string[];
  urls: string[];
  hashes: string[];
  cves: string[];
  assignedAnalyst: string;
  investigationNotes: string;
  resolutionSummary: string;
  playbookId: PlaybookId | "";
  createdAt: string;
  updatedAt: string;
}

export interface IncidentTimelineEntry {
  id: string;
  incidentId: string;
  type: TimelineType;
  note: string;
  author: string;
  occurredAt: string;
  createdAt: string;
}

export interface ChecklistStepState {
  stepId: string;
  completed: boolean;
  note: string;
  completedAt: string;
}

export interface ChecklistProgress {
  id: string;
  incidentId: string;
  playbookId: PlaybookId;
  steps: ChecklistStepState[];
  updatedAt: string;
}

export interface IncidentState {
  incidents: IncidentRecord[];
  timeline: IncidentTimelineEntry[];
  checklists: ChecklistProgress[];
}

export interface SeverityCount {
  severity: IncidentSeverity;
  count: number;
}

export interface StatusCount {
  status: IncidentStatus;
  count: number;
}

export interface CategoryCount {
  category: IncidentCategory;
  count: number;
}

export interface IncidentStats {
  total: number;
  open: number;
  investigating: number;
  resolved: number;
  critical: number;
  high: number;
  criticalAndHigh: number;
  openCriticalAndHigh: number;
  timelineEntries: number;
  activeChecklists: number;
  bySeverity: SeverityCount[];
  byStatus: StatusCount[];
  byCategory: CategoryCount[];
  recentActivity: IncidentTimelineEntry[];
}

export interface IndicatorLink {
  id: string;
  label: string;
  href: string;
  kind: "ip" | "domain" | "url" | "hash" | "cve";
  module: string;
}

export interface IndicatorGroup {
  kind: IndicatorLink["kind"];
  label: string;
  /** Associated values are user-provided fields; detected values are unverified note matches. */
  source: "associated" | "detected";
  values: string[];
  links: IndicatorLink[];
}

export type StorageMode = "local" | "supabase" | "checking" | "unavailable";

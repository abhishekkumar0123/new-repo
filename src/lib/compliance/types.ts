export const COMPLIANCE_FRAMEWORK_IDS = [
  "nist-csf-2-0",
  "cis-controls-v8",
  "iso-27001-2022",
  "owasp-top-10-2025",
  "soc-2-tsc-2017-2022",
  "pci-dss-4-0-1",
  "mitre-attack-v20-1",
] as const;

export type ComplianceFrameworkId =
  (typeof COMPLIANCE_FRAMEWORK_IDS)[number];

/**
 * Assessment status values are intentionally fixed. They are validated by the
 * zod schema in schema.ts before any record is stored locally or remotely.
 */
export const ASSESSMENT_STATUSES = [
  "Not Assessed",
  "Compliant",
  "Partially Compliant",
  "Non-Compliant",
  "Not Applicable",
] as const;

export type AssessmentStatus = (typeof ASSESSMENT_STATUSES)[number];

export const REMEDIATION_PRIORITIES = [
  "Critical",
  "High",
  "Medium",
  "Low",
] as const;
export type RemediationPriority = (typeof REMEDIATION_PRIORITIES)[number];

export const REMEDIATION_STATUSES = [
  "Open",
  "In Progress",
  "Blocked",
  "Done",
] as const;
export type RemediationStatus = (typeof REMEDIATION_STATUSES)[number];

export const GAP_SEVERITIES = ["High", "Medium", "Low"] as const;
export type GapSeverity = (typeof GAP_SEVERITIES)[number];

export interface ComplianceReference {
  label: string;
  url: string;
}

export interface ComplianceControl {
  id: string;
  name: string;
  /** Short, non-normative public summary. Never full standard text. */
  summary: string;
  /** App-authored practical check. Not a requirement of the source framework. */
  suggestedCheck: string;
  category: string;
}

export interface ComplianceCategory {
  id: string;
  name: string;
  description: string;
  controls: ComplianceControl[];
}

export interface ComplianceFramework {
  id: ComplianceFrameworkId;
  name: string;
  shortName: string;
  version: string;
  publisher: string;
  purpose: string;
  scope: string;
  caveat: string;
  officialReferences: ComplianceReference[];
  categories: ComplianceCategory[];
}

export interface AssessmentRecord {
  id: string;
  frameworkId: ComplianceFrameworkId;
  controlId: string;
  controlName: string;
  controlSummary: string;
  status: AssessmentStatus;
  evidenceNotes: string;
  owner: string;
  /** ISO date string (YYYY-MM-DD) or empty string. */
  lastReviewed: string;
  remediationNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface RemediationRecord {
  id: string;
  frameworkId: ComplianceFrameworkId;
  controlId: string;
  findingTitle: string;
  priority: RemediationPriority;
  description: string;
  action: string;
  owner: string;
  /** ISO date string (YYYY-MM-DD) or empty string. */
  dueDate: string;
  status: RemediationStatus;
  completionNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ComplianceSnapshot {
  id: string;
  label: string;
  createdAt: string;
  assessmentCount: number;
  remediationCount: number;
  assessedCount: number;
  compliantCount: number;
  progressPercent: number;
  assessments: AssessmentRecord[];
  remediations: RemediationRecord[];
}

export interface ComplianceState {
  assessments: AssessmentRecord[];
  remediations: RemediationRecord[];
  history: ComplianceSnapshot[];
}

export interface FrameworkStat {
  frameworkId: ComplianceFrameworkId;
  frameworkName: string;
  catalogControls: number;
  records: number;
  assessed: number;
  compliant: number;
  partial: number;
  nonCompliant: number;
  notApplicable: number;
  notAssessed: number;
  progressPercent: number;
}

export interface ComplianceStats {
  totalCatalogControls: number;
  totalRecords: number;
  totalAssessed: number;
  compliant: number;
  partial: number;
  nonCompliant: number;
  notAssessed: number;
  notApplicable: number;
  progressPercent: number;
  outstandingRemediations: number;
  overdueRemediations: number;
  byFramework: FrameworkStat[];
}

export interface GapItem {
  id: string;
  frameworkId: ComplianceFrameworkId;
  frameworkName: string;
  controlId: string;
  controlName: string;
  controlSummary: string;
  category: string;
  status: AssessmentStatus | "Missing record";
  severity: GapSeverity;
  kind: "Missing" | "Not assessed" | "Partial" | "Failed" | "Evidence gap";
  evidenceNotes: string;
  owner: string;
  guidance: string;
  officialUrl: string | null;
  linkedRemediationIds: string[];
}

export interface CrossMappingRow {
  id: string;
  nistSubcategory: string;
  outcome: string;
  cisControls: string[];
  iso27001: string[];
  pciDss: string[];
  sourceLabel: string;
  sourceUrl: string;
}

export type StorageMode = "local" | "supabase" | "checking" | "unavailable";

/**
 * Cloud Security Posture Management (CSPM) domain types.
 *
 * This module performs OFFLINE analysis of configuration documents supplied by
 * the user. It never authenticates to a cloud provider, never scans an account,
 * and never changes a cloud resource.
 */

export const CLOUD_PROVIDERS = ["AWS", "Azure", "GCP"] as const;
export type CloudProvider = (typeof CLOUD_PROVIDERS)[number];

export const CLOUD_SEVERITIES = [
  "Critical",
  "High",
  "Medium",
  "Low",
  "Info",
] as const;
export type CloudSeverity = (typeof CLOUD_SEVERITIES)[number];

export const FINDING_CATEGORIES = [
  "Public Access",
  "IAM & Permissions",
  "Excessive Permissions",
  "Encryption",
  "Logging & Monitoring",
  "Network Security",
  "Weak Configuration",
] as const;
export type FindingCategory = (typeof FINDING_CATEGORIES)[number];

export const FINDING_STATUSES = [
  "Open",
  "In Progress",
  "Resolved",
  "Accepted Risk",
] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

export const COMPLIANCE_FRAMEWORK_LABELS = [
  "CIS Benchmarks",
  "NIST CSF 2.0",
  "ISO/IEC 27001:2022",
  "SOC 2",
  "Provider guidance",
] as const;
export type ComplianceFrameworkLabel =
  (typeof COMPLIANCE_FRAMEWORK_LABELS)[number];

export interface CloudReference {
  label: string;
  url: string;
}

/**
 * Indicative alignment only. These are app-authored study aids, not audit
 * conclusions, formal control mappings, certifications, or attestations.
 */
export interface ComplianceMapping {
  framework: ComplianceFrameworkLabel;
  reference: string;
  note: string;
  url?: string;
}

export interface AnalyzedFinding {
  id: string;
  ruleId: string;
  title: string;
  resource: string;
  provider: CloudProvider;
  category: FindingCategory;
  severity: CloudSeverity;
  evidence: string;
  explanation: string;
  remediation: string;
  references: CloudReference[];
  mappings: ComplianceMapping[];
  source: string;
  detectedAt: string;
  status: FindingStatus;
  owner: string;
  notes: string;
}

export interface AnalysisRun {
  id: string;
  label: string;
  sourceType: "File upload" | "Pasted JSON" | "Example";
  resourceCount: number;
  findingCount: number;
  criticalCount: number;
  highCount: number;
  createdAt: string;
}

export interface CloudState {
  findings: AnalyzedFinding[];
  runs: AnalysisRun[];
}

export interface AnalysisResult {
  findings: AnalyzedFinding[];
  resourceCount: number;
  warnings: string[];
}

export type SortKey = "severity" | "resource" | "provider" | "category" | "detectedAt";
export type SortOrder = "asc" | "desc";

export interface FindingFilters {
  query: string;
  provider: CloudProvider | "All";
  category: FindingCategory | "All";
  severity: CloudSeverity | "All";
  status: FindingStatus | "All";
  sortKey: SortKey;
  sortOrder: SortOrder;
  page: number;
  pageSize: number;
}

export interface CloudStats {
  total: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
  open: number;
  inProgress: number;
  resolved: number;
  acceptedRisk: number;
  unresolved: number;
  misconfigurations: number;
  byProvider: Array<{ provider: CloudProvider; count: number; critical: number }>;
  byCategory: Array<{ category: FindingCategory; count: number }>;
  byFramework: Array<{ framework: ComplianceFrameworkLabel; count: number }>;
  remediationProgress: number;
}

export type StorageMode = "local" | "supabase" | "checking" | "unavailable";

export interface CandidateResource {
  provider: CloudProvider;
  kind: string;
  name: string;
  data: Record<string, unknown>;
  path: string;
}

export interface RuleMatch {
  evidence: string;
  severity?: CloudSeverity;
  title?: string;
}

export interface DetectionRule {
  id: string;
  title: string;
  category: FindingCategory;
  severity: CloudSeverity;
  kinds: readonly string[];
  explanation: string;
  remediation: string;
  references: CloudReference[];
  mappings: ComplianceMapping[];
  detect: (resource: CandidateResource) => RuleMatch | null;
}

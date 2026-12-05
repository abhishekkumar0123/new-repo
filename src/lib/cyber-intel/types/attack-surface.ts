import type { CvssSeverity } from "./index";

export type AttackSurfaceAssetType =
  | "root-domain"
  | "subdomain"
  | "associated-domain"
  | "ip-address"
  | "certificate"
  | "technology";

export type AttackSurfaceRisk = "high" | "medium" | "low" | "unknown";

export type AttackSurfaceStatus =
  | "resolved"
  | "observed"
  | "historical"
  | "valid-window"
  | "expiring-soon"
  | "expired"
  | "review";

export type AttackSurfaceRelationshipKind =
  | "resolves-to"
  | "certificate-coverage"
  | "dns-alias"
  | "mail-exchange"
  | "nameserver"
  | "hosting-provider"
  | "cve-reference";

export interface AttackSurfaceEvidence {
  source: string;
  detail: string;
  observedAt?: string | null;
  referenceUrl?: string | null;
}

export interface AttackSurfaceAsset {
  id: string;
  name: string;
  type: AttackSurfaceAssetType;
  value: string;
  hostname: string | null;
  ipAddress: string | null;
  sources: string[];
  firstSeen: string | null;
  lastSeen: string | null;
  risk: AttackSurfaceRisk;
  riskReasons: string[];
  status: AttackSurfaceStatus;
  tags: string[];
  cves: string[];
  evidence: AttackSurfaceEvidence[];
}

export interface AttackSurfaceRelationship {
  id: string;
  from: string;
  to: string;
  kind: AttackSurfaceRelationshipKind;
  label: string;
  evidence: string;
}

export interface AttackSurfaceFinding {
  id: string;
  title: string;
  detail: string;
  risk: AttackSurfaceRisk;
  assetId: string | null;
  source: string;
  cveId: string | null;
  evidence: string;
}

export interface AttackSurfaceServiceHint {
  id: string;
  service: string;
  detail: string;
  source: string;
  assetId: string | null;
  note: string;
}

export interface AttackSurfaceCveReference {
  id: string;
  observedIn: string;
  severity: CvssSeverity | null;
  score: number | null;
  epssScore: number | null;
  epssPercentile: number | null;
  inKev: boolean;
  kevDateAdded: string | null;
  description: string | null;
}

export type AttackSurfaceSourceState =
  | "returned-data"
  | "no-data"
  | "unavailable"
  | "not-applicable";

export interface AttackSurfaceSourceStatus {
  id: string;
  label: string;
  scope: string;
  state: AttackSurfaceSourceState;
  detail: string;
  limitation: string;
}

export interface AttackSurfaceSnapshot {
  domain: string;
  rootDomain: string;
  fetchedAt: string;
  assets: AttackSurfaceAsset[];
  relationships: AttackSurfaceRelationship[];
  findings: AttackSurfaceFinding[];
  serviceHints: AttackSurfaceServiceHint[];
  cveReferences: AttackSurfaceCveReference[];
  sources: AttackSurfaceSourceStatus[];
  limitations: string[];
  counts: {
    assets: number;
    subdomains: number;
    ips: number;
    certificates: number;
    technologies: number;
    cves: number;
    findings: number;
    highRisk: number;
  };
}

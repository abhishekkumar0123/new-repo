import { CLOUD_SEVERITY_RANK, DETECTION_RULES } from "./rules";
import type {
  AnalysisResult,
  AnalyzedFinding,
  CandidateResource,
  CloudProvider,
  FindingCategory,
} from "./types";
import {
  CLOUD_PROVIDERS,
} from "./types";
import {
  cleanText,
  deterministicId,
  evidenceLines,
  isRecord,
  parseUntrustedJson,
  readString,
} from "./utils";

type KindSignal = {
  kind: string;
  provider: CloudProvider;
  keys: readonly string[];
};

/**
 * Key-based classification only. These signals never cause code execution or
 * network access; an unrecognized document simply produces no findings.
 */
const KIND_SIGNALS: KindSignal[] = [
  {
    kind: "aws-s3-bucket",
    provider: "AWS",
    keys: [
      "BucketName",
      "PublicAccessBlockConfiguration",
      "VersioningConfiguration",
      "ServerSideEncryptionConfiguration",
      "LoggingConfiguration",
      "BucketPolicy",
    ],
  },
  {
    kind: "aws-iam-policy",
    provider: "AWS",
    keys: [
      "PolicyName",
      "PolicyDocument",
      "policyDocument",
      "Statement",
      "RoleName",
      "AssumeRolePolicyDocument",
    ],
  },
  {
    kind: "aws-security-group",
    provider: "AWS",
    keys: ["GroupId", "GroupName", "IpPermissions", "IpPermissionsEgress"],
  },
  {
    kind: "aws-cloudtrail",
    provider: "AWS",
    keys: [
      "TrailARN",
      "isLogging",
      "IsLogging",
      "isMultiRegionTrail",
      "IsMultiRegionTrail",
      "logValidationEnabled",
      "LogFileValidationEnabled",
    ],
  },
  {
    kind: "azure-storage",
    provider: "Azure",
    keys: [
      "allowBlobPublicAccess",
      "minimumTlsVersion",
      "requireInfrastructureEncryption",
      "storageAccountName",
      "diagnosticSettings",
      "encryption",
    ],
  },
  {
    kind: "azure-role",
    provider: "Azure",
    keys: ["roleName", "roleDefinitionName", "assignableScopes", "permissions"],
  },
  {
    kind: "azure-nsg",
    provider: "Azure",
    keys: ["networkSecurityGroupName", "securityRules", "networkSecurityGroup"],
  },
  {
    kind: "gcp-bucket",
    provider: "GCP",
    keys: [
      "bucket",
      "iamConfiguration",
      "uniformBucketLevelAccess",
      "publicAccessPrevention",
      "storageClass",
    ],
  },
  {
    kind: "gcp-firewall",
    provider: "GCP",
    keys: ["sourceRanges", "destinationRanges", "direction", "allowed", "denied"],
  },
  {
    kind: "gcp-iam",
    provider: "GCP",
    keys: ["bindings", "members", "role", "serviceAccount"],
  },
];

const NAME_KEYS = [
  "name",
  "Name",
  "bucket",
  "bucketName",
  "BucketName",
  "roleName",
  "roleDefinitionName",
  "PolicyName",
  "GroupName",
  "GroupId",
  "TrailARN",
  "storageAccountName",
  "networkSecurityGroupName",
  "id",
];

const PROVIDER_ALIASES: Record<string, CloudProvider> = {
  aws: "AWS",
  amazon: "AWS",
  amazonwebservices: "AWS",
  azure: "Azure",
  microsoftazure: "Azure",
  gcp: "GCP",
  google: "GCP",
  googlecloud: "GCP",
  googlecloudplatform: "GCP",
};

const CREDENTIAL_PATTERNS = [
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g,
];

function redactSecrets(text: string): string {
  let result = text;
  for (const pattern of CREDENTIAL_PATTERNS) {
    result = result.replace(new RegExp(pattern.source, pattern.flags), "[redacted]");
  }
  return result.replace(
    /(secret|token|password|credential|access[_-]?key|private[_-]?key)(["']?\s*[:=]\s*)(["']?)[^\s"',}\]]+\3/gi,
    "$1$2[redacted]",
  );
}

function providerFromValue(value: unknown): CloudProvider | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase().replace(/[\s_-]/g, "");
  return PROVIDER_ALIASES[normalized] ?? null;
}

function explicitProvider(data: Record<string, unknown>): CloudProvider | null {
  const direct =
    providerFromValue(data.provider) ??
    providerFromValue(data.cloudProvider) ??
    providerFromValue(data.cloud) ??
    providerFromValue(data.providerName);
  if (direct) return direct;
  const kind = String(data.kind ?? data.resourceType ?? data.type ?? "").toLowerCase();
  if (kind.startsWith("aws") || kind.includes("s3") || kind.includes("iam")) return "AWS";
  if (kind.startsWith("azure") || kind.includes("storageaccount")) return "Azure";
  if (kind.startsWith("gcp") || kind.includes("googlecloud")) return "GCP";
  return null;
}

function classify(data: Record<string, unknown>): {
  kind: string;
  provider: CloudProvider;
  score: number;
} | null {
  const provider = explicitProvider(data);
  let best: { kind: string; provider: CloudProvider; score: number } | null = null;
  for (const signal of KIND_SIGNALS) {
    if (provider && signal.provider !== provider) continue;
    const score = signal.keys.filter((key) => key in data).length;
    if (score === 0) continue;
    if (!best || score > best.score) {
      best = { kind: signal.kind, provider: signal.provider, score };
    }
  }
  if (!best) {
    if (provider) {
      return { kind: `${provider.toLowerCase()}-configuration`, provider, score: 1 };
    }
    return null;
  }
  return best;
}

type QueueItem = {
  value: unknown;
  path: string;
  depth: number;
};

function candidateName(data: Record<string, unknown>, path: string): string {
  const name = readString(data, NAME_KEYS);
  return name ? cleanText(name, 160) : path;
}

/**
 * Walks the supplied JSON tree and extracts configuration records. It stops at
 * a recognized record so nested policy statement objects are not double counted.
 */
export function extractCandidates(value: unknown): CandidateResource[] {
  const candidates: CandidateResource[] = [];
  const rootItems: QueueItem[] = Array.isArray(value)
    ? value.map((item, index) => ({ value: item, path: `resources[${index}]`, depth: 0 }))
    : [{ value, path: "document", depth: 0 }];
  const queue = [...rootItems];
  let visited = 0;

  while (queue.length > 0) {
    const item = queue.shift();
    if (!item) break;
    visited += 1;
    if (visited > 20000 || item.depth > 12) break;

    if (Array.isArray(item.value)) {
      item.value.forEach((child, index) => {
        queue.push({
          value: child,
          path: `${item.path}[${index}]`,
          depth: item.depth + 1,
        });
      });
      continue;
    }
    if (!isRecord(item.value)) continue;

    const data = item.value;
    const classified = classify(data);
    if (classified) {
      candidates.push({
        provider: classified.provider,
        kind: classified.kind,
        name: candidateName(data, item.path),
        data,
        path: item.path,
      });
      continue;
    }

    for (const [key, child] of Object.entries(data)) {
      if (/^(__proto__|constructor|prototype)$/.test(key)) continue;
      queue.push({
        value: child,
        path: `${item.path}.${key}`,
        depth: item.depth + 1,
      });
    }
  }

  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = `${candidate.provider}|${candidate.kind}|${candidate.name}|${candidate.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function fallbackEvidence(resource: CandidateResource): string {
  return evidenceLines(resource, Object.keys(resource.data).slice(0, 8), 8);
}

/**
 * Analyzes a JSON configuration document entirely in the browser.
 * It never authenticates to a cloud provider, scans an account, or changes a
 * resource. Only structured, redacted finding metadata is returned.
 */
export function analyzeConfiguration(text: string): AnalysisResult {
  const parsed = parseUntrustedJson(text);
  const warnings = [...parsed.warnings];
  const candidates = extractCandidates(parsed.value);

  if (candidates.length === 0) {
    warnings.push(
      "No supported AWS, Azure, or GCP configuration records were recognized. Provide a JSON document with resource objects such as buckets, policies, security groups, storage accounts, roles, firewalls, or trails.",
    );
    return { findings: [], resourceCount: 0, warnings };
  }

  const findings: AnalyzedFinding[] = [];
  const now = new Date().toISOString();

  for (const resource of candidates) {
    for (const rule of DETECTION_RULES) {
      if (!rule.kinds.includes(resource.kind)) continue;
      try {
        const match = rule.detect(resource);
        if (!match) continue;
        const evidence = redactSecrets(match.evidence || fallbackEvidence(resource));
        const title = cleanText(match.title || rule.title, 180);
        const severity = match.severity ?? rule.severity;
        const category: FindingCategory = rule.category;
        const id = deterministicId(rule.id, resource.provider, resource.name, evidence);
        findings.push({
          id,
          ruleId: rule.id,
          title,
          resource: resource.name,
          provider: resource.provider,
          category,
          severity,
          evidence,
          explanation: rule.explanation,
          remediation: rule.remediation,
          references: rule.references,
          mappings: rule.mappings,
          source: resource.path,
          detectedAt: now,
          status: "Open",
          owner: "",
          notes: "",
        });
      } catch {
        warnings.push(
          `Rule ${rule.id} could not evaluate ${resource.name}; the resource was skipped.`,
        );
      }
    }
  }

  const seen = new Set<string>();
  const deduped = findings.filter((finding) => {
    if (seen.has(finding.id)) return false;
    seen.add(finding.id);
    return true;
  });

  deduped.sort((a, b) => {
    const rank = CLOUD_SEVERITY_RANK[a.severity] - CLOUD_SEVERITY_RANK[b.severity];
    if (rank !== 0) return rank;
    return a.title.localeCompare(b.title) || a.resource.localeCompare(b.resource);
  });

  return { findings: deduped, resourceCount: candidates.length, warnings };
}

export const CLOUD_ANALYZER_LIMITS = {
  maxInputBytes: 512 * 1024,
  maxNodes: 20000,
  maxDepth: 40,
  maxStringLength: 20000,
  maxKeyLength: 200,
  supportedProviders: CLOUD_PROVIDERS,
};

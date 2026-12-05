import type { CvssSeverity } from "../types";
import type { IPReputationResult } from "../types/ip-reputation";
import type {
  AttackSurfaceAsset,
  AttackSurfaceAssetType,
  AttackSurfaceCveReference,
  AttackSurfaceEvidence,
  AttackSurfaceFinding,
  AttackSurfaceRelationship,
  AttackSurfaceRelationshipKind,
  AttackSurfaceRisk,
  AttackSurfaceServiceHint,
  AttackSurfaceSnapshot,
  AttackSurfaceSourceState,
  AttackSurfaceSourceStatus,
  AttackSurfaceStatus,
} from "../types/attack-surface";
import {
  extractDomain,
  getRootDomain,
  type DnsRecord,
  type DomainRecordType,
} from "../types/domain-intelligence";
import { fetchDomainIntelligence } from "./domain-intelligence";
import {
  extractSanDomains,
  getCertificateStatus,
} from "./certificate-transparency";
import { fetchIPReputation, validateIP } from "./ip-reputation";
import { extractCveIds } from "./security-news";
import { fetchNvdCvesByIds } from "./nvd";
import { fetchEpssBatch } from "./epss";
import {
  checkKevStatusForCve,
  getKevFeedWithStatus,
} from "./cisa-kev";
import { highestCvssScore, highestCvssSeverity } from "../utils/normalize";

const RECORD_TYPES: DomainRecordType[] = [
  "A",
  "AAAA",
  "CNAME",
  "MX",
  "NS",
  "TXT",
  "SOA",
  "PTR",
  "CAA",
];

const DOMAIN_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const MAX_IP_ENRICHMENT = 5;

const REVIEW_NAME_TOKENS = new Set([
  "admin",
  "backup",
  "ci",
  "dev",
  "git",
  "internal",
  "jenkins",
  "legacy",
  "old",
  "prod",
  "production",
  "stage",
  "staging",
  "temp",
  "test",
  "vpn",
]);

type ProviderHint = { id: string; label: string; pattern: RegExp };

const PROVIDER_HINTS: ProviderHint[] = [
  { id: "cloudflare", label: "Cloudflare", pattern: /(^|\.)cloudflare\.com$/i },
  { id: "google-workspace", label: "Google Workspace", pattern: /(^|\.)googlemail\.com$|(^|\.)google\.com$/i },
  { id: "microsoft-365", label: "Microsoft 365", pattern: /(^|\.)outlook\.com$|(^|\.)office365\.com$/i },
  { id: "aws", label: "Amazon Web Services", pattern: /(^|\.)amazonaws\.com$/i },
  { id: "azure", label: "Microsoft Azure", pattern: /(^|\.)azureedge\.net$|(^|\.)cloudapp\.net$|(^|\.)azure-dns\.com$/i },
  { id: "acme-dns", label: "ACME DNS challenge", pattern: /(^|\.)acme-dns\.auth$|(^|\.)acme\.com$/i },
];

export interface AttackSurfaceBuildOptions {
  enrichIps?: boolean;
  signal?: AbortSignal;
}

export function validateAttackSurfaceDomain(input: string): {
  domain: string | null;
  rootDomain: string | null;
  error: string | null;
} {
  const extracted = extractDomain(input);
  if (extracted.error || !extracted.domain) {
    return {
      domain: null,
      rootDomain: null,
      error: extracted.error ?? "Invalid domain",
    };
  }

  const domain = extracted.domain.toLowerCase();
  const labels = domain.split(".");
  if (domain.length > 253 || labels.some((label) => label.length > 63)) {
    return {
      domain: null,
      rootDomain: null,
      error: "Domain exceeds DNS length limits",
    };
  }

  if (labels.some((label) => !DOMAIN_LABEL_REGEX.test(label))) {
    return {
      domain: null,
      rootDomain: null,
      error: "Domain contains an invalid DNS label",
    };
  }

  return {
    domain,
    rootDomain: getRootDomain(domain),
    error: null,
  };
}

function normalizeHostname(value: string): string | null {
  const cleaned = value.trim().replace(/\.$/, "").replace(/^\*\./, "").toLowerCase();
  if (!cleaned || cleaned.length > 253 || !/^[a-z0-9.-]+$/.test(cleaned)) return null;
  if (cleaned.split(".").some((label) => !DOMAIN_LABEL_REGEX.test(label))) return null;
  return cleaned;
}

function isInScope(hostname: string, rootDomain: string): boolean {
  return hostname === rootDomain || hostname.endsWith(`.${rootDomain}`);
}

function riskFromCvss(severity: CvssSeverity | null): AttackSurfaceRisk {
  if (severity === "CRITICAL" || severity === "HIGH") return "high";
  if (severity === "MEDIUM") return "medium";
  if (severity === "LOW" || severity === "NONE") return "low";
  return "unknown";
}

function riskFromIpReputation(risk: string | undefined): AttackSurfaceRisk {
  if (risk === "critical" || risk === "high") return "high";
  if (risk === "medium") return "medium";
  if (risk === "low" || risk === "clean") return "low";
  return "unknown";
}

/**
 * The shared IP helper can return a result object even when the optional
 * Supabase proxy is not configured. Treat that as no usable data rather than
 * reporting an empty result as a reputation observation.
 */
function hasIpReputationData(result: IPReputationResult | null): result is IPReputationResult {
  if (!result) return false;
  return Boolean(
    result.sources.abuseipdb ||
      result.sources.virustotal ||
      result.sources.greynoise ||
      result.sources.ipinfo ||
      result.sources.otx,
  );
}

function riskFromCertificateStatus(status: AttackSurfaceStatus): AttackSurfaceRisk {
  if (status === "expired" || status === "expiring-soon") return "medium";
  if (status === "valid-window") return "low";
  return "unknown";
}

function certificateStatus(notAfter: string): AttackSurfaceStatus {
  const status = getCertificateStatus(notAfter);
  if (status === "expired") return "expired";
  if (status === "expiring-soon") return "expiring-soon";
  return "valid-window";
}

function formatEvidenceDate(value: string | null): string {
  if (!value) return "not reported";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toISOString().slice(0, 10);
}

function sourceState(count: number, applicable = true): AttackSurfaceSourceState {
  if (!applicable) return "not-applicable";
  return count > 0 ? "returned-data" : "no-data";
}

function providerHint(value: string): ProviderHint | null {
  const clean = value.trim().replace(/\.$/, "").toLowerCase();
  if (!clean) return null;
  return PROVIDER_HINTS.find((hint) => hint.pattern.test(clean)) ?? null;
}

function cveSourcesFromEvidence(
  texts: Array<{ source: string; text: string }>,
): Map<string, string> {
  const sources = new Map<string, string>();
  for (const item of texts) {
    for (const id of extractCveIds(item.text)) {
      if (!sources.has(id)) sources.set(id, item.source);
    }
  }
  return sources;
}

/**
 * Builds an evidence-only attack surface snapshot from already-integrated
 * passive OSINT helpers. No active scanning, port probing, or content fetching
 * against discovered assets is performed.
 */
export async function buildAttackSurface(
  input: string,
  options: AttackSurfaceBuildOptions = {},
): Promise<AttackSurfaceSnapshot> {
  const validation = validateAttackSurfaceDomain(input);
  if (validation.error || !validation.domain || !validation.rootDomain) {
    throw new Error(validation.error ?? "Invalid domain");
  }

  const domain = validation.domain;
  const rootDomain = validation.rootDomain;
  const signal = options.signal;

  const intelligence = await fetchDomainIntelligence(domain);
  if (!intelligence) {
    throw new Error(
      "No domain intelligence was returned. Check the domain or try again when sources recover.",
    );
  }
  if (signal?.aborted) throw new Error("Investigation cancelled");

  const dnsRecords = intelligence.dnsRecords;
  const allDnsRecords = RECORD_TYPES.flatMap((type) => dnsRecords[type] ?? []);
  const resolvedIps = [
    ...intelligence.resolvedIps.ipv4,
    ...intelligence.resolvedIps.ipv6,
  ];
  const certificates = intelligence.certificates;

  const evidenceTexts: Array<{ source: string; text: string }> = RECORD_TYPES.map(
    (type) => ({
      source: `DNS ${type}`,
      text: (dnsRecords[type] ?? [])
        .map((record) => `${record.name ?? ""} ${record.value}`)
        .join(" "),
    }),
  );
  evidenceTexts.push(
    { source: "RDAP", text: intelligence.rdap ? JSON.stringify(intelligence.rdap) : "" },
    { source: "Certificate Transparency", text: certificates.map((cert) => `${cert.commonName} ${cert.nameValue}`).join(" ") },
    { source: "Hosting intelligence", text: (intelligence.hosting.technologies ?? []).join(" ") },
    {
      source: "Threat intelligence",
      text: intelligence.reputation
        .map((item) => JSON.stringify(item.details ?? {}))
        .join(" "),
    },
  );
  const cveSources = cveSourcesFromEvidence(evidenceTexts);
  const cveIds = Array.from(cveSources.keys()).slice(0, 12);

  const cveReferences: AttackSurfaceCveReference[] = [];
  let kevFeedAvailable = false;
  if (cveIds.length > 0) {
    const [nvdResult, epssResult, kevResult] = await Promise.allSettled([
      fetchNvdCvesByIds(cveIds, { signal }),
      fetchEpssBatch(cveIds, { signal }),
      getKevFeedWithStatus(),
    ]);

    const nvdMap = nvdResult.status === "fulfilled" ? nvdResult.value : new Map();
    const epssMap = epssResult.status === "fulfilled" ? epssResult.value : new Map();
    kevFeedAvailable =
      kevResult.status === "fulfilled" && Boolean(kevResult.value.feed);

    for (const cveId of cveIds) {
      const record = nvdMap.get(cveId);
      const epss = epssMap.get(cveId) ?? null;
      const kev = await checkKevStatusForCve(cveId);
      cveReferences.push({
        id: cveId,
        observedIn: cveSources.get(cveId) ?? "Passive evidence",
        severity: record ? highestCvssSeverity(record) : null,
        score: record ? highestCvssScore(record) : null,
        epssScore: epss?.score ?? null,
        epssPercentile: epss?.percentile ?? null,
        inKev: kev.inKev,
        kevDateAdded: kev.kevInfo?.dateAdded ?? null,
        description: record?.description ?? null,
      });
    }
  }
  if (signal?.aborted) throw new Error("Investigation cancelled");

  const assets: AttackSurfaceAsset[] = [];
  const relationships: AttackSurfaceRelationship[] = [];
  const findings: AttackSurfaceFinding[] = [];
  const serviceHints: AttackSurfaceServiceHint[] = [];

  const pushAsset = (asset: AttackSurfaceAsset) => {
    if (!assets.some((existing) => existing.id === asset.id)) assets.push(asset);
  };
  const relate = (
    from: string,
    to: string,
    kind: AttackSurfaceRelationshipKind,
    label: string,
    evidence: string,
  ) => {
    const id = `rel:${from}:${to}:${kind}`;
    if (!relationships.some((relationship) => relationship.id === id)) {
      relationships.push({ id, from, to, kind, label, evidence });
    }
  };
  const addFinding = (finding: AttackSurfaceFinding) => {
    if (!findings.some((existing) => existing.id === finding.id)) findings.push(finding);
  };

  const rootAssetId = `domain:${rootDomain}`;
  const subjectAssetId = `domain:${domain}`;
  const rootSources: string[] = [];
  if (allDnsRecords.length > 0) rootSources.push("DNS over HTTPS");
  if (intelligence.rdap) rootSources.push("RDAP");
  if (certificates.length > 0) rootSources.push("Certificate Transparency");

  const adverseReputation = intelligence.reputation.find(
    (item) => item.status === "malicious" || item.status === "suspicious",
  );
  const rootRisk: AttackSurfaceRisk = adverseReputation?.status === "malicious"
    ? "high"
    : adverseReputation?.status === "suspicious"
      ? "medium"
      : allDnsRecords.length > 0 || intelligence.rdap
        ? "low"
        : "unknown";
  const rootRiskReasons: string[] = [];
  if (adverseReputation) {
    rootRiskReasons.push(
      `${adverseReputation.source} reported ${adverseReputation.status} reputation for this domain.`,
    );
  }
  if (rootSources.length === 0) {
    rootRiskReasons.push("No passive source returned data for this domain.");
  }

  const rootAsset: AttackSurfaceAsset = {
    id: rootAssetId,
    name: rootDomain,
    type: "root-domain",
    value: rootDomain,
    hostname: rootDomain,
    ipAddress: null,
    sources: rootSources.length > 0 ? rootSources : ["No source data"],
    firstSeen: intelligence.timestamps.firstSeen,
    lastSeen: intelligence.timestamps.lastSeen,
    risk: rootRisk,
    riskReasons: rootRiskReasons,
    status: resolvedIps.length > 0 ? "resolved" : "observed",
    tags: ["in-scope root"],
    cves: cveReferences
      .filter((ref) => /DNS|RDAP|Hosting/i.test(ref.observedIn))
      .map((ref) => ref.id),
    evidence: [
      ...allDnsRecords.slice(0, 8).map((record) => ({
        source: `DNS ${record.type}`,
        detail: `${record.name ?? domain} → ${record.value}`,
        observedAt: intelligence.fetchedAt,
      })),
      ...(intelligence.rdap
        ? [{ source: "RDAP", detail: "Registration record returned by IANA bootstrap RDAP lookup.", observedAt: intelligence.fetchedAt }]
        : []),
      ...(adverseReputation
        ? [{ source: "Threat intelligence", detail: `${adverseReputation.source}: ${adverseReputation.status}`, observedAt: adverseReputation.lastAnalysisDate ?? null }]
        : []),
    ],
  };
  pushAsset(rootAsset);

  if (domain !== rootDomain) {
    pushAsset({
      ...rootAsset,
      id: subjectAssetId,
      name: domain,
      type: "subdomain",
      value: domain,
      hostname: domain,
      tags: ["investigated hostname"],
      evidence: rootAsset.evidence,
    });
    relate(rootAssetId, subjectAssetId, "dns-alias", "Investigated hostname", `${domain} is within ${rootDomain}.`);
  }

  // Certificate Transparency hostnames. Wildcards are normalized but explicitly
  // tagged because a wildcard SAN is evidence of coverage, not of a live host.
  interface HostCertInfo {
    firstSeen: string | null;
    lastSeen: string | null;
    wildcard: boolean;
    certIds: string[];
  }
  const hostCertMap = new Map<string, HostCertInfo>();
  for (const cert of certificates) {
    for (const rawName of cert.nameValue.split("\n")) {
      const wildcard = rawName.trim().startsWith("*.");
      const host = normalizeHostname(rawName);
      if (!host || !isInScope(host, rootDomain)) continue;
      const current = hostCertMap.get(host) ?? {
        firstSeen: null,
        lastSeen: null,
        wildcard: false,
        certIds: [],
      };
      if (!current.firstSeen || new Date(cert.notBefore) < new Date(current.firstSeen)) {
        current.firstSeen = cert.notBefore;
      }
      if (!current.lastSeen || new Date(cert.notAfter) > new Date(current.lastSeen)) {
        current.lastSeen = cert.notAfter;
      }
      current.wildcard = current.wildcard || wildcard;
      if (!current.certIds.includes(String(cert.id))) current.certIds.push(String(cert.id));
      hostCertMap.set(host, current);
    }
  }

  for (const [host, info] of hostCertMap.entries()) {
    const certAssetId = `domain:${host}`;
    const nameLabels = host.split(".")[0].split(/[-_]/).filter(Boolean);
    const reviewTokens = nameLabels.filter((label) => REVIEW_NAME_TOKENS.has(label));
    const risk: AttackSurfaceRisk = reviewTokens.length > 0 ? "medium" : info.wildcard ? "low" : "unknown";
    const riskReasons = [
      `${info.certIds.length} Certificate Transparency record${info.certIds.length === 1 ? "" : "s"} include this hostname.`,
    ];
    if (reviewTokens.length > 0) {
      riskReasons.push(
        `Name contains review keyword${reviewTokens.length === 1 ? "" : "s"}: ${reviewTokens.join(", ")}. This is a review candidate, not a vulnerability finding.`,
      );
      addFinding({
        id: `finding:review-name:${host}`,
        title: `Review-name hostname observed: ${host}`,
        detail: `Certificate Transparency lists a hostname containing ${reviewTokens.join(", ")}. Confirm ownership and expected exposure with your authoritative inventory; CT data alone does not prove the host is live or unexpected.`,
        risk: "medium",
        assetId: certAssetId,
        source: "Certificate Transparency (crt.sh)",
        cveId: null,
        evidence: `SAN hostname ${host}; tokens ${reviewTokens.join(", ")}`,
      });
    }
    if (info.wildcard) {
      riskReasons.push("Observed via wildcard SAN; this does not prove a distinct live host.");
      addFinding({
        id: `finding:wildcard:${host}`,
        title: `Wildcard certificate coverage includes ${host}`,
        detail: "A wildcard SAN was observed in public Certificate Transparency logs. Treat as inventory coverage evidence only; no DNS resolution or service check was performed for this hostname.",
        risk: "low",
        assetId: certAssetId,
        source: "Certificate Transparency (crt.sh)",
        cveId: null,
        evidence: `Wildcard SAN normalized to ${host}`,
      });
    }

    if (host === rootDomain || host === domain) {
      const existing = assets.find((asset) => asset.id === certAssetId);
      if (existing) {
        existing.firstSeen = existing.firstSeen ?? info.firstSeen;
        existing.lastSeen = existing.lastSeen ?? info.lastSeen;
        existing.tags.push("certificate SAN");
      }
      continue;
    }

    pushAsset({
      id: certAssetId,
      name: host,
      type: "subdomain",
      value: host,
      hostname: host,
      ipAddress: null,
      sources: ["Certificate Transparency (crt.sh)"],
      firstSeen: info.firstSeen,
      lastSeen: info.lastSeen,
      risk,
      riskReasons,
      status: info.wildcard ? "review" : "observed",
      tags: [...(info.wildcard ? ["wildcard SAN"] : []), ...(reviewTokens.length > 0 ? ["review name"] : [])],
      cves: cveReferences
        .filter((ref) => ref.observedIn === "Certificate Transparency")
        .map((ref) => ref.id),
      evidence: [
        {
          source: "Certificate Transparency (crt.sh)",
          detail: `${info.certIds.length} CT certificate record${info.certIds.length === 1 ? "" : "s"} list ${info.wildcard ? `*.${host}` : host} as a SAN.`,
          observedAt: info.firstSeen,
        },
      ],
    });
    relate(rootAssetId, certAssetId, "dns-alias", "Subdomain / SAN", `${host} is in scope for ${rootDomain}.`);
  }

  // Resolved IP addresses and optional IP reputation enrichment.
  const ipReputations = new Map<string, IPReputationResult | null>();
  const publicIps = Array.from(new Set(resolvedIps)).filter((ip) => {
    const validation = validateIP(ip);
    return validation.valid && validation.classification === "public";
  });
  const enrichIps = options.enrichIps !== false && publicIps.length > 0;
  if (enrichIps) {
    const settled = await Promise.allSettled(
      publicIps.slice(0, MAX_IP_ENRICHMENT).map((ip) => fetchIPReputation(ip)),
    );
    settled.forEach((result, index) => {
      const ip = publicIps.slice(0, MAX_IP_ENRICHMENT)[index];
      ipReputations.set(ip, result.status === "fulfilled" ? result.value : null);
    });
  }

  for (const ip of Array.from(new Set(resolvedIps))) {
    const validation = validateIP(ip);
    const isPublic = validation.valid && validation.classification === "public";
    const candidate = isPublic ? ipReputations.get(ip) ?? null : null;
    const rep = hasIpReputationData(candidate) ? candidate : null;
    const recordType = validation.version === "ipv6" ? "AAAA" : "A";
    const ipAssetId = `ip:${ip}`;
    const risk = rep ? riskFromIpReputation(rep.overallRisk) : isPublic ? "unknown" : "low";
    const riskReasons: string[] = [];
    if (rep?.sources.abuseipdb?.abuseConfidenceScore != null) {
      riskReasons.push(`AbuseIPDB confidence score: ${rep.sources.abuseipdb.abuseConfidenceScore}.`);
    }
    if (rep?.sources.virustotal?.lastAnalysisStats.malicious != null) {
      riskReasons.push(`VirusTotal malicious detections: ${rep.sources.virustotal.lastAnalysisStats.malicious}.`);
    }
    if (rep?.sources.greynoise?.noise === true) {
      riskReasons.push("GreyNoise classifies this address as internet noise.");
    }
    if (!isPublic) {
      riskReasons.push(`${validation.classification} address returned by public DNS; not treated as internet-facing.`);
      addFinding({
        id: `finding:non-public:${ip}`,
        title: `Non-public DNS answer: ${ip}`,
        detail: `The DoH response returned a ${validation.classification} address. It is excluded from internet-facing risk scoring and was not probed.`,
        risk: "low",
        assetId: ipAssetId,
        source: "DNS over HTTPS",
        cveId: null,
        evidence: `${recordType} record value ${ip}`,
      });
    }
    if (!rep && isPublic && enrichIps) {
      riskReasons.push("IP reputation enrichment returned no usable data.");
    }

    pushAsset({
      id: ipAssetId,
      name: ip,
      type: "ip-address",
      value: ip,
      hostname: null,
      ipAddress: ip,
      sources: rep ? ["DNS over HTTPS", "IP reputation (existing proxy)"] : ["DNS over HTTPS"],
      firstSeen: null,
      lastSeen: null,
      risk,
      riskReasons,
      status: isPublic ? "resolved" : "observed",
      tags: [validation.version, isPublic ? "public" : validation.classification],
      cves: [],
      evidence: [
        {
          source: `DNS ${recordType}`,
          detail: `${domain} resolved to ${ip} at query time.`,
          observedAt: intelligence.fetchedAt,
        },
        ...(rep
          ? [{
              source: "IP reputation (existing proxy)",
              detail: `Overall risk ${rep.overallRisk}; ASN ${rep.network.asnName ?? rep.network.asn ?? "unknown"}.`,
              observedAt: rep.lastUpdated,
            }]
          : []),
      ],
    });
    relate(subjectAssetId, ipAssetId, "resolves-to", `${recordType} record`, `${domain} → ${ip}`);
    serviceHints.push({
      id: `service:address:${ip}`,
      service: recordType === "A" ? "IPv4 address record" : "IPv6 address record",
      detail: `${domain} → ${ip}`,
      source: "DNS over HTTPS",
      assetId: ipAssetId,
      note: "DNS resolution only; no port or HTTP verification performed.",
    });
  }

  // Associated domains from DNS targets and DNS-derived provider hints.
  const associatedRecordTypes: Array<{
    type: DomainRecordType;
    kind: AttackSurfaceRelationshipKind;
    label: string;
  }> = [
    { type: "CNAME", kind: "dns-alias", label: "CNAME target" },
    { type: "MX", kind: "mail-exchange", label: "Mail exchanger" },
    { type: "NS", kind: "nameserver", label: "Authoritative nameserver" },
    { type: "PTR", kind: "dns-alias", label: "PTR target" },
  ];

  for (const group of associatedRecordTypes) {
    for (const record of dnsRecords[group.type] ?? []) {
      const target = normalizeHostname(record.value);
      if (!target) continue;
      const associatedId = `associated:${target}:${group.type}`;
      pushAsset({
        id: associatedId,
        name: target,
        type: "associated-domain",
        value: target,
        hostname: target,
        ipAddress: null,
        sources: [`DNS over HTTPS (${group.type})`],
        firstSeen: null,
        lastSeen: null,
        risk: "unknown",
        riskReasons: [`Referenced by a ${group.type} record for ${domain}.`],
        status: "observed",
        tags: [group.type.toLowerCase()],
        cves: [],
        evidence: [{
          source: `DNS ${group.type}`,
          detail: `${domain} ${group.type} → ${target}`,
          observedAt: intelligence.fetchedAt,
        }],
      });
      relate(subjectAssetId, associatedId, group.kind, group.label, `${domain} ${group.type} → ${target}`);

      if (group.type === "MX" || group.type === "NS") {
        serviceHints.push({
          id: `service:${group.type}:${target}`,
          service: group.type === "MX" ? "Mail exchange (MX)" : "Authoritative DNS (NS)",
          detail: `${domain} ${group.type} → ${target}`,
          source: "DNS over HTTPS",
          assetId: associatedId,
          note: "DNS record observation only; no service availability or configuration test performed.",
        });
      }

      const hint = providerHint(target);
      if (hint) {
        const techId = `technology:${hint.id}`;
        pushAsset({
          id: techId,
          name: hint.label,
          type: "technology",
          value: hint.label,
          hostname: null,
          ipAddress: null,
          sources: [`DNS ${group.type} heuristic`],
          firstSeen: null,
          lastSeen: null,
          risk: "unknown",
          riskReasons: [`DNS-derived hint from ${group.type} target ${target}.`],
          status: "observed",
          tags: ["dns-derived hint"],
          cves: [],
          evidence: [{
            source: `DNS ${group.type} heuristic`,
            detail: `${target} matches a known ${hint.label} naming pattern. This is a heuristic, not a verified technology fingerprint.`,
            observedAt: intelligence.fetchedAt,
          }],
        });
        relate(subjectAssetId, techId, "hosting-provider", "DNS-derived provider hint", `${target} → ${hint.label}`);
      }
    }
  }

  // Hosting metadata from the existing IP/domain intelligence modules.
  const hostingValues = [
    { label: "Hosting provider", value: intelligence.hosting.provider },
    { label: "ASN", value: intelligence.hosting.asnName ?? intelligence.hosting.asn },
    { label: "Cloud provider", value: intelligence.hosting.cloudProvider },
    { label: "CDN provider", value: intelligence.hosting.cdnProvider },
    ...(intelligence.hosting.technologies ?? []).map((value) => ({ label: "Technology", value })),
  ].filter((item): item is { label: string; value: string } => Boolean(item.value && item.value.trim()));

  for (const item of hostingValues) {
    const techId = `technology:${item.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}:${item.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`;
    pushAsset({
      id: techId,
      name: item.value,
      type: "technology",
      value: item.value,
      hostname: null,
      ipAddress: null,
      sources: ["IP reputation / hosting intelligence"],
      firstSeen: null,
      lastSeen: null,
      risk: "unknown",
      riskReasons: [`Reported as ${item.label.toLowerCase()} by existing hosting intelligence.`],
      status: "observed",
      tags: [item.label.toLowerCase()],
      cves: [],
      evidence: [{
        source: "IP reputation / hosting intelligence",
        detail: `${item.label}: ${item.value}`,
        observedAt: intelligence.fetchedAt,
      }],
    });
    relate(subjectAssetId, techId, "hosting-provider", item.label, `${item.label}: ${item.value}`);
  }

  // Certificate assets and coverage relationships.
  const sanDomainSet = new Set(extractSanDomains(certificates));
  for (const cert of certificates) {
    const certSanHosts = new Set(
      cert.nameValue
        .split("\n")
        .map((name) => normalizeHostname(name))
        .filter((name): name is string => Boolean(name)),
    );
    const fingerprint = cert.sha256 || cert.sha1 || cert.serialNumber || String(cert.id);
    const certAssetId = `certificate:${fingerprint}`;
    const status = certificateStatus(cert.notAfter);
    const risk = riskFromCertificateStatus(status);
    const riskReasons: string[] = [];
    if (status === "expired") {
      riskReasons.push(`CT record shows notAfter ${formatEvidenceDate(cert.notAfter)}; the certificate window has ended.`);
      addFinding({
        id: `finding:cert-expired:${certAssetId}`,
        title: `Expired certificate record: ${cert.commonName || fingerprint.slice(0, 16)}`,
        detail: `Certificate Transparency reports a notAfter date of ${formatEvidenceDate(cert.notAfter)}. Historical CT data does not prove that the certificate is still deployed.`,
        risk: "medium",
        assetId: certAssetId,
        source: "Certificate Transparency (crt.sh)",
        cveId: null,
        evidence: `Issuer ${cert.issuerName || "unknown"}; serial ${cert.serialNumber}`,
      });
    } else if (status === "expiring-soon") {
      riskReasons.push(`CT record shows notAfter ${formatEvidenceDate(cert.notAfter)}; renewal window is near.`);
      addFinding({
        id: `finding:cert-expiring:${certAssetId}`,
        title: `Certificate nearing expiry: ${cert.commonName || fingerprint.slice(0, 16)}`,
        detail: `Certificate Transparency reports notAfter ${formatEvidenceDate(cert.notAfter)}. Verify renewal in your authoritative certificate inventory; CT data alone does not confirm deployment.`,
        risk: "medium",
        assetId: certAssetId,
        source: "Certificate Transparency (crt.sh)",
        cveId: null,
        evidence: `Issuer ${cert.issuerName || "unknown"}; serial ${cert.serialNumber}`,
      });
    }

    const certCves = cveReferences
      .filter((ref) => ref.observedIn === "Certificate Transparency")
      .map((ref) => ref.id);

    pushAsset({
      id: certAssetId,
      name: cert.commonName || `CT certificate ${cert.id}`,
      type: "certificate",
      value: fingerprint,
      hostname: cert.commonName || null,
      ipAddress: null,
      sources: ["Certificate Transparency (crt.sh)"],
      firstSeen: cert.notBefore,
      lastSeen: cert.notAfter,
      risk,
      riskReasons,
      status,
      tags: ["ct-log", ...(status === "expired" ? ["expired"] : []), ...(status === "expiring-soon" ? ["expiring soon"] : [])],
      cves: certCves,
      evidence: [
        {
          source: "Certificate Transparency (crt.sh)",
          detail: `Issuer: ${cert.issuerName || "unknown"}; notBefore ${formatEvidenceDate(cert.notBefore)}; notAfter ${formatEvidenceDate(cert.notAfter)}; ${sanDomainSet.size} SAN hostnames across all certificates.`,
          observedAt: cert.entryTimestamp || cert.notBefore,
        },
      ],
    });

    for (const host of certSanHosts) {
      if (!isInScope(host, rootDomain)) continue;
      relate(`domain:${host}`, certAssetId, "certificate-coverage", "Certificate SAN", `${host} appears in certificate ${fingerprint.slice(0, 16)}.`);
    }
  }

  // CVE evidence is only shown when an explicit identifier was observed in a
  // passive source. No software-to-CVE inference is attempted.
  for (const cve of cveReferences) {
    const risk = cve.inKev ? "high" : riskFromCvss(cve.severity);
    const assetId = /DNS|RDAP|Hosting/i.test(cve.observedIn)
      ? subjectAssetId
      : cve.observedIn === "Certificate Transparency"
        ? rootAssetId
        : null;
    addFinding({
      id: `finding:cve:${cve.id}`,
      title: cve.inKev ? `KEV-listed CVE reference: ${cve.id}` : `CVE reference observed: ${cve.id}`,
      detail: cve.inKev
        ? `${cve.id} was observed in ${cve.observedIn} and appears in the CISA KEV catalog${cve.kevDateAdded ? ` (added ${formatEvidenceDate(cve.kevDateAdded)})` : ""}. This is a correlation lead, not proof that the asset is vulnerable.`
        : `${cve.id} was observed in ${cve.observedIn}. CVSS: ${cve.severity ?? "not reported"}. Confirm applicability with an authorized vulnerability assessment.`,
      risk,
      assetId,
      source: cve.observedIn,
      cveId: cve.id,
      evidence: `Explicit CVE identifier found in ${cve.observedIn} evidence.`,
    });
    if (assetId) {
      const asset = assets.find((item) => item.id === assetId);
      if (asset && !asset.cves.includes(cve.id)) asset.cves.push(cve.id);
      relate(assetId, `cve:${cve.id}`, "cve-reference", "CVE reference", `${cve.id} observed in ${cve.observedIn}.`);
    }
  }

  // DNS configuration observations and their limitations.
  if (intelligence.security.dnssec === false) {
    addFinding({
      id: "finding:dnssec",
      title: "DNSSEC not advertised in RDAP",
      detail: "The RDAP delegation record does not indicate a signed delegation. Some registries omit this field, so validate DNSSEC with your authoritative DNS provider before treating it as a misconfiguration.",
      risk: "low",
      assetId: rootAssetId,
      source: "RDAP",
      cveId: null,
      evidence: "RDAP dnssec value: false",
    });
  }

  const dnsNameservers = (dnsRecords.NS ?? [])
    .map((record) => normalizeHostname(record.value))
    .filter((value): value is string => Boolean(value));
  const rdapNameservers = intelligence.nameservers
    .map((ns) => normalizeHostname(ns.name))
    .filter((value): value is string => Boolean(value));
  if (dnsNameservers.length > 0 && rdapNameservers.length > 0) {
    const dnsSet = new Set(dnsNameservers);
    const rdapSet = new Set(rdapNameservers);
    const differs =
      dnsSet.size !== rdapSet.size || [...dnsSet].some((name) => !rdapSet.has(name));
    if (differs) {
      addFinding({
        id: "finding:ns-mismatch",
        title: "DNS and RDAP nameserver sets differ",
        detail: "Authoritative NS records from DoH and nameservers in the RDAP registration record are not identical. This can be legitimate (for example, during delegation changes); review against your authoritative DNS configuration.",
        risk: "low",
        assetId: rootAssetId,
        source: "DNS over HTTPS + RDAP",
        cveId: null,
        evidence: `DNS NS: ${dnsNameservers.join(", ")}; RDAP NS: ${rdapNameservers.join(", ")}`,
      });
    }
  }

  if (resolvedIps.length === 0) {
    addFinding({
      id: "finding:no-address",
      title: "No address records returned by DoH",
      detail: "The queried DNS providers returned no A or AAAA records. This does not prove the hostname is offline; it only describes the DNS response observed during this investigation.",
      risk: "unknown",
      assetId: subjectAssetId,
      source: "DNS over HTTPS",
      cveId: null,
      evidence: "A and AAAA answer sections were empty",
    });
  }

  // Source attribution panel. These states describe this investigation, not
  // global provider health.
  const ipReputationCount = Array.from(ipReputations.values()).filter(hasIpReputationData).length;
  const sources: AttackSurfaceSourceStatus[] = [
    {
      id: "dns-doh",
      label: "DNS over HTTPS (Cloudflare / Google)",
      scope: `A, AAAA, CNAME, MX, NS, TXT, SOA, PTR, CAA for ${domain}`,
      state: sourceState(allDnsRecords.length),
      detail: `${allDnsRecords.length} DNS record${allDnsRecords.length === 1 ? "" : "s"} returned.`,
      limitation: "Point-in-time DNS snapshot; no zone transfer or exhaustive subdomain enumeration.",
    },
    {
      id: "rdap",
      label: "RDAP (IANA bootstrap)",
      scope: `Registration data for estimated root ${rootDomain}`,
      state: sourceState(intelligence.rdap ? 1 : 0),
      detail: intelligence.rdap ? "Registration record returned." : "No registration record returned.",
      limitation: "Root domain uses a static TLD heuristic, not a full Public Suffix List; registrant data is often redacted.",
    },
    {
      id: "ct",
      label: "Certificate Transparency (crt.sh)",
      scope: `Public certificate records for %.${rootDomain}`,
      state: sourceState(certificates.length),
      detail: `${certificates.length} certificate record${certificates.length === 1 ? "" : "s"} returned.`,
      limitation: "CT logs are public but not exhaustive; entries are historical and do not prove a hostname is live.",
    },
    {
      id: "ip-reputation",
      label: "IP reputation (existing Supabase proxy)",
      scope: `Enrichment for up to ${MAX_IP_ENRICHMENT} public resolved IPs`,
      state: enrichIps ? sourceState(ipReputationCount) : "not-applicable",
      detail: enrichIps
        ? `${ipReputationCount} of ${Math.min(publicIps.length, MAX_IP_ENRICHMENT)} IPs returned reputation data.`
        : "No public resolved IPs available for enrichment.",
      limitation: "Uses existing server-side secrets only; unavailable sources are omitted rather than guessed.",
    },
    {
      id: "nvd",
      label: "NVD 2.0",
      scope: "Details for CVE IDs explicitly found in passive evidence",
      state: cveIds.length === 0 ? "not-applicable" : sourceState(cveReferences.filter((ref) => ref.severity !== null).length),
      detail: cveIds.length === 0 ? "No CVE identifiers observed in collected evidence." : `${cveReferences.filter((ref) => ref.severity !== null).length} CVE record${cveReferences.filter((ref) => ref.severity !== null).length === 1 ? "" : "s"} enriched.`,
      limitation: "Only explicit CVE references are queried. No software-to-CVE inference is performed.",
    },
    {
      id: "kev",
      label: "CISA KEV",
      scope: "Known-exploited status for correlated CVE IDs",
      state: cveIds.length === 0 ? "not-applicable" : kevFeedAvailable ? "returned-data" : "unavailable",
      detail: cveIds.length === 0 ? "No correlated CVE IDs." : kevFeedAvailable ? `${cveReferences.filter((ref) => ref.inKev).length} KEV match${cveReferences.filter((ref) => ref.inKev).length === 1 ? "" : "es"}.` : "KEV catalog unavailable.",
      limitation: "Catalog membership does not prove a specific asset is vulnerable.",
    },
    {
      id: "epss",
      label: "FIRST EPSS",
      scope: "Exploit probability scores for correlated CVE IDs",
      state: cveIds.length === 0 ? "not-applicable" : sourceState(cveReferences.filter((ref) => ref.epssScore !== null).length),
      detail: cveIds.length === 0 ? "No correlated CVE IDs." : `${cveReferences.filter((ref) => ref.epssScore !== null).length} score${cveReferences.filter((ref) => ref.epssScore !== null).length === 1 ? "" : "s"} returned.`,
      limitation: "EPSS is population-level exploit likelihood, not asset-specific exploitation evidence.",
    },
    {
      id: "active-probes",
      label: "Active service probing / technology fingerprinting",
      scope: "Not performed",
      state: "not-applicable",
      detail: "No port scans, HTTP requests, banner grabs, or vulnerability checks were executed against discovered assets.",
      limitation: "Exposed service and technology views are DNS-derived hints only.",
    },
    {
      id: "paid-sources",
      label: "Shodan / Censys / SecurityTrails / paid feeds",
      scope: "Excluded",
      state: "not-applicable",
      detail: "Not integrated because these services require authentication, paid plans, or unsuitable static-browser terms.",
      limitation: "No API keys are present in browser code.",
    },
  ];

  const limitations = [
    "Defensive OSINT only: investigate only domains you own or are authorized to assess.",
    "Asset discovery is not exhaustive. Public DNS and Certificate Transparency provide partial, historical views.",
    "Certificate Transparency entries are historical evidence; they do not prove that a hostname or certificate is currently deployed.",
    "DNS-derived service hints are not port scans and do not prove service availability or reachability.",
    "CVE correlations require an explicit CVE identifier in collected evidence. No vulnerability is claimed without supporting evidence.",
    "KEV and EPSS describe vulnerability intelligence, not asset-specific exploitability.",
    "Technology provider hints use conservative DNS naming patterns and are explicitly labeled as heuristics.",
  ];

  const highRiskAssets = assets.filter((asset) => asset.risk === "high");

  return {
    domain,
    rootDomain,
    fetchedAt: intelligence.fetchedAt,
    assets,
    relationships,
    findings,
    serviceHints,
    cveReferences,
    sources,
    limitations,
    counts: {
      assets: assets.length,
      subdomains: assets.filter((asset) => asset.type === "subdomain").length,
      ips: assets.filter((asset) => asset.type === "ip-address").length,
      certificates: assets.filter((asset) => asset.type === "certificate").length,
      technologies: assets.filter((asset) => asset.type === "technology").length,
      cves: cveReferences.length,
      findings: findings.length,
      highRisk: highRiskAssets.length,
    },
  };
}

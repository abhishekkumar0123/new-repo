import type {
  IncidentRecord,
  IncidentTimelineEntry,
  IndicatorGroup,
  IndicatorLink,
} from "./types";

type IndicatorKind = IndicatorLink["kind"];

const MAX_VALUES_PER_GROUP = 8;

const IPV4_PATTERN =
  /\b(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)){3}\b/g;
const DOMAIN_PATTERN =
  /\b(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}\b/g;
const HASH_PATTERN = /\b(?:[a-fA-F0-9]{32}|[a-fA-F0-9]{40}|[a-fA-F0-9]{64})\b/g;
const CVE_PATTERN = /CVE-\d{4}-\d{4,7}/gi;
const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;

function unique(values: string[], limit = MAX_VALUES_PER_GROUP) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const value = raw.trim().replace(/[),.;!?'"`]+$/, "");
    if (!value || value.length > 2048) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
    if (result.length >= limit) break;
  }
  return result;
}

function isValidDomain(value: string) {
  return (
    value.length <= 253 &&
    /^(?=.{4,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/.test(
      value,
    )
  );
}

function isValidUrl(value: string) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function matchAll(text: string, pattern: RegExp) {
  return Array.from(text.matchAll(new RegExp(pattern.source, pattern.flags)));
}

function extractUrls(text: string) {
  return unique(
    matchAll(text, URL_PATTERN)
      .map((match) => match[0])
      .filter(isValidUrl),
  );
}

function extractDomains(text: string) {
  const fromUrls = extractUrls(text).flatMap((value) => {
    try {
      return [new URL(value).hostname];
    } catch {
      return [];
    }
  });
  const candidates = matchAll(text, DOMAIN_PATTERN).map((match) => match[0]);
  return unique([...fromUrls, ...candidates].filter(isValidDomain));
}

function buildLinks(kind: IndicatorKind, value: string, index: number): IndicatorLink[] {
  const encoded = encodeURIComponent(value);
  const base = { kind, label: value };

  if (kind === "cve") {
    return [
      {
        ...base,
        id: `cve-explorer-${index}-${encoded}`,
        module: "CVE Explorer",
        href: `/vulnerabilities?q=${encoded}`,
      },
      {
        ...base,
        id: `cve-threat-intel-${index}-${encoded}`,
        module: "Threat Intelligence",
        href: `/threat-intelligence?q=${encoded}`,
      },
    ];
  }

  const primary: Record<Exclude<IndicatorKind, "cve">, { module: string; href: string }> = {
    ip: { module: "IP Reputation", href: `/ip-reputation?ip=${encoded}` },
    domain: {
      module: "Domain Intelligence",
      href: `/domain-intelligence?domain=${encoded}`,
    },
    url: { module: "URL Analyzer", href: `/url-analyzer?url=${encoded}` },
    hash: { module: "Hash Lookup", href: `/hash-lookup?hash=${encoded}` },
  };

  const selected = primary[kind];
  return [
    {
      ...base,
      id: `${kind}-primary-${index}-${encoded}`,
      module: selected.module,
      href: selected.href,
    },
    {
      ...base,
      id: `${kind}-ioc-${index}-${encoded}`,
      module: "IOC Enrichment",
      href: `/ioc-enrichment?ioc=${encoded}`,
    },
    {
      ...base,
      id: `${kind}-threat-intel-${index}-${encoded}`,
      module: "Threat Intelligence",
      href: `/threat-intelligence?q=${encoded}`,
    },
  ];
}

function buildGroup(
  kind: IndicatorKind,
  label: string,
  values: string[],
  source: IndicatorGroup["source"],
): IndicatorGroup | null {
  if (values.length === 0) return null;
  return {
    kind,
    label,
    source,
    values,
    links: values.flatMap((value, index) => buildLinks(kind, value, index)),
  };
}

const ASSOCIATED_LABELS: Record<IndicatorKind, string> = {
  ip: "Associated IPs",
  domain: "Associated domains",
  url: "Associated URLs",
  hash: "Associated hashes",
  cve: "Associated CVEs",
};

const DETECTED_LABELS: Record<IndicatorKind, string> = {
  ip: "Candidate IPs in notes",
  domain: "Candidate domains in notes",
  url: "Candidate URLs in notes",
  hash: "Candidate hashes in notes",
  cve: "Candidate CVEs in notes",
};

/**
 * Builds navigation links only. This module never performs lookups or contacts
 * third-party services; the existing investigation modules remain authoritative.
 */
export function buildIndicatorGroups(
  incident: IncidentRecord | null,
  timeline: IncidentTimelineEntry[] = [],
): IndicatorGroup[] {
  if (!incident) return [];

  const associated: Record<IndicatorKind, string[]> = {
    ip: unique(incident.ips),
    domain: unique(incident.domains),
    url: unique(incident.urls),
    hash: unique(incident.hashes),
    cve: unique(incident.cves).map((value) => value.toUpperCase()),
  };

  const noteText = [
    incident.description,
    incident.investigationNotes,
    incident.resolutionSummary,
    ...timeline
      .filter((entry) => entry.incidentId === incident.id)
      .map((entry) => entry.note),
  ]
    .join("\n")
    .slice(0, 20000);

  const detectedCandidates: Record<IndicatorKind, string[]> = {
    ip: matchAll(noteText, IPV4_PATTERN).map((match) => match[0]),
    domain: extractDomains(noteText),
    url: extractUrls(noteText),
    hash: matchAll(noteText, HASH_PATTERN).map((match) => match[0]),
    cve: matchAll(noteText, CVE_PATTERN).map((match) => match[0].toUpperCase()),
  };

  const associatedKeys: Record<IndicatorKind, Set<string>> = {
    ip: new Set(associated.ip.map((value) => value.toLowerCase())),
    domain: new Set(associated.domain.map((value) => value.toLowerCase())),
    url: new Set(associated.url.map((value) => value.toLowerCase())),
    hash: new Set(associated.hash.map((value) => value.toLowerCase())),
    cve: new Set(associated.cve.map((value) => value.toLowerCase())),
  };

  const detected: Record<IndicatorKind, string[]> = {
    ip: [],
    domain: [],
    url: [],
    hash: [],
    cve: [],
  };
  (Object.keys(detected) as IndicatorKind[]).forEach((kind) => {
    detected[kind] = unique(
      detectedCandidates[kind].filter(
        (value) => !associatedKeys[kind].has(value.toLowerCase()),
      ),
    );
  });

  const kinds: IndicatorKind[] = ["ip", "domain", "url", "hash", "cve"];
  const groups: IndicatorGroup[] = [];
  kinds.forEach((kind) => {
    const group = buildGroup(
      kind,
      ASSOCIATED_LABELS[kind],
      associated[kind],
      "associated",
    );
    if (group) groups.push(group);
  });
  kinds.forEach((kind) => {
    const group = buildGroup(
      kind,
      DETECTED_LABELS[kind],
      detected[kind],
      "detected",
    );
    if (group) groups.push(group);
  });
  return groups;
}

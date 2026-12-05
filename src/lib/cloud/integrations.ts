import type { AnalyzedFinding, FindingCategory } from "./types";

export interface CloudIntegrationLink {
  id: string;
  module: string;
  href: string;
  reason: string;
}

/**
 * Navigation only. This module does not transmit findings, open tickets,
 * or push data into another workspace.
 */
const INTERNAL_ROUTES = new Set([
  "/compliance-center",
  "/incident-response",
  "/siem-analyzer",
  "/attack-surface",
  "/pcap-analyzer",
  "/vulnerabilities",
]);

function link(
  id: string,
  module: string,
  href: string,
  reason: string,
): CloudIntegrationLink {
  return { id, module, href: INTERNAL_ROUTES.has(href) ? href : "/", reason };
}

const CATEGORY_LINKS: Record<FindingCategory, CloudIntegrationLink[]> = {
  "Public Access": [
    link(
      "public-access-surface",
      "Attack Surface",
      "/attack-surface",
      "Review externally visible assets and exposure context.",
    ),
    link(
      "public-access-compliance",
      "Compliance Center",
      "/compliance-center",
      "Record an access-control assessment for the relevant framework.",
    ),
  ],
  "IAM & Permissions": [
    link(
      "iam-compliance",
      "Compliance Center",
      "/compliance-center",
      "Document identity and access control evidence.",
    ),
    link(
      "iam-siem",
      "SIEM Analyzer",
      "/siem-analyzer",
      "Look for related privilege-use events in local log data.",
    ),
  ],
  "Excessive Permissions": [
    link(
      "permissions-compliance",
      "Compliance Center",
      "/compliance-center",
      "Track least-privilege control assessments.",
    ),
    link(
      "permissions-siem",
      "SIEM Analyzer",
      "/siem-analyzer",
      "Correlate the role or policy with local administrative events.",
    ),
  ],
  Encryption: [
    link(
      "encryption-compliance",
      "Compliance Center",
      "/compliance-center",
      "Record data-protection evidence for the relevant framework.",
    ),
  ],
  "Logging & Monitoring": [
    link(
      "logging-siem",
      "SIEM Analyzer",
      "/siem-analyzer",
      "Check whether equivalent events appear in your local log set.",
    ),
    link(
      "logging-incident",
      "Incident Response",
      "/incident-response",
      "Prepare an investigation record if the gap affects response.",
    ),
  ],
  "Network Security": [
    link(
      "network-surface",
      "Attack Surface",
      "/attack-surface",
      "Compare with externally observed exposure.",
    ),
    link(
      "network-pcap",
      "PCAP Analyzer",
      "/pcap-analyzer",
      "Review local traffic captures for matching inbound activity.",
    ),
  ],
  "Weak Configuration": [
    link(
      "configuration-compliance",
      "Compliance Center",
      "/compliance-center",
      "Track the configuration gap as a control assessment or remediation task.",
    ),
  ],
};

export function buildCloudIntegrationLinks(
  finding: AnalyzedFinding | null,
): CloudIntegrationLink[] {
  if (!finding) {
    return [
      link(
        "all-compliance",
        "Compliance Center",
        "/compliance-center",
        "Record framework assessments informed by your cloud findings.",
      ),
      link(
        "all-incident",
        "Incident Response",
        "/incident-response",
        "Open an investigation when a finding needs incident follow-up.",
      ),
      link(
        "all-siem",
        "SIEM Analyzer",
        "/siem-analyzer",
        "Analyze local logs for related activity.",
      ),
    ];
  }

  const links = [...CATEGORY_LINKS[finding.category]];
  if (finding.severity === "Critical" || finding.severity === "High") {
    links.push(
      link(
        "high-severity-incident",
        "Incident Response",
        "/incident-response",
        "High-impact findings may warrant an investigation record.",
      ),
    );
  }
  links.push(
    link(
      "finding-vulnerabilities",
      "Vulnerability Explorer",
      "/vulnerabilities",
      "Review related public vulnerability intelligence where applicable.",
    ),
  );

  const seen = new Set<string>();
  return links.filter((item) => {
    const key = `${item.module}|${item.href}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

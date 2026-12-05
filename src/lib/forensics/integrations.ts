/** Part 18 — manual handoff links into existing investigation modules. */

import { isSha256, normalizeSha256 } from "./hash";
import type { InvestigationLink } from "./types";

export const CONNECTED_MODULES = [
  { label: "Hash Lookup & Malware Intelligence", href: "/hash-lookup", detail: "Look up a hash only by explicit user action." },
  { label: "IOC Enrichment", href: "/ioc-enrichment", detail: "Pivot on a hash, domain, IP, or URL." },
  { label: "Threat Intelligence", href: "/threat-intelligence", detail: "Review existing intelligence context." },
  { label: "Incident Response", href: "/incident-response", detail: "Open or update an incident case manually." },
  { label: "SIEM Analyzer", href: "/siem-analyzer", detail: "Correlate exported logs with normalized events." },
  { label: "PCAP Analyzer", href: "/pcap-analyzer", detail: "Inspect a network capture locally." },
] as const;

/** Hash links are navigations only. No hash, file, or metadata is transmitted automatically. */
export function hashInvestigationLinks(value: string): InvestigationLink[] {
  if (!isSha256(value)) return [];
  const hash = normalizeSha256(value);
  const encoded = encodeURIComponent(hash);
  return [
    {
      id: `hash-lookup-${hash}`,
      module: "Hash Lookup & Malware Intelligence",
      label: "Open in Hash Lookup",
      href: `/hash-lookup?hash=${encoded}`,
    },
    {
      id: `ioc-${hash}`,
      module: "IOC Enrichment",
      label: "Enrich hash",
      href: `/ioc-enrichment?ioc=${encoded}`,
    },
    {
      id: `threat-${hash}`,
      module: "Threat Intelligence",
      label: "Search intelligence",
      href: `/threat-intelligence?q=${encoded}`,
    },
    {
      id: `ir-${hash}`,
      module: "Incident Response",
      label: "Manual incident handoff",
      href: "/incident-response",
    },
  ];
}

export function artifactInvestigationLinks(value: string): InvestigationLink[] {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return [];
  const encoded = encodeURIComponent(trimmed);
  const links: InvestigationLink[] = [
    {
      id: `ioc-artifact-${encoded.slice(0, 80)}`,
      module: "IOC Enrichment",
      label: "Enrich value",
      href: `/ioc-enrichment?ioc=${encoded}`,
    },
    {
      id: `threat-artifact-${encoded.slice(0, 80)}`,
      module: "Threat Intelligence",
      label: "Search intelligence",
      href: `/threat-intelligence?q=${encoded}`,
    },
  ];
  if (/^https?:\/\//i.test(trimmed)) {
    links.unshift({
      id: `url-artifact-${encoded.slice(0, 80)}`,
      module: "URL Analyzer",
      label: "Inspect URL",
      href: `/url-analyzer?url=${encoded}`,
    });
  }
  return links;
}

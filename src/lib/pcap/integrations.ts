/** Part 17 — handoff links into the existing investigation modules. */

import type { FlowRecord } from "./types";

export interface InvestigationLink {
  id: string;
  module: string;
  label: string;
  href: string;
}

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)$/;
const DOMAIN = /^(?=.{4,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

function links(kind: "ip" | "domain" | "url", value: string): InvestigationLink[] {
  const encoded = encodeURIComponent(value);
  if (kind === "ip") {
    return [
      { id: `ip-reputation-${encoded}`, module: "IP Reputation", label: value, href: `/ip-reputation?ip=${encoded}` },
      { id: `ip-ioc-${encoded}`, module: "IOC Enrichment", label: value, href: `/ioc-enrichment?ioc=${encoded}` },
      { id: `ip-threat-${encoded}`, module: "Threat Intelligence", label: value, href: `/threat-intelligence?ioc=${encoded}` },
      { id: `ip-ir-${encoded}`, module: "Incident Response", label: value, href: "/incident-response" },
    ];
  }
  if (kind === "domain") {
    return [
      { id: `domain-intel-${encoded}`, module: "Domain Intelligence", label: value, href: `/domain-intelligence?domain=${encoded}` },
      { id: `domain-url-${encoded}`, module: "URL Analyzer", label: `http://${value}/`, href: `/url-analyzer?url=${encodeURIComponent(`http://${value}/`)}` },
      { id: `domain-ioc-${encoded}`, module: "IOC Enrichment", label: value, href: `/ioc-enrichment?ioc=${encoded}` },
      { id: `domain-threat-${encoded}`, module: "Threat Intelligence", label: value, href: `/threat-intelligence?ioc=${encoded}` },
    ];
  }
  return [
    { id: `url-analyzer-${encoded}`, module: "URL Analyzer", label: value, href: `/url-analyzer?url=${encoded}` },
    { id: `url-ioc-${encoded}`, module: "IOC Enrichment", label: value, href: `/ioc-enrichment?ioc=${encoded}` },
    { id: `url-threat-${encoded}`, module: "Threat Intelligence", label: value, href: `/threat-intelligence?ioc=${encoded}` },
  ];
}

export function ipInvestigationLinks(value: string): InvestigationLink[] {
  return IPV4.test(value) ? links("ip", value) : [];
}

export function domainInvestigationLinks(value: string): InvestigationLink[] {
  return DOMAIN.test(value) ? links("domain", value) : [];
}

export function flowInvestigationLinks(flow: FlowRecord): InvestigationLink[] {
  const seen = new Set<string>();
  const result: InvestigationLink[] = [];
  for (const value of [flow.sourceIp, flow.destinationIp]) {
    if (!IPV4.test(value) || seen.has(value)) continue;
    seen.add(value);
    result.push(...links("ip", value));
  }
  return result;
}

export const CONNECTED_MODULES = [
  { label: "SIEM Analyzer", href: "/siem-analyzer", detail: "Correlate packet metadata with normalized logs." },
  { label: "IP Reputation", href: "/ip-reputation", detail: "Investigate communicating addresses." },
  { label: "Domain Intelligence", href: "/domain-intelligence", detail: "Review queried domains." },
  { label: "URL Analyzer", href: "/url-analyzer", detail: "Inspect HTTP hosts safely." },
  { label: "IOC Enrichment", href: "/ioc-enrichment", detail: "Pivot on IPs and domains." },
  { label: "Threat Intelligence", href: "/threat-intelligence", detail: "Search existing intelligence context." },
  { label: "Incident Response", href: "/incident-response", detail: "Open a case or add investigation notes." },
] as const;

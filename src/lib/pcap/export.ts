/** Part 17 — formula-injection-safe exports and a self-contained printable report. */

import { downloadText, safeCsvCell, safeFilename } from "@/lib/siem/export";
import type {
  CapturedPacket,
  CaptureAnalytics,
  CaptureFormat,
  DnsRecord,
  FlowRecord,
  NetworkFinding,
} from "./types";

function toCsv(rows: Array<Array<unknown>>): string {
  return rows.map((row) => row.map(safeCsvCell).join(",")).join("\r\n");
}

function csvDocument(rows: Array<Array<unknown>>): string {
  return `\ufeff${toCsv(rows)}`;
}

const PACKET_COLUMNS = [
  "packet_number",
  "timestamp",
  "source_ip",
  "source_port",
  "destination_ip",
  "destination_port",
  "transport",
  "protocol",
  "service",
  "length",
  "captured_length",
  "tcp_flags",
  "dns_query",
  "dns_answers",
  "http_method",
  "http_path",
  "http_host",
  "tls_sni",
  "icmp_type",
  "info",
  "parse_warnings",
] as const;

export function packetsToCsv(packets: CapturedPacket[]): string {
  const rows: Array<Array<unknown>> = [[...PACKET_COLUMNS]];
  for (const packet of packets) {
    rows.push([
      packet.number,
      packet.timestamp,
      packet.sourceIp,
      packet.sourcePort ?? "",
      packet.destinationIp,
      packet.destinationPort ?? "",
      packet.transport,
      packet.protocol,
      packet.service,
      packet.length,
      packet.capturedLength,
      packet.flags.join(","),
      packet.dns?.queryName || "",
      (packet.dns?.answers || []).join("; "),
      packet.http?.method || "",
      packet.http?.path || "",
      packet.http?.host || "",
      packet.tls?.serverName || "",
      packet.icmp?.type ?? "",
      packet.info,
      packet.parseWarnings.join("; "),
    ]);
  }
  return csvDocument(rows);
}

const FLOW_COLUMNS = [
  "flow_id",
  "source_ip",
  "source_port",
  "destination_ip",
  "destination_port",
  "protocol",
  "service",
  "state",
  "packets",
  "bytes",
  "first_seen",
  "last_seen",
  "flags",
  "dns_queries",
  "http_paths",
  "tls_names",
] as const;

export function flowsToCsv(flows: FlowRecord[]): string {
  const rows: Array<Array<unknown>> = [[...FLOW_COLUMNS]];
  for (const flow of flows) {
    rows.push([
      flow.key,
      flow.sourceIp,
      flow.sourcePort ?? "",
      flow.destinationIp,
      flow.destinationPort ?? "",
      flow.protocol,
      flow.service,
      flow.state,
      flow.packets,
      flow.bytes,
      flow.firstSeen,
      flow.lastSeen,
      flow.flags.join(","),
      flow.dnsQueries.join("; "),
      flow.httpPaths.join("; "),
      flow.tlsNames.join("; "),
    ]);
  }
  return csvDocument(rows);
}

const FINDING_COLUMNS = [
  "finding_id",
  "title",
  "category",
  "severity",
  "confidence",
  "reason",
  "evidence",
  "packet_numbers",
  "mitre_attck",
  "investigation_steps",
  "limitation",
] as const;

export function findingsToCsv(findings: NetworkFinding[]): string {
  const rows: Array<Array<unknown>> = [[...FINDING_COLUMNS]];
  for (const finding of findings) {
    rows.push([
      finding.id,
      finding.title,
      finding.category,
      finding.severity,
      finding.confidence,
      finding.reason,
      finding.evidence.join("; "),
      finding.packetNumbers.join(" "),
      finding.mitreIds.join(" "),
      finding.investigation.join("; "),
      finding.limitation,
    ]);
  }
  return csvDocument(rows);
}

const DNS_COLUMNS = [
  "domain",
  "query_type",
  "queries",
  "responses",
  "response_codes",
  "answers",
  "first_seen",
  "last_seen",
  "packet_numbers",
] as const;

export function dnsToCsv(records: DnsRecord[]): string {
  const rows: Array<Array<unknown>> = [[...DNS_COLUMNS]];
  for (const record of records) {
    rows.push([
      record.domain,
      record.queryType,
      record.queries,
      record.responses,
      record.responseCodes.join("; "),
      record.answers.join("; "),
      record.firstSeen,
      record.lastSeen,
      record.packetNumbers.join(" "),
    ]);
  }
  return csvDocument(rows);
}

export interface ExportMeta {
  sourceLabel: string;
  fileName: string;
  format: CaptureFormat;
  note: string;
}

export function packetsToJson(packets: CapturedPacket[], meta: ExportMeta): string {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      note: meta.note,
      source: { label: meta.sourceLabel, fileName: meta.fileName, format: meta.format },
      packetCount: packets.length,
      packets: packets.map((packet) => ({
        id: packet.id,
        number: packet.number,
        timestamp: packet.timestamp,
        hasTimestamp: packet.hasTimestamp,
        sourceIp: packet.sourceIp,
        sourcePort: packet.sourcePort,
        destinationIp: packet.destinationIp,
        destinationPort: packet.destinationPort,
        transport: packet.transport,
        protocol: packet.protocol,
        service: packet.service,
        length: packet.length,
        capturedLength: packet.capturedLength,
        flags: packet.flags,
        layers: packet.layers,
        info: packet.info,
        rawHex: packet.rawHex,
        tcp: packet.tcp,
        udp: packet.udp,
        dns: packet.dns,
        http: packet.http,
        tls: packet.tls,
        icmp: packet.icmp,
        arp: packet.arp,
        dhcp: packet.dhcp,
        parseWarnings: packet.parseWarnings,
      })),
    },
    null,
    2,
  );
}

export function flowsToJson(flows: FlowRecord[], meta: ExportMeta): string {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      note: meta.note,
      source: { label: meta.sourceLabel, fileName: meta.fileName, format: meta.format },
      flowCount: flows.length,
      flows,
    },
    null,
    2,
  );
}

export function findingsToJson(findings: NetworkFinding[], meta: ExportMeta): string {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      note: meta.note,
      caveat: "Heuristic observations only; not confirmed attacks.",
      source: { label: meta.sourceLabel, fileName: meta.fileName, format: meta.format },
      findingCount: findings.length,
      findings,
    },
    null,
    2,
  );
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function htmlRows(headers: string[], rows: Array<Array<unknown>>, max = 25): string {
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("");
  const body = rows
    .slice(0, max)
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
    .join("");
  return `<table><thead><tr>${head}</tr></thead><tbody>${body || '<tr><td colspan="' + headers.length + '">No data</td></tr>'}</tbody></table>`;
}

export interface ReportInput {
  meta: ExportMeta;
  analytics: CaptureAnalytics;
  packets: CapturedPacket[];
  flows: FlowRecord[];
  findings: NetworkFinding[];
  dnsRecords: DnsRecord[];
  parseIssues: string[];
}

export function buildAnalysisReport(input: ReportInput): string {
  const { meta, analytics } = input;
  const summary = [
    ["Packets", analytics.totalPackets],
    ["Bytes", analytics.totalBytes.toLocaleString()],
    ["Flows", input.flows.length],
    ["DNS records", input.dnsRecords.length],
    ["Findings", input.findings.length],
    ["Parsed timestamps", analytics.parsedTimestamps],
  ];
  const protocols = analytics.protocolStats.map((stat) => [
    stat.protocol,
    stat.packets,
    stat.bytes.toLocaleString(),
    `${stat.packetPercent.toFixed(1)}%`,
  ]);
  const talkers = analytics.topIps.map((item) => [item.label, item.packets, item.bytes.toLocaleString()]);
  const flowRows = input.flows.slice(0, 20).map((flow) => [
    `${flow.sourceIp}:${flow.sourcePort ?? "-"}`,
    `${flow.destinationIp}:${flow.destinationPort ?? "-"}`,
    flow.protocol,
    flow.packets,
    flow.bytes.toLocaleString(),
    flow.state,
  ]);
  const findingRows = input.findings.map((finding) => [
    finding.severity,
    finding.title,
    finding.confidence,
    finding.reason,
    finding.packetNumbers.slice(0, 6).join(", "),
  ]);
  const dnsRows = input.dnsRecords.slice(0, 20).map((record) => [
    record.domain,
    record.queryType,
    record.queries,
    record.responses,
    record.responseCodes.join(", "),
    record.answers.slice(0, 3).join("; "),
  ]);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>PCAP Analysis Report — ${escapeHtml(meta.fileName)}</title>
<style>
  :root { color-scheme: light; }
  body { font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: #111; margin: 0; padding: 28px; background: #fff; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 13px; margin: 24px 0 8px; border-bottom: 1px solid #bbb; padding-bottom: 4px; }
  p.note { color: #555; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { border: 1px solid #bbb; padding: 5px 7px; text-align: left; vertical-align: top; }
  th { background: #eee; }
  tr:nth-child(even) td { background: #fafafa; }
  .summary { display: flex; flex-wrap: wrap; gap: 8px; }
  .summary div { border: 1px solid #bbb; padding: 8px 12px; min-width: 120px; }
  .summary strong { display: block; font-size: 16px; }
  button { margin-bottom: 16px; padding: 8px 12px; font: inherit; cursor: pointer; }
  @media print { button { display: none; } body { padding: 0; } }
</style>
</head>
<body>
<button type="button" onclick="window.print()">Print report</button>
<h1>Network Traffic Analysis Report</h1>
<p class="note">${escapeHtml(meta.sourceLabel)} · ${escapeHtml(meta.fileName)} · ${escapeHtml(meta.format.toUpperCase())} · Generated ${escapeHtml(new Date().toISOString())}</p>
<p class="note">${escapeHtml(meta.note)}</p>
<p class="note">Findings are heuristic observations derived from packet metadata only. They are not confirmed attacks.</p>
<h2>Capture summary</h2>
<div class="summary">${summary.map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("")}</div>
<h2>Protocol distribution</h2>
${htmlRows(["Protocol", "Packets", "Bytes", "Packet share"], protocols)}
<h2>Top communicating IPs</h2>
${htmlRows(["IP", "Packets", "Bytes"], talkers)}
<h2>Flow summary</h2>
${htmlRows(["Source", "Destination", "Protocol", "Packets", "Bytes", "State"], flowRows)}
<h2>Heuristic findings</h2>
${htmlRows(["Severity", "Finding", "Confidence", "Reason", "Packets"], findingRows, 50)}
<h2>DNS investigation</h2>
${htmlRows(["Domain", "Type", "Queries", "Responses", "Codes", "Answers"], dnsRows)}
<h2>Parse issues</h2>
${htmlRows(["Issue"], input.parseIssues.map((issue) => [issue]), 50)}
</body>
</html>`;
}

export function downloadCaptureBytes(filename: string, bytes: Uint8Array): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeFilename(filename);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openPrintableReport(filename: string, html: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) downloadText(`${filename}.html`, html, "text/html");
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

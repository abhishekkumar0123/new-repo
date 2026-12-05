/** Part 17 — transparent, non-confirmatory network traffic heuristics. */

import type { SiemSeverity } from "@/lib/siem/types";
import type {
  CapturedPacket,
  CaptureAnalytics,
  DnsRecord,
  FindingConfidence,
  FlowRecord,
  NetworkFinding,
} from "./types";

export interface DetectionContext {
  packets: CapturedPacket[];
  flows: FlowRecord[];
  dnsRecords: DnsRecord[];
  analytics: CaptureAnalytics;
}

const COMMON_PORTS = new Set([
  20, 21, 22, 25, 53, 67, 68, 80, 110, 123, 143, 443, 445, 587, 993, 995, 1433, 3306, 3389, 5432, 5900, 8080, 8443,
]);

const INVESTIGATION = {
  uncommonPort: [
    "Confirm the service running on each port against the asset inventory.",
    "Compare with a baseline capture from the same network segment.",
    "Check endpoint process-to-port mappings on the communicating host.",
  ],
  repeatAttempts: [
    "Verify whether the source host is expected to initiate this many connections.",
    "Review authentication or service logs on the destination for the same time window.",
    "Correlate the source IP with the IP Reputation and Incident Response modules.",
  ],
  scan: [
    "Validate whether the source is an authorized vulnerability scanner.",
    "Review firewall and IDS logs for the same source and time window.",
    "Isolate the source only after corroborating evidence, not from this heuristic alone.",
  ],
  volume: [
    "Compare the flow against normal transfer volumes for both endpoints.",
    "Confirm whether the traffic corresponds to an approved backup, sync, or update job.",
    "Review application logs on the destination for the same session.",
  ],
  dns: [
    "Resolve the queried domains in Domain Intelligence and check first-seen dates.",
    "Inspect authoritative DNS logs for the same client and time range.",
    "Verify whether the client is expected to query high-volume or unusual names.",
  ],
  outbound: [
    "Confirm the destination is approved for outbound access from this source segment.",
    "Review proxy, firewall, and EDR telemetry for the same endpoints.",
    "Check the destination IP and any observed domains in Threat Intelligence.",
  ],
  credentials: [
    "Determine whether the application intentionally transmits credentials in cleartext.",
    "If this is production traffic, rotate affected credentials and move the service to TLS.",
    "Review server authentication logs for the same source and time window.",
  ],
  icmp: [
    "Confirm whether monitoring, discovery, or path-MTU tooling explains the pattern.",
    "Check router and firewall logs for the same ICMP sources.",
    "Correlate any sweep sources with authorized scanning schedules.",
  ],
} as const;

function limit<T>(values: T[], count: number): T[] {
  return values.slice(0, count);
}

function joinLabels(values: string[], count = 6): string {
  return limit(values, count).join(", ") || "—";
}

function createFinding(input: {
  id: string;
  title: string;
  category: string;
  severity: SiemSeverity;
  confidence: FindingConfidence;
  reason: string;
  evidence: string[];
  packetNumbers: number[];
  flowKeys: string[];
  mitreIds: string[];
  investigation: readonly string[];
  limitation: string;
}): NetworkFinding {
  return { ...input, investigation: [...input.investigation] };
}

function isPrivateIp(ip: string): boolean {
  return (
    /^10\./.test(ip) ||
    /^192\.168\./.test(ip) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    /^127\./.test(ip) ||
    /^169\.254\./.test(ip) ||
    /^0\./.test(ip)
  );
}

function synCount(packets: CapturedPacket[], ids: Set<string>): number {
  return packets.filter((packet) => ids.has(packet.id) && packet.tcp?.flagBits.syn && !packet.tcp.flagBits.ack).length;
}

function uncommonPortFinding(ctx: DetectionContext): NetworkFinding | null {
  const portCounts = new Map<number, number>();
  let portedPackets = 0;
  for (const packet of ctx.packets) {
    const port = packet.destinationPort;
    if (port === null || port <= 0) continue;
    portedPackets += 1;
    if (!COMMON_PORTS.has(port)) portCounts.set(port, (portCounts.get(port) || 0) + 1);
  }
  const unusual = [...portCounts.entries()].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  if (unusual.length < 2 || portedPackets < 8) return null;
  if (unusual.reduce((sum, [, count]) => sum + count, 0) > portedPackets * 0.7) return null;
  const packetNumbers = ctx.packets
    .filter((packet) => packet.destinationPort !== null && !COMMON_PORTS.has(packet.destinationPort))
    .map((packet) => packet.number);
  return createFinding({
    id: "pcap-unusual-ports",
    title: "Unusual destination port activity",
    category: "Port activity",
    severity: "Low",
    confidence: "Low",
    reason: `${unusual.length} destination ports are outside the common-service allowlist used by this lab heuristic.`,
    evidence: unusual.slice(0, 8).map(([port, count]) => `Destination port ${port}: ${count} packet${count === 1 ? "" : "s"}`),
    packetNumbers: limit(packetNumbers, 30),
    flowKeys: ctx.flows
      .filter((flow) => flow.destinationPort !== null && !COMMON_PORTS.has(flow.destinationPort))
      .slice(0, 10)
      .map((flow) => flow.key),
    mitreIds: ["T1046"],
    investigation: INVESTIGATION.uncommonPort,
    limitation: "Port rarity depends entirely on the environment; this list is a defensive baseline, not a threat signal by itself.",
  });
}

function repeatedAttemptsFinding(ctx: DetectionContext): NetworkFinding | null {
  const packetMap = new Map(ctx.packets.map((packet) => [packet.id, packet]));
  const candidates = ctx.flows
    .map((flow) => ({ flow, syns: synCount(ctx.packets, new Set(flow.packetIds)) }))
    .filter(({ flow, syns }) => syns >= 4 && flow.packets <= 20 && flow.state !== "Established")
    .sort((a, b) => b.syns - a.syns);
  if (!candidates.length) return null;
  const selected = candidates[0];
  const evidencePackets = selected.flow.packetIds
    .map((id) => packetMap.get(id))
    .filter((packet): packet is CapturedPacket => Boolean(packet))
    .filter((packet) => packet.tcp?.flagBits.syn && !packet.tcp.flagBits.ack);
  return createFinding({
    id: "pcap-repeated-attempts",
    title: "Repeated TCP connection attempts",
    category: "Connection behavior",
    severity: "Medium",
    confidence: "Medium",
    reason: `${selected.syns} SYN-only packets were observed for ${selected.flow.sourceIp}:${selected.flow.sourcePort ?? "?"} → ${selected.flow.destinationIp}:${selected.flow.destinationPort ?? "?"} without an established session.`,
    evidence: [
      `Flow packets: ${selected.flow.packets}`,
      `Inferred state: ${selected.flow.state}`,
      `Observed flags: ${joinLabels(selected.flow.flags)}`,
      `SYN timestamps: ${joinLabels(evidencePackets.slice(0, 4).map((packet) => packet.timestamp))}`,
    ],
    packetNumbers: limit(selected.flow.packetNumbers, 40),
    flowKeys: [selected.flow.key],
    mitreIds: ["T1046"],
    investigation: INVESTIGATION.repeatAttempts,
    limitation: "SYN retransmissions can also result from loss, load balancing, or client retry behavior.",
  });
}

function portScanFinding(ctx: DetectionContext): NetworkFinding | null {
  const sources = new Map<string, { ips: Set<string>; ports: Set<number>; syns: number; packets: CapturedPacket[] }>();
  for (const packet of ctx.packets) {
    if (!packet.tcp?.flagBits.syn || packet.tcp.flagBits.ack || !packet.sourceIp) continue;
    const entry = sources.get(packet.sourceIp) || { ips: new Set<string>(), ports: new Set<number>(), syns: 0, packets: [] };
    if (packet.destinationIp) entry.ips.add(packet.destinationIp);
    if (packet.destinationPort !== null) entry.ports.add(packet.destinationPort);
    entry.syns += 1;
    entry.packets.push(packet);
    sources.set(packet.sourceIp, entry);
  }
  const candidates = [...sources.entries()].filter(
    ([, entry]) => entry.syns >= 6 && (entry.ips.size >= 6 || entry.ports.size >= 8),
  );
  if (!candidates.length) return null;
  const [source, entry] = candidates.sort((a, b) => b[1].syns - a[1].syns)[0];
  const flowKeys = ctx.flows
    .filter((flow) => flow.sourceIp === source && flow.packetIds.some((id) => entry.packets.some((packet) => packet.id === id)))
    .slice(0, 12)
    .map((flow) => flow.key);
  return createFinding({
    id: "pcap-port-scan-pattern",
    title: "Possible port scanning pattern",
    category: "Reconnaissance behavior",
    severity: "High",
    confidence: "Medium",
    reason: `Source ${source} sent ${entry.syns} SYN-only packets to ${entry.ips.size} distinct IP${entry.ips.size === 1 ? "" : "s"} and ${entry.ports.size} distinct port${entry.ports.size === 1 ? "" : "s"}.`,
    evidence: [
      `Destination IPs: ${joinLabels([...entry.ips])}`,
      `Destination ports: ${joinLabels([...entry.ports].map(String))}`,
      `Capture window: ${joinLabels([entry.packets[0]?.timestamp || "", entry.packets[entry.packets.length - 1]?.timestamp || ""])}`,
    ],
    packetNumbers: limit(entry.packets.map((packet) => packet.number), 60),
    flowKeys,
    mitreIds: ["T1595.001", "T1046"],
    investigation: INVESTIGATION.scan,
    limitation: "This pattern can also be produced by authorized scanners, monitoring probes, or misconfigured clients. It is not a confirmed attack.",
  });
}

function volumeFinding(ctx: DetectionContext): NetworkFinding | null {
  if (!ctx.flows.length) return null;
  const thresholdBytes = Math.max(8000, ctx.analytics.totalBytes * 0.25);
  const thresholdPackets = Math.max(12, ctx.analytics.totalPackets * 0.2);
  const candidates = ctx.flows.filter((flow) => flow.bytes >= thresholdBytes || flow.packets >= thresholdPackets);
  if (!candidates.length) return null;
  const flow = candidates[0];
  return createFinding({
    id: "pcap-unexpected-volume",
    title: "Unexpected traffic volume for one flow",
    category: "Data movement",
    severity: "Medium",
    confidence: "Low",
    reason: `One flow accounts for ${flow.bytes.toLocaleString()} bytes (${ctx.analytics.totalBytes ? ((flow.bytes / ctx.analytics.totalBytes) * 100).toFixed(1) : "0"}% of capture bytes) and ${flow.packets} packets.`,
    evidence: [
      `${flow.sourceIp}:${flow.sourcePort ?? "?"} → ${flow.destinationIp}:${flow.destinationPort ?? "?"}`,
      `Protocol/service: ${flow.protocol} / ${flow.service}`,
      `Observed window: ${flow.firstSeen || "no timestamp"} → ${flow.lastSeen || "no timestamp"}`,
    ],
    packetNumbers: limit(flow.packetNumbers, 50),
    flowKeys: [flow.key],
    mitreIds: ["T1048.003"],
    investigation: INVESTIGATION.volume,
    limitation: "Volume thresholds are relative to this capture only. Large legitimate transfers can satisfy this heuristic.",
  });
}

function suspiciousDnsFinding(ctx: DetectionContext): NetworkFinding | null {
  if (!ctx.dnsRecords.length) return null;
  const highFrequency = ctx.dnsRecords.filter((record) => record.queries >= 4);
  const nx = ctx.dnsRecords.filter((record) => record.responseCodes.includes("NXDOMAIN"));
  const longLabels = ctx.dnsRecords.filter((record) =>
    record.domain.split(".").some((label) => label.length >= 24),
  );
  const subdomainCounts = new Map<string, number>();
  for (const record of ctx.dnsRecords) {
    const parts = record.domain.split(".");
    const base = parts.length >= 2 ? parts.slice(-2).join(".") : record.domain;
    subdomainCounts.set(base, (subdomainCounts.get(base) || 0) + 1);
  }
  const broad = [...subdomainCounts.entries()].filter(([, count]) => count >= 6);
  if (!highFrequency.length && !nx.length && !longLabels.length && !broad.length) return null;
  const evidencePackets = ctx.packets.filter((packet) => packet.dns);
  return createFinding({
    id: "pcap-dns-pattern",
    title: "Suspicious DNS query pattern",
    category: "DNS behavior",
    severity: "Medium",
    confidence: "Low",
    reason: `DNS heuristics matched: ${highFrequency.length} frequently queried name${highFrequency.length === 1 ? "" : "s"}, ${nx.length} name${nx.length === 1 ? "" : "s"} with NXDOMAIN, ${longLabels.length} long-label name${longLabels.length === 1 ? "" : "s"}, and ${broad.length} base domain${broad.length === 1 ? "" : "s"} with many subdomains.`,
    evidence: [
      `High frequency: ${joinLabels(highFrequency.map((record) => `${record.domain} (${record.queries} queries)`))}`,
      `NXDOMAIN: ${joinLabels(nx.map((record) => record.domain))}`,
      `Long labels: ${joinLabels(longLabels.map((record) => record.domain))}`,
      `Response codes observed: ${joinLabels([...new Set(ctx.dnsRecords.flatMap((record) => record.responseCodes))])}`,
    ],
    packetNumbers: limit(evidencePackets.map((packet) => packet.number), 60),
    flowKeys: [],
    mitreIds: ["T1071.004"],
    investigation: INVESTIGATION.dns,
    limitation: "DNS heuristics cannot prove command and control. Caching, retries, CDNs, and automation commonly produce similar patterns.",
  });
}

function unusualOutboundFinding(ctx: DetectionContext): NetworkFinding | null {
  const candidates = ctx.packets.filter((packet) => {
    if (!isPrivateIp(packet.sourceIp) || isPrivateIp(packet.destinationIp)) return false;
    const port = packet.destinationPort;
    return port !== null && port >= 1024 && ![8080, 8443, 8888].includes(port);
  });
  if (candidates.length < 3) return null;
  const destinations = [...new Set(candidates.map((packet) => `${packet.destinationIp}:${packet.destinationPort}`))];
  const flowKeys = ctx.flows
    .filter((flow) => candidates.some((packet) => flow.key.includes(packet.destinationIp)))
    .slice(0, 10)
    .map((flow) => flow.key);
  return createFinding({
    id: "pcap-unusual-outbound",
    title: "Unusual outbound connection pattern",
    category: "Egress activity",
    severity: "Medium",
    confidence: "Low",
    reason: `${candidates.length} packets from RFC1918/loopback-style source addresses reached non-private destinations on non-standard ports.`,
    evidence: [
      `Destinations: ${joinLabels(destinations)}`,
      `Sources: ${joinLabels([...new Set(candidates.map((packet) => packet.sourceIp))])}`,
      `Services: ${joinLabels([...new Set(candidates.map((packet) => packet.service))])}`,
    ],
    packetNumbers: limit(candidates.map((packet) => packet.number), 50),
    flowKeys,
    mitreIds: ["T1071.001"],
    investigation: INVESTIGATION.outbound,
    limitation: "Simulation ranges such as 203.0.113.0/24 are treated as non-private here. Always validate against your own address plan.",
  });
}

function cleartextCredentialFinding(ctx: DetectionContext): NetworkFinding | null {
  const candidates = ctx.packets.filter((packet) => {
    if (packet.http?.credentialIndicator) return true;
    if ([21, 23, 110, 143].includes(packet.destinationPort || 0)) return true;
    if (packet.http?.method === "POST" && /login|signin|session|auth/i.test(packet.http.path)) return true;
    return false;
  });
  if (!candidates.length) return null;
  const evidence = candidates.slice(0, 6).map((packet) => {
    const detail = packet.http?.credentialIndicator || packet.service || "cleartext protocol port";
    return `Packet ${packet.number}: ${packet.protocol} ${packet.sourcePort ?? "?"} → ${packet.destinationPort ?? "?"} · ${detail}`;
  });
  return createFinding({
    id: "pcap-cleartext-credentials",
    title: "Potential cleartext credential exposure indicator",
    category: "Credential exposure",
    severity: "High",
    confidence: "Medium",
    reason: `${candidates.length} packet${candidates.length === 1 ? "" : "s"} contain metadata commonly associated with credentials in cleartext or unencrypted protocol use.`,
    evidence,
    packetNumbers: limit(candidates.map((packet) => packet.number), 50),
    flowKeys: [],
    mitreIds: ["T1071.001", "T1048.003"],
    investigation: INVESTIGATION.credentials,
    limitation: "Only header/field names and service ports are inspected. Values are not decoded, and their presence does not prove usable credentials were exposed.",
  });
}

function icmpFinding(ctx: DetectionContext): NetworkFinding | null {
  const icmp = ctx.packets.filter((packet) => packet.transport === "ICMP");
  if (!icmp.length) return null;
  const echoes = icmp.filter((packet) => packet.icmp?.type === 8);
  const destinations = new Set(icmp.map((packet) => packet.destinationIp).filter(Boolean));
  const large = icmp.filter((packet) => (packet.icmp?.payloadLength || 0) > 256);
  const threshold = Math.max(8, ctx.analytics.totalPackets * 0.1);
  if (icmp.length < threshold && destinations.size < 5 && !large.length) return null;
  return createFinding({
    id: "pcap-icmp-pattern",
    title: "Unusual ICMP activity",
    category: "ICMP behavior",
    severity: "Medium",
    confidence: "Low",
    reason: `${icmp.length} ICMP packet${icmp.length === 1 ? "" : "s"} were observed across ${destinations.size} destination${destinations.size === 1 ? "" : "s"}, including ${echoes.length} echo request${echoes.length === 1 ? "" : "s"}.`,
    evidence: [
      `ICMP types: ${joinLabels([...new Set(icmp.map((packet) => packet.icmp?.label || "Unknown"))])}`,
      `Destinations: ${joinLabels([...destinations])}`,
      `Oversized ICMP payloads: ${large.length}`,
    ],
    packetNumbers: limit(icmp.map((packet) => packet.number), 60),
    flowKeys: ctx.flows.filter((flow) => flow.protocol === "ICMP").slice(0, 10).map((flow) => flow.key),
    mitreIds: ["T1595.001"],
    investigation: INVESTIGATION.icmp,
    limitation: "ICMP sweeps are common in legitimate discovery and network health checks; this is a pattern-only observation.",
  });
}

export function runNetworkDetections(ctx: DetectionContext): NetworkFinding[] {
  return [
    uncommonPortFinding(ctx),
    repeatedAttemptsFinding(ctx),
    portScanFinding(ctx),
    volumeFinding(ctx),
    suspiciousDnsFinding(ctx),
    unusualOutboundFinding(ctx),
    cleartextCredentialFinding(ctx),
    icmpFinding(ctx),
  ].filter((finding): finding is NetworkFinding => finding !== null);
}

export const NETWORK_DETECTION_CAVEAT =
  "All findings are heuristic observations derived only from packet metadata in the loaded capture. They are not confirmed attacks, and each requires corroboration before response actions.";

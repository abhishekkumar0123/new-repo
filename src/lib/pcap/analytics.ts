/** Part 17 — all statistics are computed only from the loaded capture. */

import { percent } from "@/lib/siem/analytics";
import type {
  CapturedPacket,
  CaptureAnalytics,
  CountItem,
  DnsRecord,
  FlowRecord,
  FlowState,
  ProtocolStat,
  TimelineBucket,
} from "./types";

const MAX_EVIDENCE = 100;
const MAX_UNIQUE = 12;

function uniqueLimited(values: string[], limit = MAX_UNIQUE): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= limit) break;
  }
  return result;
}

function flowKey(packet: CapturedPacket): string {
  return [
    packet.sourceIp || "?",
    packet.destinationIp || "?",
    packet.protocol,
    packet.sourcePort ?? "-",
    packet.destinationPort ?? "-",
  ].join("|");
}

function inferFlowState(packets: CapturedPacket[]): FlowState {
  const transport = packets[0]?.transport;
  if (transport === "UDP") return "UDP datagrams";
  if (transport === "ICMP") return "ICMP exchange";
  if (transport === "ARP") return "ARP exchange";

  let sawSyn = false;
  let sawSynAck = false;
  let sawAck = false;
  let sawData = false;
  let lastSignificant: FlowState = "Observed";
  for (const packet of packets) {
    const bits = packet.tcp?.flagBits;
    if (!bits) continue;
    if (bits.rst) lastSignificant = "RST observed";
    else if (bits.fin) lastSignificant = "FIN observed";
    else if (bits.syn && bits.ack) lastSignificant = "Handshake in progress";
    else if (bits.ack) lastSignificant = "Established";
    if (bits.syn && !bits.ack) sawSyn = true;
    if (bits.syn && bits.ack) sawSynAck = true;
    if (bits.ack) sawAck = true;
    if ((packet.tcp?.payloadLength || 0) > 0) sawData = true;
  }
  if (lastSignificant === "RST observed" || lastSignificant === "FIN observed") return lastSignificant;
  if (sawData && sawAck) return "Established";
  if (sawSynAck && sawAck) return "Established";
  if (sawSynAck) return "Handshake in progress";
  if (sawSyn) return "SYN observed";
  return "Observed";
}

export function aggregateFlows(packets: CapturedPacket[]): FlowRecord[] {
  const grouped = new Map<string, CapturedPacket[]>();
  for (const packet of packets) {
    const key = flowKey(packet);
    const bucket = grouped.get(key);
    if (bucket) bucket.push(packet);
    else grouped.set(key, [packet]);
  }

  const flows: FlowRecord[] = [];
  for (const [key, items] of grouped) {
    const first = items[0];
    const timestamped = items.filter((item) => item.hasTimestamp && item.timestampEpoch > 0);
    const firstPacket = timestamped[0] || first;
    const lastPacket = timestamped[timestamped.length - 1] || items[items.length - 1];
    flows.push({
      key,
      sourceIp: first.sourceIp || "—",
      destinationIp: first.destinationIp || "—",
      protocol: first.protocol,
      service: first.service,
      sourcePort: first.sourcePort,
      destinationPort: first.destinationPort,
      packets: items.length,
      bytes: items.reduce((sum, item) => sum + item.length, 0),
      firstSeen: firstPacket.timestamp,
      lastSeen: lastPacket.timestamp,
      firstEpoch: firstPacket.timestampEpoch || 0,
      lastEpoch: lastPacket.timestampEpoch || 0,
      state: inferFlowState(items),
      packetIds: items.slice(0, MAX_EVIDENCE).map((item) => item.id),
      packetNumbers: items.slice(0, MAX_EVIDENCE).map((item) => item.number),
      flags: uniqueLimited(items.flatMap((item) => item.flags), 12),
      dnsQueries: uniqueLimited(items.flatMap((item) => (item.dns ? [item.dns.queryName] : [])), 10),
      httpPaths: uniqueLimited(items.flatMap((item) => (item.http ? [item.http.path] : [])), 10),
      tlsNames: uniqueLimited(items.flatMap((item) => (item.tls ? [item.tls.serverName] : [])), 10),
    });
  }
  return flows.sort((a, b) => b.bytes - a.bytes || a.key.localeCompare(b.key));
}

export function aggregateDns(packets: CapturedPacket[]): DnsRecord[] {
  const grouped = new Map<string, CapturedPacket[]>();
  for (const packet of packets) {
    const domain = packet.dns?.queryName?.toLowerCase();
    if (!domain) continue;
    const key = `${domain}|${packet.dns?.queryType || "?"}`;
    const bucket = grouped.get(key);
    if (bucket) bucket.push(packet);
    else grouped.set(key, [packet]);
  }

  const records: DnsRecord[] = [];
  for (const [key, items] of grouped) {
    const first = items[0];
    const timestamped = items.filter((item) => item.hasTimestamp && item.timestampEpoch > 0);
    const firstPacket = timestamped[0] || first;
    const lastPacket = timestamped[timestamped.length - 1] || items[items.length - 1];
    const queries = items.filter((item) => !item.dns?.isResponse).length;
    records.push({
      key,
      domain: first.dns?.queryName || "—",
      queryType: first.dns?.queryType || "?",
      queries,
      responses: items.length - queries,
      responseCodes: uniqueLimited(items.map((item) => item.dns?.responseCode || ""), 8),
      answers: uniqueLimited(items.flatMap((item) => item.dns?.answers || []), 12),
      firstSeen: firstPacket.timestamp,
      lastSeen: lastPacket.timestamp,
      packetNumbers: items.slice(0, MAX_EVIDENCE).map((item) => item.number),
      isResponseOnly: queries === 0,
    });
  }
  return records.sort((a, b) => b.queries + b.responses - (a.queries + a.responses) || a.domain.localeCompare(b.domain));
}

function bucketSize(seconds: number): number {
  if (seconds <= 600) return 10;
  if (seconds <= 3600) return 60;
  if (seconds <= 86400) return 900;
  return 3600;
}

function bucketLabel(epochSeconds: number, size: number): { bucket: string; label: string } {
  const epoch = new Date(epochSeconds * 1000);
  if (Number.isNaN(epoch.getTime())) return { bucket: "unknown", label: "No timestamp" };
  const bucket = new Date(Math.floor(epochSeconds / size) * size * 1000).toISOString();
  const label = size < 60
    ? `${epoch.toISOString().slice(11, 19)}`
    : `${epoch.toISOString().slice(5, 16).replace("T", " ")}`;
  return { bucket, label };
}

export function computeAnalytics(packets: CapturedPacket[], flows: FlowRecord[]): CaptureAnalytics {
  const protocolMap = new Map<string, { packets: number; bytes: number }>();
  const sourceMap = new Map<string, CountItem>();
  const destinationMap = new Map<string, CountItem>();
  const portMap = new Map<string, CountItem>();
  const timelineMap = new Map<string, TimelineBucket>();
  const tcpStates = new Map<FlowState, number>();

  const timestamped = packets.filter((packet) => packet.hasTimestamp && packet.timestampEpoch > 0);
  const epochs = timestamped.map((packet) => packet.timestampEpoch);
  const firstEpoch = epochs.length ? Math.min(...epochs) : 0;
  const lastEpoch = epochs.length ? Math.max(...epochs) : 0;
  const durationRaw = Math.max(0, lastEpoch - firstEpoch);
  const size = durationRaw > 0 ? Math.max(1, Math.ceil(durationRaw / bucketSize(durationRaw) / 48) * bucketSize(durationRaw)) : 10;

  function add(map: Map<string, CountItem>, label: string, bytes: number): void {
    if (!label || label === "—") return;
    const existing = map.get(label);
    if (existing) {
      existing.packets += 1;
      existing.bytes += bytes;
    } else {
      map.set(label, { label, packets: 1, bytes });
    }
  }

  for (const packet of packets) {
    const protocol = packet.protocol || "Other";
    const stat = protocolMap.get(protocol) || { packets: 0, bytes: 0 };
    stat.packets += 1;
    stat.bytes += packet.length;
    protocolMap.set(protocol, stat);
    add(sourceMap, packet.sourceIp, packet.length);
    add(destinationMap, packet.destinationIp, packet.length);
    if (packet.sourcePort !== null) add(portMap, `${packet.sourcePort} (src)`, packet.length);
    if (packet.destinationPort !== null) add(portMap, `${packet.destinationPort} (dst)`, packet.length);

    const { bucket, label } = packet.hasTimestamp
      ? bucketLabel(packet.timestampEpoch, size)
      : { bucket: "unknown", label: "No timestamp" };
    const entry = timelineMap.get(bucket) || { bucket, label, packets: 0, bytes: 0 };
    entry.packets += 1;
    entry.bytes += packet.length;
    timelineMap.set(bucket, entry);
  }

  for (const flow of flows) {
    tcpStates.set(flow.state, (tcpStates.get(flow.state) || 0) + 1);
  }

  const totalPackets = packets.length;
  const totalBytes = packets.reduce((sum, packet) => sum + packet.length, 0);
  const protocolStats: ProtocolStat[] = [...protocolMap.entries()]
    .map(([protocol, stat]) => ({
      protocol,
      packets: stat.packets,
      bytes: stat.bytes,
      packetPercent: percent(stat.packets, totalPackets),
      bytePercent: percent(stat.bytes, totalBytes),
    }))
    .sort((a, b) => b.packets - a.packets || a.protocol.localeCompare(b.protocol));

  const combinedIps = new Map<string, CountItem>();
  for (const item of [...sourceMap.values(), ...destinationMap.values()]) {
    const existing = combinedIps.get(item.label);
    if (existing) {
      existing.packets += item.packets;
      existing.bytes += item.bytes;
    } else {
      combinedIps.set(item.label, { ...item });
    }
  }
  const topIps = [...combinedIps.values()]
    .sort((a, b) => b.bytes - a.bytes || a.label.localeCompare(b.label))
    .slice(0, 8);
  const topPorts = [...portMap.values()]
    .sort((a, b) => b.packets - a.packets || a.label.localeCompare(b.label))
    .slice(0, 8);
  const timeline = [...timelineMap.values()].sort((a, b) =>
    a.bucket === "unknown" ? 1 : b.bucket === "unknown" ? -1 : a.bucket.localeCompare(b.bucket),
  );

  return {
    totalPackets,
    totalBytes,
    parsedTimestamps: timestamped.length,
    durationSeconds: durationRaw,
    averagePacketBytes: totalPackets ? Math.round(totalBytes / totalPackets) : 0,
    largestPacketBytes: packets.reduce((max, packet) => Math.max(max, packet.length), 0),
    uniqueSourceIps: new Set(packets.map((packet) => packet.sourceIp).filter(Boolean)).size,
    uniqueDestinationIps: new Set(packets.map((packet) => packet.destinationIp).filter(Boolean)).size,
    protocolStats,
    topIps,
    topPorts,
    timeline,
    tcpStates: [...tcpStates.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    tcpFlows: flows.filter((flow) => flow.protocol === "TCP" || flow.service.includes("TCP")).length,
    udpFlows: flows.filter((flow) => flow.protocol === "UDP" || flow.protocol === "DNS" || flow.protocol === "DHCP").length,
    establishedFlows: flows.filter((flow) => flow.state === "Established").length,
    resetFlows: flows.filter((flow) => flow.state === "RST observed").length,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

export { percent };

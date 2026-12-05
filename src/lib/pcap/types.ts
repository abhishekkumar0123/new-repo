import type { SiemSeverity } from "@/lib/siem/types";

export const PCAP_MAX_FILE_BYTES = 25 * 1024 * 1024;
export const PCAP_MAX_PACKETS = 50000;
export const PCAP_MAX_PACKET_BYTES = 65535;
export const PCAP_HEX_BYTES = 256;

export type CaptureFormat = "pcap" | "pcapng";
export type TransportProtocol = "TCP" | "UDP" | "ICMP" | "ARP" | "Other";
export type PacketProtocol =
  | "TCP"
  | "UDP"
  | "DNS"
  | "HTTP"
  | "TLS"
  | "ICMP"
  | "ARP"
  | "DHCP"
  | "IPv6"
  | "Other";

export type CaptureSource = "none" | "sample" | "sample-ng" | "upload";

export interface TcpFlagBits {
  fin: boolean;
  syn: boolean;
  rst: boolean;
  psh: boolean;
  ack: boolean;
  urg: boolean;
  ece: boolean;
  cwr: boolean;
  ns: boolean;
}

export interface TcpDetails {
  flags: string[];
  flagBits: TcpFlagBits;
  dataOffset: number;
  window: number;
  sequence: number;
  acknowledgement: number;
  payloadLength: number;
}

export interface DnsQuestion {
  name: string;
  type: string;
}

export interface DnsDetails {
  transactionId: number;
  isResponse: boolean;
  opcode: string;
  responseCode: string;
  questions: DnsQuestion[];
  answers: string[];
  queryName: string;
  queryType: string;
  authoritative: boolean;
  truncated: boolean;
}

export interface HttpDetails {
  method: string;
  path: string;
  version: string;
  status: string;
  host: string;
  userAgent: string;
  contentType: string;
  credentialIndicator: string;
}

export type TlsRecordType = "Change Cipher Spec" | "Alert" | "Handshake" | "Application Data" | "Unknown";

export interface TlsDetails {
  recordType: TlsRecordType;
  version: string;
  handshakeType: string;
  serverName: string;
  cipherSuites: number;
}

export interface IcmpDetails {
  type: number;
  code: number;
  label: string;
  payloadLength: number;
}

export interface ArpDetails {
  operation: string;
  senderMac: string;
  senderIp: string;
  targetMac: string;
  targetIp: string;
}

export interface DhcpDetails {
  operation: string;
  messageType: string;
  transactionId: string;
  serverIp: string;
  hostname: string;
  leaseSeconds: number;
}

export interface CapturedPacket {
  id: string;
  number: number;
  timestamp: string;
  timestampEpoch: number;
  hasTimestamp: boolean;
  sourceIp: string;
  destinationIp: string;
  sourcePort: number | null;
  destinationPort: number | null;
  transport: TransportProtocol;
  protocol: PacketProtocol;
  service: string;
  length: number;
  capturedLength: number;
  flags: string[];
  info: string;
  layers: string[];
  rawHex: string;
  hexBytes: number;
  parseWarnings: string[];
  interfaceId: number;
  tcp?: TcpDetails;
  udp?: { length: number };
  dns?: DnsDetails;
  http?: HttpDetails;
  tls?: TlsDetails;
  icmp?: IcmpDetails;
  arp?: ArpDetails;
  dhcp?: DhcpDetails;
}

export interface ParseIssue {
  record: number;
  message: string;
}

export interface CaptureParseResult {
  format: CaptureFormat;
  packets: CapturedPacket[];
  issues: ParseIssue[];
  skipped: number;
  truncated: boolean;
  fileBytes: number;
  parsedBytes: number;
  linkTypes: string[];
  interfaceCount: number;
}

export type FlowState =
  | "SYN observed"
  | "Handshake in progress"
  | "Established"
  | "FIN observed"
  | "RST observed"
  | "UDP datagrams"
  | "ICMP exchange"
  | "ARP exchange"
  | "Observed";

export interface FlowRecord {
  key: string;
  sourceIp: string;
  destinationIp: string;
  protocol: string;
  service: string;
  sourcePort: number | null;
  destinationPort: number | null;
  packets: number;
  bytes: number;
  firstSeen: string;
  lastSeen: string;
  firstEpoch: number;
  lastEpoch: number;
  state: FlowState;
  packetIds: string[];
  packetNumbers: number[];
  flags: string[];
  dnsQueries: string[];
  httpPaths: string[];
  tlsNames: string[];
}

export interface DnsRecord {
  key: string;
  domain: string;
  queryType: string;
  queries: number;
  responses: number;
  responseCodes: string[];
  answers: string[];
  firstSeen: string;
  lastSeen: string;
  packetNumbers: number[];
  isResponseOnly: boolean;
}

export interface ProtocolStat {
  protocol: string;
  packets: number;
  bytes: number;
  packetPercent: number;
  bytePercent: number;
}

export interface CountItem {
  label: string;
  packets: number;
  bytes: number;
}

export interface TimelineBucket {
  bucket: string;
  label: string;
  packets: number;
  bytes: number;
}

export interface CaptureAnalytics {
  totalPackets: number;
  totalBytes: number;
  parsedTimestamps: number;
  durationSeconds: number;
  averagePacketBytes: number;
  largestPacketBytes: number;
  uniqueSourceIps: number;
  uniqueDestinationIps: number;
  protocolStats: ProtocolStat[];
  topIps: CountItem[];
  topPorts: CountItem[];
  timeline: TimelineBucket[];
  tcpStates: Array<{ label: FlowState; count: number }>;
  tcpFlows: number;
  udpFlows: number;
  establishedFlows: number;
  resetFlows: number;
}

export type FindingConfidence = "High" | "Medium" | "Low";

export interface NetworkFinding {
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
  investigation: string[];
  limitation: string;
}

export type WorkspaceTab =
  | "upload"
  | "packets"
  | "protocols"
  | "flows"
  | "findings"
  | "dns"
  | "report";

export interface PacketSortKey {
  key:
    | "number"
    | "timestamp"
    | "sourceIp"
    | "destinationIp"
    | "sourcePort"
    | "destinationPort"
    | "protocol"
    | "length";
  order: "asc" | "desc";
}

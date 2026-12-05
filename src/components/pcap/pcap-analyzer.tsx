"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  File,
  FileJson,
  FileText,
  GitBranch,
  Network,
  Play,
  Search,
  ShieldAlert,
  Table2,
  Trash2,
  UploadCloud,
  X,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import {
  aggregateDns,
  aggregateFlows,
  computeAnalytics,
  formatBytes,
  formatDuration,
  percent,
} from "@/lib/pcap/analytics";
import { NETWORK_DETECTION_CAVEAT, runNetworkDetections } from "@/lib/pcap/detections";
import {
  buildAnalysisReport,
  dnsToCsv,
  downloadCaptureBytes,
  findingsToCsv,
  findingsToJson,
  flowsToCsv,
  flowsToJson,
  openPrintableReport,
  packetsToCsv,
  packetsToJson,
  type ExportMeta,
} from "@/lib/pcap/export";
import {
  CONNECTED_MODULES,
  domainInvestigationLinks,
  flowInvestigationLinks,
  ipInvestigationLinks,
  type InvestigationLink,
} from "@/lib/pcap/integrations";
import {
  getSiemMitreRefs,
  SIEM_MITRE_CAVEAT,
  SIEM_MITRE_SOURCE_LABEL,
  SIEM_MITRE_SOURCE_URL,
} from "@/lib/siem/mitre";
import { downloadText } from "@/lib/siem/export";
import {
  PCAP_FORMAT_NOTES,
  parseCapture,
  validateCaptureHeader,
  type ParseProgress,
} from "@/lib/pcap/parser";
import {
  SAMPLE_CAPTURE_LABEL,
  SAMPLE_CAPTURE_NOTE,
  buildSampleCapture,
  sampleFilename,
} from "@/lib/pcap/sample";

// The sample binary helpers are imported here for the download buttons.
import {
  PCAP_MAX_FILE_BYTES,
  PCAP_MAX_PACKETS,
  type CapturedPacket,
  type CaptureFormat,
  type CaptureParseResult,
  type CaptureSource,
  type DnsRecord,
  type FlowRecord,
  type NetworkFinding,
  type PacketSortKey,
  type WorkspaceTab,
} from "@/lib/pcap/types";

type NoticeKind = "success" | "error" | "info";
interface Notice {
  kind: NoticeKind;
  text: string;
}

const PAGE_SIZE = 15;
const ACCEPTED_EXTENSIONS = /\.(pcap|pcapng|cap)$/i;

const TABS: Array<[WorkspaceTab, string, LucideIcon]> = [
  ["upload", "Capture", UploadCloud],
  ["packets", "Packets", Table2],
  ["protocols", "Protocols", Activity],
  ["flows", "Flows", GitBranch],
  ["findings", "Findings", ShieldAlert],
  ["dns", "DNS", Search],
  ["report", "Export & Report", FileText],
];

const PROTOCOL_FILTERS = ["All", "TCP", "UDP", "DNS", "HTTP", "TLS", "ICMP", "ARP", "DHCP", "IPv6", "Other"];

function severityVariant(severity: string): "critical" | "high" | "medium" | "low" | "default" {
  const value = severity.toLowerCase();
  if (value === "critical") return "critical";
  if (value === "high") return "high";
  if (value === "medium") return "medium";
  if (value === "low") return "low";
  return "default";
}

function confidenceVariant(confidence: string): "success" | "warning" | "info" {
  if (confidence === "High") return "success";
  if (confidence === "Medium") return "warning";
  return "info";
}

function formatTime(timestamp: string): string {
  if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return "—";
  return timestamp.slice(0, 19).replace("T", " ");
}

function Panel({
  title,
  subtitle,
  children,
  testId,
  className,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  testId?: string;
  className?: string;
}) {
  return (
    <section
      className={cn("glass-panel rounded-xl border border-white/[0.08] p-5", className)}
      data-testid={testId}
    >
      <div className="mb-4">
        <h2 className="font-mono text-xs uppercase tracking-[.14em] text-[#dfe7e3]">{title}</h2>
        {subtitle && <p className="mt-1.5 text-[11px] leading-5 text-[#77847e]">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function StatCard({
  label,
  value,
  hint,
  testId,
  tone = "cyan",
}: {
  label: string;
  value: number | string;
  hint?: string;
  testId: string;
  tone?: "cyan" | "green" | "amber" | "red";
}) {
  const toneClass = {
    cyan: "text-[#58d7f7]",
    green: "text-[#00ff91]",
    amber: "text-[#ffca8a]",
    red: "text-[#ff7b72]",
  }[tone];
  return (
    <div className="rounded-lg border border-white/[0.07] bg-[#070b10]/60 px-4 py-3" data-testid={testId}>
      <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">{label}</p>
      <p className={cn("mt-2 font-mono text-2xl font-semibold", toneClass)} data-testid={`${testId}-value`}>
        {value}
      </p>
      {hint && <p className="mt-1 text-[10px] text-[#77847e]">{hint}</p>}
    </div>
  );
}

function BarRow({
  label,
  value,
  max,
  detail,
  testId,
}: {
  label: string;
  value: number;
  max: number;
  detail?: string;
  testId?: string;
}) {
  return (
    <div className="flex items-center gap-3" data-testid={testId}>
      <span className="w-48 shrink-0 truncate font-mono text-[10px] text-[#9ba8a1]" title={label}>
        {label}
      </span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.04]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#58d7f7]/70 to-[#00ff91]/70"
          style={{ width: `${percent(value, max)}%` }}
        />
      </div>
      <span className="w-24 shrink-0 text-right font-mono text-[10px] text-[#dfe7e3]">{detail ?? value}</span>
    </div>
  );
}

function EmptyState({
  title,
  detail,
  action,
  testId,
}: {
  title: string;
  detail: string;
  action?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="rounded-lg border border-dashed border-white/[0.10] px-5 py-12 text-center" data-testid={testId}>
      <Network className="mx-auto mb-3 size-7 text-[#58d7f7]/60" />
      <p className="font-mono text-xs uppercase tracking-[.12em] text-[#9ba8a1]">{title}</p>
      <p className="mx-auto mt-2 max-w-xl text-[11px] leading-5 text-[#77847e]">{detail}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

function MitreLinks({ ids }: { ids: string[] }) {
  const refs = getSiemMitreRefs(ids);
  if (!refs.length) return <span className="text-[10px] text-[#77847e]">No verified mapping</span>;
  return (
    <div className="flex flex-wrap gap-1.5" data-testid="pcap-mitre-links">
      {refs.map((ref) => (
        <a
          key={ref.id}
          href={ref.url}
          target="_blank"
          rel="noreferrer"
          className="rounded border border-[#ffca8a]/25 bg-[#ffca8a]/[0.05] px-2 py-1 font-mono text-[9px] text-[#ffca8a] transition-colors hover:border-[#ffca8a]/60"
          title={`${ref.name} — ${ref.tactics.join(", ")}`}
        >
          {ref.id}
        </a>
      ))}
    </div>
  );
}

function InvestigationLinks({ links, testId }: { links: InvestigationLink[]; testId?: string }) {
  if (!links.length) return <span className="text-[10px] text-[#77847e]">No investigation link for this value</span>;
  return (
    <div className="flex flex-wrap gap-1.5" data-testid={testId}>
      {links.map((link) => (
        <Link
          key={link.id}
          href={link.href}
          className="inline-flex items-center gap-1 rounded border border-[#58d7f7]/25 bg-[#58d7f7]/[0.04] px-2 py-1 font-mono text-[9px] text-[#58d7f7] transition-colors hover:border-[#58d7f7]/60"
          title={link.module}
        >
          {link.module}
          <ExternalLink size={9} />
        </Link>
      ))}
    </div>
  );
}

function SortHeader({
  label,
  sortKey,
  activeKey,
  order,
  onSort,
}: {
  label: string;
  sortKey: PacketSortKey["key"];
  activeKey: PacketSortKey["key"];
  order: PacketSortKey["order"];
  onSort: (key: PacketSortKey["key"]) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[.08em] text-[#9ba8a1] hover:text-[#58d7f7]"
    >
      {label}
      {activeKey === sortKey ? (
        order === "asc" ? <ArrowUp size={10} /> : <ArrowDown size={10} />
      ) : null}
    </button>
  );
}

function PacketDetailModal({
  packet,
  onClose,
}: {
  packet: CapturedPacket | null;
  onClose: () => void;
}) {
  if (!packet) return null;
  const fields: Array<[string, string | number]> = [
    ["Packet", packet.number],
    ["Timestamp", formatTime(packet.timestamp) || "No timestamp"],
    ["Source", `${packet.sourceIp || "—"}:${packet.sourcePort ?? "—"}`],
    ["Destination", `${packet.destinationIp || "—"}:${packet.destinationPort ?? "—"}`],
    ["Protocol", packet.protocol],
    ["Transport", packet.transport],
    ["Service", packet.service],
    ["Length", `${packet.length} B (captured ${packet.capturedLength} B)`],
    ["Flags", packet.flags.join(", ") || "—"],
    ["Interface", packet.interfaceId],
  ];
  return (
    <Modal isOpen={Boolean(packet)} onClose={onClose} title={`PACKET ${packet.number} DETAIL`}>
      <div className="grid gap-3 sm:grid-cols-2" data-testid="pcap-packet-detail">
        {fields.map(([label, value]) => (
          <div key={label} className="rounded border border-white/[0.06] bg-[#070b10]/60 px-3 py-2">
            <p className="font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">{label}</p>
            <p className="mt-1 break-all font-mono text-[11px] text-[#dfe7e3]">{value}</p>
          </div>
        ))}
      </div>
      <div className="mt-5">
        <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Parsed layers</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {packet.layers.map((layer, index) => (
            <span key={`${layer}-${index}`} className="rounded border border-white/[0.08] px-2 py-1 font-mono text-[9px] text-[#9ba8a1]">
              {layer}
            </span>
          ))}
        </div>
      </div>
      {packet.tcp && (
        <div className="mt-5 rounded-lg border border-white/[0.06] p-3" data-testid="pcap-packet-tcp">
          <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#dfe7e3]">TCP</p>
          <p className="mt-2 font-mono text-[10px] leading-5 text-[#9ba8a1]">
            Sequence {packet.tcp.sequence} · ACK {packet.tcp.acknowledgement} · Window {packet.tcp.window} · Data offset {packet.tcp.dataOffset} · Payload {packet.tcp.payloadLength} B
          </p>
        </div>
      )}
      {packet.udp && (
        <div className="mt-5 rounded-lg border border-white/[0.06] p-3">
          <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#dfe7e3]">UDP</p>
          <p className="mt-2 font-mono text-[10px] text-[#9ba8a1]">Declared length {packet.udp.length} B</p>
        </div>
      )}
      {packet.dns && (
        <div className="mt-5 rounded-lg border border-white/[0.06] p-3" data-testid="pcap-packet-dns">
          <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#dfe7e3]">DNS</p>
          <p className="mt-2 font-mono text-[10px] leading-5 text-[#9ba8a1]">
            ID {packet.dns.transactionId} · {packet.dns.isResponse ? "Response" : "Query"} · {packet.dns.opcode} · {packet.dns.responseCode}
          </p>
          <p className="mt-1 break-all font-mono text-[10px] text-[#dfe7e3]">
            {packet.dns.queryName || "—"} {packet.dns.queryType ? `(${packet.dns.queryType})` : ""}
          </p>
          {packet.dns.answers.length > 0 && (
            <p className="mt-1 break-all font-mono text-[10px] text-[#00ff91]">Answers: {packet.dns.answers.join("; ")}</p>
          )}
          <div className="mt-2">
            <InvestigationLinks links={domainInvestigationLinks(packet.dns.queryName)} testId="pcap-packet-domain-links" />
          </div>
        </div>
      )}
      {packet.http && (
        <div className="mt-5 rounded-lg border border-white/[0.06] p-3" data-testid="pcap-packet-http">
          <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#dfe7e3]">HTTP metadata</p>
          <p className="mt-2 break-all font-mono text-[10px] leading-5 text-[#9ba8a1]">
            {[packet.http.method, packet.http.path, packet.http.version].filter(Boolean).join(" ") ||
              `${packet.http.version} ${packet.http.status}`}
          </p>
          {packet.http.host && <p className="mt-1 font-mono text-[10px] text-[#dfe7e3]">Host: {packet.http.host}</p>}
          {packet.http.userAgent && <p className="mt-1 font-mono text-[10px] text-[#77847e]">User-Agent: {packet.http.userAgent}</p>}
          {packet.http.contentType && <p className="mt-1 font-mono text-[10px] text-[#77847e]">Content-Type: {packet.http.contentType}</p>}
          {packet.http.credentialIndicator && (
            <p className="mt-2 font-mono text-[10px] text-[#ffca8a]">Indicator: {packet.http.credentialIndicator}</p>
          )}
        </div>
      )}
      {packet.tls && (
        <div className="mt-5 rounded-lg border border-white/[0.06] p-3" data-testid="pcap-packet-tls">
          <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#dfe7e3]">TLS metadata</p>
          <p className="mt-2 font-mono text-[10px] leading-5 text-[#9ba8a1]">
            {packet.tls.recordType} · {packet.tls.version} · {packet.tls.handshakeType || "no handshake parsed"}
          </p>
          {packet.tls.serverName && <p className="mt-1 font-mono text-[10px] text-[#dfe7e3]">SNI: {packet.tls.serverName}</p>}
          <p className="mt-2 text-[10px] leading-5 text-[#77847e]">
            TLS application data is never decrypted or reconstructed by this tool.
          </p>
        </div>
      )}
      {packet.icmp && (
        <div className="mt-5 rounded-lg border border-white/[0.06] p-3">
          <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#dfe7e3]">ICMP</p>
          <p className="mt-2 font-mono text-[10px] text-[#9ba8a1]">
            Type {packet.icmp.type} · Code {packet.icmp.code} · {packet.icmp.label} · Payload {packet.icmp.payloadLength} B
          </p>
        </div>
      )}
      {packet.arp && (
        <div className="mt-5 rounded-lg border border-white/[0.06] p-3">
          <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#dfe7e3]">ARP</p>
          <p className="mt-2 font-mono text-[10px] leading-5 text-[#9ba8a1]">
            {packet.arp.operation} · {packet.arp.senderMac} ({packet.arp.senderIp}) → {packet.arp.targetMac} ({packet.arp.targetIp})
          </p>
        </div>
      )}
      {packet.dhcp && (
        <div className="mt-5 rounded-lg border border-white/[0.06] p-3">
          <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#dfe7e3]">DHCP/BOOTP</p>
          <p className="mt-2 font-mono text-[10px] leading-5 text-[#9ba8a1]">
            {packet.dhcp.operation} · {packet.dhcp.messageType || "message type unavailable"} · Transaction {packet.dhcp.transactionId} · Server {packet.dhcp.serverIp || "—"} · Lease {packet.dhcp.leaseSeconds || "—"}s
          </p>
        </div>
      )}
      <div className="mt-5">
        <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">
          Raw bytes ({packet.hexBytes} shown)
        </p>
        <pre className="mt-2 max-h-64 overflow-auto rounded-lg border border-white/[0.06] bg-[#05080b] p-3 font-mono text-[10px] leading-4 text-[#9ba8a1]" data-testid="pcap-packet-hex">
          {packet.rawHex || "No bytes decoded"}
        </pre>
      </div>
      {packet.parseWarnings.length > 0 && (
        <div className="mt-4 rounded-lg border border-[#ffca8a]/25 bg-[#ffca8a]/[0.04] p-3">
          <p className="font-mono text-[9px] uppercase tracking-[.12em] text-[#ffca8a]">Parse warnings</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] leading-5 text-[#dfe7e3]">
            {packet.parseWarnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}

function FlowDetailModal({
  flow,
  packets,
  onClose,
  onSelectPacket,
}: {
  flow: FlowRecord | null;
  packets: CapturedPacket[];
  onClose: () => void;
  onSelectPacket: (packet: CapturedPacket) => void;
}) {
  if (!flow) return null;
  const byNumber = new Map(packets.map((packet) => [packet.number, packet]));
  return (
    <Modal isOpen={Boolean(flow)} onClose={onClose} title="FLOW DETAIL">
      <div className="grid gap-3 sm:grid-cols-2" data-testid="pcap-flow-detail">
        {[
          ["Source", `${flow.sourceIp}:${flow.sourcePort ?? "—"}`],
          ["Destination", `${flow.destinationIp}:${flow.destinationPort ?? "—"}`],
          ["Protocol", `${flow.protocol} / ${flow.service}`],
          ["State", flow.state],
          ["Packets", String(flow.packets)],
          ["Bytes", formatBytes(flow.bytes)],
          ["First seen", formatTime(flow.firstSeen) || "—"],
          ["Last seen", formatTime(flow.lastSeen) || "—"],
        ].map(([label, value]) => (
          <div key={label} className="rounded border border-white/[0.06] bg-[#070b10]/60 px-3 py-2">
            <p className="font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">{label}</p>
            <p className="mt-1 break-all font-mono text-[11px] text-[#dfe7e3]">{value}</p>
          </div>
        ))}
      </div>
      <div className="mt-5">
        <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Investigation links</p>
        <div className="mt-2">
          <InvestigationLinks links={flowInvestigationLinks(flow)} testId="pcap-flow-links" />
        </div>
      </div>
      {Boolean(flow.dnsQueries.length || flow.httpPaths.length || flow.tlsNames.length) && (
        <div className="mt-5 rounded-lg border border-white/[0.06] p-3">
          <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#dfe7e3]">Observed metadata</p>
          <p className="mt-2 font-mono text-[10px] leading-5 text-[#9ba8a1]">
            {flow.dnsQueries.length ? `DNS: ${flow.dnsQueries.join(", ")}` : ""}
          </p>
          {flow.httpPaths.length > 0 && <p className="mt-1 font-mono text-[10px] text-[#9ba8a1]">HTTP: {flow.httpPaths.join(", ")}</p>}
          {flow.tlsNames.length > 0 && <p className="mt-1 font-mono text-[10px] text-[#9ba8a1]">TLS SNI: {flow.tlsNames.join(", ")}</p>}
        </div>
      )}
      <div className="mt-5">
        <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Supporting packets</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {flow.packetNumbers.slice(0, 30).map((number) => (
            <button
              key={number}
              type="button"
              onClick={() => {
                const packet = byNumber.get(number);
                if (packet) onSelectPacket(packet);
              }}
              className="rounded border border-[#58d7f7]/25 bg-[#58d7f7]/[0.04] px-2 py-1 font-mono text-[9px] text-[#58d7f7] hover:border-[#58d7f7]/60"
            >
              #{number}
            </button>
          ))}
          {flow.packets > flow.packetNumbers.length && (
            <span className="font-mono text-[9px] text-[#77847e]">+{flow.packets - flow.packetNumbers.length} more</span>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function PcapAnalyzer() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("upload");
  const [result, setResult] = useState<CaptureParseResult | null>(null);
  const [sourceKind, setSourceKind] = useState<CaptureSource>("none");
  const [sourceName, setSourceName] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [parseProgress, setParseProgress] = useState<ParseProgress | null>(null);
  const [fileError, setFileError] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedPacket, setSelectedPacket] = useState<CapturedPacket | null>(null);
  const [selectedFlow, setSelectedFlow] = useState<FlowRecord | null>(null);
  const [selectedDns, setSelectedDns] = useState("");

  const [search, setSearch] = useState("");
  const [protocolFilter, setProtocolFilter] = useState("All");
  const [sourceIpFilter, setSourceIpFilter] = useState("All");
  const [destinationIpFilter, setDestinationIpFilter] = useState("All");
  const [portFilter, setPortFilter] = useState("");
  const [timeFrom, setTimeFrom] = useState("");
  const [timeTo, setTimeTo] = useState("");
  const [sortKey, setSortKey] = useState<PacketSortKey["key"]>("number");
  const [sortOrder, setSortOrder] = useState<PacketSortKey["order"]>("asc");
  const [page, setPage] = useState(1);
  const [flowSearch, setFlowSearch] = useState("");
  const [dnsSearch, setDnsSearch] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const packets = useMemo(() => result?.packets ?? [], [result]);
  const flows = useMemo(() => (result ? aggregateFlows(packets) : []), [result, packets]);
  const dnsRecords = useMemo(() => aggregateDns(packets), [packets]);
  const analytics = useMemo(() => computeAnalytics(packets, flows), [packets, flows]);
  const findings = useMemo(
    () => (result ? runNetworkDetections({ packets, flows, dnsRecords, analytics }) : []),
    [result, packets, flows, dnsRecords, analytics],
  );

  useEffect(() => {
    setPage(1);
  }, [search, protocolFilter, sourceIpFilter, destinationIpFilter, portFilter, timeFrom, timeTo, sortKey, sortOrder]);

  const sourceLabel = useMemo(() => {
    if (sourceKind === "sample") return `${SAMPLE_CAPTURE_LABEL} · PCAP`;
    if (sourceKind === "sample-ng") return `${SAMPLE_CAPTURE_LABEL} · PCAPNG`;
    if (sourceKind === "upload") return "UPLOADED CAPTURE · LOCAL ONLY";
    return "NO CAPTURE LOADED";
  }, [sourceKind]);

  const exportMeta: ExportMeta = useMemo(
    () => ({
      sourceLabel,
      fileName: sourceName || "no-capture",
      format: result?.format ?? "pcap",
      note: sourceKind === "upload"
        ? "Exported from a locally parsed user-provided capture. No data was sent to an external service."
        : SAMPLE_CAPTURE_NOTE,
    }),
    [sourceLabel, sourceName, result?.format, sourceKind],
  );

  const sourceOptions = useMemo(
    () => [...new Set(packets.map((packet) => packet.sourceIp).filter(Boolean))].sort(),
    [packets],
  );
  const destinationOptions = useMemo(
    () => [...new Set(packets.map((packet) => packet.destinationIp).filter(Boolean))].sort(),
    [packets],
  );

  const filteredPackets = useMemo(() => {
    const query = search.trim().toLowerCase();
    const port = Number.parseInt(portFilter, 10);
    const from = timeFrom ? Date.parse(timeFrom) : Number.NaN;
    const to = timeTo ? Date.parse(timeTo) : Number.NaN;
    const filtered = packets.filter((packet) => {
      if (protocolFilter !== "All" && packet.protocol !== protocolFilter) return false;
      if (sourceIpFilter !== "All" && packet.sourceIp !== sourceIpFilter) return false;
      if (destinationIpFilter !== "All" && packet.destinationIp !== destinationIpFilter) return false;
      if (Number.isFinite(port) && packet.sourcePort !== port && packet.destinationPort !== port) return false;
      if (Number.isFinite(from) && (!packet.timestampEpoch || packet.timestampEpoch * 1000 < from)) return false;
      if (Number.isFinite(to) && (!packet.timestampEpoch || packet.timestampEpoch * 1000 > to)) return false;
      if (!query) return true;
      const haystack = [
        packet.number,
        packet.timestamp,
        packet.sourceIp,
        packet.sourcePort,
        packet.destinationIp,
        packet.destinationPort,
        packet.transport,
        packet.protocol,
        packet.service,
        packet.flags.join(" "),
        packet.info,
        packet.layers.join(" "),
        packet.dns?.queryName,
        (packet.dns?.answers || []).join(" "),
        packet.http?.method,
        packet.http?.path,
        packet.http?.host,
        packet.tls?.serverName,
        packet.parseWarnings.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });

    const direction = sortOrder === "asc" ? 1 : -1;
    return filtered.sort((a, b) => {
      let left: string | number;
      let right: string | number;
      if (sortKey === "number" || sortKey === "length" || sortKey === "sourcePort" || sortKey === "destinationPort") {
        left = sortKey === "number" ? a.number : sortKey === "length" ? a.length : a[sortKey] ?? -1;
        right = sortKey === "number" ? b.number : sortKey === "length" ? b.length : b[sortKey] ?? -1;
      } else if (sortKey === "timestamp") {
        left = a.timestampEpoch || 0;
        right = b.timestampEpoch || 0;
      } else {
        left = a[sortKey];
        right = b[sortKey];
      }
      if (typeof left === "number" && typeof right === "number") return (left - right) * direction;
      return String(left).localeCompare(String(right)) * direction;
    });
  }, [
    packets,
    search,
    protocolFilter,
    sourceIpFilter,
    destinationIpFilter,
    portFilter,
    timeFrom,
    timeTo,
    sortKey,
    sortOrder,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredPackets.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagePackets = filteredPackets.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const filteredFlows = useMemo(() => {
    const query = flowSearch.trim().toLowerCase();
    if (!query) return flows;
    return flows.filter((flow) =>
      [flow.sourceIp, flow.destinationIp, flow.sourcePort, flow.destinationPort, flow.protocol, flow.service, flow.state, flow.key]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [flows, flowSearch]);

  const filteredDns = useMemo(() => {
    const query = dnsSearch.trim().toLowerCase();
    if (!query) return dnsRecords;
    return dnsRecords.filter((record) =>
      [record.domain, record.queryType, record.responseCodes.join(" "), record.answers.join(" ")]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [dnsRecords, dnsSearch]);

  const selectedDnsRecord = useMemo(
    () => dnsRecords.find((record) => record.key === selectedDns) || filteredDns[0] || null,
    [dnsRecords, selectedDns, filteredDns],
  );

  const setParseState = useCallback(async (bytes: Uint8Array, formatHint: CaptureFormat, name: string, kind: CaptureSource) => {
    const parsed = await parseCapture(bytes, {
      onProgress: (update) => setParseProgress(update),
    });
    setResult(parsed);
    setSourceKind(kind);
    setSourceName(name);
    setSearch("");
    setProtocolFilter("All");
    setSourceIpFilter("All");
    setDestinationIpFilter("All");
    setPortFilter("");
    setTimeFrom("");
    setTimeTo("");
    setPage(1);
    setFlowSearch("");
    setDnsSearch("");
    setSelectedPacket(null);
    setSelectedFlow(null);
    setSelectedDns("");
    setNotice(
      parsed.packets.length
        ? { kind: "success", text: `${formatHint.toUpperCase()} parse complete: ${parsed.packets.length} packets decoded from ${name}.` }
        : { kind: "error", text: `No packets were decoded. ${parsed.issues[0]?.message || "The capture may be unsupported or malformed."}` },
    );
    return parsed;
  }, []);

  const loadSample = useCallback(
    async (format: CaptureFormat) => {
      setBusy(true);
      setFileError("");
      setParseProgress({ phase: "Generating simulated capture", processedBytes: 0, totalBytes: 1, percent: 10 });
      try {
        const bytes = buildSampleCapture(format);
        await setParseState(bytes, format, sampleFilename(format), format === "pcapng" ? "sample-ng" : "sample");
        setActiveTab("packets");
      } catch (error) {
        setNotice({ kind: "error", text: error instanceof Error ? error.message : "Unable to generate the sample capture." });
      } finally {
        setBusy(false);
        setParseProgress(null);
      }
    },
    [setParseState],
  );

  const loadFile = useCallback(
    async (file: File) => {
      setFileError("");
      setNotice(null);
      setUploadProgress(0);
      if (!ACCEPTED_EXTENSIONS.test(file.name)) {
        setFileError("Unsupported file name. Choose a .pcap, .pcapng, or .cap capture.");
        return;
      }
      if (file.size === 0) {
        setFileError("The capture file is empty.");
        return;
      }
      if (file.size > PCAP_MAX_FILE_BYTES) {
        setFileError(
          `Capture is ${formatBytes(file.size)}, above the ${formatBytes(PCAP_MAX_FILE_BYTES)} browser limit.`,
        );
        return;
      }
      setBusy(true);
      try {
        const headerBuffer = await file.slice(0, 24).arrayBuffer();
        const validation = validateCaptureHeader(headerBuffer);
        if (!validation.valid) {
          setFileError(validation.reason);
          return;
        }
        const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
          const reader = new FileReader();
          reader.onprogress = (event) => {
            if (event.lengthComputable) setUploadProgress(Math.round((event.loaded / event.total) * 100));
          };
          reader.onerror = () => reject(new Error("The browser could not read this file."));
          reader.onload = () => resolve(reader.result as ArrayBuffer);
          reader.readAsArrayBuffer(file);
        });
        setUploadProgress(100);
        setParseProgress({ phase: "Preparing capture bytes", processedBytes: 0, totalBytes: buffer.byteLength, percent: 0 });
        await setParseState(new Uint8Array(buffer), validation.format || "pcap", file.name, "upload");
        setActiveTab("packets");
      } catch (error) {
        setNotice({ kind: "error", text: error instanceof Error ? error.message : "Unable to parse this capture." });
      } finally {
        setBusy(false);
        setParseProgress(null);
      }
    },
    [setParseState],
  );

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      setIsDragging(false);
      const file = event.dataTransfer.files?.[0];
      if (file) void loadFile(file);
    },
    [loadFile],
  );

  const resetWorkspace = useCallback(() => {
    setResult(null);
    setSourceKind("none");
    setSourceName("");
    setNotice(null);
    setFileError("");
    setUploadProgress(0);
    setParseProgress(null);
    setSelectedPacket(null);
    setSelectedFlow(null);
    setActiveTab("upload");
  }, []);

  const exportPackets = useCallback(
    (format: "csv" | "json") => {
      if (!filteredPackets.length) {
        setNotice({ kind: "error", text: "There are no packets in the current filtered view to export." });
        return;
      }
      const base = `pcap-packets-${safeBase(sourceName || "capture")}`;
      const content = format === "csv" ? packetsToCsv(filteredPackets) : packetsToJson(filteredPackets, exportMeta);
      downloadText(`${base}.${format}`, content, format === "csv" ? "text/csv" : "application/json");
      setNotice({ kind: "success", text: `Exported ${filteredPackets.length} filtered packets as ${format.toUpperCase()}.` });
    },
    [filteredPackets, exportMeta, sourceName],
  );

  const exportFlows = useCallback(
    (format: "csv" | "json") => {
      if (!flows.length) return;
      const base = `pcap-flows-${safeBase(sourceName || "capture")}`;
      const content = format === "csv" ? flowsToCsv(flows) : flowsToJson(flows, exportMeta);
      downloadText(`${base}.${format}`, content, format === "csv" ? "text/csv" : "application/json");
    },
    [flows, exportMeta, sourceName],
  );

  const exportFindings = useCallback(
    (format: "csv" | "json") => {
      if (!findings.length) return;
      const base = `pcap-findings-${safeBase(sourceName || "capture")}`;
      const content = format === "csv" ? findingsToCsv(findings) : findingsToJson(findings, exportMeta);
      downloadText(`${base}.${format}`, content, format === "csv" ? "text/csv" : "application/json");
    },
    [findings, exportMeta, sourceName],
  );

  const exportDns = useCallback(() => {
    if (!dnsRecords.length) return;
    downloadText(`pcap-dns-${safeBase(sourceName || "capture")}.csv`, dnsToCsv(dnsRecords), "text/csv");
  }, [dnsRecords, sourceName]);

  const printReport = useCallback(() => {
    if (!result) return;
    const html = buildAnalysisReport({
      meta: exportMeta,
      analytics,
      packets,
      flows,
      findings,
      dnsRecords,
      parseIssues: result.issues.map((issue) => `Record ${issue.record}: ${issue.message}`),
    });
    openPrintableReport(`pcap-report-${safeBase(sourceName || "capture")}`, html);
    setNotice({ kind: "success", text: "Printable report opened in a new tab." });
  }, [result, exportMeta, analytics, packets, flows, findings, dnsRecords, sourceName]);

  const hasData = Boolean(result && packets.length);

  return (
    <main className="min-h-screen bg-[#06090b] text-[#dfe7e3]">
      <div className="mx-auto max-w-[1600px] px-4 py-10 lg:px-8">
        <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[.14em] text-[#77847e] transition-colors hover:text-[#58d7f7]"
            >
              <ArrowLeft size={12} /> Portfolio
            </Link>
            <h1 className="mt-3 font-mono text-3xl font-semibold text-[#dfe7e3] md:text-4xl" data-testid="pcap-page-title">
              Network Traffic &amp; PCAP Analyzer
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#77847e]">
              Local, offline packet inspection with protocol analytics, flow aggregation, transparent heuristics, DNS investigation, and exportable reports.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <Badge
              variant={sourceKind === "none" ? "default" : sourceKind === "upload" ? "info" : "warning"}
              data-testid="pcap-source-badge"
            >
              {sourceLabel}
            </Badge>
            <span className="font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">
              No live capture · No external upload · No payload execution
            </span>
          </div>
        </div>

        <div className="mb-6 flex gap-1 overflow-x-auto rounded-lg border border-white/[0.07] bg-[#070b10]/70 p-1">
          {TABS.map(([tab, label, Icon]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              data-testid={`pcap-tab-${tab}`}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 font-mono text-[10px] uppercase tracking-[.08em] transition-colors",
                activeTab === tab
                  ? "bg-[#58d7f7]/10 text-[#58d7f7]"
                  : "text-[#77847e] hover:bg-white/[0.03] hover:text-[#dfe7e3]",
              )}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>

        {notice && (
          <div
            className={cn(
              "mb-5 flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-[11px] leading-5",
              notice.kind === "error"
                ? "border-[#ff7b72]/30 bg-[#ff7b72]/[0.05] text-[#ff9a94]"
                : notice.kind === "success"
                  ? "border-[#00ff91]/25 bg-[#00ff91]/[0.04] text-[#8ff5c5]"
                  : "border-[#58d7f7]/25 bg-[#58d7f7]/[0.04] text-[#9ce6fa]",
            )}
            data-testid="pcap-notice"
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice" className="text-current opacity-70 hover:opacity-100">
              <X size={13} />
            </button>
          </div>
        )}

        {activeTab === "upload" && (
          <div className="space-y-5">
            <div className="grid gap-5 lg:grid-cols-[1.35fr_0.65fr]">
              <Panel
                title="Capture upload workspace"
                subtitle="Files are decoded entirely in your browser. Nothing is uploaded, executed, or forwarded to a third party."
                testId="pcap-upload-panel"
              >
                <div
                  onDragOver={(event) => {
                    event.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={cn(
                    "rounded-xl border border-dashed px-6 py-10 text-center transition-colors",
                    isDragging ? "border-[#58d7f7] bg-[#58d7f7]/[0.05]" : "border-white/[0.14] bg-[#070b10]/50",
                  )}
                  data-testid="pcap-dropzone"
                >
                  <UploadCloud className="mx-auto size-8 text-[#58d7f7]/70" />
                  <p className="mt-3 font-mono text-xs uppercase tracking-[.12em] text-[#dfe7e3]">
                    Drop a PCAP or PCAPNG file here
                  </p>
                  <p className="mt-2 text-[11px] text-[#77847e]">
                    Maximum {formatBytes(PCAP_MAX_FILE_BYTES)} · Maximum {PCAP_MAX_PACKETS.toLocaleString()} packets
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={busy}
                      data-testid="pcap-choose-file"
                    >
                      <File size={13} /> Choose capture
                    </Button>
                    <Button size="sm" variant="outline" onClick={resetWorkspace} disabled={busy}>
                      <Trash2 size={13} /> Reset workspace
                    </Button>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pcap,.pcapng,.cap"
                    className="hidden"
                    data-testid="pcap-file-input"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void loadFile(file);
                      event.target.value = "";
                    }}
                  />
                </div>

                {(uploadProgress > 0 || parseProgress) && (
                  <div className="mt-5 space-y-3" data-testid="pcap-progress-panel">
                    <ProgressRow label="File read" value={uploadProgress} testId="pcap-upload-progress" />
                    {parseProgress && (
                      <ProgressRow label={parseProgress.phase} value={parseProgress.percent} testId="pcap-parse-progress" />
                    )}
                    <p className="font-mono text-[9px] text-[#77847e]" data-testid="pcap-parse-status">
                      {parseProgress?.phase || "Idle"} · {parseProgress?.percent ?? 0}%
                    </p>
                  </div>
                )}

                {fileError && (
                  <div className="mt-5 flex items-start justify-between gap-3 rounded-lg border border-[#ff7b72]/30 bg-[#ff7b72]/[0.05] px-4 py-3" data-testid="pcap-error">
                    <p className="font-mono text-[10px] leading-5 text-[#ff9a94]">{fileError}</p>
                    <Button size="sm" variant="ghost" onClick={() => setFileError("")} data-testid="pcap-clear-error">
                      Clear
                    </Button>
                  </div>
                )}

                {result && (
                  <div className="mt-5 grid gap-3 sm:grid-cols-3" data-testid="pcap-parse-summary">
                    <MiniMetric label="Format" value={result.format.toUpperCase()} />
                    <MiniMetric label="Packets" value={String(result.packets.length)} />
                    <MiniMetric label="Parse issues" value={String(result.issues.length)} />
                  </div>
                )}

                {result && result.issues.length > 0 && (
                  <div className="mt-5 rounded-lg border border-[#ffca8a]/25 bg-[#ffca8a]/[0.04] p-3">
                    <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#ffca8a]">Parse issues</p>
                    <ul className="mt-2 max-h-40 space-y-1 overflow-auto font-mono text-[10px] leading-5 text-[#dfe7e3]">
                      {result.issues.slice(0, 30).map((issue, index) => (
                        <li key={`${issue.record}-${index}`}>Record {issue.record}: {issue.message}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </Panel>

              <div className="space-y-5">
                <Panel
                  title="Simulated sample capture"
                  subtitle={SAMPLE_CAPTURE_NOTE}
                  testId="pcap-sample-panel"
                >
                  <div className="space-y-2">
                    <Button
                      className="w-full"
                      size="sm"
                      onClick={() => void loadSample("pcap")}
                      disabled={busy}
                      data-testid="pcap-load-sample"
                    >
                      <Play size={13} /> Load sample PCAP
                    </Button>
                    <Button
                      className="w-full"
                      size="sm"
                      variant="outline"
                      onClick={() => void loadSample("pcapng")}
                      disabled={busy}
                      data-testid="pcap-load-sample-ng"
                    >
                      <Play size={13} /> Load sample PCAPNG
                    </Button>
                    <Button
                      className="w-full"
                      size="sm"
                      variant="ghost"
                      onClick={() => downloadCaptureBytes(sampleFilename("pcap"), buildSampleCapture("pcap"))}
                      data-testid="pcap-download-sample"
                    >
                      <Download size={13} /> Download sample PCAP
                    </Button>
                    <Button
                      className="w-full"
                      size="sm"
                      variant="ghost"
                      onClick={() => downloadCaptureBytes(sampleFilename("pcapng"), buildSampleCapture("pcapng"))}
                      data-testid="pcap-download-sample-ng"
                    >
                      <Download size={13} /> Download sample PCAPNG
                    </Button>
                  </div>
                </Panel>

                <Panel title="Parser scope" subtitle="Documented support boundaries — no full Wireshark compatibility is implied." testId="pcap-format-panel">
                  <ul className="space-y-2 text-[10px] leading-5 text-[#9ba8a1]">
                    {PCAP_FORMAT_NOTES.map((note) => (
                      <li key={note} className="flex gap-2">
                        <span className="mt-1.5 size-1 shrink-0 rounded-full bg-[#58d7f7]" />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>
            </div>

            <Panel title="Connected investigation modules" subtitle="Pivot discovered indicators into the existing portfolio tools.">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {CONNECTED_MODULES.map((module) => (
                  <Link
                    key={module.href}
                    href={module.href}
                    className="rounded-lg border border-white/[0.07] bg-[#070b10]/50 p-3 transition-colors hover:border-[#58d7f7]/40"
                  >
                    <p className="font-mono text-[10px] uppercase tracking-[.1em] text-[#58d7f7]">{module.label}</p>
                    <p className="mt-1 text-[10px] leading-4 text-[#77847e]">{module.detail}</p>
                  </Link>
                ))}
              </div>
            </Panel>
          </div>
        )}

        {!hasData && activeTab !== "upload" ? (
          <EmptyState
            title="No capture loaded"
            detail="Load a local PCAP/PCAPNG file or the labelled simulated sample to populate this workspace. All analytics are calculated only from the loaded bytes."
            action={
              <Button size="sm" onClick={() => void loadSample("pcap")} disabled={busy} data-testid="pcap-empty-load-sample">
                <Play size={13} /> Load simulated sample
              </Button>
            }
            testId="pcap-no-data"
          />
        ) : hasData ? (
          <>
            {activeTab === "packets" && (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                  <StatCard label="Packets" value={analytics.totalPackets} testId="pcap-stat-packets" tone="cyan" />
                  <StatCard label="Bytes" value={formatBytes(analytics.totalBytes)} testId="pcap-stat-bytes" tone="green" />
                  <StatCard label="Flows" value={flows.length} testId="pcap-stat-flows" />
                  <StatCard label="DNS records" value={dnsRecords.length} testId="pcap-stat-dns" />
                  <StatCard label="Protocols" value={analytics.protocolStats.length} testId="pcap-stat-protocols" tone="amber" />
                  <StatCard label="Findings" value={findings.length} testId="pcap-stat-findings" tone="red" />
                </div>

                <Panel title="Packet explorer" subtitle={`${filteredPackets.length} of ${packets.length} packets match the current filters.`} testId="pcap-explorer-panel">
                  <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    <Input
                      id="pcap-search"
                      label="Search packets"
                      placeholder="IP, port, flag, domain, SNI…"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      className="h-9 text-xs"
                      data-testid="pcap-packet-search"
                    />
                    <SelectField label="Protocol" value={protocolFilter} onChange={setProtocolFilter} options={PROTOCOL_FILTERS} testId="pcap-protocol-filter" />
                    <SelectField label="Source IP" value={sourceIpFilter} onChange={setSourceIpFilter} options={["All", ...sourceOptions]} testId="pcap-source-ip-filter" />
                    <SelectField label="Destination IP" value={destinationIpFilter} onChange={setDestinationIpFilter} options={["All", ...destinationOptions]} testId="pcap-dest-ip-filter" />
                    <Input
                      id="pcap-port"
                      label="Port (src or dst)"
                      placeholder="443"
                      value={portFilter}
                      onChange={(event) => setPortFilter(event.target.value)}
                      className="h-9 text-xs"
                      data-testid="pcap-port-filter"
                    />
                    <Input
                      id="pcap-time-from"
                      label="Time from"
                      type="datetime-local"
                      value={timeFrom}
                      onChange={(event) => setTimeFrom(event.target.value)}
                      className="h-9 text-xs"
                      data-testid="pcap-time-from"
                    />
                    <Input
                      id="pcap-time-to"
                      label="Time to"
                      type="datetime-local"
                      value={timeTo}
                      onChange={(event) => setTimeTo(event.target.value)}
                      className="h-9 text-xs"
                      data-testid="pcap-time-to"
                    />
                    <SelectField
                      label="Sort"
                      value={`${sortKey}:${sortOrder}`}
                      onChange={(value) => {
                        const [key, order] = value.split(":");
                        setSortKey(key as PacketSortKey["key"]);
                        setSortOrder(order as PacketSortKey["order"]);
                      }}
                      options={[
                        "number:asc",
                        "number:desc",
                        "timestamp:asc",
                        "timestamp:desc",
                        "sourceIp:asc",
                        "destinationIp:asc",
                        "protocol:asc",
                        "length:desc",
                      ]}
                      labels={{
                        "number:asc": "Packet ↑",
                        "number:desc": "Packet ↓",
                        "timestamp:asc": "Time ↑",
                        "timestamp:desc": "Time ↓",
                        "sourceIp:asc": "Source IP A–Z",
                        "destinationIp:asc": "Destination IP A–Z",
                        "protocol:asc": "Protocol A–Z",
                        "length:desc": "Largest first",
                      }}
                      testId="pcap-sort-select"
                    />
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-white/[0.07]" data-testid="pcap-packet-table">
                    <table className="w-full min-w-[1100px] text-left">
                      <thead className="bg-[#070b10]/80">
                        <tr className="border-b border-white/[0.07]">
                          <th className="px-3 py-2"><SortHeader label="#" sortKey="number" activeKey={sortKey} order={sortOrder} onSort={(key) => toggleSort(key, sortKey, sortOrder, setSortKey, setSortOrder)} /></th>
                          <th className="px-3 py-2"><SortHeader label="Time" sortKey="timestamp" activeKey={sortKey} order={sortOrder} onSort={(key) => toggleSort(key, sortKey, sortOrder, setSortKey, setSortOrder)} /></th>
                          <th className="px-3 py-2"><SortHeader label="Source" sortKey="sourceIp" activeKey={sortKey} order={sortOrder} onSort={(key) => toggleSort(key, sortKey, sortOrder, setSortKey, setSortOrder)} /></th>
                          <th className="px-3 py-2"><SortHeader label="Destination" sortKey="destinationIp" activeKey={sortKey} order={sortOrder} onSort={(key) => toggleSort(key, sortKey, sortOrder, setSortKey, setSortOrder)} /></th>
                          <th className="px-3 py-2"><SortHeader label="Proto" sortKey="protocol" activeKey={sortKey} order={sortOrder} onSort={(key) => toggleSort(key, sortKey, sortOrder, setSortKey, setSortOrder)} /></th>
                          <th className="px-3 py-2"><SortHeader label="Length" sortKey="length" activeKey={sortKey} order={sortOrder} onSort={(key) => toggleSort(key, sortKey, sortOrder, setSortKey, setSortOrder)} /></th>
                          <th className="px-3 py-2 font-mono text-[9px] uppercase tracking-[.08em] text-[#9ba8a1]">Flags</th>
                          <th className="px-3 py-2 font-mono text-[9px] uppercase tracking-[.08em] text-[#9ba8a1]">Summary</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagePackets.map((packet) => (
                          <tr
                            key={packet.id}
                            className="cursor-pointer border-b border-white/[0.04] text-[10px] transition-colors hover:bg-white/[0.025]"
                            data-testid="pcap-packet-row"
                            onClick={() => setSelectedPacket(packet)}
                          >
                            <td className="px-3 py-2 font-mono text-[#58d7f7]" data-testid="pcap-open-packet">{packet.number}</td>
                            <td className="px-3 py-2 font-mono text-[#9ba8a1]">{formatTime(packet.timestamp)}</td>
                            <td className="px-3 py-2 font-mono text-[#dfe7e3]">{packet.sourceIp}:{packet.sourcePort ?? "—"}</td>
                            <td className="px-3 py-2 font-mono text-[#dfe7e3]">{packet.destinationIp}:{packet.destinationPort ?? "—"}</td>
                            <td className="px-3 py-2"><Badge variant="secondary" size="sm">{packet.protocol}</Badge></td>
                            <td className="px-3 py-2 font-mono text-[#9ba8a1]">{packet.length} B</td>
                            <td className="px-3 py-2 font-mono text-[#ffca8a]">{packet.flags.join(",") || "—"}</td>
                            <td className="max-w-[320px] truncate px-3 py-2 font-mono text-[#77847e]" title={packet.info}>{packet.info}</td>
                          </tr>
                        ))}
                        {pagePackets.length === 0 && (
                          <tr>
                            <td colSpan={8} className="px-3 py-10 text-center font-mono text-[10px] text-[#77847e]">
                              No packets match the current filters.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-4 flex items-center justify-between">
                    <p className="font-mono text-[10px] text-[#77847e]">
                      Page {currentPage} of {totalPages}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={currentPage <= 1}
                        onClick={() => setPage((value) => Math.max(1, value - 1))}
                        data-testid="pcap-prev-page"
                      >
                        <ChevronLeft size={13} /> Previous
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={currentPage >= totalPages}
                        onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                        data-testid="pcap-next-page"
                      >
                        Next <ChevronRight size={13} />
                      </Button>
                    </div>
                  </div>
                </Panel>
              </div>
            )}

            {activeTab === "protocols" && (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard label="Capture duration" value={formatDuration(analytics.durationSeconds)} testId="pcap-stat-duration" />
                  <StatCard label="Average packet" value={`${analytics.averagePacketBytes} B`} testId="pcap-stat-average" />
                  <StatCard label="Unique sources" value={analytics.uniqueSourceIps} testId="pcap-stat-sources" tone="green" />
                  <StatCard label="Unique destinations" value={analytics.uniqueDestinationIps} testId="pcap-stat-destinations" tone="green" />
                </div>
                <div className="grid gap-5 lg:grid-cols-2">
                  <Panel title="Protocol distribution" subtitle="Packet and byte shares are calculated from decoded packets only." testId="pcap-protocol-panel">
                    <div className="space-y-3">
                      {analytics.protocolStats.map((stat) => (
                        <div key={stat.protocol} data-testid="pcap-protocol-stat">
                          <BarRow
                            label={stat.protocol}
                            value={stat.packets}
                            max={analytics.totalPackets}
                            detail={`${stat.packets} · ${stat.packetPercent.toFixed(1)}%`}
                          />
                          <p className="ml-52 mt-1 font-mono text-[9px] text-[#77847e]">{formatBytes(stat.bytes)} · {stat.bytePercent.toFixed(1)}% of bytes</p>
                        </div>
                      ))}
                    </div>
                  </Panel>
                  <Panel title="Top communicating IPs" subtitle="Combined source and destination traffic by bytes." testId="pcap-top-ips-panel">
                    <div className="space-y-3">
                      {analytics.topIps.map((item) => (
                        <BarRow
                          key={item.label}
                          label={item.label}
                          value={item.bytes}
                          max={analytics.topIps[0]?.bytes || 1}
                          detail={formatBytes(item.bytes)}
                          testId="pcap-top-ip"
                        />
                      ))}
                    </div>
                  </Panel>
                  <Panel title="Top ports" subtitle="Source and destination ports observed in the capture." testId="pcap-top-ports-panel">
                    <div className="space-y-3">
                      {analytics.topPorts.map((item) => (
                        <BarRow key={item.label} label={item.label} value={item.packets} max={analytics.topPorts[0]?.packets || 1} detail={`${item.packets} pkts`} />
                      ))}
                    </div>
                  </Panel>
                  <Panel title="Connection statistics" subtitle="Inferred from TCP flags and transport metadata." testId="pcap-connection-panel">
                    <div className="grid grid-cols-2 gap-3">
                      <MiniMetric label="TCP flows" value={String(analytics.tcpFlows)} />
                      <MiniMetric label="UDP flows" value={String(analytics.udpFlows)} />
                      <MiniMetric label="Established" value={String(analytics.establishedFlows)} />
                      <MiniMetric label="RST observed" value={String(analytics.resetFlows)} />
                    </div>
                    <div className="mt-4 space-y-2">
                      {analytics.tcpStates.map((state) => (
                        <div key={state.label} className="flex items-center justify-between font-mono text-[10px]">
                          <span className="text-[#9ba8a1]">{state.label}</span>
                          <span className="text-[#dfe7e3]">{state.count}</span>
                        </div>
                      ))}
                    </div>
                  </Panel>
                </div>
                <Panel title="Traffic timeline" subtitle="Bucket size adapts to the loaded capture duration." testId="pcap-timeline-panel">
                  <div className="flex h-44 items-end gap-1 overflow-x-auto border-b border-white/[0.08] pb-2" data-testid="pcap-timeline">
                    {analytics.timeline.map((bucket) => (
                      <div
                        key={bucket.bucket}
                        className="min-w-[14px] flex-1 rounded-t bg-gradient-to-t from-[#58d7f7]/30 to-[#00ff91]/80"
                        style={{ height: `${Math.max(3, percent(bucket.packets, Math.max(...analytics.timeline.map((item) => item.packets))))}%` }}
                        title={`${bucket.label}: ${bucket.packets} packets · ${formatBytes(bucket.bytes)}`}
                        data-testid="pcap-timeline-bar"
                      />
                    ))}
                  </div>
                  <div className="mt-2 flex justify-between font-mono text-[9px] text-[#77847e]">
                    <span>{analytics.timeline[0]?.label || "—"}</span>
                    <span>{analytics.timeline[analytics.timeline.length - 1]?.label || "—"}</span>
                  </div>
                </Panel>
              </div>
            )}

            {activeTab === "flows" && (
              <Panel title="Network flow analysis" subtitle="Directional 5-tuple aggregation with inferred TCP state and indicator handoff." testId="pcap-flow-panel">
                <div className="mb-4 max-w-md">
                  <Input
                    id="pcap-flow-search"
                    label="Search flows"
                    placeholder="IP, port, protocol, state…"
                    value={flowSearch}
                    onChange={(event) => setFlowSearch(event.target.value)}
                    className="h-9 text-xs"
                    data-testid="pcap-flow-search"
                  />
                </div>
                <div className="overflow-x-auto rounded-lg border border-white/[0.07]" data-testid="pcap-flow-table">
                  <table className="w-full min-w-[1050px] text-left">
                    <thead className="bg-[#070b10]/80">
                      <tr className="border-b border-white/[0.07] font-mono text-[9px] uppercase tracking-[.08em] text-[#9ba8a1]">
                        <th className="px-3 py-2">Source</th>
                        <th className="px-3 py-2">Destination</th>
                        <th className="px-3 py-2">Protocol</th>
                        <th className="px-3 py-2">Packets</th>
                        <th className="px-3 py-2">Bytes</th>
                        <th className="px-3 py-2">First / last</th>
                        <th className="px-3 py-2">State</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredFlows.slice(0, 100).map((flow) => (
                        <tr
                          key={flow.key}
                          className="cursor-pointer border-b border-white/[0.04] text-[10px] transition-colors hover:bg-white/[0.025]"
                          data-testid="pcap-flow-row"
                          onClick={() => setSelectedFlow(flow)}
                        >
                          <td className="px-3 py-2 font-mono text-[#dfe7e3]">{flow.sourceIp}:{flow.sourcePort ?? "—"}</td>
                          <td className="px-3 py-2 font-mono text-[#dfe7e3]">{flow.destinationIp}:{flow.destinationPort ?? "—"}</td>
                          <td className="px-3 py-2"><Badge variant="secondary" size="sm">{flow.protocol}</Badge></td>
                          <td className="px-3 py-2 font-mono text-[#9ba8a1]">{flow.packets}</td>
                          <td className="px-3 py-2 font-mono text-[#9ba8a1]">{formatBytes(flow.bytes)}</td>
                          <td className="px-3 py-2 font-mono text-[#77847e]">{formatTime(flow.firstSeen)} → {formatTime(flow.lastSeen)}</td>
                          <td className="px-3 py-2"><Badge variant="info" size="sm">{flow.state}</Badge></td>
                        </tr>
                      ))}
                      {filteredFlows.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-3 py-10 text-center font-mono text-[10px] text-[#77847e]">No flows match this search.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {filteredFlows.length > 100 && (
                  <p className="mt-3 font-mono text-[9px] text-[#77847e]">Showing the first 100 of {filteredFlows.length} flows. Export all flows from the report tab.</p>
                )}
              </Panel>
            )}

            {activeTab === "findings" && (
              <div className="space-y-5">
                <div className="rounded-lg border border-[#ffca8a]/25 bg-[#ffca8a]/[0.04] px-4 py-3 text-[11px] leading-5 text-[#dfe7e3]" data-testid="pcap-finding-caveat">
                  <AlertTriangle className="mr-2 inline size-4 text-[#ffca8a]" />
                  {NETWORK_DETECTION_CAVEAT}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard label="Findings" value={findings.length} testId="pcap-finding-count" tone="red" />
                  <StatCard label="High severity" value={findings.filter((finding) => finding.severity === "High" || finding.severity === "Critical").length} testId="pcap-finding-high" tone="red" />
                  <StatCard label="Medium severity" value={findings.filter((finding) => finding.severity === "Medium").length} testId="pcap-finding-medium" tone="amber" />
                  <StatCard label="Low severity" value={findings.filter((finding) => finding.severity === "Low").length} testId="pcap-finding-low" />
                </div>
                {findings.length === 0 ? (
                  <EmptyState title="No heuristic matches" detail="None of the built-in defensive heuristics matched this capture. Absence of findings is not proof of clean traffic." />
                ) : (
                  <div className="space-y-4">
                    {findings.map((finding, index) => (
                      <Panel
                        key={finding.id}
                        title={finding.title}
                        subtitle={finding.category}
                        testId="pcap-finding"
                        className={index === 0 ? "border-[#ff7b72]/25" : undefined}
                      >
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                          <Badge variant={severityVariant(finding.severity)} data-testid="pcap-finding-severity">{finding.severity}</Badge>
                          <Badge variant={confidenceVariant(finding.confidence)} data-testid="pcap-finding-confidence">{finding.confidence} confidence</Badge>
                          <span className="font-mono text-[9px] text-[#77847e]">{finding.id}</span>
                        </div>
                        <p className="text-[11px] leading-5 text-[#dfe7e3]" data-testid="pcap-finding-reason">{finding.reason}</p>
                        <div className="mt-4 grid gap-4 lg:grid-cols-2">
                          <div>
                            <p className="font-mono text-[9px] uppercase tracking-[.12em] text-[#58d7f7]">Evidence</p>
                            <ul className="mt-2 space-y-1.5 text-[10px] leading-5 text-[#9ba8a1]" data-testid="pcap-finding-evidence">
                              {finding.evidence.map((item, itemIndex) => (
                                <li key={`${item}-${itemIndex}`}>· {item}</li>
                              ))}
                            </ul>
                            {finding.packetNumbers.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {finding.packetNumbers.slice(0, 12).map((number) => (
                                  <button
                                    key={number}
                                    type="button"
                                    onClick={() => {
                                      const packet = packets.find((item) => item.number === number);
                                      if (packet) setSelectedPacket(packet);
                                    }}
                                    className="rounded border border-[#58d7f7]/25 bg-[#58d7f7]/[0.04] px-2 py-1 font-mono text-[9px] text-[#58d7f7] hover:border-[#58d7f7]/60"
                                  >
                                    Packet #{number}
                                  </button>
                                ))}
                                {finding.packetNumbers.length > 12 && (
                                  <span className="font-mono text-[9px] text-[#77847e]">+{finding.packetNumbers.length - 12} more</span>
                                )}
                              </div>
                            )}
                          </div>
                          <div>
                            <p className="font-mono text-[9px] uppercase tracking-[.12em] text-[#58d7f7]">Investigation steps</p>
                            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[10px] leading-5 text-[#9ba8a1]">
                              {finding.investigation.map((step) => (
                                <li key={step}>{step}</li>
                              ))}
                            </ol>
                            <div className="mt-3">
                              <p className="font-mono text-[9px] uppercase tracking-[.12em] text-[#58d7f7]">MITRE ATT&amp;CK context</p>
                              <div className="mt-2"><MitreLinks ids={finding.mitreIds} /></div>
                            </div>
                          </div>
                        </div>
                        <p className="mt-4 border-t border-white/[0.06] pt-3 text-[10px] leading-5 text-[#77847e]">
                          <span className="text-[#ffca8a]">Limitation:</span> {finding.limitation}
                        </p>
                        {finding.flowKeys.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {finding.flowKeys.slice(0, 6).map((key) => {
                              const flow = flows.find((item) => item.key === key);
                              return flow ? (
                                <button
                                  key={key}
                                  type="button"
                                  onClick={() => setSelectedFlow(flow)}
                                  className="rounded border border-white/[0.08] px-2 py-1 font-mono text-[9px] text-[#9ba8a1] hover:border-[#58d7f7]/40 hover:text-[#58d7f7]"
                                >
                                  Flow {flow.sourceIp} → {flow.destinationIp}
                                </button>
                              ) : null;
                            })}
                          </div>
                        )}
                      </Panel>
                    ))}
                  </div>
                )}
                <p className="font-mono text-[9px] leading-5 text-[#77847e]">
                  {SIEM_MITRE_SOURCE_LABEL} · <a href={SIEM_MITRE_SOURCE_URL} target="_blank" rel="noreferrer" className="text-[#58d7f7] hover:underline">official source</a> · {SIEM_MITRE_CAVEAT}
                </p>
              </div>
            )}

            {activeTab === "dns" && (
              <div className="space-y-5">
                <Panel title="DNS investigation" subtitle="Queries, responses, frequency, and resolved answers extracted from DNS packets." testId="pcap-dns-panel">
                  <div className="mb-4 max-w-md">
                    <Input
                      id="pcap-dns-search"
                      label="Search DNS records"
                      placeholder="Domain, answer, response code…"
                      value={dnsSearch}
                      onChange={(event) => setDnsSearch(event.target.value)}
                      className="h-9 text-xs"
                      data-testid="pcap-dns-search"
                    />
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-white/[0.07]" data-testid="pcap-dns-table">
                    <table className="w-full min-w-[900px] text-left">
                      <thead className="bg-[#070b10]/80">
                        <tr className="border-b border-white/[0.07] font-mono text-[9px] uppercase tracking-[.08em] text-[#9ba8a1]">
                          <th className="px-3 py-2">Domain</th>
                          <th className="px-3 py-2">Type</th>
                          <th className="px-3 py-2">Queries</th>
                          <th className="px-3 py-2">Responses</th>
                          <th className="px-3 py-2">Codes</th>
                          <th className="px-3 py-2">Answers</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredDns.slice(0, 80).map((record) => (
                          <tr
                            key={record.key}
                            className={cn(
                              "cursor-pointer border-b border-white/[0.04] text-[10px] transition-colors hover:bg-white/[0.025]",
                              selectedDnsRecord?.key === record.key ? "bg-[#58d7f7]/[0.04]" : "",
                            )}
                            data-testid="pcap-dns-domain"
                            onClick={() => setSelectedDns(record.key)}
                          >
                            <td className="px-3 py-2 font-mono text-[#58d7f7]">{record.domain}</td>
                            <td className="px-3 py-2 font-mono text-[#9ba8a1]">{record.queryType}</td>
                            <td className="px-3 py-2 font-mono text-[#dfe7e3]">{record.queries}</td>
                            <td className="px-3 py-2 font-mono text-[#dfe7e3]">{record.responses}</td>
                            <td className="px-3 py-2 font-mono text-[#ffca8a]">{record.responseCodes.join(", ") || "—"}</td>
                            <td className="max-w-[280px] truncate px-3 py-2 font-mono text-[#77847e]" title={record.answers.join("; ")}>{record.answers.join("; ") || "—"}</td>
                          </tr>
                        ))}
                        {filteredDns.length === 0 && (
                          <tr>
                            <td colSpan={6} className="px-3 py-10 text-center font-mono text-[10px] text-[#77847e]">No DNS packets were decoded.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </Panel>

                {selectedDnsRecord && (
                  <Panel title={`DNS detail · ${selectedDnsRecord.domain}`} subtitle={`Query type ${selectedDnsRecord.queryType} · ${selectedDnsRecord.queries} queries · ${selectedDnsRecord.responses} responses`} testId="pcap-dns-detail">
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div>
                        <p className="font-mono text-[9px] uppercase tracking-[.12em] text-[#58d7f7]">Resolved answers</p>
                        <p className="mt-2 break-all font-mono text-[10px] leading-5 text-[#dfe7e3]">
                          {selectedDnsRecord.answers.join("; ") || "No answer records decoded"}
                        </p>
                        <p className="mt-3 font-mono text-[9px] uppercase tracking-[.12em] text-[#58d7f7]">Window</p>
                        <p className="mt-1 font-mono text-[10px] text-[#9ba8a1]">
                          {formatTime(selectedDnsRecord.firstSeen)} → {formatTime(selectedDnsRecord.lastSeen)}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {selectedDnsRecord.packetNumbers.slice(0, 12).map((number) => (
                            <button
                              key={number}
                              type="button"
                              onClick={() => {
                                const packet = packets.find((item) => item.number === number);
                                if (packet) setSelectedPacket(packet);
                              }}
                              className="rounded border border-[#58d7f7]/25 px-2 py-1 font-mono text-[9px] text-[#58d7f7]"
                            >
                              #{number}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="font-mono text-[9px] uppercase tracking-[.12em] text-[#58d7f7]">Investigation handoff</p>
                        <div className="mt-2">
                          <InvestigationLinks links={domainInvestigationLinks(selectedDnsRecord.domain)} testId="pcap-dns-links" />
                        </div>
                      </div>
                    </div>
                  </Panel>
                )}
              </div>
            )}

            {activeTab === "report" && (
              <div className="space-y-5">
                <div className="grid gap-5 lg:grid-cols-2">
                  <Panel title="Export filtered packet metadata" subtitle={`CSV exports are protected against spreadsheet formula injection. Current filter: ${filteredPackets.length} packets.`} testId="pcap-export-panel">
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => exportPackets("csv")} data-testid="pcap-export-packets-csv"><Download size={13} /> Packets CSV</Button>
                      <Button size="sm" variant="outline" onClick={() => exportPackets("json")} data-testid="pcap-export-packets-json"><FileJson size={13} /> Packets JSON</Button>
                    </div>
                  </Panel>
                  <Panel title="Export flow and finding summaries" subtitle="Flow and finding exports always cover the full loaded capture." testId="pcap-export-summary-panel">
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => exportFlows("csv")} data-testid="pcap-export-flows-csv">Flows CSV</Button>
                      <Button size="sm" variant="outline" onClick={() => exportFlows("json")} data-testid="pcap-export-flows-json">Flows JSON</Button>
                      <Button size="sm" onClick={() => exportFindings("csv")} data-testid="pcap-export-findings-csv">Findings CSV</Button>
                      <Button size="sm" variant="outline" onClick={() => exportFindings("json")} data-testid="pcap-export-findings-json">Findings JSON</Button>
                      <Button size="sm" variant="ghost" onClick={exportDns} data-testid="pcap-export-dns-csv">DNS CSV</Button>
                    </div>
                  </Panel>
                </div>

                <Panel title="Printable analysis report" subtitle="A self-contained HTML report opens in a new tab with a print button and no external assets." testId="pcap-report-panel">
                  <div className="flex flex-wrap items-center gap-3">
                    <Button size="sm" onClick={printReport} data-testid="pcap-print-report"><FileText size={13} /> Generate printable report</Button>
                    <span className="font-mono text-[9px] text-[#77847e]">{sourceLabel} · {result?.format.toUpperCase()}</span>
                  </div>
                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="pcap-report-preview">
                    <MiniMetric label="Packets" value={String(analytics.totalPackets)} />
                    <MiniMetric label="Bytes" value={formatBytes(analytics.totalBytes)} />
                    <MiniMetric label="Flows" value={String(flows.length)} />
                    <MiniMetric label="Findings" value={String(findings.length)} />
                  </div>
                  <p className="mt-5 text-[10px] leading-5 text-[#77847e]">
                    {sourceKind === "upload"
                      ? "This report was generated from a locally parsed uploaded capture. Raw packet bytes remain in browser memory only and are not persisted."
                      : SAMPLE_CAPTURE_NOTE}
                  </p>
                </Panel>
              </div>
            )}
          </>
        ) : null}

        <PacketDetailModal packet={selectedPacket} onClose={() => setSelectedPacket(null)} />
        <FlowDetailModal
          flow={selectedFlow}
          packets={packets}
          onClose={() => setSelectedFlow(null)}
          onSelectPacket={(packet) => {
            setSelectedFlow(null);
            setSelectedPacket(packet);
          }}
        />
      </div>
    </main>
  );
}

function ProgressRow({ label, value, testId }: { label: string; value: number; testId: string }) {
  return (
    <div data-testid={testId}>
      <div className="mb-1 flex justify-between font-mono text-[9px] uppercase tracking-[.1em] text-[#77847e]">
        <span>{label}</span>
        <span>{Math.max(0, Math.min(100, value))}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
        <div className="h-full bg-[#58d7f7] transition-all" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-white/[0.06] bg-[#070b10]/60 px-3 py-2">
      <p className="font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">{label}</p>
      <p className="mt-1 font-mono text-sm text-[#dfe7e3]">{value}</p>
    </div>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  labels,
  testId,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  labels?: Record<string, string>;
  testId: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]" htmlFor={testId}>{label}</label>
      <select
        id={testId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full rounded-md border border-white/[0.08] bg-[#070b10]/80 px-3 font-mono text-xs text-[#dfe7e3] outline-none focus:border-[#58d7f7]/40"
        data-testid={testId}
      >
        {options.map((option) => (
          <option key={option} value={option}>{labels?.[option] ?? option}</option>
        ))}
      </select>
    </div>
  );
}

function safeBase(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "capture";
}

function toggleSort(
  key: PacketSortKey["key"],
  currentKey: PacketSortKey["key"],
  currentOrder: PacketSortKey["order"],
  setKey: (key: PacketSortKey["key"]) => void,
  setOrder: (order: PacketSortKey["order"]) => void,
): void {
  if (key === currentKey) {
    setOrder(currentOrder === "asc" ? "desc" : "asc");
    return;
  }
  setKey(key);
  setOrder(key === "number" || key === "timestamp" || key === "length" ? "asc" : "asc");
}

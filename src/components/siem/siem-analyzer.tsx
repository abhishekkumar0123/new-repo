"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Ban,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Database,
  Download,
  FileJson,
  FileUp,
  Filter,
  GitBranch,
  LayoutDashboard,
  Loader2,
  Play,
  Search,
  ShieldAlert,
  TerminalSquare,
  Trash2,
  UploadCloud,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import { computeAnalytics, formatBucket, percent } from "@/lib/siem/analytics";
import {
  BUILTIN_DETECTION_RULES,
  runBuiltInDetections,
} from "@/lib/siem/detections";
import { alertsToCsv, downloadText, eventsToCsv, eventsToJson } from "@/lib/siem/export";
import { getSiemMitreRefs, SIEM_MITRE_CAVEAT, SIEM_MITRE_SOURCE_URL } from "@/lib/siem/mitre";
import { getField, parseLogs } from "@/lib/siem/parsers";
import { PASTE_EXAMPLES, SAMPLE_FILENAME, SAMPLE_LABEL, SAMPLE_LOG_TEXT } from "@/lib/siem/sample";
import {
  evaluateSigma,
  parseSigmaRule,
  sigmaFinding,
  SIGMA_REPO_URL,
  SIGMA_SPEC_URL,
  SIGMA_SUPPORT_NOTES,
  SAMPLE_SIGMA_YAML,
  sigmaLogSourceLabel,
} from "@/lib/siem/sigma";
import {
  alertsFromFindings,
  readAlertOverrides,
  STORAGE_DISCLOSURE,
  writeAlertOverrides,
  type AlertOverrideMap,
} from "@/lib/siem/storage";
import {
  ALERT_STATUSES,
  LOG_FORMATS,
  MAX_FILE_BYTES,
  SIEM_SEVERITIES,
  type AlertRecord,
  type DetectionFinding,
  type LogFormat,
  type NormalizedEvent,
  type ParseResult,
  type SigmaRule,
  type WorkspaceTab,
} from "@/lib/siem/types";

type SourceKind = "none" | "sample" | "upload" | "paste";
type SortKey = "timestamp" | "severity" | "eventType" | "sourceIp" | "username" | "hostname";
type SortOrder = "asc" | "desc";
type NoticeKind = "success" | "error" | "info";

interface Notice {
  kind: NoticeKind;
  text: string;
}

const PAGE_SIZE = 12;
const ACCEPTED_EXTENSIONS = /\.(json|jsonl|ndjson|csv|log|txt|evtx|xml)$/i;

const TABS: Array<[WorkspaceTab, string, LucideIcon]> = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["logs", "Log Explorer", TerminalSquare],
  ["detections", "Detections", ShieldAlert],
  ["sigma", "Sigma Rules", BookOpen],
  ["alerts", "Alerts", ClipboardList],
];

const CONNECTED_MODULES = [
  { label: "Incident Response", href: "/incident-response" },
  { label: "IOC Enrichment", href: "/ioc-enrichment" },
  { label: "Threat Intelligence", href: "/threat-intelligence" },
  { label: "IP Reputation", href: "/ip-reputation" },
];

function severityVariant(severity: string): "critical" | "high" | "medium" | "low" | "default" {
  const match = SIEM_SEVERITIES.find((item) => item.toLowerCase() === severity.toLowerCase());
  return match ? (match.toLowerCase() as "critical" | "high" | "medium" | "low") : "default";
}

function statusVariant(status: string): "success" | "info" | "warning" | "default" {
  if (status === "Resolved") return "success";
  if (status === "Investigating") return "info";
  if (status === "False Positive") return "warning";
  return "default";
}

function shortTime(timestamp: string): string {
  if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return "—";
  return new Date(timestamp).toISOString().slice(0, 19).replace("T", " ");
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

function BarRow({ label, value, max, testId }: { label: string; value: number; max: number; testId?: string }) {
  return (
    <div className="flex items-center gap-3" data-testid={testId}>
      <span className="w-40 shrink-0 truncate font-mono text-[10px] text-[#9ba8a1]" title={label}>
        {label}
      </span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.04]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#58d7f7]/70 to-[#00ff91]/70"
          style={{ width: `${percent(value, max)}%` }}
        />
      </div>
      <span className="w-8 shrink-0 text-right font-mono text-[10px] text-[#dfe7e3]">{value}</span>
    </div>
  );
}

function EmptyState({ title, detail, testId }: { title: string; detail: string; testId?: string }) {
  return (
    <div className="rounded-lg border border-dashed border-white/[0.10] px-5 py-10 text-center" data-testid={testId}>
      <p className="font-mono text-xs uppercase tracking-[.12em] text-[#9ba8a1]">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-[11px] leading-5 text-[#77847e]">{detail}</p>
    </div>
  );
}

function MitreLinks({ ids }: { ids: string[] }) {
  const refs = getSiemMitreRefs(ids);
  if (!refs.length) return <span className="text-[10px] text-[#77847e]">No verified mapping</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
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

function EventChips({
  events,
  onSelect,
  limit = 8,
}: {
  events: NormalizedEvent[];
  onSelect: (event: NormalizedEvent) => void;
  limit?: number;
}) {
  const byId = useMemo(() => new Map(events.map((event) => [event.id, event])), [events]);
  const visible = events.slice(0, limit);
  return (
    <div className="flex flex-wrap gap-1.5">
      {visible.map((event) => (
        <button
          key={event.id}
          type="button"
          onClick={() => byId.get(event.id) && onSelect(byId.get(event.id) as NormalizedEvent)}
          className="rounded border border-[#58d7f7]/25 bg-[#58d7f7]/[0.05] px-2 py-1 font-mono text-[9px] text-[#58d7f7] transition-colors hover:border-[#58d7f7]/60"
        >
          Line {event.lineNumber} · {event.eventType || event.format}
        </button>
      ))}
      {events.length > visible.length && (
        <span className="font-mono text-[9px] text-[#77847e]">+{events.length - visible.length} more</span>
      )}
    </div>
  );
}

export function SiemAnalyzer() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("dashboard");
  const [events, setEvents] = useState<NormalizedEvent[]>([]);
  const [parseMeta, setParseMeta] = useState<ParseResult | null>(null);
  const [sourceKind, setSourceKind] = useState<SourceKind>("none");
  const [sourceName, setSourceName] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [formatHint, setFormatHint] = useState<LogFormat | "auto">("auto");
  const [fileName, setFileName] = useState("");
  const [fileError, setFileError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showIngestion, setShowIngestion] = useState(true);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [overrides, setOverrides] = useState<AlertOverrideMap>({});
  const [storageError, setStorageError] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<NormalizedEvent | null>(null);
  const [selectedAlert, setSelectedAlert] = useState<AlertRecord | null>(null);
  const [sigmaText, setSigmaText] = useState("");
  const [sigmaRule, setSigmaRule] = useState<SigmaRule | null>(null);
  const [sigmaResult, setSigmaResult] = useState<ReturnType<typeof evaluateSigma> | null>(null);
  const [sigmaError, setSigmaError] = useState("");

  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");
  const [sourceFilter, setSourceFilter] = useState("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("timestamp");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [page, setPage] = useState(1);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOverrides(readAlertOverrides());
  }, []);

  useEffect(() => {
    setPage(1);
  }, [search, severityFilter, typeFilter, sourceFilter, dateFrom, dateTo, sortKey, sortOrder]);

  const findings = useMemo(() => runBuiltInDetections(events), [events]);

  useEffect(() => {
    if (!sigmaRule) return;
    setSigmaResult(evaluateSigma(sigmaRule, events));
  }, [events, sigmaRule]);

  const sigmaFindingRecord = useMemo(
    () => (sigmaRule && sigmaResult ? sigmaFinding(sigmaRule, sigmaResult, events) : null),
    [sigmaRule, sigmaResult, events],
  );
  const allFindings = useMemo(
    () => (sigmaFindingRecord ? [...findings, sigmaFindingRecord] : findings),
    [findings, sigmaFindingRecord],
  );
  const alerts = useMemo(() => alertsFromFindings(allFindings, overrides), [allFindings, overrides]);
  const analytics = useMemo(() => computeAnalytics(events, allFindings, alerts), [events, allFindings, alerts]);

  const typeOptions = useMemo(
    () => [...new Set(events.map((event) => event.eventType).filter(Boolean))].sort(),
    [events],
  );
  const sourceOptions = useMemo(
    () => [...new Set(events.map((event) => event.sourceIp).filter(Boolean))].sort(),
    [events],
  );

  const filteredEvents = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = events.filter((event) => {
      if (severityFilter !== "All" && event.severity !== severityFilter) return false;
      if (typeFilter !== "All" && event.eventType !== typeFilter) return false;
      if (sourceFilter !== "All" && event.sourceIp !== sourceFilter) return false;
      if (dateFrom && event.timestamp && event.timestamp.slice(0, 10) < dateFrom) return false;
      if (dateTo && event.timestamp && event.timestamp.slice(0, 10) > dateTo) return false;
      if (!query) return true;
      const haystack = `${event.timestamp} ${event.sourceIp} ${event.destinationIp} ${event.username} ${event.eventType} ${event.hostname} ${event.process} ${event.eventId} ${event.severity} ${event.raw} ${Object.values(event.fields).join(" ")}`.toLowerCase();
      return haystack.includes(query);
    });
    const values: Record<SortKey, (event: NormalizedEvent) => string> = {
      timestamp: (event) => event.timestamp || event.rawTimestamp || "",
      severity: (event) => String(SIEM_SEVERITIES.indexOf(event.severity)).padStart(2, "0"),
      eventType: (event) => event.eventType,
      sourceIp: (event) => event.sourceIp,
      username: (event) => event.username,
      hostname: (event) => event.hostname,
    };
    return filtered.sort((a, b) => {
      const comparison = values[sortKey](a).localeCompare(values[sortKey](b));
      return sortOrder === "asc" ? comparison : -comparison;
    });
  }, [events, search, severityFilter, typeFilter, sourceFilter, dateFrom, dateTo, sortKey, sortOrder]);

  const pageCount = Math.max(1, Math.ceil(filteredEvents.length / PAGE_SIZE));
  const pageEvents = filteredEvents.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const ingestText = useCallback(
    (text: string, hint: LogFormat | "auto", kind: SourceKind, name: string) => {
      if (!text.trim()) {
        setNotice({ kind: "error", text: "There is no log content to parse." });
        return;
      }
      setBusy(true);
      setNotice(null);
      window.setTimeout(() => {
        try {
          const result = parseLogs(text, hint === "auto" ? undefined : hint, name);
          setEvents(result.events);
          setParseMeta(result);
          setSourceKind(kind);
          setSourceName(name);
          setPage(1);
          if (!result.events.length) {
            setNotice({
              kind: "error",
              text: `No events could be parsed from ${name || "this input"}. Review the parsing issues below.`,
            });
          } else {
            setNotice({
              kind: "success",
              text: `Parsed ${result.events.length} event(s) from ${name || "pasted input"} as ${result.detectedFormat}.`,
            });
          }
        } catch (error) {
          setNotice({
            kind: "error",
            text: error instanceof Error ? error.message : "Unexpected parsing error.",
          });
        } finally {
          setBusy(false);
        }
      }, 0);
    },
    [],
  );

  const handleFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setFileError("");
      if (!ACCEPTED_EXTENSIONS.test(file.name)) {
        setFileError("Unsupported file type. Use .json, .jsonl, .ndjson, .csv, .log, .txt, .evtx, or .xml.");
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setFileError(`File is ${(file.size / 1024 / 1024).toFixed(1)} MB; the safe limit is ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
        return;
      }
      if (file.size === 0) {
        setFileError("File is empty.");
        return;
      }
      try {
        const text = await file.text();
        ingestText(text, formatHint, "upload", file.name);
      } catch {
        setFileError("The file could not be read in this browser.");
      }
    },
    [formatHint, ingestText],
  );

  const loadSample = useCallback(() => {
    setPasteText(SAMPLE_LOG_TEXT);
    setFormatHint("jsonl");
    ingestText(SAMPLE_LOG_TEXT, "jsonl", "sample", SAMPLE_FILENAME);
    setActiveTab("dashboard");
  }, [ingestText]);

  const clearDataset = useCallback(() => {
    setEvents([]);
    setParseMeta(null);
    setSourceKind("none");
    setSourceName("");
    setPasteText("");
    setSigmaRule(null);
    setSigmaResult(null);
    setNotice({ kind: "info", text: "Dataset cleared from memory. Alert notes were kept in browser storage." });
  }, []);

  const updateAlertOverride = useCallback(
    (findingId: string, patch: Partial<{ status: AlertRecord["status"]; notes: string }>) => {
      const existing = overrides[findingId] || {
        status: "New" as AlertRecord["status"],
        notes: "",
        updatedAt: "",
      };
      const next: AlertOverrideMap = {
        ...overrides,
        [findingId]: {
          status: patch.status ?? existing.status,
          notes: patch.notes ?? existing.notes,
          updatedAt: new Date().toISOString(),
        },
      };
      setOverrides(next);
      setStorageError(writeAlertOverrides(next) || "");
    },
    [overrides],
  );

  const parseSigma = useCallback(
    (raw: string) => {
      setSigmaText(raw);
      const result = parseSigmaRule(raw);
      setSigmaError(result.error);
      setSigmaRule(result.rule);
      setSigmaResult(null);
    },
    [],
  );

  const sourceLabel =
    sourceKind === "sample"
      ? `${SAMPLE_LABEL} · ${sourceName}`
      : sourceKind === "upload"
        ? `Uploaded file (session only) · ${sourceName}`
        : sourceKind === "paste"
          ? "Pasted text (session only)"
          : "No dataset loaded";

  const maxBucket = Math.max(1, ...analytics.eventTimeline.map((item) => item.count));
  const maxType = Math.max(1, ...analytics.byType.map((item) => item.count));
  const maxDetection = Math.max(1, ...analytics.detectionCounts.map((item) => item.count));

  return (
    <div className="min-h-screen bg-[#06090b] text-[#dfe7e3]" data-testid="siem-root">
      <div className="border-b border-white/[0.06] bg-[#090c0f]/80 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-5 py-7 lg:px-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl">
              <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.22em] text-[#00ff91]">
                <ShieldAlert size={14} />
                Security Operations Lab
              </div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                SIEM Log Analyzer &amp; Detection Rules Lab
              </h1>
              <p className="mt-3 font-mono text-xs leading-6 text-[#9ba8a1]">
                Parse user-provided logs locally, investigate normalized events, test defensive
                detections and supported Sigma rules, and manage alerts without a live feed.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="font-mono text-[9px] uppercase tracking-[.16em] text-[#77847e]">
                  Connected modules
                </span>
                {CONNECTED_MODULES.map((module) => (
                  <Link
                    key={module.href}
                    href={module.href}
                    className="rounded border border-white/[0.08] bg-white/[0.02] px-2 py-1 font-mono text-[9px] text-[#9ba8a1] transition-colors hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
                  >
                    {module.label}
                  </Link>
                ))}
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <Link
                href="/"
                className="inline-flex h-10 items-center gap-2 rounded-md border border-white/[0.10] px-3 font-mono text-[10px] uppercase text-[#9ba8a1] transition-colors hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
              >
                <ArrowLeft size={14} />
                Portfolio
              </Link>
              <Button onClick={() => setShowIngestion((value) => !value)} data-testid="toggle-ingestion">
                <FileUp size={14} />
                {showIngestion ? "Hide ingestion" : "Ingest logs"}
              </Button>
            </div>
          </div>

          <div className="mt-7 flex flex-wrap gap-2" role="tablist" aria-label="SIEM workspace sections">
            {TABS.map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                data-testid={`tab-${id}`}
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-md border px-3 py-2 font-mono text-[10px] uppercase tracking-[.08em] transition-colors",
                  activeTab === id
                    ? "border-[#00ff91]/30 bg-[#00ff91]/[0.08] text-[#00ff91]"
                    : "border-white/[0.08] text-[#77847e] hover:border-[#58d7f7]/30 hover:text-[#58d7f7]",
                )}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="border-b border-[#ffca8a]/20 bg-[#ffca8a]/[0.04]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-5 py-2.5 font-mono text-[10px] leading-5 text-[#9ba8a1] lg:px-8">
          <Database size={13} className="text-[#ffca8a]" />
          <span data-testid="dataset-source">{sourceLabel}</span>
          <span className="text-[#77847e]">· {STORAGE_DISCLOSURE}</span>
        </div>
      </div>

      {notice && (
        <div className="mx-auto max-w-7xl px-5 pt-5 lg:px-8">
          <div
            className={cn(
              "flex items-start justify-between gap-3 rounded-md border px-4 py-3 font-mono text-xs",
              notice.kind === "error"
                ? "border-[#ff7b72]/30 bg-[#ff7b72]/[0.05] text-[#ff7b72]"
                : notice.kind === "success"
                  ? "border-[#00ff91]/25 bg-[#00ff91]/[0.05] text-[#00ff91]"
                  : "border-[#58d7f7]/25 bg-[#58d7f7]/[0.05] text-[#58d7f7]",
            )}
            data-testid="ingest-status"
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
              <XCircle size={14} />
            </button>
          </div>
        </div>
      )}

      {showIngestion && (
        <div className="mx-auto max-w-7xl px-5 pt-6 lg:px-8">
          <Panel
            title="Log ingestion workspace"
            subtitle="Files are read in this browser only. Nothing is uploaded, executed, or sent to a third party."
            testId="ingestion-panel"
          >
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="min-w-0 space-y-4">
                <div>
                  <label
                    htmlFor="log-file-input"
                    className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]"
                  >
                    Upload log file (max {MAX_FILE_BYTES / 1024 / 1024} MB)
                  </label>
                  <input
                    id="log-file-input"
                    ref={fileInputRef}
                    type="file"
                    accept=".json,.jsonl,.ndjson,.csv,.log,.txt,.evtx,.xml,application/json,text/csv,text/plain"
                    data-testid="log-file-input"
                    onChange={(event) => {
                      void handleFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                    className="mt-2 block w-full cursor-pointer rounded-md border border-white/[0.08] bg-[#070b10]/80 px-3 py-2.5 font-mono text-[10px] text-[#9ba8a1] file:mr-3 file:rounded file:border-0 file:bg-[#58d7f7]/10 file:px-3 file:py-1.5 file:font-mono file:text-[10px] file:text-[#58d7f7]"
                  />
                  {fileName && <p className="mt-1 font-mono text-[9px] text-[#77847e]">Selected: {fileName}</p>}
                  {fileError && <p className="mt-1 font-mono text-[9px] text-[#ff7b72]" data-testid="file-error">{fileError}</p>}
                </div>

                <div>
                  <label htmlFor="format-select" className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">
                    Format hint
                  </label>
                  <select
                    id="format-select"
                    data-testid="format-select"
                    value={formatHint}
                    onChange={(event) => setFormatHint(event.target.value as LogFormat | "auto")}
                    className="mt-2 h-11 w-full rounded-md border border-white/[0.08] bg-[#070b10]/80 px-3 font-mono text-xs text-[#dfe7e3] outline-none focus:border-[#58d7f7]/40"
                  >
                    <option value="auto">Auto-detect</option>
                    {LOG_FORMATS.map((format) => (
                      <option key={format} value={format}>{format.toUpperCase()}</option>
                    ))}
                  </select>
                </div>

                <div className="rounded-md border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#9ba8a1]">
                    Paste example
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {Object.entries(PASTE_EXAMPLES).map(([format, example]) => (
                      <button
                        key={format}
                        type="button"
                        data-testid={`paste-example-${format}`}
                        onClick={() => {
                          setPasteText(example);
                          setFormatHint(format as LogFormat);
                        }}
                        className="rounded border border-white/[0.08] px-2 py-1 font-mono text-[9px] text-[#77847e] transition-colors hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
                      >
                        {format.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    data-testid="load-sample"
                    onClick={loadSample}
                    disabled={busy}
                  >
                    <Play size={14} />
                    Load simulated sample
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    data-testid="download-sample"
                    onClick={() =>
                      downloadText(SAMPLE_FILENAME, SAMPLE_LOG_TEXT, "application/x-ndjson")
                    }
                  >
                    <Download size={14} />
                    Download sample JSONL
                  </Button>
                </div>
              </div>

              <div className="min-w-0 space-y-3">
                <Textarea
                  id="log-paste-input"
                  label="Paste log content"
                  data-testid="log-paste-input"
                  value={pasteText}
                  onChange={(event) => setPasteText(event.target.value)}
                  placeholder="Paste JSON, JSONL, CSV, syslog, auth, Linux, Windows, or web access logs…"
                  className="min-h-[190px] font-mono text-[11px]"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    data-testid="ingest-paste"
                    onClick={() => ingestText(pasteText, formatHint, "paste", "pasted-input")}
                    disabled={busy}
                  >
                    {busy ? <Loader2 size={14} className="animate-spin" /> : <UploadCloud size={14} />}
                    {busy ? "Parsing…" : "Parse pasted logs"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    data-testid="clear-logs"
                    onClick={clearDataset}
                    disabled={busy}
                  >
                    <Trash2 size={14} />
                    Clear dataset
                  </Button>
                </div>

                {parseMeta && (
                  <div className="rounded-md border border-white/[0.07] bg-[#070b10]/60 p-3" data-testid="parse-summary">
                    <div className="flex flex-wrap gap-3 font-mono text-[9px] uppercase tracking-[.10em] text-[#77847e]">
                      <span>Format: <span className="text-[#58d7f7]">{parseMeta.detectedFormat}</span></span>
                      <span>Parsed: <span className="text-[#00ff91]">{parseMeta.events.length}</span></span>
                      <span>Skipped: <span className="text-[#ffca8a]">{parseMeta.skipped}</span></span>
                      {parseMeta.truncated && <span className="text-[#ff7b72]">Truncated at safe limits</span>}
                    </div>
                    {parseMeta.issues.length > 0 && (
                      <div className="mt-3 max-h-28 overflow-y-auto" data-testid="parse-issues">
                        {parseMeta.issues.slice(0, 10).map((issue, index) => (
                          <p key={`${issue.line}-${index}`} className="font-mono text-[9px] leading-5 text-[#ffca8a]">
                            Line {issue.line}: {issue.message}
                          </p>
                        ))}
                      </div>
                    )}
                    {parseMeta.events.length > 0 && (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full min-w-[560px] font-mono text-[9px]">
                          <thead className="text-left text-[#77847e]">
                            <tr>
                              <th className="py-1">Line</th>
                              <th>Time</th>
                              <th>Type</th>
                              <th>Source</th>
                              <th>Severity</th>
                            </tr>
                          </thead>
                          <tbody>
                            {parseMeta.events.slice(0, 4).map((event) => (
                              <tr key={event.id} className="border-t border-white/[0.04] text-[#9ba8a1]">
                                <td className="py-1">{event.lineNumber}</td>
                                <td>{shortTime(event.timestamp)}</td>
                                <td>{event.eventType || "—"}</td>
                                <td>{event.sourceIp || "—"}</td>
                                <td>{event.severity}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </Panel>
        </div>
      )}

      {storageError && (
        <div className="mx-auto max-w-7xl px-5 pt-5 lg:px-8">
          <p className="rounded-md border border-[#ff7b72]/30 bg-[#ff7b72]/[0.05] px-4 py-3 font-mono text-[10px] text-[#ff7b72]">
            {storageError}
          </p>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-5 py-6 lg:px-8">
        {activeTab === "dashboard" && (
          <div className="space-y-5" data-testid="view-dashboard">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard testId="stat-total-events" label="Parsed events" value={analytics.totalEvents} hint="From the loaded dataset only" tone="cyan" />
              <StatCard testId="stat-parsed-timestamps" label="Timestamps parsed" value={analytics.parsedTimestamps} hint="Events with usable time values" tone="green" />
              <StatCard testId="stat-findings" label="Detection findings" value={allFindings.length} hint="Derived from matched log fields" tone="amber" />
              <StatCard testId="stat-alerts" label="Managed alerts" value={alerts.length} hint="Status and notes are browser-local" tone="red" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#58d7f7]/20 bg-[#58d7f7]/[0.04] px-4 py-3">
              <p className="font-mono text-[10px] text-[#9ba8a1]">
                <span className="text-[#58d7f7]">Dataset scope:</span> {sourceLabel}. This is not live monitoring and no telemetry is collected in the background.
              </p>
              {sourceKind === "none" && (
                <Button size="sm" data-testid="empty-load-sample" onClick={loadSample}>
                  <Play size={14} />
                  One-click demo
                </Button>
              )}
            </div>

            {events.length === 0 ? (
              <EmptyState
                title="No events loaded"
                detail="Upload a log file, paste log content, or load the clearly labeled simulated dataset to populate every metric on this page."
                testId="dashboard-empty"
              />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <Panel title="Events by severity" testId="analytics-severity">
                    <div className="space-y-2.5">
                      {analytics.bySeverity.map((item) => (
                        <BarRow
                          key={item.label}
                          label={item.label}
                          value={item.count}
                          max={events.length}
                          testId={`severity-bar-${item.label.toLowerCase()}`}
                        />
                      ))}
                    </div>
                  </Panel>
                  <Panel title="Events by type" testId="analytics-types">
                    <div className="space-y-2.5">
                      {analytics.byType.map((item) => (
                        <BarRow key={item.label} label={item.label} value={item.count} max={maxType} />
                      ))}
                    </div>
                  </Panel>
                  <Panel title="Top source IPs" testId="analytics-sources">
                    <div className="space-y-2.5">
                      {analytics.topSourceIps.map((item) => (
                        <BarRow key={item.label} label={item.label} value={item.count} max={events.length} />
                      ))}
                    </div>
                  </Panel>
                  <Panel title="Failed authentication trend" testId="analytics-failed-auth">
                    {analytics.failedAuthTrend.length ? (
                      <div className="space-y-2.5">
                        {analytics.failedAuthTrend.map((item) => (
                          <BarRow key={item.bucket} label={formatBucket(item.bucket)} value={item.count} max={Math.max(1, ...analytics.failedAuthTrend.map((entry) => entry.count))} />
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#77847e]">No failed authentication events in this dataset.</p>
                    )}
                  </Panel>
                  <Panel title="Detection counts" testId="analytics-detections">
                    {analytics.detectionCounts.length ? (
                      <div className="space-y-2.5">
                        {analytics.detectionCounts.map((item) => (
                          <BarRow key={item.label} label={item.label} value={item.count} max={maxDetection} />
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#77847e]">No detections matched this dataset.</p>
                    )}
                  </Panel>
                  <Panel title="Alert distribution" testId="analytics-alerts">
                    <div className="grid gap-5 sm:grid-cols-2">
                      <div className="space-y-2.5">
                        <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">By severity</p>
                        {analytics.alertsBySeverity.map((item) => (
                          <BarRow key={item.label} label={item.label} value={item.count} max={Math.max(1, alerts.length)} />
                        ))}
                      </div>
                      <div className="space-y-2.5">
                        <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">By status</p>
                        {analytics.alertsByStatus.map((item) => (
                          <BarRow key={item.label} label={item.label} value={item.count} max={Math.max(1, alerts.length)} />
                        ))}
                      </div>
                    </div>
                  </Panel>
                </div>

                <Panel title="Event timeline" subtitle="Hourly buckets from parsed event timestamps (UTC)." testId="analytics-timeline">
                  {analytics.eventTimeline.length ? (
                    <div className="space-y-2.5">
                      {analytics.eventTimeline.map((item) => (
                        <BarRow key={item.bucket} label={formatBucket(item.bucket)} value={item.count} max={maxBucket} />
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#77847e]">No parsed timestamps available for a timeline.</p>
                  )}
                </Panel>
              </>
            )}
          </div>
        )}

        {activeTab === "logs" && (
          <div className="space-y-5" data-testid="view-logs">
            <Panel title="Log explorer" subtitle="Search, filter, sort, inspect, and export the filtered dataset." testId="log-explorer">
              <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
                <div className="relative md:col-span-2">
                  <Search size={13} className="absolute left-3 top-3.5 text-[#77847e]" />
                  <Input
                    id="search-logs"
                    data-testid="search-logs"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search all fields and raw text"
                    className="pl-9"
                  />
                </div>
                <select id="filter-severity" data-testid="filter-severity" value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value)} className="h-11 rounded-md border border-white/[0.08] bg-[#070b10]/80 px-3 font-mono text-xs text-[#dfe7e3]">
                  <option value="All">All severities</option>
                  {SIEM_SEVERITIES.map((severity) => <option key={severity} value={severity}>{severity}</option>)}
                </select>
                <select id="filter-type" data-testid="filter-type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className="h-11 rounded-md border border-white/[0.08] bg-[#070b10]/80 px-3 font-mono text-xs text-[#dfe7e3]">
                  <option value="All">All event types</option>
                  {typeOptions.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
                <select id="filter-source" data-testid="filter-source" value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)} className="h-11 rounded-md border border-white/[0.08] bg-[#070b10]/80 px-3 font-mono text-xs text-[#dfe7e3]">
                  <option value="All">All sources</option>
                  {sourceOptions.map((source) => <option key={source} value={source}>{source}</option>)}
                </select>
                <div className="flex gap-2">
                  <Input id="filter-date-from" data-testid="filter-date-from" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="px-2 text-[10px]" />
                  <Input id="filter-date-to" data-testid="filter-date-to" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="px-2 text-[10px]" />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[9px] uppercase tracking-[.10em] text-[#77847e]">
                  <Filter size={13} />
                  <span data-testid="filtered-count">{filteredEvents.length} of {events.length} events</span>
                  <select id="sort-by" data-testid="sort-by" value={sortKey} onChange={(event) => setSortKey(event.target.value as SortKey)} className="h-8 rounded border border-white/[0.08] bg-[#070b10]/80 px-2 text-[10px] text-[#dfe7e3]">
                    <option value="timestamp">Sort: timestamp</option>
                    <option value="severity">Sort: severity</option>
                    <option value="eventType">Sort: event type</option>
                    <option value="sourceIp">Sort: source IP</option>
                    <option value="username">Sort: username</option>
                    <option value="hostname">Sort: hostname</option>
                  </select>
                  <button type="button" data-testid="sort-order" onClick={() => setSortOrder((value) => value === "asc" ? "desc" : "asc")} className="inline-flex h-8 items-center gap-1 rounded border border-white/[0.08] px-2 text-[10px] text-[#9ba8a1] hover:text-[#58d7f7]">
                    <ArrowUpDown size={12} /> {sortOrder}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" data-testid="export-logs-csv" onClick={() => downloadText(`siem-logs-${Date.now()}.csv`, eventsToCsv(filteredEvents), "text/csv")} disabled={!filteredEvents.length}>
                    <Download size={14} /> CSV
                  </Button>
                  <Button size="sm" variant="outline" data-testid="export-logs-json" onClick={() => downloadText(`siem-logs-${Date.now()}.json`, eventsToJson(filteredEvents), "application/json")} disabled={!filteredEvents.length}>
                    <FileJson size={14} /> JSON
                  </Button>
                </div>
              </div>

              {pageEvents.length ? (
                <div className="mt-4 overflow-x-auto rounded-lg border border-white/[0.07]">
                  <table className="w-full min-w-[900px] text-left font-mono text-[10px]">
                    <thead className="bg-white/[0.02] text-[9px] uppercase tracking-[.10em] text-[#77847e]">
                      <tr>
                        <th className="px-3 py-2.5">Time</th>
                        <th>Source IP</th>
                        <th>Destination</th>
                        <th>User</th>
                        <th>Event</th>
                        <th>Host</th>
                        <th>Process</th>
                        <th>Severity</th>
                        <th>Detail</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageEvents.map((event) => (
                        <tr key={event.id} className="border-t border-white/[0.05] text-[#9ba8a1] hover:bg-white/[0.02]" data-testid="log-row">
                          <td className="whitespace-nowrap px-3 py-2.5">{shortTime(event.timestamp)}</td>
                          <td className="whitespace-nowrap">{event.sourceIp || "—"}</td>
                          <td className="whitespace-nowrap">{event.destinationIp || "—"}</td>
                          <td className="whitespace-nowrap">{event.username || "—"}</td>
                          <td className="max-w-[180px] truncate" title={event.eventType}>{event.eventType || "—"}</td>
                          <td className="whitespace-nowrap">{event.hostname || "—"}</td>
                          <td className="max-w-[140px] truncate" title={event.process}>{event.process || "—"}</td>
                          <td><Badge size="sm" variant={severityVariant(event.severity)}>{event.severity}</Badge></td>
                          <td>
                            <button type="button" data-testid={`event-detail-${event.id}`} onClick={() => setSelectedEvent(event)} className="text-[#58d7f7] hover:underline">
                              View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-4">
                  <EmptyState title="No matching events" detail="Adjust the filters or load a dataset. Exports include only currently filtered rows." testId="logs-empty" />
                </div>
              )}

              <div className="mt-4 flex items-center justify-between font-mono text-[10px] text-[#77847e]">
                <span>Page {page} of {pageCount}</span>
                <div className="flex gap-2">
                  <button type="button" data-testid="prev-page" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} className="inline-flex items-center gap-1 rounded border border-white/[0.08] px-2 py-1 disabled:opacity-40">
                    <ChevronLeft size={12} /> Prev
                  </button>
                  <button type="button" data-testid="next-page" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} className="inline-flex items-center gap-1 rounded border border-white/[0.08] px-2 py-1 disabled:opacity-40">
                    Next <ChevronRight size={12} />
                  </button>
                </div>
              </div>
            </Panel>
          </div>
        )}

        {activeTab === "detections" && (
          <div className="space-y-5" data-testid="view-detections">
            <Panel title="Detection rules library" subtitle="Every finding below was produced by matching fields in the loaded events. No alert is seeded or generated from sample statistics." testId="detection-library">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {BUILTIN_DETECTION_RULES.map((rule) => {
                  const finding = findings.find((item) => item.ruleId === rule.id);
                  const matchCount = finding?.matches.reduce((total, match) => total + match.eventIds.length, 0) || 0;
                  return (
                    <div key={rule.id} className="min-w-0 rounded-lg border border-white/[0.07] bg-[#070b10]/60 p-4" data-testid="detection-rule">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-[9px] text-[#77847e]">{rule.id}</p>
                          <p className="mt-1 text-xs font-semibold text-[#dfe7e3]">{rule.name}</p>
                        </div>
                        <div className="flex gap-1.5">
                          <Badge size="sm" variant={severityVariant(rule.severity)}>{rule.severity}</Badge>
                          <Badge size="sm" variant={matchCount ? "success" : "default"}>{matchCount ? `${matchCount} hits` : "No hits"}</Badge>
                        </div>
                      </div>
                      <p className="mt-3 text-[11px] leading-5 text-[#9ba8a1]">{rule.why}</p>
                      <div className="mt-3"><MitreLinks ids={rule.mitreIds} /></div>
                      <details className="mt-3">
                        <summary className="cursor-pointer font-mono text-[9px] uppercase tracking-[.12em] text-[#58d7f7]">Investigation steps</summary>
                        <ol className="mt-2 list-decimal space-y-1 pl-4 text-[10px] leading-5 text-[#9ba8a1]">
                          {rule.investigation.map((step) => <li key={step}>{step}</li>)}
                        </ol>
                      </details>
                    </div>
                  );
                })}
              </div>
            </Panel>

            <Panel title="Detection findings" subtitle="Matched fields and record links for each triggered rule." testId="detection-findings">
              {findings.length ? (
                <div className="space-y-3">
                  {findings.map((finding) => (
                    <FindingCard key={finding.findingId} finding={finding} events={events} onSelect={setSelectedEvent} />
                  ))}
                </div>
              ) : (
                <EmptyState title="No findings yet" detail="Load logs to run the detection engine. Rules only fire when matching fields are present in the dataset." testId="findings-empty" />
              )}
            </Panel>
          </div>
        )}

        {activeTab === "sigma" && (
          <div className="space-y-5" data-testid="view-sigma">
            <Panel title="Sigma rule lab" subtitle="A practical subset of the official Sigma rule specification, running locally against normalized events." testId="sigma-panel">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.4fr_1fr]">
                <div className="min-w-0 space-y-3">
                  <Textarea
                    id="sigma-input"
                    label="Sigma YAML rule"
                    data-testid="sigma-input"
                    value={sigmaText}
                    onChange={(event) => setSigmaText(event.target.value)}
                    placeholder="title: Example Rule&#10;detection:&#10;  selection:&#10;    event_type: failed_login&#10;  condition: selection"
                    className="min-h-[300px] text-[11px]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" data-testid="sigma-analyze" onClick={() => parseSigma(sigmaText)} disabled={!sigmaText.trim()}>
                      <Play size={14} /> Parse &amp; match
                    </Button>
                    {SAMPLE_SIGMA_YAML.map((yaml, index) => (
                      <Button
                        key={`sigma-sample-${index}`}
                        size="sm"
                        variant="ghost"
                        data-testid={`sigma-sample-${index}`}
                        onClick={() => parseSigma(yaml)}
                      >
                        Example {index + 1}
                      </Button>
                    ))}
                  </div>
                  {sigmaError && <p className="font-mono text-[10px] text-[#ff7b72]" data-testid="sigma-error">{sigmaError}</p>}
                </div>
                <div className="min-w-0 space-y-3">
                  <div className="rounded-md border border-white/[0.07] bg-white/[0.02] p-3">
                    <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#9ba8a1]">Compatibility notes</p>
                    <ul className="mt-2 space-y-1.5 text-[10px] leading-5 text-[#77847e]">
                      {SIGMA_SUPPORT_NOTES.map((note) => <li key={note}>· {note}</li>)}
                    </ul>
                    <div className="mt-3 flex flex-wrap gap-3 font-mono text-[9px]">
                      <a href={SIGMA_SPEC_URL} target="_blank" rel="noreferrer" className="text-[#58d7f7] hover:underline">Sigma specification ↗</a>
                      <a href={SIGMA_REPO_URL} target="_blank" rel="noreferrer" className="text-[#58d7f7] hover:underline">SigmaHQ repository ↗</a>
                    </div>
                  </div>
                  {sigmaRule && (
                    <div className="space-y-2 rounded-md border border-[#00ff91]/20 bg-[#00ff91]/[0.03] p-3" data-testid="sigma-metadata">
                      <p className="text-xs font-semibold text-[#dfe7e3]">{sigmaRule.title}</p>
                      <div className="grid grid-cols-2 gap-1 font-mono text-[9px] text-[#9ba8a1]">
                        <span>ID: {sigmaRule.id || "—"}</span>
                        <span>Status: {sigmaRule.status}</span>
                        <span>Level: {sigmaRule.sigmaLevel}</span>
                        <span>Logsource: {sigmaLogSourceLabel(sigmaRule.logsource)}</span>
                      </div>
                      <p className="text-[10px] leading-5 text-[#77847e]">{sigmaRule.description || "No description provided."}</p>
                      {!!sigmaRule.unsupported.length && (
                        <div data-testid="sigma-unsupported">
                          <p className="font-mono text-[9px] uppercase text-[#ffca8a]">Unsupported features</p>
                          {sigmaRule.unsupported.map((item) => <p key={item} className="text-[10px] leading-5 text-[#ffca8a]">· {item}</p>)}
                        </div>
                      )}
                      {!!sigmaRule.warnings.length && (
                        <div data-testid="sigma-warnings">
                          <p className="font-mono text-[9px] uppercase text-[#ffca8a]">Warnings</p>
                          {sigmaRule.warnings.map((item) => <p key={item} className="text-[10px] leading-5 text-[#ffca8a]">· {item}</p>)}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </Panel>

            {sigmaRule && sigmaResult && (
              <Panel title="Sigma match results" subtitle={`Evaluated ${sigmaResult.evaluated} normalized events.`} testId="sigma-results">
                {sigmaResult.eventIds.length ? (
                  <>
                    <div className="mb-3 flex flex-wrap gap-2">
                      <Badge variant="success" data-testid="sigma-match-count">{sigmaResult.eventIds.length} matches</Badge>
                      {sigmaResult.matchedFields.map((field) => <Badge key={field} size="sm" variant="secondary">{field}</Badge>)}
                    </div>
                    <EventChips events={events} onSelect={setSelectedEvent} limit={30} />
                    <div className="mt-3 space-y-1.5">
                      {sigmaResult.eventIds.slice(0, 20).map((id) => {
                        const event = events.find((item) => item.id === id);
                        if (!event) return null;
                        return (
                          <div key={id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/[0.05] px-3 py-2 font-mono text-[10px] text-[#9ba8a1]">
                            <span>Line {event.lineNumber} · {shortTime(event.timestamp)} · {event.eventType}</span>
                            <button type="button" onClick={() => setSelectedEvent(event)} className="text-[#58d7f7] hover:underline">Inspect</button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <EmptyState title="No matches" detail="The rule parsed successfully, but no loaded event satisfied its selection and condition." testId="sigma-no-matches" />
                )}
              </Panel>
            )}
          </div>
        )}

        {activeTab === "alerts" && (
          <div className="space-y-5" data-testid="view-alerts">
            <Panel title="Alert management" subtitle="Review, triage, annotate, and hand off findings. Only status and notes are stored locally." testId="alert-workspace">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2 font-mono text-[9px] uppercase tracking-[.10em] text-[#77847e]">
                  {ALERT_STATUSES.map((status) => (
                    <span key={status} className="rounded border border-white/[0.07] px-2 py-1">
                      {status}: <span className="text-[#dfe7e3]">{alerts.filter((alert) => alert.status === status).length}</span>
                    </span>
                  ))}
                </div>
                <Button size="sm" variant="outline" data-testid="export-alerts-csv" onClick={() => downloadText(`siem-alerts-${Date.now()}.csv`, alertsToCsv(alerts), "text/csv")} disabled={!alerts.length}>
                  <Download size={14} /> Export alerts
                </Button>
              </div>

              <div className="mt-4 space-y-3">
                {alerts.length ? alerts.map((alert) => (
                  <div key={alert.id} className="min-w-0 rounded-lg border border-white/[0.07] bg-[#070b10]/60 p-4" data-testid="alert-card">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-[9px] text-[#77847e]">{alert.id} · {alert.ruleId} · {alert.source}</p>
                        <button type="button" onClick={() => setSelectedAlert(alert)} className="mt-1 text-left text-sm font-semibold text-[#dfe7e3] hover:text-[#58d7f7]" data-testid={`alert-detail-${alert.id}`}>
                          {alert.title}
                        </button>
                        <p className="mt-1 font-mono text-[9px] text-[#77847e]">Triggered: {shortTime(alert.triggeredAt)}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={severityVariant(alert.severity)}>{alert.severity}</Badge>
                        <select
                          id={`alert-status-${alert.id}`}
                          data-testid={`alert-status-${alert.id}`}
                          aria-label={`Status for ${alert.title}`}
                          value={alert.status}
                          onChange={(event) => updateAlertOverride(alert.findingId, { status: event.target.value as AlertRecord["status"] })}
                          className="h-8 rounded border border-white/[0.08] bg-[#070b10]/80 px-2 font-mono text-[10px] text-[#dfe7e3]"
                        >
                          {ALERT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                        </select>
                        <Badge size="sm" variant={statusVariant(alert.status)}>{alert.status}</Badge>
                      </div>
                    </div>

                    <p className="mt-3 text-[11px] leading-5 text-[#9ba8a1]">{alert.explanation}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <span className="font-mono text-[9px] uppercase text-[#77847e]">Matched fields</span>
                      {alert.matchedFields.slice(0, 6).map((field) => <span key={field} className="rounded bg-[#58d7f7]/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-[#58d7f7]">{field}</span>)}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <span className="font-mono text-[9px] uppercase text-[#77847e]">MITRE</span>
                      <MitreLinks ids={alert.mitreIds} />
                    </div>

                    <div className="mt-4">
                      <label htmlFor={`alert-notes-${alert.id}`} className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">
                        Analyst notes (saved in this browser)
                      </label>
                      <textarea
                        id={`alert-notes-${alert.id}`}
                        data-testid={`alert-notes-${alert.id}`}
                        value={alert.notes}
                        onChange={(event) => updateAlertOverride(alert.findingId, { notes: event.target.value })}
                        placeholder="Record triage steps, attribution, and disposition…"
                        className="mt-2 min-h-[72px] w-full rounded-md border border-white/[0.08] bg-[#070b10]/80 px-3 py-2 font-mono text-[10px] text-[#dfe7e3] outline-none focus:border-[#58d7f7]/40"
                      />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <EventChips events={events.filter((event) => alert.eventIds.includes(event.id))} onSelect={setSelectedEvent} />
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="ghost" onClick={() => updateAlertOverride(alert.findingId, { status: "Investigating" })}>
                          <Activity size={13} /> Investigating
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => updateAlertOverride(alert.findingId, { status: "False Positive" })}>
                          <Ban size={13} /> False positive
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => updateAlertOverride(alert.findingId, { status: "Resolved" })}>
                          <CheckCircle2 size={13} /> Resolve
                        </Button>
                        <Link
                          href={`/incident-response?source=siem&alert=${encodeURIComponent(alert.id)}&rule=${encodeURIComponent(alert.ruleName)}`}
                          className="inline-flex h-8 items-center gap-2 rounded-md border border-[#58d7f7]/30 px-3 font-mono text-[9px] uppercase text-[#58d7f7] transition-colors hover:border-[#58d7f7]"
                          data-testid={`alert-ir-${alert.id}`}
                        >
                          <GitBranch size={13} /> Incident response
                        </Link>
                      </div>
                    </div>
                  </div>
                )) : (
                  <EmptyState title="No alerts" detail="Alerts are created from findings when loaded log records match a detection or Sigma rule." testId="alerts-empty" />
                )}
              </div>
            </Panel>
          </div>
        )}
      </main>

      <footer className="border-t border-white/[0.06] py-7">
        <div className="mx-auto max-w-7xl px-5 font-mono text-[9px] leading-5 text-[#77847e] lg:px-8">
          <p>Defensive log analysis lab · guidance only · no automatic blocking or remote telemetry.</p>
          <p className="mt-1">
            {SIEM_MITRE_CAVEAT} Reference source: <a href={SIEM_MITRE_SOURCE_URL} target="_blank" rel="noreferrer" className="text-[#58d7f7] hover:underline">MITRE ATT&amp;CK Enterprise v20.1 ↗</a>
          </p>
        </div>
      </footer>

      <Modal isOpen={Boolean(selectedEvent)} onClose={() => setSelectedEvent(null)} title="Event detail — raw and normalized">
        {selectedEvent && (
          <div className="space-y-4" data-testid="event-modal">
            <div className="flex flex-wrap gap-2">
              <Badge variant={severityVariant(selectedEvent.severity)}>{selectedEvent.severity}</Badge>
              <Badge variant="secondary">{selectedEvent.format}</Badge>
              <span className="font-mono text-[10px] text-[#77847e]">Line {selectedEvent.lineNumber} · {shortTime(selectedEvent.timestamp)}</span>
            </div>
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">Raw event</p>
              <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap break-all rounded border border-white/[0.07] bg-[#05080b] p-3 font-mono text-[10px] leading-5 text-[#9ba8a1]">{selectedEvent.raw}</pre>
            </div>
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">Normalized fields</p>
              <div className="mt-2 max-h-60 space-y-1 overflow-y-auto rounded border border-white/[0.07] bg-[#05080b] p-3">
                {Object.entries(selectedEvent.fields).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => (
                  <div key={key} className="grid grid-cols-[minmax(110px,35%)_1fr] gap-2 font-mono text-[10px]">
                    <span className="truncate text-[#77847e]" title={key}>{key}</span>
                    <span className="break-all text-[#dfe7e3]">{value || "—"}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedEvent.sourceIp && (
                <a href={`/ip-reputation?ip=${encodeURIComponent(selectedEvent.sourceIp)}`} className="rounded border border-[#58d7f7]/30 px-2 py-1 font-mono text-[9px] text-[#58d7f7] hover:border-[#58d7f7]">
                  Investigate source IP ↗
                </a>
              )}
              {(getField(selectedEvent, "domain") || getField(selectedEvent, "destination_domain")) && (
                <a href={`/domain-intelligence?domain=${encodeURIComponent(getField(selectedEvent, "domain") || getField(selectedEvent, "destination_domain"))}`} className="rounded border border-[#58d7f7]/30 px-2 py-1 font-mono text-[9px] text-[#58d7f7] hover:border-[#58d7f7]">
                  Investigate domain ↗
                </a>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={Boolean(selectedAlert)} onClose={() => setSelectedAlert(null)} title="Alert investigation">
        {selectedAlert && (
          <div className="space-y-4" data-testid="alert-modal">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={severityVariant(selectedAlert.severity)}>{selectedAlert.severity}</Badge>
              <Badge size="sm" variant={statusVariant(selectedAlert.status)}>{selectedAlert.status}</Badge>
              <span className="font-mono text-[10px] text-[#77847e]">{selectedAlert.id}</span>
            </div>
            <p className="text-sm font-semibold text-[#dfe7e3]">{selectedAlert.title}</p>
            <p className="text-[11px] leading-5 text-[#9ba8a1]">{selectedAlert.why}</p>
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">Recommended investigation</p>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] leading-5 text-[#9ba8a1]">
                {selectedAlert.investigation.map((step) => <li key={step}>{step}</li>)}
              </ol>
            </div>
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">MITRE ATT&amp;CK references</p>
              <div className="mt-2"><MitreLinks ids={selectedAlert.mitreIds} /></div>
            </div>
            <EventChips events={events.filter((event) => selectedAlert.eventIds.includes(event.id))} onSelect={(event) => { setSelectedAlert(null); setSelectedEvent(event); }} />
          </div>
        )}
      </Modal>
    </div>
  );
}

function FindingCard({
  finding,
  events,
  onSelect,
}: {
  finding: DetectionFinding;
  events: NormalizedEvent[];
  onSelect: (event: NormalizedEvent) => void;
}) {
  const matchedEvents = events.filter((event) => finding.matches.some((match) => match.eventIds.includes(event.id)));
  return (
    <div className="min-w-0 rounded-lg border border-white/[0.07] bg-[#070b10]/60 p-4" data-testid="detection-finding">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-mono text-[9px] text-[#77847e]">{finding.ruleId} · {finding.source}</p>
          <p className="mt-1 text-xs font-semibold text-[#dfe7e3]">{finding.ruleName}</p>
          <p className="mt-1 font-mono text-[9px] text-[#77847e]">Triggered: {shortTime(finding.triggeredAt)}</p>
        </div>
        <Badge variant={severityVariant(finding.severity)}>{finding.severity}</Badge>
      </div>
      <p className="mt-3 text-[11px] leading-5 text-[#9ba8a1]">{finding.why}</p>
      <div className="mt-3 space-y-2">
        {finding.matches.map((match, index) => (
          <div key={`${finding.findingId}-${index}`} className="rounded border border-white/[0.05] bg-white/[0.01] p-3">
            <p className="text-[10px] leading-5 text-[#9ba8a1]">{match.explanation}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {match.matchedValues.slice(0, 8).map((value) => (
                <span key={value} className="max-w-full truncate rounded bg-[#58d7f7]/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-[#58d7f7]" title={value}>
                  {value}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="font-mono text-[9px] uppercase text-[#77847e]">MITRE</span>
        <MitreLinks ids={finding.mitreIds} />
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer font-mono text-[9px] uppercase tracking-[.12em] text-[#58d7f7]">Investigation steps</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-4 text-[10px] leading-5 text-[#9ba8a1]">
          {finding.investigation.map((step) => <li key={step}>{step}</li>)}
        </ol>
      </details>
      <div className="mt-3">
        <p className="mb-2 font-mono text-[9px] uppercase text-[#77847e]">Related log records</p>
        <EventChips events={matchedEvents} onSelect={onSelect} />
      </div>
    </div>
  );
}

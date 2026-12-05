"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Gauge,
  HardDrive,
  Info,
  LayoutDashboard,
  Link2,
  ListChecks,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  Wrench,
  X,
} from "lucide-react";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  createSupabaseBrowser,
  getSupabaseConfigError,
} from "@/lib/supabase/browser";
import { analyzeConfiguration } from "@/lib/cloud/analyzer";
import {
  CLOUD_SOURCES,
  MAPPING_CAVEAT,
  PROVIDER_SOURCES,
} from "@/lib/cloud/frameworks";
import { buildCloudIntegrationLinks } from "@/lib/cloud/integrations";
import {
  cloudReportText,
  downloadText,
  findingsCsv,
  safeFilename,
} from "@/lib/cloud/export";
import {
  EXAMPLE_CONFIG_LABEL,
  EXAMPLE_CONFIG_NOTE,
  EXAMPLE_CONFIG_TEXT,
} from "@/lib/cloud/sample";
import {
  remediationInputSchema,
  validationMessages,
  type RemediationInput,
} from "@/lib/cloud/schema";
import {
  computeCloudStats,
  filterAndSortFindings,
  formatDisplayDate,
  paginateFindings,
} from "@/lib/cloud/stats";
import {
  clearLocalState,
  clearRemoteState,
  createCloudId,
  deleteRemoteFinding,
  getAuthenticatedUser,
  HIDDEN_CLOUD_STORAGE_MESSAGE,
  loadRemoteState,
  mergeRemoteState,
  normalizeCloudState,
  readLocalState,
  storageLabel,
  upsertRemoteFinding,
  upsertRemoteFindings,
  upsertRemoteRun,
  writeLocalState,
} from "@/lib/cloud/storage";
import {
  CLOUD_PROVIDERS,
  CLOUD_SEVERITIES,
  COMPLIANCE_FRAMEWORK_LABELS,
  FINDING_CATEGORIES,
  FINDING_STATUSES,
  type AnalysisRun,
  type AnalyzedFinding,
  type CloudSeverity,
  type CloudState,
  type FindingFilters,
  type FindingStatus,
  type SortKey,
  type StorageMode,
} from "@/lib/cloud/types";
import { MAX_INPUT_BYTES } from "@/lib/cloud/utils";

type ViewId =
  | "overview"
  | "analyzer"
  | "findings"
  | "remediation"
  | "compliance"
  | "integrations"
  | "sources";

type Banner = { kind: "success" | "error" | "info"; message: string };
type RemoteTask = () => Promise<void>;

const VIEWS: Array<{ id: ViewId; label: string; icon: ReactNode; hint: string }> = [
  { id: "overview", label: "Dashboard", icon: <LayoutDashboard size={14} />, hint: "Statistics from your stored findings" },
  { id: "analyzer", label: "Analyzer", icon: <FileJson size={14} />, hint: "Analyze offline configuration JSON" },
  { id: "findings", label: "Findings", icon: <ListChecks size={14} />, hint: "Search, filter, sort, and paginate findings" },
  { id: "remediation", label: "Remediation", icon: <Wrench size={14} />, hint: "Status, ownership, and reviewer notes" },
  { id: "compliance", label: "Mappings", icon: <ShieldCheck size={14} />, hint: "Indicative framework references only" },
  { id: "integrations", label: "Integrations", icon: <Link2 size={14} />, hint: "Safe navigation to related portfolio modules" },
  { id: "sources", label: "Sources", icon: <BookOpen size={14} />, hint: "Official provider and framework documentation" },
];

const SEVERITY_COLORS: Record<CloudSeverity, string> = {
  Critical: "#ff7b72",
  High: "#ff9a92",
  Medium: "#ffca8a",
  Low: "#58d7f7",
  Info: "#9ba8a1",
};

const STATUS_COLORS: Record<FindingStatus, string> = {
  Open: "#ff7b72",
  "In Progress": "#ffca8a",
  Resolved: "#00ff91",
  "Accepted Risk": "#bb86fc",
};

const DEFAULT_FILTERS: FindingFilters = {
  query: "",
  provider: "All",
  category: "All",
  severity: "All",
  status: "All",
  sortKey: "severity",
  sortOrder: "asc",
  page: 1,
  pageSize: 10,
};

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: "severity", label: "Severity" },
  { value: "resource", label: "Resource" },
  { value: "provider", label: "Provider" },
  { value: "category", label: "Category" },
  { value: "detectedAt", label: "Detected" },
];

function Tag({
  label,
  color,
  dot = false,
}: {
  label: string;
  color: string;
  dot?: boolean;
}) {
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[.06em]"
      style={{ color, borderColor: `${color}55`, backgroundColor: `${color}14` }}
    >
      {dot && <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} />}
      {label}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: CloudSeverity }) {
  return <Tag label={severity} color={SEVERITY_COLORS[severity]} dot />;
}

function StatusBadge({ status }: { status: FindingStatus }) {
  return <Tag label={status} color={STATUS_COLORS[status]} dot />;
}

function MetricCard({
  label,
  value,
  hint,
  color,
  testId,
}: {
  label: string;
  value: string | number;
  hint?: string;
  color?: string;
  testId?: string;
}) {
  return (
    <div className="border border-white/[0.06] bg-black/10 p-4" data-testid={testId}>
      <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">{label}</p>
      <p className="mt-2 text-2xl font-semibold" style={{ color: color ?? "#dfe7e3" }}>
        {value}
      </p>
      {hint && <p className="mt-1 font-mono text-[9px] text-[#77847e]">{hint}</p>}
    </div>
  );
}

function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="border border-dashed border-white/[0.10] bg-black/10 px-6 py-12 text-center">
      <ShieldAlert className="mx-auto mb-3 text-[#77847e]" size={22} />
      <h3 className="text-sm font-semibold text-[#dfe7e3]">{title}</h3>
      <p className="mx-auto mt-2 max-w-xl text-xs leading-6 text-[#77847e]">{message}</p>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

function SectionTitle({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="font-mono text-[9px] uppercase tracking-[.18em] text-[#58d7f7]">{eyebrow}</p>
        <h2 className="mt-2 text-xl font-semibold text-white sm:text-2xl">{title}</h2>
        {description && <p className="mt-2 max-w-3xl text-xs leading-6 text-[#77847e]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

function ActionButton({
  children,
  onClick,
  variant = "secondary",
  icon,
  testId,
  disabled,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger";
  icon?: ReactNode;
  testId?: string;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  const styles = {
    primary: "border-[#58d7f7]/40 bg-[#58d7f7] text-[#041013] hover:bg-[#8ae6fb]",
    secondary: "border-white/[0.10] text-[#bdc8c2] hover:border-[#58d7f7]/40 hover:text-[#58d7f7]",
    danger: "border-[#ff7b72]/30 text-[#ff9a92] hover:border-[#ff7b72]/60",
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className={cn(
        "inline-flex h-9 items-center gap-2 border px-3 font-mono text-[10px] uppercase transition disabled:cursor-not-allowed disabled:opacity-40",
        styles[variant],
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  testId,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  testId?: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        data-testid={testId}
        className="h-10 w-full border border-white/[0.08] bg-[#070b10]/80 px-3 font-mono text-xs text-[#dfe7e3] outline-none focus:border-[#58d7f7]/40"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
  testId,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  testId?: string;
}) {
  return (
    <div className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto bg-black/70 p-4 py-10 backdrop-blur-sm" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
        className={cn(
          "relative w-full border border-white/[0.09] bg-[#0b1014] shadow-2xl",
          wide ? "max-w-5xl" : "max-w-2xl",
        )}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-white/[0.06] bg-[#0b1014] px-5 py-4 sm:px-7">
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[.18em] text-[#58d7f7]">// cloud security</p>
            <h2 className="mt-1 text-lg font-semibold text-white sm:text-xl">{title}</h2>
            {subtitle && <p className="mt-1 text-xs text-[#77847e]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="grid size-9 shrink-0 place-items-center border border-white/[0.08] text-[#77847e] transition hover:border-white/20 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
        <div className="max-h-[calc(100vh-9rem)] overflow-y-auto px-5 py-6 sm:px-7">{children}</div>
      </div>
    </div>
  );
}

function BarList({
  items,
  color,
  testId,
}: {
  items: Array<{ label: string; value: number }>;
  color: string;
  testId: string;
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <div className="space-y-3" data-testid={testId}>
      {items.map((item) => (
        <div key={item.label}>
          <div className="mb-1 flex items-center justify-between gap-3 font-mono text-[9px] uppercase text-[#9ba8a1]">
            <span className="truncate">{item.label}</span>
            <span style={{ color }}>{item.value}</span>
          </div>
          <div className="h-1.5 w-full bg-white/[0.05]">
            <div
              className="h-full transition-all"
              style={{ width: `${Math.round((item.value / max) * 100)}%`, backgroundColor: color }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function newRemediationInput(finding: AnalyzedFinding): RemediationInput {
  return {
    findingId: finding.id,
    status: finding.status,
    owner: finding.owner,
    notes: finding.notes,
  };
}

export function CloudSecurityCenter() {
  const [view, setView] = useState<ViewId>("overview");
  const [state, setState] = useState<CloudState>({ findings: [], runs: [] });
  const [loading, setLoading] = useState(true);
  const [storageMode, setStorageMode] = useState<StorageMode>("checking");
  const [storageDetail, setStorageDetail] = useState(HIDDEN_CLOUD_STORAGE_MESSAGE);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [input, setInput] = useState("");
  const [inputLabel, setInputLabel] = useState("Pasted JSON");
  const [sourceType, setSourceType] = useState<AnalysisRun["sourceType"]>("Pasted JSON");
  const [analysisWarnings, setAnalysisWarnings] = useState<string[]>([]);
  const [lastResult, setLastResult] = useState<{
    resourceCount: number;
    findingCount: number;
  } | null>(null);
  const [filters, setFilters] = useState<FindingFilters>(DEFAULT_FILTERS);
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{
    findingId: string;
    input: RemediationInput;
    errors: string[];
  } | null>(null);
  const [integrationFindingId, setIntegrationFindingId] = useState("all");
  const [frameworkFilter, setFrameworkFilter] = useState("All");
  const [fileError, setFileError] = useState("");

  const initialized = useRef(false);
  const userIdRef = useRef<string | null>(null);
  const supabaseRef = useRef<ReturnType<typeof createSupabaseBrowser>>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const local = readLocalState();
    setState(local);

    const supabase = createSupabaseBrowser();
    supabaseRef.current = supabase;
    if (!supabase) {
      setStorageMode("local");
      setStorageDetail(
        `${getSupabaseConfigError() ?? "Supabase is not configured."} ${HIDDEN_CLOUD_STORAGE_MESSAGE}`,
      );
      setLoading(false);
      return;
    }

    void (async () => {
      try {
        const user = await getAuthenticatedUser(supabase);
        if (!user) {
          setStorageMode("local");
          setStorageDetail(
            `Local browser storage is active. Sign in to a site account to sync structured findings and run metadata. ${HIDDEN_CLOUD_STORAGE_MESSAGE}`,
          );
          setLoading(false);
          return;
        }
        userIdRef.current = user.id;
        const remote = await loadRemoteState(supabase, user.id);
        const merged = mergeRemoteState(local, remote);
        setState(merged);
        const writeError = writeLocalState(merged);
        setStorageMode("supabase");
        setStorageDetail(
          `Signed in as ${user.email ?? user.id}. Findings are row-level secured to this account; local browser storage mirrors the same structured data. No raw configuration is stored. ${writeError ?? ""}`.trim(),
        );
      } catch (error) {
        setStorageMode("unavailable");
        setStorageDetail(
          `Remote sync is unavailable: ${error instanceof Error ? error.message : "unknown error"}. Using local browser storage only. ${HIDDEN_CLOUD_STORAGE_MESSAGE}`,
        );
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedFindingId(null);
        setDraft(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const stats = useMemo(() => computeCloudStats(state.findings), [state.findings]);
  const sortedFindings = useMemo(
    () => filterAndSortFindings(state.findings, DEFAULT_FILTERS),
    [state.findings],
  );
  const filteredFindings = useMemo(
    () => filterAndSortFindings(state.findings, filters),
    [state.findings, filters],
  );
  const pagination = useMemo(
    () => paginateFindings(filteredFindings, filters.page, filters.pageSize),
    [filteredFindings, filters.page, filters.pageSize],
  );
  const selectedFinding = useMemo(
    () => state.findings.find((item) => item.id === selectedFindingId) ?? null,
    [state.findings, selectedFindingId],
  );
  const integrationFinding = useMemo(
    () => state.findings.find((item) => item.id === integrationFindingId) ?? null,
    [state.findings, integrationFindingId],
  );
  const integrationLinks = useMemo(
    () => buildCloudIntegrationLinks(integrationFinding),
    [integrationFinding],
  );
  const mappingRows = useMemo(
    () =>
      state.findings.flatMap((finding) =>
        finding.mappings
          .filter(
            (mapping) =>
              frameworkFilter === "All" || mapping.framework === frameworkFilter,
          )
          .map((mapping) => ({ finding, mapping })),
      ),
    [state.findings, frameworkFilter],
  );
  const inputBytes = useMemo(() => new TextEncoder().encode(input).length, [input]);

  const applyState = useCallback(
    (next: CloudState, tasks: RemoteTask[] = [], successMessage?: string) => {
      const normalized = normalizeCloudState(next);
      setState(normalized);
      const writeError = writeLocalState(normalized);
      if (writeError) {
        setBanner({ kind: "error", message: writeError });
        return;
      }
      if (successMessage) setBanner({ kind: "success", message: successMessage });
      if (tasks.length > 0 && supabaseRef.current && userIdRef.current) {
        const supabase = supabaseRef.current;
        const userId = userIdRef.current;
        void Promise.all(tasks.map((task) => task())).catch((error: unknown) => {
          setBanner({
            kind: "error",
            message: `Saved locally, but remote sync failed: ${error instanceof Error ? error.message : "unknown error"}`,
          });
        });
      }
    },
    [],
  );

  const updateFilter = useCallback(<K extends keyof FindingFilters>(
    key: K,
    value: FindingFilters[K],
  ) => {
    setFilters((current) => ({ ...current, [key]: value, page: key === "page" ? Number(value) : 1 }));
  }, []);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_INPUT_BYTES) {
      setFileError("That file exceeds the 512 KiB analyzer limit.");
      return;
    }
    if (!file.name.toLowerCase().endsWith(".json") && file.type !== "application/json") {
      setFileError("Choose a .json file or a file with the application/json type.");
      return;
    }
    setFileError("");
    void file.text().then((text) => {
      setInput(text);
      setInputLabel(`File: ${file.name.slice(0, 120)}`);
      setSourceType("File upload");
      setBanner({ kind: "info", message: "File loaded locally. Review the JSON, then run the analyzer." });
    });
  }

  function loadExample() {
    setInput(EXAMPLE_CONFIG_TEXT);
    setInputLabel(EXAMPLE_CONFIG_LABEL);
    setSourceType("Example");
    setAnalysisWarnings([EXAMPLE_CONFIG_NOTE]);
    setFileError("");
    setBanner({ kind: "info", message: "Illustrative sample loaded. It is not live cloud data." });
  }

  function analyze() {
    let result;
    try {
      result = analyzeConfiguration(input);
    } catch (error) {
      setAnalysisWarnings([]);
      setBanner({
        kind: "error",
        message: error instanceof Error ? error.message : "Could not analyze the supplied JSON.",
      });
      return;
    }

    setAnalysisWarnings(result.warnings);
    const existingById = new Map(state.findings.map((finding) => [finding.id, finding]));
    const findings = result.findings.map((finding) => {
      const existing = existingById.get(finding.id);
      return existing
        ? {
            ...finding,
            detectedAt: existing.detectedAt,
            status: existing.status,
            owner: existing.owner,
            notes: existing.notes,
          }
        : finding;
    });
    const run: AnalysisRun = {
      id: createCloudId(),
      label: inputLabel.slice(0, 180),
      sourceType,
      resourceCount: result.resourceCount,
      findingCount: findings.length,
      criticalCount: findings.filter((finding) => finding.severity === "Critical").length,
      highCount: findings.filter((finding) => finding.severity === "High").length,
      createdAt: new Date().toISOString(),
    };
    const tasks: RemoteTask[] = [];
    if (supabaseRef.current && userIdRef.current) {
      const supabase = supabaseRef.current;
      const userId = userIdRef.current;
      tasks.push(async () => {
        await upsertRemoteFindings(supabase, userId, findings);
        await upsertRemoteRun(supabase, userId, run);
      });
    }

    // A new analysis is a new posture snapshot: the previous finding set is
    // replaced, while prior run metadata remains available for review.
    applyState(
      { findings, runs: [run, ...state.runs] },
      tasks,
      `Analyzed ${result.resourceCount} resources and replaced the finding set with ${findings.length} findings.`,
    );
    setLastResult({ resourceCount: result.resourceCount, findingCount: findings.length });
  }

  function openRemediation(finding: AnalyzedFinding) {
    setSelectedFindingId(null);
    setDraft({ findingId: finding.id, input: newRemediationInput(finding), errors: [] });
  }

  function saveRemediation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const parsed = remediationInputSchema.safeParse(draft.input);
    if (!parsed.success) {
      setDraft({ ...draft, errors: validationMessages(parsed.error) });
      return;
    }
    const target = state.findings.find((item) => item.id === draft.findingId);
    if (!target) {
      setDraft({ ...draft, errors: ["Finding no longer exists in this workspace."] });
      return;
    }
    const updated: AnalyzedFinding = {
      ...target,
      status: parsed.data.status,
      owner: parsed.data.owner,
      notes: parsed.data.notes,
    };
    const next = {
      ...state,
      findings: state.findings.map((item) => (item.id === updated.id ? updated : item)),
    };
    const tasks: RemoteTask[] = [];
    if (supabaseRef.current && userIdRef.current) {
      const supabase = supabaseRef.current;
      const userId = userIdRef.current;
      tasks.push(() => upsertRemoteFinding(supabase, userId, updated));
    }
    applyState(next, tasks, "Remediation details saved.");
    setDraft(null);
  }

  function deleteFinding(finding: AnalyzedFinding) {
    if (
      !window.confirm(
        `Remove “${finding.title}” for ${finding.resource} from this workspace? This cannot be undone.`,
      )
    ) {
      return;
    }
    const next = {
      ...state,
      findings: state.findings.filter((item) => item.id !== finding.id),
    };
    const tasks: RemoteTask[] = [];
    if (supabaseRef.current && userIdRef.current) {
      const supabase = supabaseRef.current;
      const userId = userIdRef.current;
      tasks.push(() => deleteRemoteFinding(supabase, userId, finding.id));
    }
    applyState(next, tasks, "Finding removed from this workspace.");
    setSelectedFindingId(null);
  }

  function clearWorkspace() {
    if (
      !window.confirm(
        "Clear all findings and run history from this workspace? Raw JSON is not stored, so it will need to be supplied again.",
      )
    ) {
      return;
    }
    const tasks: RemoteTask[] = [];
    if (supabaseRef.current && userIdRef.current) {
      const supabase = supabaseRef.current;
      const userId = userIdRef.current;
      tasks.push(() => clearRemoteState(supabase, userId));
    }
    clearLocalState();
    applyState({ findings: [], runs: [] }, tasks, "Cloud workspace cleared.");
    setLastResult(null);
    setAnalysisWarnings([]);
    setInput("");
  }

  function exportFindings() {
    if (state.findings.length === 0) {
      setBanner({ kind: "info", message: "There are no findings to export." });
      return;
    }
    downloadText("cloud-security-findings.csv", findingsCsv(state.findings), "text/csv");
  }

  function exportReport() {
    downloadText("cloud-security-report.txt", cloudReportText(state), "text/plain");
  }

  return (
    <main className="min-h-screen px-4 pb-24 pt-24 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl" data-testid="cloud-root">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[.14em] text-[#9ba8a1] transition hover:text-[#58d7f7]"
          >
            <ArrowLeft size={14} /> Portfolio
          </Link>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/compliance-center"
              className="border border-white/[0.08] px-3 py-1.5 font-mono text-[9px] uppercase text-[#9ba8a1] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
            >
              Compliance Center
            </Link>
            <Link
              href="/siem-analyzer"
              className="border border-white/[0.08] px-3 py-1.5 font-mono text-[9px] uppercase text-[#9ba8a1] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
            >
              SIEM Analyzer
            </Link>
            <Link
              href="/incident-response"
              className="border border-white/[0.08] px-3 py-1.5 font-mono text-[9px] uppercase text-[#9ba8a1] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
            >
              Incident Response
            </Link>
          </div>
        </div>

        <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-3xl">
            <p className="font-mono text-[10px] uppercase tracking-[.18em] text-[#58d7f7]">
              // offline cloud security posture management
            </p>
            <h1 className="mt-3 text-3xl font-semibold text-white sm:text-4xl">
              Cloud Security Posture Analyzer
            </h1>
            <p className="mt-3 text-sm leading-7 text-[#9ba8a1]">
              Review configuration documents you supply, identify likely misconfigurations,
              and track remediation. This tool does not scan a cloud account, use provider
              credentials, make cloud changes, or verify live resource state.
            </p>
          </div>
          <div className="glass-panel flex min-w-[230px] flex-col gap-2 p-4">
            <div className="flex items-center gap-2">
              {storageMode === "supabase" ? <Cloud size={14} className="text-[#00ff91]" /> : <HardDrive size={14} className="text-[#58d7f7]" />}
              <span className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">Storage</span>
              <span data-testid="storage-mode" className="ml-auto font-mono text-[9px] uppercase text-[#dfe7e3]">
                {storageLabel(storageMode)}
              </span>
            </div>
            <p className="text-[11px] leading-5 text-[#9ba8a1]">{storageDetail}</p>
          </div>
        </div>

        {banner && (
          <div
            role={banner.kind === "error" ? "alert" : "status"}
            className={cn(
              "mb-6 flex items-start gap-3 border px-4 py-3 text-xs",
              banner.kind === "error"
                ? "border-[#ff7b72]/30 bg-[#ff7b72]/[0.05] text-[#ff9a92]"
                : banner.kind === "success"
                  ? "border-[#00ff91]/30 bg-[#00ff91]/[0.05] text-[#8dffc6]"
                  : "border-[#58d7f7]/30 bg-[#58d7f7]/[0.05] text-[#9be6fb]",
            )}
          >
            {banner.kind === "error" ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
            <span className="flex-1">{banner.message}</span>
            <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss message" className="text-current opacity-70 hover:opacity-100">
              <X size={14} />
            </button>
          </div>
        )}

        <nav className="mb-8 flex flex-wrap gap-2 border-b border-white/[0.06] pb-4" aria-label="Cloud security sections">
          {VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              title={item.hint}
              data-testid={`view-${item.id}`}
              className={cn(
                "inline-flex h-9 items-center gap-2 border px-3 font-mono text-[10px] uppercase transition",
                view === item.id
                  ? "border-[#58d7f7]/30 bg-[#58d7f7]/[0.10] text-[#58d7f7]"
                  : "border-white/[0.07] text-[#9ba8a1] hover:border-[#58d7f7]/30 hover:text-[#58d7f7]",
              )}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>

        {loading ? (
          <div className="glass-panel flex items-center justify-center gap-3 p-14 font-mono text-xs text-[#77847e]" role="status">
            <Loader2 size={16} className="animate-spin" />
            Loading cloud workspace...
          </div>
        ) : (
          <>
            {view === "overview" && (
              <section aria-label="Cloud security dashboard">
                <SectionTitle
                  eyebrow="live workspace statistics"
                  title="Posture dashboard"
                  description="Every value below is calculated from findings currently stored in this workspace. No sample or hardcoded statistics are shown."
                  actions={
                    <>
                      <ActionButton onClick={() => setView("analyzer")} icon={<Upload size={14} />} variant="primary" testId="overview-analyze">
                        Analyze configuration
                      </ActionButton>
                      <ActionButton onClick={exportReport} icon={<FileText size={14} />} testId="export-report">
                        Export report
                      </ActionButton>
                    </>
                  }
                />

                {state.findings.length === 0 ? (
                  <EmptyState
                    title="No findings recorded yet"
                    message="Analyze an offline configuration document to populate this dashboard. Nothing is read from a live cloud account."
                    action={
                      <ActionButton onClick={() => setView("analyzer")} icon={<Upload size={14} />} variant="primary">
                        Open analyzer
                      </ActionButton>
                    }
                  />
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                      <MetricCard label="Total findings" value={stats.total} color="#dfe7e3" testId="stat-total" />
                      <MetricCard label="Critical" value={stats.critical} color="#ff7b72" testId="stat-critical" />
                      <MetricCard label="High" value={stats.high} color="#ff9a92" testId="stat-high" />
                      <MetricCard label="Open" value={stats.open} color="#ffca8a" testId="stat-open" />
                      <MetricCard label="Remediated" value={`${stats.remediationProgress}%`} color="#00ff91" testId="stat-progress" />
                    </div>

                    <div className="mt-6 grid gap-4 lg:grid-cols-3">
                      <div className="glass-panel p-5">
                        <h3 className="mb-4 font-mono text-[10px] uppercase tracking-[.14em] text-[#9ba8a1]">By provider</h3>
                        <BarList
                          items={stats.byProvider.map((item) => ({ label: item.provider, value: item.count }))}
                          color="#58d7f7"
                          testId="bars-provider"
                        />
                      </div>
                      <div className="glass-panel p-5">
                        <h3 className="mb-4 font-mono text-[10px] uppercase tracking-[.14em] text-[#9ba8a1]">By category</h3>
                        <BarList
                          items={stats.byCategory.map((item) => ({ label: item.category, value: item.count }))}
                          color="#ffca8a"
                          testId="bars-category"
                        />
                      </div>
                      <div className="glass-panel p-5">
                        <h3 className="mb-4 font-mono text-[10px] uppercase tracking-[.14em] text-[#9ba8a1]">By framework reference</h3>
                        <BarList
                          items={stats.byFramework.map((item) => ({ label: item.framework, value: item.count }))}
                          color="#00ff91"
                          testId="bars-framework"
                        />
                        <p className="mt-4 text-[10px] leading-5 text-[#77847e]">Indicative study references only, not conformance results.</p>
                      </div>
                    </div>

                    <div className="mt-6 grid gap-4 lg:grid-cols-2">
                      <div className="glass-panel p-5">
                        <div className="mb-4 flex items-center justify-between gap-3">
                          <h3 className="font-mono text-[10px] uppercase tracking-[.14em] text-[#9ba8a1]">Top findings</h3>
                          <button type="button" onClick={() => setView("findings")} className="font-mono text-[9px] uppercase text-[#58d7f7] hover:underline">
                            View all
                          </button>
                        </div>
                        <div className="space-y-2">
                          {sortedFindings.slice(0, 5).map((finding) => (
                            <button
                              key={finding.id}
                              type="button"
                              onClick={() => setSelectedFindingId(finding.id)}
                              className="flex w-full items-start justify-between gap-3 border border-white/[0.06] bg-black/10 p-3 text-left transition hover:border-[#58d7f7]/30"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-medium text-[#dfe7e3]">{finding.title}</p>
                                <p className="mt-1 truncate font-mono text-[9px] text-[#77847e]">{finding.provider} · {finding.resource}</p>
                              </div>
                              <SeverityBadge severity={finding.severity} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="glass-panel p-5">
                        <h3 className="mb-4 font-mono text-[10px] uppercase tracking-[.14em] text-[#9ba8a1]">Recent analysis runs</h3>
                        {state.runs.length === 0 ? (
                          <p className="text-xs text-[#77847e]">No runs recorded.</p>
                        ) : (
                          <div className="space-y-2">
                            {state.runs.slice(0, 6).map((run) => (
                              <div key={run.id} className="border border-white/[0.06] bg-black/10 p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="truncate text-xs text-[#dfe7e3]">{run.label}</p>
                                  <span className="font-mono text-[9px] text-[#77847e]">{formatDisplayDate(run.createdAt)}</span>
                                </div>
                                <p className="mt-1 font-mono text-[9px] text-[#9ba8a1]">
                                  {run.resourceCount} resources · {run.findingCount} findings · {run.criticalCount} critical · {run.highCount} high
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </section>
            )}

            {view === "analyzer" && (
              <section aria-label="Offline configuration analyzer">
                <SectionTitle
                  eyebrow="offline analysis only"
                  title="Configuration analyzer"
                  description="Paste or upload a JSON configuration document. Analysis runs entirely in this browser: no provider APIs, credentials, network calls, or automatic changes."
                  actions={
                    <>
                      <ActionButton onClick={loadExample} icon={<FileJson size={14} />} testId="load-example">
                        Load illustrative sample
                      </ActionButton>
                      <ActionButton onClick={() => fileInputRef.current?.click()} icon={<Upload size={14} />} testId="choose-file">
                        Choose JSON file
                      </ActionButton>
                    </>
                  }
                />

                <div className="mb-5 grid gap-3 md:grid-cols-3">
                  <div className="glass-panel p-4">
                    <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Input size</p>
                    <p className="mt-2 font-mono text-sm text-[#dfe7e3]">{Math.round(inputBytes / 1024)} KiB / 512 KiB</p>
                  </div>
                  <div className="glass-panel p-4">
                    <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Source</p>
                    <p className="mt-2 truncate font-mono text-sm text-[#dfe7e3]">{inputLabel}</p>
                  </div>
                  <div className="glass-panel p-4">
                    <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Last result</p>
                    <p className="mt-2 font-mono text-sm text-[#dfe7e3]">
                      {lastResult ? `${lastResult.resourceCount} resources · ${lastResult.findingCount} findings` : "No analysis yet"}
                    </p>
                  </div>
                </div>

                <div className="mb-4 flex flex-wrap items-start gap-3 border border-[#58d7f7]/20 bg-[#58d7f7]/[0.04] p-4 text-xs leading-6 text-[#9ba8a1]">
                  <Info size={15} className="mt-1 shrink-0 text-[#58d7f7]" />
                  <p>
                    Safety limits: 512 KiB input, 20,000 JSON nodes, 40 levels of nesting, 20,000-character strings,
                    and 200-character keys. Unsafe keys are ignored, possible credential material is redacted from
                    evidence, and raw uploaded configuration is never stored. Only structured findings and run metadata
                    sync to an account. Each new analysis replaces the previous finding set; run history is retained.
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                  aria-label="Choose JSON configuration file"
                  data-testid="file-input"
                />
                {fileError && (
                  <p role="alert" className="mb-4 border border-[#ff7b72]/30 bg-[#ff7b72]/[0.05] p-3 font-mono text-[10px] text-[#ff9a92]">
                    {fileError}
                  </p>
                )}

                <Textarea
                  id="cloud-config-input"
                  label="Configuration JSON"
                  value={input}
                  onChange={(event) => {
                    setInput(event.target.value);
                    setInputLabel("Pasted JSON");
                    setSourceType("Pasted JSON");
                  }}
                  placeholder='{ "resources": [ ... ] }'
                  spellCheck={false}
                  className="min-h-[360px] font-mono text-[11px] leading-5"
                  testId="config-input"
                />

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <ActionButton onClick={analyze} icon={<Gauge size={14} />} variant="primary" testId="analyze-button" disabled={!input.trim()}>
                    Analyze configuration
                  </ActionButton>
                  <ActionButton onClick={() => setInput("")} icon={<X size={14} />} testId="clear-input" disabled={!input}>
                    Clear input
                  </ActionButton>
                  <ActionButton onClick={exportFindings} icon={<Download size={14} />} testId="export-findings">
                    Export findings CSV
                  </ActionButton>
                </div>

                {analysisWarnings.length > 0 && (
                  <div className="mt-5 border border-[#ffca8a]/20 bg-[#ffca8a]/[0.04] p-4">
                    <p className="mb-2 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.14em] text-[#ffca8a]">
                      <AlertTriangle size={13} /> Analysis notes
                    </p>
                    <ul className="space-y-1.5 text-xs leading-6 text-[#b5c0ba]">
                      {analysisWarnings.map((warning, index) => (
                        <li key={`${index}-${warning.slice(0, 30)}`}>• {warning}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {lastResult && (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border border-white/[0.06] bg-black/10 p-4">
                    <p className="text-xs text-[#b5c0ba]">
                      Last analysis found <span className="font-mono text-[#ffca8a]">{lastResult.findingCount}</span> findings across{" "}
                      <span className="font-mono text-[#58d7f7]">{lastResult.resourceCount}</span> recognized resources.
                    </p>
                    <ActionButton onClick={() => setView("findings")} icon={<ListChecks size={14} />} testId="view-findings">
                      Review findings
                    </ActionButton>
                  </div>
                )}
              </section>
            )}

            {view === "findings" && (
              <section aria-label="Cloud findings">
                <SectionTitle
                  eyebrow="finding register"
                  title="Findings"
                  description="Search and filter the current finding set. Sorting and pagination operate on the filtered results only."
                  actions={
                    <>
                      <ActionButton onClick={exportFindings} icon={<Download size={14} />} testId="findings-export">
                        CSV
                      </ActionButton>
                      <ActionButton onClick={clearWorkspace} icon={<Trash2 size={14} />} variant="danger" disabled={state.findings.length === 0} testId="clear-workspace">
                        Clear workspace
                      </ActionButton>
                    </>
                  }
                />

                {state.findings.length === 0 ? (
                  <EmptyState
                    title="No findings in this workspace"
                    message="Run the offline analyzer to create findings. Nothing is discovered from a live cloud account."
                    action={<ActionButton onClick={() => setView("analyzer")} icon={<Upload size={14} />} variant="primary">Open analyzer</ActionButton>}
                  />
                ) : (
                  <>
                    <div className="glass-panel mb-5 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div className="sm:col-span-2 lg:col-span-3">
                        <Input
                          id="finding-search"
                          label="Search"
                          value={filters.query}
                          onChange={(event) => updateFilter("query", event.target.value)}
                          placeholder="Search title, resource, rule, evidence, or notes"
                          testId="finding-search"
                        />
                      </div>
                      <SelectField label="Provider" value={filters.provider} onChange={(value) => updateFilter("provider", value as FindingFilters["provider"])} options={[{ value: "All", label: "All providers" }, ...CLOUD_PROVIDERS.map((item) => ({ value: item, label: item }))]} testId="filter-provider" />
                      <SelectField label="Category" value={filters.category} onChange={(value) => updateFilter("category", value as FindingFilters["category"])} options={[{ value: "All", label: "All categories" }, ...FINDING_CATEGORIES.map((item) => ({ value: item, label: item }))]} testId="filter-category" />
                      <SelectField label="Severity" value={filters.severity} onChange={(value) => updateFilter("severity", value as FindingFilters["severity"])} options={[{ value: "All", label: "All severities" }, ...CLOUD_SEVERITIES.map((item) => ({ value: item, label: item }))]} testId="filter-severity" />
                      <SelectField label="Status" value={filters.status} onChange={(value) => updateFilter("status", value as FindingFilters["status"])} options={[{ value: "All", label: "All statuses" }, ...FINDING_STATUSES.map((item) => ({ value: item, label: item }))]} testId="filter-status" />
                      <SelectField label="Sort by" value={filters.sortKey} onChange={(value) => updateFilter("sortKey", value as SortKey)} options={SORT_OPTIONS} testId="sort-key" />
                      <SelectField label="Order" value={filters.sortOrder} onChange={(value) => updateFilter("sortOrder", value as FindingFilters["sortOrder"])} options={[{ value: "asc", label: "Ascending" }, { value: "desc", label: "Descending" }]} testId="sort-order" />
                    </div>

                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">
                      <span data-testid="finding-count">
                        Showing {pagination.start}–{pagination.end} of {pagination.total}
                      </span>
                      <span>Page {pagination.page} of {pagination.pageCount}</span>
                    </div>

                    {pagination.items.length === 0 ? (
                      <EmptyState title="No findings match" message="Clear or adjust the filters to see more findings." />
                    ) : (
                      <div className="grid gap-3" data-testid="finding-list">
                        {pagination.items.map((finding) => (
                          <article key={finding.id} className="glass-panel p-4" data-testid="finding-card">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <SeverityBadge severity={finding.severity} />
                                  <StatusBadge status={finding.status} />
                                  <Tag label={finding.provider} color="#58d7f7" />
                                  <span className="font-mono text-[9px] text-[#77847e]">{finding.ruleId}</span>
                                </div>
                                <h3 className="mt-3 text-sm font-semibold text-[#dfe7e3]">{finding.title}</h3>
                                <p className="mt-1 font-mono text-[10px] text-[#9ba8a1]">{finding.resource} · {finding.category}</p>
                              </div>
                              <div className="flex gap-2">
                                <ActionButton onClick={() => setSelectedFindingId(finding.id)} icon={<Info size={14} />} testId={`details-${finding.id}`}>Details</ActionButton>
                                <ActionButton onClick={() => openRemediation(finding)} icon={<Wrench size={14} />} testId={`remediate-${finding.id}`}>Track</ActionButton>
                              </div>
                            </div>
                            <pre className="mt-3 max-h-28 overflow-hidden whitespace-pre-wrap border-l border-[#58d7f7]/30 bg-black/20 p-3 font-mono text-[10px] leading-5 text-[#9ba8a1]">
                              {finding.evidence.slice(0, 320)}
                            </pre>
                          </article>
                        ))}
                      </div>
                    )}

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                      <ActionButton
                        onClick={() => updateFilter("page", pagination.page - 1)}
                        icon={<ChevronLeft size={14} />}
                        disabled={pagination.page <= 1}
                        testId="page-prev"
                      >
                        Previous
                      </ActionButton>
                      <span className="font-mono text-[10px] text-[#77847e]">{pagination.total} total findings</span>
                      <ActionButton
                        onClick={() => updateFilter("page", pagination.page + 1)}
                        icon={<ChevronRight size={14} />}
                        disabled={pagination.page >= pagination.pageCount}
                        testId="page-next"
                      >
                        Next
                      </ActionButton>
                    </div>
                  </>
                )}
              </section>
            )}

            {view === "remediation" && (
              <section aria-label="Remediation workspace">
                <SectionTitle
                  eyebrow="remediation workspace"
                  title="Remediation tracking"
                  description="Assign owners, record progress, and capture reviewer notes. These records describe your review; they do not change any cloud resource."
                />

                {state.findings.length === 0 ? (
                  <EmptyState
                    title="Nothing to remediate yet"
                    message="Analyze a configuration document to populate the remediation board."
                    action={<ActionButton onClick={() => setView("analyzer")} icon={<Upload size={14} />} variant="primary">Open analyzer</ActionButton>}
                  />
                ) : (
                  <div className="grid gap-4 lg:grid-cols-4">
                    {FINDING_STATUSES.map((status) => {
                      const cards = state.findings.filter((finding) => finding.status === status);
                      return (
                        <div key={status} className="glass-panel min-h-[240px] p-4" data-testid={`remediation-column-${status.replace(/\s/g, "-")}`}>
                          <div className="mb-4 flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                            <StatusBadge status={status} />
                            <span className="font-mono text-[10px] text-[#77847e]">{cards.length}</span>
                          </div>
                          <div className="space-y-3">
                            {cards.length === 0 ? (
                              <p className="py-6 text-center font-mono text-[9px] text-[#77847e]">No findings</p>
                            ) : (
                              cards.slice(0, 40).map((finding) => (
                                <div key={finding.id} className="border border-white/[0.06] bg-black/10 p-3">
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="text-xs font-medium leading-5 text-[#dfe7e3]">{finding.title}</p>
                                    <SeverityBadge severity={finding.severity} />
                                  </div>
                                  <p className="mt-1 truncate font-mono text-[9px] text-[#77847e]">{finding.resource}</p>
                                  <p className="mt-2 font-mono text-[9px] text-[#9ba8a1]">Owner: {finding.owner || "unassigned"}</p>
                                  {finding.notes && <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-[#77847e]">{finding.notes}</p>}
                                  <div className="mt-3 flex gap-2">
                                    <ActionButton onClick={() => openRemediation(finding)} icon={<Wrench size={12} />} testId={`board-track-${finding.id}`}>Update</ActionButton>
                                    <ActionButton onClick={() => setSelectedFindingId(finding.id)} icon={<Info size={12} />}>Details</ActionButton>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {view === "compliance" && (
              <section aria-label="Indicative compliance mappings">
                <SectionTitle
                  eyebrow="indicative references"
                  title="Framework mappings"
                  description="These references are study aids assembled from public sources. They are not formal control mappings, audit conclusions, certifications, or attestations."
                  actions={<SelectField label="Framework" value={frameworkFilter} onChange={setFrameworkFilter} options={[{ value: "All", label: "All frameworks" }, ...COMPLIANCE_FRAMEWORK_LABELS.map((item) => ({ value: item, label: item }))]} testId="framework-filter" />}
                />

                <div className="mb-5 border border-[#ffca8a]/20 bg-[#ffca8a]/[0.04] p-4 text-xs leading-6 text-[#b5c0ba]">
                  <span className="font-mono text-[9px] uppercase tracking-[.14em] text-[#ffca8a]">Caveat</span>
                  <p className="mt-1">{MAPPING_CAVEAT}</p>
                </div>

                {mappingRows.length === 0 ? (
                  <EmptyState title="No mapping rows" message="Analyze a configuration document or choose a different framework filter." />
                ) : (
                  <div className="grid gap-3" data-testid="mapping-list">
                    {mappingRows.slice(0, 200).map(({ finding, mapping }, index) => (
                      <div key={`${finding.id}-${mapping.framework}-${index}`} className="glass-panel p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <Tag label={mapping.framework} color="#00ff91" />
                          <SeverityBadge severity={finding.severity} />
                          <span className="font-mono text-[9px] text-[#77847e]">{finding.resource}</span>
                        </div>
                        <p className="mt-3 text-sm font-medium text-[#dfe7e3]">{mapping.reference}</p>
                        <p className="mt-1 text-xs text-[#77847e]">{mapping.note}</p>
                        <p className="mt-2 font-mono text-[9px] text-[#9ba8a1]">Related finding: {finding.title}</p>
                        {mapping.url && (
                          <a href={mapping.url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 font-mono text-[9px] uppercase text-[#58d7f7] hover:underline">
                            Official source <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    ))}
                    {mappingRows.length > 200 && (
                      <p className="text-center font-mono text-[9px] text-[#77847e]">Showing the first 200 mapping rows. Narrow the framework filter for more.</p>
                    )}
                  </div>
                )}
              </section>
            )}

            {view === "integrations" && (
              <section aria-label="Module integrations">
                <SectionTitle
                  eyebrow="safe handoff"
                  title="Related portfolio modules"
                  description="Links below navigate to existing tools. No finding data is transmitted, no ticket is created, and no action is taken in another module."
                  actions={
                    <SelectField
                      label="Context finding"
                      value={integrationFindingId}
                      onChange={setIntegrationFindingId}
                      options={[
                        { value: "all", label: "All findings" },
                        ...state.findings.map((finding) => ({
                          value: finding.id,
                          label: `${finding.severity}: ${finding.title.slice(0, 70)}`,
                        })),
                      ]}
                      testId="integration-context"
                    />
                  }
                />

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="integration-links">
                  {integrationLinks.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="glass-panel group flex flex-col gap-3 p-5 transition hover:border-[#58d7f7]/30"
                      data-testid={`integration-${item.id}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase tracking-[.14em] text-[#58d7f7]">{item.module}</span>
                        <Link2 size={15} className="text-[#77847e] transition group-hover:text-[#58d7f7]" />
                      </div>
                      <p className="text-xs leading-6 text-[#b5c0ba]">{item.reason}</p>
                      <span className="font-mono text-[9px] uppercase text-[#77847e]">Open module →</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {view === "sources" && (
              <section aria-label="Official sources">
                <SectionTitle
                  eyebrow="public documentation"
                  title="Official sources"
                  description="Provider and framework links used to author this offline analyzer. Always consult the current documentation for your service, region, and organization."
                />
                <div className="glass-panel mb-6 p-5 text-xs leading-6 text-[#9ba8a1]">
                  <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#ffca8a]">Scope</p>
                  <p className="mt-2">
                    Findings are heuristic observations from the supplied document, not authoritative provider assessments.
                    CIS control numbers are intentionally omitted because they vary by benchmark and version.
                  </p>
                </div>
                <div className="grid gap-6 lg:grid-cols-3">
                  {(["AWS", "Azure", "GCP"] as const).map((provider) => (
                    <div key={provider} className="glass-panel p-5">
                      <h3 className="mb-4 font-mono text-[10px] uppercase tracking-[.14em] text-[#58d7f7]">{provider} documentation</h3>
                      <ul className="space-y-3">
                        {PROVIDER_SOURCES[provider].map((source) => (
                          <li key={source.url}>
                            <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-2 text-xs text-[#b5c0ba] transition hover:text-[#58d7f7]">
                              <ExternalLink size={12} className="mt-1 shrink-0" /> {source.label}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <div className="glass-panel mt-6 p-5">
                  <h3 className="mb-4 font-mono text-[10px] uppercase tracking-[.14em] text-[#00ff91]">Frameworks</h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {CLOUD_SOURCES.map((source) => (
                      <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-xs text-[#b5c0ba] transition hover:text-[#00ff91]">
                        <ExternalLink size={12} /> {source.label}
                      </a>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </>
        )}

        {selectedFinding && (
          <Modal
            title={selectedFinding.title}
            subtitle={`${selectedFinding.provider} · ${selectedFinding.resource} · ${selectedFinding.ruleId}`}
            onClose={() => setSelectedFindingId(null)}
            wide
            testId="finding-detail-modal"
          >
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={selectedFinding.severity} />
              <StatusBadge status={selectedFinding.status} />
              <Tag label={selectedFinding.category} color="#58d7f7" />
              <span className="font-mono text-[9px] text-[#77847e]">Detected {formatDisplayDate(selectedFinding.detectedAt)}</span>
            </div>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Evidence</h3>
                <pre className="mt-2 whitespace-pre-wrap border border-white/[0.06] bg-black/20 p-3 font-mono text-[10px] leading-5 text-[#b5c0ba]">{selectedFinding.evidence}</pre>
              </div>
              <div>
                <h3 className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Explanation</h3>
                <p className="mt-2 text-xs leading-6 text-[#b5c0ba]">{selectedFinding.explanation}</p>
              </div>
            </div>
            <div className="mt-5">
              <h3 className="font-mono text-[9px] uppercase tracking-[.14em] text-[#00ff91]">Suggested remediation</h3>
              <p className="mt-2 text-xs leading-6 text-[#b5c0ba]">{selectedFinding.remediation}</p>
            </div>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="font-mono text-[9px] uppercase tracking-[.14em] text-[#ffca8a]">Official references</h3>
                <ul className="mt-2 space-y-2">
                  {selectedFinding.references.map((reference) => (
                    <li key={reference.url}>
                      <a href={reference.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-xs text-[#b5c0ba] hover:text-[#58d7f7]">
                        <ExternalLink size={12} /> {reference.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-mono text-[9px] uppercase tracking-[.14em] text-[#ffca8a]">Indicative mappings</h3>
                <ul className="mt-2 space-y-2">
                  {selectedFinding.mappings.map((mapping) => (
                    <li key={`${mapping.framework}-${mapping.reference}`} className="text-xs leading-5 text-[#b5c0ba]">
                      <span className="font-mono text-[9px] uppercase text-[#00ff91]">{mapping.framework}</span> — {mapping.reference}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            {selectedFinding.notes && (
              <div className="mt-5">
                <h3 className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Reviewer notes</h3>
                <p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-[#b5c0ba]">{selectedFinding.notes}</p>
              </div>
            )}
            <p className="mt-5 text-[10px] leading-5 text-[#77847e]">{MAPPING_CAVEAT}</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <ActionButton onClick={() => openRemediation(selectedFinding)} icon={<Wrench size={14} />} variant="primary" testId="detail-track">
                Track remediation
              </ActionButton>
              <ActionButton onClick={() => setIntegrationFindingId(selectedFinding.id)} icon={<Link2 size={14} />}>
                View integrations
              </ActionButton>
              <ActionButton onClick={() => deleteFinding(selectedFinding)} icon={<Trash2 size={14} />} variant="danger" testId="detail-delete">
                Delete finding
              </ActionButton>
            </div>
          </Modal>
        )}

        {draft && (
          <Modal
            title="Update remediation"
            subtitle={`${state.findings.find((item) => item.id === draft.findingId)?.title ?? "Finding"}`}
            onClose={() => setDraft(null)}
            testId="remediation-modal"
          >
            <form onSubmit={saveRemediation} className="space-y-4">
              {draft.errors.length > 0 && (
                <div role="alert" className="border border-[#ff7b72]/30 bg-[#ff7b72]/[0.05] p-3 font-mono text-[10px] text-[#ff9a92]">
                  {draft.errors.map((error, index) => (
                    <p key={`${index}-${error}`}>• {error}</p>
                  ))}
                </div>
              )}
              <SelectField
                label="Status"
                value={draft.input.status}
                onChange={(value) => setDraft({ ...draft, input: { ...draft.input, status: value as FindingStatus }, errors: [] })}
                options={FINDING_STATUSES.map((status) => ({ value: status, label: status }))}
                testId="remediation-status"
              />
              <Input
                id="remediation-owner"
                label="Owner"
                value={draft.input.owner}
                onChange={(event) => setDraft({ ...draft, input: { ...draft.input, owner: event.target.value }, errors: [] })}
                placeholder="Team or person responsible"
                maxLength={120}
                testId="remediation-owner"
              />
              <Textarea
                id="remediation-notes"
                label="Reviewer notes"
                value={draft.input.notes}
                onChange={(event) => setDraft({ ...draft, input: { ...draft.input, notes: event.target.value }, errors: [] })}
                placeholder="Checklist, verification steps, or accepted-risk rationale"
                maxLength={3000}
                testId="remediation-notes"
              />
              <div className="flex flex-wrap gap-2">
                <ActionButton type="submit" icon={<CheckCircle2 size={14} />} variant="primary" testId="save-remediation">
                  Save changes
                </ActionButton>
                <ActionButton onClick={() => setDraft(null)} icon={<X size={14} />}>
                  Cancel
                </ActionButton>
              </div>
            </form>
          </Modal>
        )}
      </div>
    </main>
  );
}

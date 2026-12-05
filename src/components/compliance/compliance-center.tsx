"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Filter,
  Gauge,
  GitCompare,
  HardDrive,
  Info,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Pencil,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  createSupabaseBrowser,
  getSupabaseConfigError,
} from "@/lib/supabase/browser";
import { COMPLIANCE_FRAMEWORKS, findFramework } from "@/lib/compliance/frameworks";
import { CROSS_MAPPINGS, MAPPING_CAVEAT, MAPPING_SOURCES, SOC2_MAPPING_NOTE } from "@/lib/compliance/mappings";
import {
  assessmentInputSchema,
  remediationInputSchema,
  validationMessages,
  type AssessmentInput,
  type RemediationInput,
} from "@/lib/compliance/schema";
import {
  assessmentCsv,
  downloadText,
  gapCsv,
  remediationCsv,
  reportText,
  safeFilename,
} from "@/lib/compliance/export";
import {
  computeStats,
  buildGaps,
  formatDisplayDate,
  formatTimestamp,
} from "@/lib/compliance/stats";
import {
  createComplianceId,
  deleteRemoteAssessment,
  deleteRemoteRemediation,
  deleteRemoteSnapshot,
  getAuthenticatedUser,
  loadRemoteState,
  mergeRemoteState,
  readLocalState,
  upsertRemoteAssessment,
  upsertRemoteRemediation,
  upsertRemoteSnapshot,
  writeLocalState,
} from "@/lib/compliance/storage";
import {
  ASSESSMENT_STATUSES,
  REMEDIATION_PRIORITIES,
  REMEDIATION_STATUSES,
  type AssessmentRecord,
  type AssessmentStatus,
  type ComplianceFrameworkId,
  type ComplianceSnapshot,
  type ComplianceState,
  type GapItem,
  type GapSeverity,
  type RemediationPriority,
  type RemediationRecord,
  type RemediationStatus,
  type StorageMode,
} from "@/lib/compliance/types";

type ViewId =
  | "overview"
  | "library"
  | "assessments"
  | "gaps"
  | "remediation"
  | "mapping"
  | "reports";

type Banner = { kind: "success" | "error" | "info"; message: string };

const VIEWS: Array<{
  id: ViewId;
  label: string;
  icon: ReactNode;
  hint: string;
}> = [
  { id: "overview", label: "Dashboard", icon: <LayoutDashboard size={14} />, hint: "Live statistics from your records" },
  { id: "library", label: "Framework Library", icon: <BookOpen size={14} />, hint: "Public summaries and official references" },
  { id: "assessments", label: "Assessments", icon: <ClipboardCheck size={14} />, hint: "Create and update control assessments" },
  { id: "gaps", label: "Gap Analysis", icon: <AlertTriangle size={14} />, hint: "Missing, partial, failed, and evidence gaps" },
  { id: "remediation", label: "Remediation", icon: <Wrench size={14} />, hint: "Finding and task board" },
  { id: "mapping", label: "Cross-Mapping", icon: <GitCompare size={14} />, hint: "Verified NIST informative references" },
  { id: "reports", label: "Reports", icon: <FileText size={14} />, hint: "Exports, snapshots, and printable summary" },
];

const STATUS_STYLES: Record<AssessmentStatus, string> = {
  "Not Assessed": "#77847e",
  Compliant: "#00ff91",
  "Partially Compliant": "#ffca8a",
  "Non-Compliant": "#ff7b72",
  "Not Applicable": "#58d7f7",
};

const PRIORITY_STYLES: Record<RemediationPriority, string> = {
  Critical: "#ff7b72",
  High: "#ff9a92",
  Medium: "#ffca8a",
  Low: "#58d7f7",
};

const SEVERITY_STYLES: Record<GapSeverity, string> = {
  High: "#ff7b72",
  Medium: "#ffca8a",
  Low: "#58d7f7",
};

const REMEDIATION_BOARD: Array<{ status: RemediationStatus; color: string }> = [
  { status: "Open", color: "#ff7b72" },
  { status: "In Progress", color: "#ffca8a" },
  { status: "Blocked", color: "#bb86fc" },
  { status: "Done", color: "#00ff91" },
];

const HIDDEN_STORAGE_MESSAGE =
  "Storage is private to this browser unless you sign in to an account on this site. Do not enter sensitive evidence or credentials.";

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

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
      style={{
        color,
        borderColor: `${color}55`,
        backgroundColor: `${color}14`,
      }}
    >
      {dot && <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} />}
      {label}
    </span>
  );
}

function StatusBadge({ status }: { status: AssessmentStatus }) {
  return <Tag label={status} color={STATUS_STYLES[status]} dot />;
}

function PriorityBadge({ priority }: { priority: RemediationPriority }) {
  return <Tag label={priority} color={PRIORITY_STYLES[priority]} dot />;
}

function SeverityBadge({ severity }: { severity: GapSeverity }) {
  return <Tag label={severity} color={SEVERITY_STYLES[severity]} dot />;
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
        <p className="font-mono text-[9px] uppercase tracking-[.18em] text-[#00ff91]">{eyebrow}</p>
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
}: {
  children: ReactNode;
  onClick: () => void;
  variant?: "primary" | "secondary" | "danger";
  icon?: ReactNode;
  testId?: string;
  disabled?: boolean;
}) {
  const styles = {
    primary: "border-[#00ff91]/40 bg-[#00ff91] text-[#06110b] hover:bg-[#61ffb8]",
    secondary: "border-white/[0.10] text-[#bdc8c2] hover:border-[#58d7f7]/40 hover:text-[#58d7f7]",
    danger: "border-[#ff7b72]/30 text-[#ff9a92] hover:border-[#ff7b72]/60",
  };
  return (
    <button
      type="button"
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
            <p className="font-mono text-[9px] uppercase tracking-[.18em] text-[#00ff91]">// compliance center</p>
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

function newAssessmentInput(): AssessmentInput {
  const framework = COMPLIANCE_FRAMEWORKS[0];
  const control = framework.categories[0].controls[0];
  return {
    frameworkId: framework.id,
    controlId: control.id,
    controlName: control.name,
    controlSummary: control.summary,
    status: "Not Assessed",
    evidenceNotes: "",
    owner: "",
    lastReviewed: "",
    remediationNotes: "",
  };
}

function newRemediationInput(): RemediationInput {
  const framework = COMPLIANCE_FRAMEWORKS[0];
  return {
    frameworkId: framework.id,
    controlId: framework.categories[0].controls[0].id,
    findingTitle: "",
    priority: "Medium",
    description: "",
    action: "",
    owner: "",
    dueDate: "",
    status: "Open",
    completionNotes: "",
  };
}

function findControl(frameworkId: ComplianceFrameworkId, controlId: string) {
  const framework = findFramework(frameworkId);
  if (!framework) return null;
  for (const category of framework.categories) {
    const control = category.controls.find((item) => item.id === controlId);
    if (control) return control;
  }
  return null;
}

export function ComplianceCenter() {
  const [view, setView] = useState<ViewId>("overview");
  const [state, setState] = useState<ComplianceState>({
    assessments: [],
    remediations: [],
    history: [],
  });
  const [loading, setLoading] = useState(true);
  const [storageMode, setStorageMode] = useState<StorageMode>("checking");
  const [storageDetail, setStorageDetail] = useState(HIDDEN_STORAGE_MESSAGE);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [detailFramework, setDetailFramework] = useState<ComplianceFrameworkId | null>(null);
  const [assessmentDraft, setAssessmentDraft] = useState<{
    recordId: string | null;
    input: AssessmentInput;
    errors: string[];
  } | null>(null);
  const [remediationDraft, setRemediationDraft] = useState<{
    recordId: string | null;
    input: RemediationInput;
    errors: string[];
  } | null>(null);
  const [librarySearch, setLibrarySearch] = useState("");
  const [assessmentSearch, setAssessmentSearch] = useState("");
  const [assessmentFramework, setAssessmentFramework] = useState("all");
  const [assessmentStatus, setAssessmentStatus] = useState("all");
  const [assessmentSort, setAssessmentSort] = useState("updated");
  const [gapSearch, setGapSearch] = useState("");
  const [gapFramework, setGapFramework] = useState("all");
  const [gapSeverity, setGapSeverity] = useState("all");
  const [gapKind, setGapKind] = useState("all");
  const [remediationSearch, setRemediationSearch] = useState("");
  const [remediationFramework, setRemediationFramework] = useState("all");
  const [remediationStatus, setRemediationStatus] = useState("all");
  const [remediationPriority, setRemediationPriority] = useState("all");
  const [remediationSort, setRemediationSort] = useState("due");
  const [mappingFilter, setMappingFilter] = useState("all");
  const [mappingSearch, setMappingSearch] = useState("");
  const [snapshotLabel, setSnapshotLabel] = useState("");

  const initialized = useRef(false);
  const userIdRef = useRef<string | null>(null);
  const supabaseRef = useRef<ReturnType<typeof createSupabaseBrowser>>(null);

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
        `${getSupabaseConfigError() ?? "Supabase is not configured."} ${HIDDEN_STORAGE_MESSAGE}`,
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
            `Local browser storage is active. Sign in to a site account to sync records across devices. ${HIDDEN_STORAGE_MESSAGE}`,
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
          `Signed in as ${user.email ?? user.id}. Records are row-level secured to this account; local browser storage mirrors the same data. ${writeError ?? ""}`.trim(),
        );
      } catch (error) {
        setStorageMode("unavailable");
        setStorageDetail(
          `Remote sync is unavailable: ${error instanceof Error ? error.message : "unknown error"}. Using local browser storage only. ${HIDDEN_STORAGE_MESSAGE}`,
        );
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDetailFramework(null);
        setAssessmentDraft(null);
        setRemediationDraft(null);
        setPrintOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const stats = useMemo(
    () => computeStats(state.assessments, state.remediations),
    [state.assessments, state.remediations],
  );
  const gaps = useMemo(
    () => buildGaps(state.assessments, state.remediations),
    [state.assessments, state.remediations],
  );

  const applyState = useCallback(
    (next: ComplianceState, remote?: () => Promise<void>, successMessage?: string) => {
      setState(next);
      const writeError = writeLocalState(next);
      if (writeError) {
        setBanner({ kind: "error", message: writeError });
        return;
      }
      if (successMessage) setBanner({ kind: "success", message: successMessage });
      if (remote && supabaseRef.current && userIdRef.current) {
        void remote().catch((error: unknown) => {
          setBanner({
            kind: "error",
            message: `Saved locally, but remote sync failed: ${error instanceof Error ? error.message : "unknown error"}`,
          });
        });
      }
    },
    [],
  );

  const openAssessmentEditor = useCallback((input?: AssessmentInput, recordId?: string) => {
    setAssessmentDraft({ recordId: recordId ?? null, input: input ?? newAssessmentInput(), errors: [] });
  }, []);

  const openRemediationEditor = useCallback((input?: RemediationInput, recordId?: string) => {
    setRemediationDraft({ recordId: recordId ?? null, input: input ?? newRemediationInput(), errors: [] });
  }, []);

  function saveAssessment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!assessmentDraft) return;
    const parsed = assessmentInputSchema.safeParse(assessmentDraft.input);
    if (!parsed.success) {
      setAssessmentDraft({ ...assessmentDraft, errors: validationMessages(parsed.error) });
      return;
    }
    const input = parsed.data;
    const existing = state.assessments.find(
      (item) =>
        item.frameworkId === input.frameworkId && item.controlId === input.controlId,
    );
    const now = new Date().toISOString();
    const record: AssessmentRecord = {
      id: assessmentDraft.recordId ?? existing?.id ?? createComplianceId(),
      frameworkId: input.frameworkId,
      controlId: input.controlId,
      controlName: input.controlName,
      controlSummary: input.controlSummary,
      status: input.status,
      evidenceNotes: input.evidenceNotes,
      owner: input.owner,
      lastReviewed: input.lastReviewed,
      remediationNotes: input.remediationNotes,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    const next = {
      ...state,
      assessments: [
        ...state.assessments.filter((item) => item.id !== record.id),
        record,
      ],
    };
    const remote = async () => {
      if (supabaseRef.current && userIdRef.current)
        await upsertRemoteAssessment(supabaseRef.current, userIdRef.current, record);
    };
    applyState(next, remote, "Assessment saved.");
    setAssessmentDraft(null);
  }

  function saveRemediation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!remediationDraft) return;
    const parsed = remediationInputSchema.safeParse(remediationDraft.input);
    if (!parsed.success) {
      setRemediationDraft({ ...remediationDraft, errors: validationMessages(parsed.error) });
      return;
    }
    const input = parsed.data;
    const existing = remediationDraft.recordId
      ? state.remediations.find((item) => item.id === remediationDraft.recordId)
      : null;
    const now = new Date().toISOString();
    const record: RemediationRecord = {
      id: remediationDraft.recordId ?? createComplianceId(),
      frameworkId: input.frameworkId,
      controlId: input.controlId,
      findingTitle: input.findingTitle,
      priority: input.priority,
      description: input.description,
      action: input.action,
      owner: input.owner,
      dueDate: input.dueDate,
      status: input.status,
      completionNotes: input.completionNotes,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    const next = {
      ...state,
      remediations: [
        ...state.remediations.filter((item) => item.id !== record.id),
        record,
      ],
    };
    const remote = async () => {
      if (supabaseRef.current && userIdRef.current)
        await upsertRemoteRemediation(supabaseRef.current, userIdRef.current, record);
    };
    applyState(next, remote, "Remediation item saved.");
    setRemediationDraft(null);
  }

  function removeAssessment(record: AssessmentRecord) {
    if (!window.confirm("Delete this assessment record? This cannot be undone.")) return;
    const next = {
      ...state,
      assessments: state.assessments.filter((item) => item.id !== record.id),
    };
    const remote = async () => {
      if (supabaseRef.current && userIdRef.current)
        await deleteRemoteAssessment(supabaseRef.current, userIdRef.current, record.id);
    };
    applyState(next, remote, "Assessment deleted.");
  }

  function removeRemediation(record: RemediationRecord) {
    if (!window.confirm("Delete this remediation item? This cannot be undone.")) return;
    const next = {
      ...state,
      remediations: state.remediations.filter((item) => item.id !== record.id),
    };
    const remote = async () => {
      if (supabaseRef.current && userIdRef.current)
        await deleteRemoteRemediation(supabaseRef.current, userIdRef.current, record.id);
    };
    applyState(next, remote, "Remediation item deleted.");
  }

  function saveSnapshot() {
    const label = snapshotLabel.trim() || `Snapshot ${formatTimestamp(new Date().toISOString())}`;
    const snapshot: ComplianceSnapshot = {
      id: createComplianceId(),
      label: label.slice(0, 180),
      createdAt: new Date().toISOString(),
      assessmentCount: state.assessments.length,
      remediationCount: state.remediations.length,
      assessedCount: stats.totalAssessed,
      compliantCount: stats.compliant,
      progressPercent: stats.progressPercent,
      assessments: state.assessments,
      remediations: state.remediations,
    };
    const next = {
      ...state,
      history: [snapshot, ...state.history].slice(0, 60),
    };
    const remote = async () => {
      if (supabaseRef.current && userIdRef.current)
        await upsertRemoteSnapshot(supabaseRef.current, userIdRef.current, snapshot);
    };
    applyState(next, remote, "Report snapshot saved.");
    setSnapshotLabel("");
  }

  function removeSnapshot(snapshot: ComplianceSnapshot) {
    if (!window.confirm("Delete this report snapshot? This cannot be undone.")) return;
    const next = {
      ...state,
      history: state.history.filter((item) => item.id !== snapshot.id),
    };
    const remote = async () => {
      if (supabaseRef.current && userIdRef.current)
        await deleteRemoteSnapshot(supabaseRef.current, userIdRef.current, snapshot.id);
    };
    applyState(next, remote, "Snapshot deleted.");
  }

  const frameworkOptions = useMemo(
    () => [
      { value: "all", label: "All frameworks" },
      ...COMPLIANCE_FRAMEWORKS.map((item) => ({
        value: item.id,
        label: item.shortName,
      })),
    ],
    [],
  );

  const filteredAssessments = useMemo(() => {
    const needle = assessmentSearch.trim().toLowerCase();
    const rows = state.assessments.filter((item) => {
      if (assessmentFramework !== "all" && item.frameworkId !== assessmentFramework) return false;
      if (assessmentStatus !== "all" && item.status !== assessmentStatus) return false;
      if (!needle) return true;
      return [item.controlId, item.controlName, item.owner, item.evidenceNotes, item.remediationNotes]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
    const sorted = [...rows];
    if (assessmentSort === "control")
      sorted.sort((a, b) => a.controlId.localeCompare(b.controlId));
    else if (assessmentSort === "status")
      sorted.sort((a, b) => a.status.localeCompare(b.status));
    else if (assessmentSort === "owner")
      sorted.sort((a, b) => a.owner.localeCompare(b.owner));
    else if (assessmentSort === "reviewed")
      sorted.sort((a, b) => b.lastReviewed.localeCompare(a.lastReviewed));
    else sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return sorted;
  }, [state.assessments, assessmentSearch, assessmentFramework, assessmentStatus, assessmentSort]);

  const filteredGaps = useMemo(() => {
    const needle = gapSearch.trim().toLowerCase();
    return gaps.filter((gap) => {
      if (gapFramework !== "all" && gap.frameworkId !== gapFramework) return false;
      if (gapSeverity !== "all" && gap.severity !== gapSeverity) return false;
      if (gapKind !== "all" && gap.kind !== gapKind) return false;
      if (!needle) return true;
      return [gap.controlId, gap.controlName, gap.category, gap.guidance, gap.owner]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [gaps, gapSearch, gapFramework, gapSeverity, gapKind]);

  const filteredRemediations = useMemo(() => {
    const needle = remediationSearch.trim().toLowerCase();
    const rows = state.remediations.filter((item) => {
      if (remediationFramework !== "all" && item.frameworkId !== remediationFramework) return false;
      if (remediationStatus !== "all" && item.status !== remediationStatus) return false;
      if (remediationPriority !== "all" && item.priority !== remediationPriority) return false;
      if (!needle) return true;
      return [item.findingTitle, item.controlId, item.owner, item.description, item.action]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
    const priorityRank: Record<RemediationPriority, number> = {
      Critical: 0,
      High: 1,
      Medium: 2,
      Low: 3,
    };
    return [...rows].sort((a, b) => {
      if (remediationSort === "priority")
        return priorityRank[a.priority] - priorityRank[b.priority] || a.dueDate.localeCompare(b.dueDate);
      if (remediationSort === "title") return a.findingTitle.localeCompare(b.findingTitle);
      if (remediationSort === "status") return a.status.localeCompare(b.status);
      if (remediationSort === "updated") return b.updatedAt.localeCompare(a.updatedAt);
      return a.dueDate.localeCompare(b.dueDate);
    });
  }, [
    state.remediations,
    remediationSearch,
    remediationFramework,
    remediationStatus,
    remediationPriority,
    remediationSort,
  ]);

  const filteredMappings = useMemo(() => {
    const needle = mappingSearch.trim().toLowerCase();
    return CROSS_MAPPINGS.filter((row) => {
      if (mappingFilter === "cis" && row.cisControls.length === 0) return false;
      if (mappingFilter === "iso" && row.iso27001.length === 0) return false;
      if (mappingFilter === "pci" && row.pciDss.length === 0) return false;
      if (!needle) return true;
      return [
        row.nistSubcategory,
        row.outcome,
        ...row.cisControls,
        ...row.iso27001,
        ...row.pciDss,
      ].join(" ").toLowerCase().includes(needle);
    });
  }, [mappingSearch, mappingFilter]);

  const filteredFrameworks = useMemo(() => {
    const needle = librarySearch.trim().toLowerCase();
    if (!needle) return COMPLIANCE_FRAMEWORKS;
    return COMPLIANCE_FRAMEWORKS.filter((framework) =>
      [framework.name, framework.shortName, framework.purpose, framework.version, framework.publisher]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [librarySearch]);

  const reportBody = useMemo(
    () =>
      reportText(
        stats,
        state.assessments,
        state.remediations,
        gaps,
        new Date().toISOString(),
      ),
    [stats, state.assessments, state.remediations, gaps],
  );

  const remediationDonePercent =
    state.remediations.length === 0
      ? 0
      : Math.round(
          (state.remediations.filter((item) => item.status === "Done").length /
            state.remediations.length) *
            100,
        );

  const detail = detailFramework ? findFramework(detailFramework) : null;

  return (
    <main className="min-h-screen px-4 pb-24 pt-24 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl" data-testid="compliance-root">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-3xl">
            <p className="font-mono text-[10px] uppercase tracking-[.18em] text-[#00ff91]">
              // governance, risk &amp; compliance workspace
            </p>
            <h1 className="mt-3 text-3xl font-semibold text-white sm:text-4xl">
              Security Compliance &amp; Framework Assessment Center
            </h1>
            <p className="mt-3 text-sm leading-7 text-[#9ba8a1]">
              A private, self-directed workspace for studying framework structure, recording your own
              control assessments, analyzing gaps, and tracking remediation. Nothing here is an official
              audit, attestation, certification, or compliance statement.
            </p>
          </div>
          <div className="glass-panel flex min-w-[220px] flex-col gap-2 p-4">
            <div className="flex items-center gap-2">
              {storageMode === "supabase" ? <Cloud size={14} className="text-[#00ff91]" /> : <HardDrive size={14} className="text-[#58d7f7]" />}
              <span className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">Storage</span>
              <span data-testid="storage-mode" className="ml-auto font-mono text-[9px] uppercase text-[#dfe7e3]">
                {storageMode}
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

        <nav className="mb-8 flex flex-wrap gap-2 border-b border-white/[0.06] pb-4" aria-label="Compliance sections">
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
                  ? "border-[#00ff91]/30 bg-[#00ff91]/[0.10] text-[#00ff91]"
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
            Loading compliance records...
          </div>
        ) : (
          <>
            {view === "overview" && (
              <section aria-label="Compliance dashboard">
                <SectionTitle
                  eyebrow="live workspace statistics"
                  title="Assessment dashboard"
                  description="Every number below is calculated from the records currently stored for this workspace. No sample or hardcoded statistics are shown."
                  actions={
                    <>
                      <ActionButton onClick={() => setView("assessments")} icon={<ClipboardCheck size={14} />} variant="primary">
                        Start assessment
                      </ActionButton>
                      <ActionButton onClick={() => setPrintOpen(true)} icon={<Printer size={14} />}>
                        Print summary
                      </ActionButton>
                    </>
                  }
                />

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <MetricCard label="Reviewed controls" value={stats.totalAssessed} hint={`of ${stats.totalCatalogControls} catalog controls`} color="#58d7f7" testId="stat-assessed" />
                  <MetricCard label="Compliant" value={stats.compliant} hint="recorded status" color="#00ff91" testId="stat-compliant" />
                  <MetricCard label="Partially compliant" value={stats.partial} hint="recorded status" color="#ffca8a" testId="stat-partial" />
                  <MetricCard label="Non-compliant" value={stats.nonCompliant} hint="recorded status" color="#ff7b72" testId="stat-noncompliant" />
                  <MetricCard label="Not assessed records" value={stats.notAssessed} hint="records with placeholder status" testId="stat-notassessed" />
                  <MetricCard label="Not applicable" value={stats.notApplicable} hint="documented scope exclusions" testId="stat-notapplicable" />
                  <MetricCard label="Open remediation" value={stats.outstandingRemediations} hint={`overdue: ${stats.overdueRemediations}`} color="#ffca8a" testId="stat-remediation" />
                  <MetricCard label="Overall progress" value={`${stats.progressPercent}%`} hint="reviewed / catalog controls" color="#00ff91" testId="progress-percent" />
                </div>

                <div className="glass-panel mt-5 p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">Review coverage</p>
                      <p className="mt-1 text-sm text-[#dfe7e3]">
                        {stats.totalAssessed} reviewed of {stats.totalCatalogControls} catalog controls
                      </p>
                    </div>
                    <span className="font-mono text-xl font-semibold text-[#00ff91]" data-testid="progress-label">
                      {stats.progressPercent}%
                    </span>
                  </div>
                  <div className="mt-4 h-2 w-full border border-white/[0.06] bg-black/30" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={stats.progressPercent}>
                    <div className="h-full bg-[#00ff91] transition-[width]" style={{ width: `${stats.progressPercent}%` }} />
                  </div>
                  <p className="mt-3 font-mono text-[9px] leading-5 text-[#77847e]">
                    Coverage uses the curated catalog in this app as the denominator. “Compliant” is a
                    self-recorded status, not a verified control result.
                  </p>
                </div>

                {stats.totalRecords === 0 && (
                  <div className="mt-5">
                    <EmptyState
                      title="No assessment records yet"
                      message="Explore the framework library to understand the catalog, then create your first assessment. The dashboard will update as soon as a record is saved."
                      action={
                        <>
                          <ActionButton onClick={() => setView("library")} icon={<BookOpen size={14} />}>Browse frameworks</ActionButton>
                          <ActionButton onClick={() => openAssessmentEditor()} icon={<PlusIcon />} variant="primary">New assessment</ActionButton>
                        </>
                      }
                    />
                  </div>
                )}

                <div className="glass-panel mt-6 overflow-hidden">
                  <div className="border-b border-white/[0.06] px-5 py-4 sm:px-6">
                    <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#58d7f7]">Framework-wise status</p>
                    <h3 className="mt-1 text-base font-semibold text-white">Coverage by framework</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left font-mono text-[10px]">
                      <thead className="border-b border-white/[0.06] text-[#77847e]">
                        <tr>
                          <th className="px-5 py-3 font-normal sm:px-6">Framework</th>
                          <th className="px-3 py-3 font-normal">Catalog</th>
                          <th className="px-3 py-3 font-normal">Reviewed</th>
                          <th className="px-3 py-3 font-normal">Compliant</th>
                          <th className="px-3 py-3 font-normal">Partial</th>
                          <th className="px-3 py-3 font-normal">Failed</th>
                          <th className="px-5 py-3 font-normal sm:px-6">Coverage</th>
                        </tr>
                      </thead>
                      <tbody data-testid="framework-status-table">
                        {stats.byFramework.map((row) => (
                          <tr key={row.frameworkId} className="border-b border-white/[0.04] last:border-0">
                            <td className="px-5 py-3 text-[#dfe7e3] sm:px-6">{row.frameworkName}</td>
                            <td className="px-3 py-3 text-[#9ba8a1]">{row.catalogControls}</td>
                            <td className="px-3 py-3 text-[#58d7f7]">{row.assessed}</td>
                            <td className="px-3 py-3 text-[#00ff91]">{row.compliant}</td>
                            <td className="px-3 py-3 text-[#ffca8a]">{row.partial}</td>
                            <td className="px-3 py-3 text-[#ff7b72]">{row.nonCompliant}</td>
                            <td className="px-5 py-3 sm:px-6">
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 flex-1 bg-white/[0.06]">
                                  <div className="h-full bg-[#00ff91]/70" style={{ width: `${row.progressPercent}%` }} />
                                </div>
                                <span className="w-10 text-right text-[#9ba8a1]">{row.progressPercent}%</span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="mt-6 grid gap-4 lg:grid-cols-3">
                  <div className="glass-panel p-5">
                    <Info size={16} className="text-[#58d7f7]" />
                    <h3 className="mt-3 text-sm font-semibold text-white">Framework summaries, not standards text</h3>
                    <p className="mt-2 text-xs leading-6 text-[#9ba8a1]">
                      Library summaries are concise, non-normative paraphrases. Requirements and
                      app-authored suggested checks are labeled separately. Consult the official links
                      for authoritative text.
                    </p>
                  </div>
                  <div className="glass-panel p-5">
                    <ShieldAlert size={16} className="text-[#ffca8a]" />
                    <h3 className="mt-3 text-sm font-semibold text-white">No compliance certificate</h3>
                    <p className="mt-2 text-xs leading-6 text-[#9ba8a1]">
                      Gap severities and remediation guidance are indicative study aids. They are not
                      official certification advice, audit findings, or legal advice.
                    </p>
                  </div>
                  <div className="glass-panel p-5">
                    <RefreshCw size={16} className="text-[#00ff91]" />
                    <h3 className="mt-3 text-sm font-semibold text-white">Portable exports</h3>
                    <p className="mt-2 text-xs leading-6 text-[#9ba8a1]">
                      Export CSV/JSON reports and printable summaries from the Reports tab. Snapshots
                      preserve a point-in-time record where storage is available.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {view === "library" && (
              <section aria-label="Framework library">
                <SectionTitle
                  eyebrow="framework library"
                  title="Public framework summaries"
                  description="Seven commonly referenced frameworks and knowledge bases. Each entry separates framework/reference material from suggested checks authored by this app."
                  actions={
                    <div className="flex h-10 w-full items-center gap-3 border border-white/[0.07] px-4 sm:w-72">
                      <Search size={14} className="text-[#77847e]" />
                      <input
                        value={librarySearch}
                        onChange={(event) => setLibrarySearch(event.target.value)}
                        placeholder="Search frameworks..."
                        aria-label="Search frameworks"
                        className="w-full bg-transparent text-xs outline-none placeholder:text-[#77847e]"
                      />
                    </div>
                  }
                />
                {filteredFrameworks.length === 0 ? (
                  <EmptyState title="No frameworks match" message="Try a different search term." />
                ) : (
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {filteredFrameworks.map((framework) => {
                      const controlCount = framework.categories.reduce(
                        (sum, category) => sum + category.controls.length,
                        0,
                      );
                      const stat = stats.byFramework.find((item) => item.frameworkId === framework.id);
                      return (
                        <article key={framework.id} className="glass-panel flex flex-col p-5">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#00ff91]">{framework.version}</p>
                              <h3 className="mt-2 text-lg font-semibold text-white">{framework.shortName}</h3>
                              <p className="font-mono text-[9px] text-[#77847e]">{framework.publisher}</p>
                            </div>
                            <BookOpen size={18} className="shrink-0 text-[#58d7f7]" />
                          </div>
                          <p className="mt-4 flex-1 text-xs leading-6 text-[#bdc8c2]">{framework.purpose}</p>
                          <div className="mt-4 flex flex-wrap gap-2 font-mono text-[9px] text-[#77847e]">
                            <Tag label={`${framework.categories.length} categories`} color="#58d7f7" />
                            <Tag label={`${controlCount} controls`} color="#00ff91" />
                            <Tag label={`${stat?.assessed ?? 0} reviewed`} color="#ffca8a" />
                          </div>
                          <div className="mt-5 flex flex-wrap gap-3 border-t border-white/[0.06] pt-4">
                            <ActionButton onClick={() => setDetailFramework(framework.id)} icon={<ChevronRight size={14} />}>
                              View framework
                            </ActionButton>
                            <a
                              href={framework.officialReferences[0]?.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-9 items-center gap-2 font-mono text-[10px] uppercase text-[#58d7f7] hover:text-[#91e8fb]"
                            >
                              Official source <ExternalLink size={13} />
                            </a>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {view === "assessments" && (
              <section aria-label="Assessment workspace">
                <SectionTitle
                  eyebrow="assessment workspace"
                  title="Control assessments"
                  description="Create or update a record for each control you review. Only the five fixed assessment statuses are accepted."
                  actions={
                    <ActionButton onClick={() => openAssessmentEditor()} icon={<PlusIcon />} variant="primary" testId="new-assessment">
                      New assessment
                    </ActionButton>
                  }
                />
                <div className="glass-panel mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="flex h-10 items-center gap-3 border border-white/[0.08] px-3 sm:col-span-2 lg:col-span-2">
                    <Search size={14} className="text-[#77847e]" />
                    <input
                      value={assessmentSearch}
                      onChange={(event) => setAssessmentSearch(event.target.value)}
                      placeholder="Search control, owner, notes..."
                      aria-label="Search assessments"
                      data-testid="assessment-search"
                      className="w-full bg-transparent text-xs outline-none placeholder:text-[#77847e]"
                    />
                  </div>
                  <SelectField label="Framework" value={assessmentFramework} onChange={setAssessmentFramework} options={frameworkOptions} testId="assessment-framework-filter" />
                  <SelectField label="Status" value={assessmentStatus} onChange={setAssessmentStatus} options={[{ value: "all", label: "All statuses" }, ...ASSESSMENT_STATUSES.map((status) => ({ value: status, label: status }))]} testId="assessment-status-filter" />
                  <SelectField label="Sort" value={assessmentSort} onChange={setAssessmentSort} options={[
                    { value: "updated", label: "Recently updated" },
                    { value: "control", label: "Control ID" },
                    { value: "status", label: "Status" },
                    { value: "owner", label: "Owner" },
                    { value: "reviewed", label: "Last reviewed" },
                  ]} />
                </div>

                {filteredAssessments.length === 0 ? (
                  <EmptyState
                    title={state.assessments.length === 0 ? "No assessments recorded" : "No assessments match the filters"}
                    message={state.assessments.length === 0 ? "Choose a control from the framework library or create a new assessment to populate this workspace." : "Clear the filters or search again to see more records."}
                    action={<ActionButton onClick={() => openAssessmentEditor()} icon={<PlusIcon />} variant="primary">New assessment</ActionButton>}
                  />
                ) : (
                  <div className="glass-panel overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[880px] text-left text-xs" data-testid="assessment-table">
                        <thead className="border-b border-white/[0.06] bg-black/10 font-mono text-[9px] uppercase tracking-[.1em] text-[#77847e]">
                          <tr>
                            <th className="px-5 py-3 font-normal">Control</th>
                            <th className="px-3 py-3 font-normal">Framework</th>
                            <th className="px-3 py-3 font-normal">Status</th>
                            <th className="px-3 py-3 font-normal">Owner</th>
                            <th className="px-3 py-3 font-normal">Last reviewed</th>
                            <th className="px-5 py-3 text-right font-normal">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredAssessments.slice(0, 200).map((record) => (
                            <tr key={record.id} className="border-b border-white/[0.04] last:border-0">
                              <td className="px-5 py-3">
                                <p className="font-mono text-[10px] text-[#58d7f7]">{record.controlId}</p>
                                <p className="mt-1 font-medium text-[#dfe7e3]">{record.controlName}</p>
                              </td>
                              <td className="px-3 py-3 font-mono text-[10px] text-[#9ba8a1]">
                                {findFramework(record.frameworkId)?.shortName ?? record.frameworkId}
                              </td>
                              <td className="px-3 py-3"><StatusBadge status={record.status} /></td>
                              <td className="px-3 py-3 text-[#bdc8c2]">{record.owner || <span className="text-[#77847e]">Unassigned</span>}</td>
                              <td className="px-3 py-3 font-mono text-[10px] text-[#9ba8a1]">{formatDisplayDate(record.lastReviewed)}</td>
                              <td className="px-5 py-3">
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openAssessmentEditor({
                                      frameworkId: record.frameworkId,
                                      controlId: record.controlId,
                                      controlName: record.controlName,
                                      controlSummary: record.controlSummary,
                                      status: record.status,
                                      evidenceNotes: record.evidenceNotes,
                                      owner: record.owner,
                                      lastReviewed: record.lastReviewed,
                                      remediationNotes: record.remediationNotes,
                                    }, record.id)}
                                    aria-label={`Edit assessment ${record.controlId}`}
                                    className="grid size-8 place-items-center border border-white/[0.08] text-[#9ba8a1] hover:border-[#58d7f7]/40 hover:text-[#58d7f7]"
                                  >
                                    <Pencil size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeAssessment(record)}
                                    aria-label={`Delete assessment ${record.controlId}`}
                                    className="grid size-8 place-items-center border border-white/[0.08] text-[#9ba8a1] hover:border-[#ff7b72]/40 hover:text-[#ff7b72]"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {filteredAssessments.length > 200 && (
                      <p className="border-t border-white/[0.06] px-5 py-3 font-mono text-[9px] text-[#77847e]">
                        Showing the first 200 of {filteredAssessments.length} results. Narrow the filters to find a specific record.
                      </p>
                    )}
                  </div>
                )}
              </section>
            )}

            {view === "gaps" && (
              <section aria-label="Gap analysis">
                <SectionTitle
                  eyebrow="gap analysis"
                  title="Missing, partial, and failed controls"
                  description="Generated from assessment records and the framework catalog. Severity and guidance are indicative study aids — not official certification advice or audit findings."
                  actions={
                    <ActionButton onClick={() => openRemediationEditor()} icon={<PlusIcon />} variant="primary" testId="new-finding-from-gaps">
                      Create finding
                    </ActionButton>
                  }
                />
                <div className="mb-4 grid gap-3 sm:grid-cols-3">
                  <MetricCard label="High severity" value={gaps.filter((gap) => gap.severity === "High").length} color="#ff7b72" />
                  <MetricCard label="Medium severity" value={gaps.filter((gap) => gap.severity === "Medium").length} color="#ffca8a" />
                  <MetricCard label="Low severity" value={gaps.filter((gap) => gap.severity === "Low").length} color="#58d7f7" />
                </div>
                <div className="glass-panel mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="flex h-10 items-center gap-3 border border-white/[0.08] px-3 sm:col-span-2 lg:col-span-2">
                    <Search size={14} className="text-[#77847e]" />
                    <input
                      value={gapSearch}
                      onChange={(event) => setGapSearch(event.target.value)}
                      placeholder="Search gaps..."
                      aria-label="Search gaps"
                      data-testid="gap-search"
                      className="w-full bg-transparent text-xs outline-none placeholder:text-[#77847e]"
                    />
                  </div>
                  <SelectField label="Framework" value={gapFramework} onChange={setGapFramework} options={frameworkOptions} testId="gap-framework-filter" />
                  <SelectField label="Severity" value={gapSeverity} onChange={setGapSeverity} options={[{ value: "all", label: "All severities" }, { value: "High", label: "High" }, { value: "Medium", label: "Medium" }, { value: "Low", label: "Low" }]} />
                  <SelectField label="Gap type" value={gapKind} onChange={setGapKind} options={[{ value: "all", label: "All gap types" }, { value: "Missing", label: "Missing record" }, { value: "Not assessed", label: "Not assessed" }, { value: "Partial", label: "Partial" }, { value: "Failed", label: "Failed" }, { value: "Evidence gap", label: "Evidence gap" }]} />
                </div>
                {filteredGaps.length === 0 ? (
                  <EmptyState title="No gaps match" message="No missing, partial, failed, or evidence-gap items match the current filters." />
                ) : (
                  <div className="grid gap-3" data-testid="gap-list">
                    {filteredGaps.slice(0, 120).map((gap) => (
                      <article key={gap.id} className="glass-panel p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[10px] text-[#58d7f7]">{gap.controlId}</span>
                              <SeverityBadge severity={gap.severity} />
                              <Tag label={gap.kind} color="#bb86fc" />
                              <StatusBadge status={gap.status === "Missing record" ? "Not Assessed" : gap.status} />
                            </div>
                            <h3 className="mt-2 text-sm font-semibold text-white">{gap.controlName}</h3>
                            <p className="mt-1 font-mono text-[9px] text-[#77847e]">{gap.frameworkName} · {gap.category}</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <ActionButton onClick={() => openAssessmentEditor({
                              frameworkId: gap.frameworkId,
                              controlId: gap.controlId,
                              controlName: gap.controlName,
                              controlSummary: gap.controlSummary,
                              status: gap.status === "Missing record" ? "Not Assessed" : gap.status,
                              evidenceNotes: gap.evidenceNotes,
                              owner: gap.owner,
                              lastReviewed: "",
                              remediationNotes: "",
                            })} icon={<ClipboardCheck size={13} />}>
                              Assess
                            </ActionButton>
                            <ActionButton onClick={() => openRemediationEditor({
                              ...newRemediationInput(),
                              frameworkId: gap.frameworkId,
                              controlId: gap.controlId,
                              findingTitle: `${gap.controlId} - ${gap.controlName}`,
                              priority: gap.severity === "High" ? "High" : gap.severity === "Medium" ? "Medium" : "Low",
                              description: gap.controlSummary,
                              action: gap.guidance,
                              owner: gap.owner,
                            })} icon={<Wrench size={13} />}>
                              Track finding
                            </ActionButton>
                          </div>
                        </div>
                        <p className="mt-4 text-xs leading-6 text-[#bdc8c2]">{gap.guidance}</p>
                        <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-white/[0.05] pt-3 font-mono text-[9px] text-[#77847e]">
                          <span>Owner: {gap.owner || "unassigned"}</span>
                          <span>Linked findings: {gap.linkedRemediationIds.length || 0}</span>
                          {gap.officialUrl && (
                            <a href={gap.officialUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#58d7f7] hover:text-[#91e8fb]">
                              Framework reference <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                      </article>
                    ))}
                    {filteredGaps.length > 120 && (
                      <p className="font-mono text-[9px] text-[#77847e]">
                        Showing the first 120 of {filteredGaps.length} gap items. Narrow the filters for more specific results.
                      </p>
                    )}
                  </div>
                )}
              </section>
            )}

            {view === "remediation" && (
              <section aria-label="Remediation tracker">
                <SectionTitle
                  eyebrow="remediation tracker"
                  title="Finding & remediation board"
                  description="Track findings by priority, owner, due date, and status. Completion is calculated from the records below."
                  actions={
                    <ActionButton onClick={() => openRemediationEditor()} icon={<PlusIcon />} variant="primary" testId="new-remediation">
                      New finding
                    </ActionButton>
                  }
                />
                <div className="glass-panel mb-5 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">Remediation completion</p>
                      <p className="mt-1 text-sm text-[#dfe7e3]">
                        {state.remediations.filter((item) => item.status === "Done").length} done of {state.remediations.length} findings
                      </p>
                    </div>
                    <span className="font-mono text-xl font-semibold text-[#00ff91]" data-testid="remediation-progress">
                      {remediationDonePercent}%
                    </span>
                  </div>
                  <div className="mt-4 h-2 w-full border border-white/[0.06] bg-black/30">
                    <div className="h-full bg-[#00ff91]/80" style={{ width: `${remediationDonePercent}%` }} />
                  </div>
                </div>
                <div className="glass-panel mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="flex h-10 items-center gap-3 border border-white/[0.08] px-3 sm:col-span-2 lg:col-span-2">
                    <Search size={14} className="text-[#77847e]" />
                    <input
                      value={remediationSearch}
                      onChange={(event) => setRemediationSearch(event.target.value)}
                      placeholder="Search findings..."
                      aria-label="Search remediation findings"
                      data-testid="remediation-search"
                      className="w-full bg-transparent text-xs outline-none placeholder:text-[#77847e]"
                    />
                  </div>
                  <SelectField label="Framework" value={remediationFramework} onChange={setRemediationFramework} options={frameworkOptions} />
                  <SelectField label="Status" value={remediationStatus} onChange={setRemediationStatus} options={[{ value: "all", label: "All statuses" }, ...REMEDIATION_STATUSES.map((status) => ({ value: status, label: status }))]} />
                  <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-1">
                    <SelectField label="Priority" value={remediationPriority} onChange={setRemediationPriority} options={[{ value: "all", label: "All" }, ...REMEDIATION_PRIORITIES.map((priority) => ({ value: priority, label: priority }))]} />
                    <SelectField label="Sort" value={remediationSort} onChange={setRemediationSort} options={[
                      { value: "due", label: "Due date" },
                      { value: "priority", label: "Priority" },
                      { value: "title", label: "Title" },
                      { value: "status", label: "Status" },
                      { value: "updated", label: "Updated" },
                    ]} />
                  </div>
                </div>
                {filteredRemediations.length === 0 ? (
                  <EmptyState
                    title={state.remediations.length === 0 ? "No findings tracked yet" : "No findings match the filters"}
                    message="Create a finding from the gap analysis view or start a new remediation item here."
                    action={<ActionButton onClick={() => openRemediationEditor()} icon={<PlusIcon />} variant="primary">New finding</ActionButton>}
                  />
                ) : (
                  <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4" data-testid="remediation-board">
                    {REMEDIATION_BOARD.map((column) => {
                      const cards = filteredRemediations.filter((item) => item.status === column.status);
                      return (
                        <div key={column.status} className="glass-panel flex flex-col p-4">
                          <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                            <div className="flex items-center gap-2">
                              <span className="size-2 rounded-full" style={{ backgroundColor: column.color }} />
                              <h3 className="font-mono text-[10px] uppercase tracking-[.12em] text-[#dfe7e3]">{column.status}</h3>
                            </div>
                            <span className="font-mono text-[10px] text-[#77847e]">{cards.length}</span>
                          </div>
                          <div className="mt-3 grid gap-3">
                            {cards.length === 0 ? (
                              <p className="border border-dashed border-white/[0.06] p-4 text-center font-mono text-[9px] text-[#77847e]">No items</p>
                            ) : (
                              cards.map((item) => (
                                <article key={item.id} className="border border-white/[0.07] bg-black/20 p-3">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <PriorityBadge priority={item.priority} />
                                    <span className="font-mono text-[9px] text-[#58d7f7]">{item.controlId}</span>
                                  </div>
                                  <h4 className="mt-2 text-xs font-semibold leading-5 text-white">{item.findingTitle}</h4>
                                  <p className="mt-1 font-mono text-[9px] text-[#77847e]">
                                    {findFramework(item.frameworkId)?.shortName ?? item.frameworkId}
                                  </p>
                                  {item.description && <p className="mt-2 line-clamp-3 text-[11px] leading-5 text-[#9ba8a1]">{item.description}</p>}
                                  <div className="mt-3 space-y-1 border-t border-white/[0.05] pt-2 font-mono text-[9px] text-[#77847e]">
                                    <p>Owner: {item.owner || "unassigned"}</p>
                                    <p>Due: {formatDisplayDate(item.dueDate)}</p>
                                  </div>
                                  <div className="mt-3 flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => openRemediationEditor({
                                        frameworkId: item.frameworkId,
                                        controlId: item.controlId,
                                        findingTitle: item.findingTitle,
                                        priority: item.priority,
                                        description: item.description,
                                        action: item.action,
                                        owner: item.owner,
                                        dueDate: item.dueDate,
                                        status: item.status,
                                        completionNotes: item.completionNotes,
                                      }, item.id)}
                                      aria-label={`Edit finding ${item.findingTitle}`}
                                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 border border-white/[0.08] font-mono text-[9px] uppercase text-[#9ba8a1] hover:border-[#58d7f7]/40 hover:text-[#58d7f7]"
                                    >
                                      <Pencil size={12} /> Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => removeRemediation(item)}
                                      aria-label={`Delete finding ${item.findingTitle}`}
                                      className="grid size-8 place-items-center border border-white/[0.08] text-[#9ba8a1] hover:border-[#ff7b72]/40 hover:text-[#ff7b72]"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                </article>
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

            {view === "mapping" && (
              <section aria-label="Cross-mapping">
                <SectionTitle
                  eyebrow="indicative crosswalk"
                  title="NIST informative-reference cross-mapping"
                  description="A small, verified set of rows transcribed from the NIST CSF 2.0 Informative References catalog. Related references are not proof of equivalence or compliance."
                  actions={
                    <div className="flex h-10 w-full items-center gap-3 border border-white/[0.07] px-4 sm:w-64">
                      <Search size={14} className="text-[#77847e]" />
                      <input
                        value={mappingSearch}
                        onChange={(event) => setMappingSearch(event.target.value)}
                        placeholder="Search mappings..."
                        aria-label="Search mappings"
                        className="w-full bg-transparent text-xs outline-none placeholder:text-[#77847e]"
                      />
                    </div>
                  }
                />
                <div className="mb-5 border border-[#ffca8a]/25 bg-[#ffca8a]/[0.05] px-4 py-3 text-xs leading-6 text-[#ffca8a]">
                  <strong className="font-mono uppercase">Caveat:</strong> {MAPPING_CAVEAT}
                </div>
                <div className="glass-panel mb-5 flex flex-wrap items-center gap-3 p-4">
                  <Filter size={14} className="text-[#77847e]" />
                  <span className="font-mono text-[9px] uppercase text-[#77847e]">Show rows with</span>
                  {[
                    { value: "all", label: "Any target" },
                    { value: "cis", label: "CIS Controls" },
                    { value: "iso", label: "ISO 27001" },
                    { value: "pci", label: "PCI DSS" },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setMappingFilter(option.value)}
                      className={cn(
                        "border px-3 py-1.5 font-mono text-[9px] uppercase transition",
                        mappingFilter === option.value
                          ? "border-[#00ff91]/40 bg-[#00ff91]/10 text-[#00ff91]"
                          : "border-white/[0.08] text-[#9ba8a1] hover:text-[#58d7f7]",
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {filteredMappings.length === 0 ? (
                  <EmptyState title="No mapping rows match" message="Try a different filter or search term. Only catalog-verified rows are shown here." />
                ) : (
                  <div className="glass-panel overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[980px] text-left text-xs" data-testid="mapping-table">
                        <thead className="border-b border-white/[0.06] bg-black/10 font-mono text-[9px] uppercase text-[#77847e]">
                          <tr>
                            <th className="px-5 py-3 font-normal">NIST CSF 2.0</th>
                            <th className="px-3 py-3 font-normal">Outcome</th>
                            <th className="px-3 py-3 font-normal">CIS v8.1</th>
                            <th className="px-3 py-3 font-normal">ISO 27001:2022</th>
                            <th className="px-3 py-3 font-normal">PCI DSS 4.0.1</th>
                            <th className="px-5 py-3 font-normal">Source</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredMappings.map((row) => (
                            <tr key={row.id} className="border-b border-white/[0.04] align-top last:border-0">
                              <td className="px-5 py-3 font-mono text-[10px] text-[#00ff91]">{row.nistSubcategory}</td>
                              <td className="max-w-[280px] px-3 py-3 text-[#bdc8c2]">{row.outcome}</td>
                              <td className="px-3 py-3 font-mono text-[10px] text-[#58d7f7]">{row.cisControls.join(", ") || <span className="text-[#77847e]">No catalog row</span>}</td>
                              <td className="max-w-[240px] px-3 py-3 font-mono text-[10px] text-[#9ba8a1]">{row.iso27001.join(" · ") || <span className="text-[#77847e]">No catalog row</span>}</td>
                              <td className="max-w-[240px] px-3 py-3 font-mono text-[10px] text-[#9ba8a1]">{row.pciDss.join(", ") || <span className="text-[#77847e]">No catalog row</span>}</td>
                              <td className="px-5 py-3">
                                <a href={row.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[9px] text-[#58d7f7] hover:text-[#91e8fb]">
                                  NIST <ExternalLink size={11} />
                                </a>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
                <div className="glass-panel mt-5 p-5">
                  <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#00ff91]">Source catalog</p>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {MAPPING_SOURCES.map((source) => (
                      <li key={source.url}>
                        <a href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-2 text-xs text-[#bdc8c2] hover:text-[#58d7f7]">
                          <ExternalLink size={12} className="mt-0.5 shrink-0" /> {source.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 border-t border-white/[0.05] pt-4 text-xs leading-6 text-[#9ba8a1]">{SOC2_MAPPING_NOTE}</p>
                </div>
              </section>
            )}

            {view === "reports" && (
              <section aria-label="Reports and exports">
                <SectionTitle
                  eyebrow="reports"
                  title="Assessment summaries & exports"
                  description="All figures come from the current workspace records. Reports are non-official self-assessment artifacts, not certificates or audit evidence."
                  actions={
                    <ActionButton onClick={() => setPrintOpen(true)} icon={<Printer size={14} />} variant="primary" testId="open-print-report">
                      Printable summary
                    </ActionButton>
                  }
                />
                <div className="mb-6 border border-[#ffca8a]/25 bg-[#ffca8a]/[0.05] px-4 py-3 text-xs leading-6 text-[#ffca8a]">
                  This export is generated by a portfolio study tool. It has not been reviewed by a
                  standards body, auditor, assessor, or regulator and must not be presented as a
                  compliance certificate.
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <MetricCard label="Records" value={stats.totalRecords} testId="report-records" />
                  <MetricCard label="Reviewed" value={stats.totalAssessed} color="#58d7f7" />
                  <MetricCard label="Progress" value={`${stats.progressPercent}%`} color="#00ff91" />
                  <MetricCard label="Findings" value={state.remediations.length} color="#ffca8a" />
                </div>

                <div className="glass-panel mt-6 p-5 sm:p-6">
                  <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#58d7f7]">Download current data</p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <ActionButton onClick={() => downloadText(`compliance-assessments-${safeFilename(new Date().toISOString())}.csv`, assessmentCsv(state.assessments), "text/csv")} icon={<FileDown size={14} />} testId="export-assessments-csv">Assessments CSV</ActionButton>
                    <ActionButton onClick={() => downloadText(`compliance-remediations-${safeFilename(new Date().toISOString())}.csv`, remediationCsv(state.remediations), "text/csv")} icon={<FileDown size={14} />} testId="export-remediations-csv">Findings CSV</ActionButton>
                    <ActionButton onClick={() => downloadText(`compliance-gaps-${safeFilename(new Date().toISOString())}.csv`, gapCsv(gaps), "text/csv")} icon={<FileDown size={14} />} testId="export-gaps-csv">Gap analysis CSV</ActionButton>
                    <ActionButton onClick={() => downloadText(`compliance-report-${safeFilename(new Date().toISOString())}.txt`, reportBody, "text/plain")} icon={<FileText size={14} />} testId="export-report-txt">Summary TXT</ActionButton>
                    <ActionButton onClick={() => downloadText(`compliance-workspace-${safeFilename(new Date().toISOString())}.json`, JSON.stringify({ generatedAt: new Date().toISOString(), stats, ...state }, null, 2), "application/json")} icon={<Download size={14} />} testId="export-workspace-json">Workspace JSON</ActionButton>
                  </div>
                </div>

                <div className="glass-panel mt-6 p-5 sm:p-6">
                  <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#00ff91]">Report history</p>
                  <p className="mt-2 text-xs leading-6 text-[#9ba8a1]">
                    Snapshots preserve the assessment and remediation records at a point in time. They
                    are stored in this browser and, for signed-in users, in the account-scoped table.
                  </p>
                  <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                    <div className="flex h-10 flex-1 items-center border border-white/[0.08] px-3">
                      <input
                        value={snapshotLabel}
                        onChange={(event) => setSnapshotLabel(event.target.value)}
                        placeholder="Optional snapshot label"
                        aria-label="Snapshot label"
                        data-testid="snapshot-label"
                        className="w-full bg-transparent text-xs outline-none placeholder:text-[#77847e]"
                      />
                    </div>
                    <ActionButton onClick={saveSnapshot} icon={<Save size={14} />} variant="primary" testId="save-snapshot">Save snapshot</ActionButton>
                  </div>
                  {state.history.length === 0 ? (
                    <div className="mt-5">
                      <EmptyState title="No snapshots yet" message="Save a snapshot to keep a non-official point-in-time summary of this workspace." />
                    </div>
                  ) : (
                    <div className="mt-5 grid gap-3" data-testid="snapshot-list">
                      {state.history.map((snapshot) => (
                        <article key={snapshot.id} className="flex flex-wrap items-center justify-between gap-4 border border-white/[0.07] bg-black/10 p-4">
                          <div>
                            <p className="text-sm font-semibold text-white">{snapshot.label}</p>
                            <p className="mt-1 font-mono text-[9px] text-[#77847e]">
                              {formatTimestamp(snapshot.createdAt)} · {snapshot.assessmentCount} assessments · {snapshot.remediationCount} findings · {snapshot.progressPercent}% reviewed
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <ActionButton onClick={() => downloadText(`compliance-snapshot-${safeFilename(snapshot.label)}.json`, JSON.stringify(snapshot, null, 2), "application/json")} icon={<Download size={13} />}>JSON</ActionButton>
                            <ActionButton onClick={() => downloadText(`compliance-snapshot-${safeFilename(snapshot.label)}.csv`, assessmentCsv(snapshot.assessments), "text/csv")} icon={<FileDown size={13} />}>CSV</ActionButton>
                            <ActionButton onClick={() => removeSnapshot(snapshot)} icon={<Trash2 size={13} />} variant="danger">Delete</ActionButton>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {detail && (
        <Modal
          title={detail.name}
          subtitle={`${detail.version} · ${detail.publisher}`}
          onClose={() => setDetailFramework(null)}
          wide
          testId="framework-detail"
        >
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="border border-white/[0.06] bg-black/10 p-4">
                <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Purpose</p>
                <p className="mt-2 text-xs leading-6 text-[#bdc8c2]">{detail.purpose}</p>
              </div>
              <div className="border border-white/[0.06] bg-black/10 p-4">
                <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Scope</p>
                <p className="mt-2 text-xs leading-6 text-[#bdc8c2]">{detail.scope}</p>
              </div>
            </div>
            <div className="border border-[#ffca8a]/25 bg-[#ffca8a]/[0.05] p-4 text-xs leading-6 text-[#ffca8a]">
              <strong className="font-mono uppercase">Reference &amp; licensing caveat:</strong> {detail.caveat}
            </div>
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#00ff91]">Official references</p>
              <ul className="mt-3 flex flex-wrap gap-3">
                {detail.officialReferences.map((reference) => (
                  <li key={reference.url}>
                    <a href={reference.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-xs text-[#58d7f7] hover:text-[#91e8fb]">
                      {reference.label} <ExternalLink size={12} />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#00ff91]">Categories &amp; controls</p>
                <Tag label="Framework reference = public summary" color="#58d7f7" />
                <Tag label="Suggested check = app-authored" color="#00ff91" />
              </div>
              <div className="space-y-5">
                {detail.categories.map((category) => (
                  <div key={category.id}>
                    <h3 className="text-sm font-semibold text-white">{category.name}</h3>
                    <p className="mt-1 text-xs text-[#77847e]">{category.description}</p>
                    <div className="mt-3 overflow-x-auto border border-white/[0.06]">
                      <table className="w-full min-w-[760px] text-left text-xs">
                        <thead className="border-b border-white/[0.06] bg-black/10 font-mono text-[9px] uppercase text-[#77847e]">
                          <tr>
                            <th className="px-3 py-2 font-normal">ID</th>
                            <th className="px-3 py-2 font-normal">Name</th>
                            <th className="px-3 py-2 font-normal">Framework reference (paraphrase)</th>
                            <th className="px-3 py-2 font-normal">App suggested check</th>
                            <th className="px-3 py-2 font-normal">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {category.controls.map((control) => (
                            <tr key={control.id} className="border-b border-white/[0.04] align-top last:border-0">
                              <td className="px-3 py-3 font-mono text-[10px] text-[#58d7f7]">{control.id}</td>
                              <td className="px-3 py-3 font-medium text-[#dfe7e3]">{control.name}</td>
                              <td className="max-w-[280px] px-3 py-3 text-[#bdc8c2]">{control.summary}</td>
                              <td className="max-w-[280px] px-3 py-3 text-[#9ba8a1]">{control.suggestedCheck}</td>
                              <td className="px-3 py-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDetailFramework(null);
                                    setView("assessments");
                                    openAssessmentEditor({
                                      frameworkId: detail.id,
                                      controlId: control.id,
                                      controlName: control.name,
                                      controlSummary: control.summary,
                                      status: "Not Assessed",
                                      evidenceNotes: "",
                                      owner: "",
                                      lastReviewed: "",
                                      remediationNotes: "",
                                    });
                                  }}
                                  className="inline-flex h-8 items-center gap-1 border border-white/[0.08] px-2 font-mono text-[9px] uppercase text-[#9ba8a1] hover:border-[#00ff91]/40 hover:text-[#00ff91]"
                                >
                                  Assess <ChevronRight size={12} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {assessmentDraft && (
        <Modal
          title={assessmentDraft.recordId ? "Update assessment" : "New assessment"}
          subtitle="Framework reference and suggested check are separate; only the five fixed statuses are valid."
          onClose={() => setAssessmentDraft(null)}
          testId="assessment-editor"
        >
          <form onSubmit={saveAssessment} className="space-y-5" noValidate>
            {assessmentDraft.errors.length > 0 && (
              <div role="alert" className="border border-[#ff7b72]/30 bg-[#ff7b72]/[0.05] p-3 text-xs text-[#ff9a92]">
                <ul className="list-disc space-y-1 pl-5">
                  {assessmentDraft.errors.map((message) => <li key={message}>{message}</li>)}
                </ul>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Framework"
                value={assessmentDraft.input.frameworkId}
                onChange={(value) => {
                  const framework = findFramework(value as ComplianceFrameworkId);
                  const control = framework?.categories[0]?.controls[0];
                  setAssessmentDraft({
                    ...assessmentDraft,
                    input: {
                      ...assessmentDraft.input,
                      frameworkId: value as ComplianceFrameworkId,
                      controlId: control?.id ?? "",
                      controlName: control?.name ?? "",
                      controlSummary: control?.summary ?? "",
                    },
                    errors: [],
                  });
                }}
                options={COMPLIANCE_FRAMEWORKS.map((framework) => ({ value: framework.id, label: framework.shortName }))}
                testId="assessment-framework"
              />
              <SelectField
                label="Control"
                value={assessmentDraft.input.controlId}
                onChange={(value) => {
                  const control = findControl(assessmentDraft.input.frameworkId, value);
                  setAssessmentDraft({
                    ...assessmentDraft,
                    input: {
                      ...assessmentDraft.input,
                      controlId: value,
                      controlName: control?.name ?? assessmentDraft.input.controlName,
                      controlSummary: control?.summary ?? assessmentDraft.input.controlSummary,
                    },
                    errors: [],
                  });
                }}
                options={
                  (findFramework(assessmentDraft.input.frameworkId)?.categories.flatMap((category) =>
                    category.controls.map((control) => ({ value: control.id, label: `${control.id} · ${control.name}` })),
                  ) ?? [])
                }
                testId="assessment-control"
              />
              <SelectField
                label="Status"
                value={assessmentDraft.input.status}
                onChange={(value) => setAssessmentDraft({ ...assessmentDraft, input: { ...assessmentDraft.input, status: value as AssessmentStatus }, errors: [] })}
                options={ASSESSMENT_STATUSES.map((status) => ({ value: status, label: status }))}
                testId="assessment-status"
              />
              <Input
                id="assessment-owner"
                label="Owner"
                value={assessmentDraft.input.owner}
                maxLength={120}
                placeholder="Person or team responsible"
                onChange={(event) => setAssessmentDraft({ ...assessmentDraft, input: { ...assessmentDraft.input, owner: event.target.value }, errors: [] })}
              />
              <Input
                id="assessment-date"
                label="Last reviewed"
                type="date"
                value={assessmentDraft.input.lastReviewed}
                onChange={(event) => setAssessmentDraft({ ...assessmentDraft, input: { ...assessmentDraft.input, lastReviewed: event.target.value }, errors: [] })}
              />
              <Input
                id="assessment-name"
                label="Control name (from framework)"
                value={assessmentDraft.input.controlName}
                maxLength={160}
                onChange={(event) => setAssessmentDraft({ ...assessmentDraft, input: { ...assessmentDraft.input, controlName: event.target.value }, errors: [] })}
              />
            </div>
            <Textarea
              id="assessment-summary"
              label="Public summary (non-normative)"
              value={assessmentDraft.input.controlSummary}
              maxLength={600}
              onChange={(event) => setAssessmentDraft({ ...assessmentDraft, input: { ...assessmentDraft.input, controlSummary: event.target.value }, errors: [] })}
            />
            <Textarea
              id="assessment-evidence"
              label="Evidence notes (do not paste credentials)"
              value={assessmentDraft.input.evidenceNotes}
              maxLength={4000}
              placeholder="Short description of what was reviewed and where evidence can be found"
              onChange={(event) => setAssessmentDraft({ ...assessmentDraft, input: { ...assessmentDraft.input, evidenceNotes: event.target.value }, errors: [] })}
              data-testid="assessment-evidence-notes"
            />
            <Textarea
              id="assessment-remediation-notes"
              label="Remediation notes"
              value={assessmentDraft.input.remediationNotes}
              maxLength={4000}
              placeholder="Planned or completed corrective action"
              onChange={(event) => setAssessmentDraft({ ...assessmentDraft, input: { ...assessmentDraft.input, remediationNotes: event.target.value }, errors: [] })}
            />
            <div className="flex flex-wrap justify-end gap-3 border-t border-white/[0.05] pt-5">
              <ActionButton onClick={() => setAssessmentDraft(null)} icon={<X size={14} />}>Cancel</ActionButton>
              <button type="submit" data-testid="save-assessment" className="inline-flex h-9 items-center gap-2 border border-[#00ff91]/40 bg-[#00ff91] px-4 font-mono text-[10px] font-bold uppercase text-[#06110b] hover:bg-[#61ffb8]">
                <Save size={14} /> Save assessment
              </button>
            </div>
          </form>
        </Modal>
      )}

      {remediationDraft && (
        <Modal
          title={remediationDraft.recordId ? "Update finding" : "New remediation finding"}
          subtitle="Track a gap as a task. Priority and due date are self-assigned planning values."
          onClose={() => setRemediationDraft(null)}
          testId="remediation-editor"
        >
          <form onSubmit={saveRemediation} className="space-y-5" noValidate>
            {remediationDraft.errors.length > 0 && (
              <div role="alert" className="border border-[#ff7b72]/30 bg-[#ff7b72]/[0.05] p-3 text-xs text-[#ff9a92]">
                <ul className="list-disc space-y-1 pl-5">
                  {remediationDraft.errors.map((message) => <li key={message}>{message}</li>)}
                </ul>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Framework"
                value={remediationDraft.input.frameworkId}
                onChange={(value) => {
                  const framework = findFramework(value as ComplianceFrameworkId);
                  const control = framework?.categories[0]?.controls[0];
                  setRemediationDraft({
                    ...remediationDraft,
                    input: { ...remediationDraft.input, frameworkId: value as ComplianceFrameworkId, controlId: control?.id ?? "" },
                    errors: [],
                  });
                }}
                options={COMPLIANCE_FRAMEWORKS.map((framework) => ({ value: framework.id, label: framework.shortName }))}
                testId="remediation-framework"
              />
              <SelectField
                label="Control"
                value={remediationDraft.input.controlId}
                onChange={(value) => setRemediationDraft({ ...remediationDraft, input: { ...remediationDraft.input, controlId: value }, errors: [] })}
                options={
                  (findFramework(remediationDraft.input.frameworkId)?.categories.flatMap((category) =>
                    category.controls.map((control) => ({ value: control.id, label: `${control.id} · ${control.name}` })),
                  ) ?? [])
                }
                testId="remediation-control"
              />
              <SelectField label="Priority" value={remediationDraft.input.priority} onChange={(value) => setRemediationDraft({ ...remediationDraft, input: { ...remediationDraft.input, priority: value as RemediationPriority }, errors: [] })} options={REMEDIATION_PRIORITIES.map((priority) => ({ value: priority, label: priority }))} testId="remediation-priority" />
              <SelectField label="Status" value={remediationDraft.input.status} onChange={(value) => setRemediationDraft({ ...remediationDraft, input: { ...remediationDraft.input, status: value as RemediationStatus }, errors: [] })} options={REMEDIATION_STATUSES.map((status) => ({ value: status, label: status }))} testId="remediation-status" />
              <Input
                id="remediation-owner"
                label="Owner"
                value={remediationDraft.input.owner}
                maxLength={120}
                placeholder="Person or team responsible"
                onChange={(event) => setRemediationDraft({ ...remediationDraft, input: { ...remediationDraft.input, owner: event.target.value }, errors: [] })}
              />
              <Input
                id="remediation-due"
                label="Due date"
                type="date"
                value={remediationDraft.input.dueDate}
                onChange={(event) => setRemediationDraft({ ...remediationDraft, input: { ...remediationDraft.input, dueDate: event.target.value }, errors: [] })}
              />
            </div>
            <Input
              id="remediation-title"
              label="Finding title"
              value={remediationDraft.input.findingTitle}
              maxLength={180}
              placeholder="Concise statement of the issue"
              onChange={(event) => setRemediationDraft({ ...remediationDraft, input: { ...remediationDraft.input, findingTitle: event.target.value }, errors: [] })}
              data-testid="remediation-title"
            />
            <Textarea id="remediation-description" label="Description" value={remediationDraft.input.description} maxLength={3000} onChange={(event) => setRemediationDraft({ ...remediationDraft, input: { ...remediationDraft.input, description: event.target.value }, errors: [] })} />
            <Textarea id="remediation-action" label="Action" value={remediationDraft.input.action} maxLength={3000} placeholder="Concrete steps to address the finding" onChange={(event) => setRemediationDraft({ ...remediationDraft, input: { ...remediationDraft.input, action: event.target.value }, errors: [] })} />
            <Textarea id="remediation-completion" label="Completion notes" value={remediationDraft.input.completionNotes} maxLength={3000} placeholder="What changed and how closure was verified" onChange={(event) => setRemediationDraft({ ...remediationDraft, input: { ...remediationDraft.input, completionNotes: event.target.value }, errors: [] })} />
            <div className="flex flex-wrap justify-end gap-3 border-t border-white/[0.05] pt-5">
              <ActionButton onClick={() => setRemediationDraft(null)} icon={<X size={14} />}>Cancel</ActionButton>
              <button type="submit" data-testid="save-remediation" className="inline-flex h-9 items-center gap-2 border border-[#00ff91]/40 bg-[#00ff91] px-4 font-mono text-[10px] font-bold uppercase text-[#06110b] hover:bg-[#61ffb8]">
                <Save size={14} /> Save finding
              </button>
            </div>
          </form>
        </Modal>
      )}

      {printOpen && (
        <div className="fixed inset-0 z-[90] overflow-y-auto bg-black/80 p-4 py-10 backdrop-blur-sm" role="presentation">
          <div className="mx-auto max-w-4xl border border-white/[0.09] bg-[#0b1014]">
            <div className="compliance-no-print flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
              <p className="font-mono text-[10px] uppercase tracking-[.15em] text-[#00ff91]">Printable self-assessment summary</p>
              <div className="flex gap-2">
                <ActionButton onClick={() => window.print()} icon={<Printer size={14} />} variant="primary" testId="print-report">Print</ActionButton>
                <ActionButton onClick={() => setPrintOpen(false)} icon={<X size={14} />}>Close</ActionButton>
              </div>
            </div>
            <div className="compliance-print-sheet px-5 py-8 text-[#dfe7e3] sm:px-8">
              <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#00ff91]">// non-official report</p>
              <h2 className="mt-3 text-2xl font-semibold text-white">Security Compliance Self-Assessment Summary</h2>
              <p className="mt-3 text-xs leading-6 text-[#9ba8a1]">
                Generated {formatTimestamp(new Date().toISOString())} · {stats.totalAssessed} reviewed of {stats.totalCatalogControls} catalog controls · {stats.progressPercent}% coverage
              </p>
              <pre className="mt-6 whitespace-pre-wrap border-t border-white/[0.08] pt-6 font-mono text-[11px] leading-6 text-[#bdc8c2]" data-testid="print-report-body">
                {reportBody}
              </pre>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function PlusIcon() {
  return <ClipboardList size={14} />;
}

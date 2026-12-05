"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  Database,
  Download,
  ExternalLink,
  FileSearch,
  FileText,
  FolderOpen,
  Plus,
  ScrollText,
  ShieldCheck,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import { detectArtifactKind, parseArtifactText, SAMPLE_ARTIFACTS } from "@/lib/forensics/artifacts";
import { createCustodyEntry, verifyCustodyChain, type CustodyVerification } from "@/lib/forensics/custody";
import {
  casesToCsv,
  custodyToCsv,
  downloadCsv,
  downloadJson,
  evidenceToCsv,
  forensicBundleToJson,
  buildInvestigationReport,
  openPrintableReport,
  timelineToCsv,
} from "@/lib/forensics/export";
import { compareHashes, formatSha256, hashFile, isSha256, normalizeSha256 } from "@/lib/forensics/hash";
import { artifactInvestigationLinks, CONNECTED_MODULES, hashInvestigationLinks } from "@/lib/forensics/integrations";
import { analyzeFile, safeDisplay } from "@/lib/forensics/metadata";
import {
  buildSampleForensicState,
  downloadSampleFile,
  SAMPLE_CASE_LABEL,
  SAMPLE_CASE_NOTE,
  SAMPLE_FILES,
} from "@/lib/forensics/sample";
import {
  createCaseId,
  createEvidenceId,
  createId,
  EMPTY_FORENSIC_STATE,
  mergeForensicStates,
  readLocalState,
  writeLocalState,
} from "@/lib/forensics/storage";
import {
  buildTimeline,
  EMPTY_TIMELINE_FILTERS,
  filterTimeline,
  timelineCategoryCounts,
  type TimelineFilters,
} from "@/lib/forensics/timeline";
import {
  ARTIFACT_KINDS,
  ARTIFACT_PRIVACY_CAVEAT,
  CASE_PRIORITIES,
  CASE_STATUSES,
  CUSTODY_ACTIONS,
  CUSTODY_CAVEAT,
  EVIDENCE_TYPES,
  FORENSIC_CAVEAT,
  INVESTIGATION_TYPES,
  MAX_ARTIFACT_TEXT_BYTES,
  TIMELINE_CATEGORIES,
  type ArtifactEvent,
  type ArtifactKind,
  type ArtifactParseResult,
  type CaseObservation,
  type CasePriority,
  type CaseStatus,
  type CustodyAction,
  type EvidenceRecord,
  type EvidenceType,
  type FileAnalysis,
  type ForensicCase,
  type ForensicState,
  type InvestigationType,
  type TimelineCategory,
} from "@/lib/forensics/types";

type WorkspaceTab = "cases" | "evidence" | "files" | "images" | "artifacts" | "timeline" | "custody" | "report";
type NoticeKind = "success" | "error" | "info";
interface Notice { kind: NoticeKind; text: string }

const TABS: Array<[WorkspaceTab, string, LucideIcon]> = [
  ["cases", "Cases", FolderOpen],
  ["evidence", "Evidence", Database],
  ["files", "File Analyzer", FileSearch],
  ["images", "Image Inspector", Camera],
  ["artifacts", "Artifacts", ScrollText],
  ["timeline", "Timeline", Clock],
  ["custody", "Custody", ShieldCheck],
  ["report", "Report", FileText],
];

const fieldClass =
  "h-10 w-full rounded-md border border-white/[0.08] bg-[#070b10]/80 px-3 font-mono text-[11px] text-[#dfe7e3] outline-none transition-colors placeholder:text-[#77847e] focus:border-[#58d7f7]/40";
const labelClass = "font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]";

function emptyCaseForm() {
  return {
    title: "",
    description: "",
    investigationType: "Incident Response" as InvestigationType,
    priority: "Medium" as CasePriority,
    status: "Open" as CaseStatus,
    examiner: "",
    notes: "",
  };
}

function emptyEvidenceForm() {
  return {
    name: "",
    evidenceType: "File" as EvidenceType,
    source: "",
    notes: "",
    acquiredAt: "",
  };
}

function formatBytes(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(value: string | null | undefined): string {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return value.slice(0, 19).replace("T", " ");
}

function nowIso(): string {
  return new Date().toISOString();
}

function Panel({ title, subtitle, children, testId, className }: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  testId?: string;
  className?: string;
}) {
  return (
    <section className={cn("glass-panel rounded-xl border border-white/[0.08] p-5", className)} data-testid={testId}>
      <div className="mb-4">
        <h2 className="font-mono text-xs uppercase tracking-[.14em] text-[#dfe7e3]">{title}</h2>
        {subtitle && <p className="mt-1.5 text-[11px] leading-5 text-[#77847e]">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function StatCard({ label, value, hint, tone = "cyan", testId }: {
  label: string;
  value: number | string;
  hint?: string;
  tone?: "cyan" | "green" | "amber" | "red";
  testId: string;
}) {
  const toneClass = {
    cyan: "text-[#58d7f7]", green: "text-[#00ff91]", amber: "text-[#ffca8a]", red: "text-[#ff7b72]",
  }[tone];
  return (
    <div className="rounded-lg border border-white/[0.07] bg-[#070b10]/60 px-4 py-3" data-testid={testId}>
      <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">{label}</p>
      <p className={cn("mt-2 font-mono text-2xl font-semibold", toneClass)} data-testid={`${testId}-value`}>{value}</p>
      {hint && <p className="mt-1 text-[10px] text-[#77847e]">{hint}</p>}
    </div>
  );
}

function EmptyState({ title, detail, action, testId }: {
  title: string;
  detail: string;
  action?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="rounded-lg border border-dashed border-white/[0.10] px-5 py-12 text-center" data-testid={testId}>
      <FolderOpen className="mx-auto mb-3 size-7 text-[#58d7f7]/60" />
      <p className="font-mono text-xs uppercase tracking-[.12em] text-[#9ba8a1]">{title}</p>
      <p className="mx-auto mt-2 max-w-xl text-[11px] leading-5 text-[#77847e]">{detail}</p>
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

function InfoRow({ label, value, testId }: { label: string; value: ReactNode; testId?: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-white/[0.05] py-2 last:border-0" data-testid={testId}>
      <span className={labelClass}>{label}</span>
      <span className="break-words font-mono text-[11px] text-[#dfe7e3]">{value || "—"}</span>
    </div>
  );
}

function InvestigationLinks({ values, testId }: { values: string[]; testId?: string }) {
  const links = values.flatMap((value) => artifactInvestigationLinks(value)).slice(0, 8);
  if (!links.length) return <span className="text-[10px] text-[#77847e]">No enrichment link for this value</span>;
  return (
    <div className="flex flex-wrap gap-1.5" data-testid={testId}>
      {links.map((link) => (
        <Link key={link.id} href={link.href} className="inline-flex items-center gap-1 rounded border border-[#58d7f7]/25 bg-[#58d7f7]/[0.04] px-2 py-1 font-mono text-[9px] text-[#58d7f7] hover:border-[#58d7f7]/60">
          {link.module} <ExternalLink size={9} />
        </Link>
      ))}
    </div>
  );
}

function HashLinks({ hash, testId }: { hash: string; testId?: string }) {
  const links = hashInvestigationLinks(hash);
  if (!links.length) return <span className="text-[10px] text-[#77847e]">Enter a valid SHA-256 hash to enable handoff links</span>;
  return (
    <div className="flex flex-wrap gap-1.5" data-testid={testId}>
      {links.map((link) => (
        <Link key={link.id} href={link.href} className="inline-flex items-center gap-1 rounded border border-[#00ff91]/25 bg-[#00ff91]/[0.04] px-2 py-1 font-mono text-[9px] text-[#00ff91] hover:border-[#00ff91]/60">
          {link.label} <ExternalLink size={9} />
        </Link>
      ))}
    </div>
  );
}

function AnalysisView({ analysis, testId }: { analysis: FileAnalysis; testId?: string }) {
  const exif = analysis.image?.exif;
  return (
    <div className="space-y-4" data-testid={testId}>
      <div className="grid gap-x-6 sm:grid-cols-2">
        <InfoRow label="Original filename" value={safeDisplay(analysis.fileName)} testId="forensics-analysis-filename" />
        <InfoRow label="Extension / MIME" value={`${analysis.extension || "none"} · ${analysis.mimeType} (${analysis.mimeSource})`} />
        <InfoRow label="Size" value={formatBytes(analysis.size)} />
        <InfoRow label="Filesystem modified (not embedded)" value={formatTime(analysis.filesystemModifiedAt)} testId="forensics-analysis-filesystem-time" />
        <InfoRow label="SHA-256" value={<span className="break-all">{analysis.sha256}</span>} testId="forensics-analysis-hash" />
        <InfoRow label="Signatures" value={analysis.signatures.length
          ? analysis.signatures.map((item) => `${item.label} @${item.offset} (${item.bytes})`).join(" · ")
          : "No known signature matched"} testId="forensics-analysis-signatures" />
      </div>
      <HashLinks hash={analysis.sha256} testId="forensics-analysis-links" />
      {analysis.image && (
        <div className="rounded-lg border border-white/[0.07] bg-[#070b10]/60 p-4" data-testid="forensics-analysis-image">
          <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#58d7f7]">
            Image inspection — {analysis.image.format}
          </p>
          <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
            <InfoRow label="Dimensions" value={analysis.image.width && analysis.image.height ? `${analysis.image.width} × ${analysis.image.height} px` : "Not parsed"} />
            <InfoRow label="EXIF block observed" value={analysis.image.exifBlockPresent ? "Yes" : "No"} testId="forensics-analysis-exif-present" />
            <InfoRow label="Camera" value={[exif?.make, exif?.model].filter(Boolean).join(" ") || "Not present"} testId="forensics-analysis-camera" />
            <InfoRow label="Embedded timestamps" value={analysis.image.embeddedTimestampCount || "None observed"} />
            <InfoRow label="DateTimeOriginal" value={exif?.dateTimeOriginal || "Not present"} testId="forensics-analysis-datetime-original" />
            <InfoRow label="GPS" value={exif?.gpsLatitude !== undefined && exif?.gpsLongitude !== undefined
              ? `${exif.gpsLatitude.toFixed(6)}, ${exif.gpsLongitude.toFixed(6)}${exif.gpsAltitude !== undefined ? ` · ${exif.gpsAltitude.toFixed(1)} m` : ""}`
              : "Not present"} testId="forensics-analysis-gps" />
            <InfoRow label="Exposure / aperture / ISO" value={[exif?.exposureTime, exif?.fNumber, exif?.iso].filter(Boolean).join(" · ") || "Not present"} />
            <InfoRow label="Orientation" value={exif?.orientation || "Not present"} />
          </div>
          <ul className="mt-3 space-y-1 text-[10px] leading-5 text-[#77847e]">
            {analysis.image.structureChecks.map((item) => <li key={item}>✓ {item}</li>)}
            {analysis.image.limitations.map((item) => <li key={item}>· {item}</li>)}
          </ul>
        </div>
      )}
      {analysis.pdf && (
        <div className="rounded-lg border border-white/[0.07] bg-[#070b10]/60 p-4" data-testid="forensics-analysis-pdf">
          <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#58d7f7]">PDF document information</p>
          <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
            <InfoRow label="Title" value={analysis.pdf.title} />
            <InfoRow label="Author" value={analysis.pdf.author} />
            <InfoRow label="Subject" value={analysis.pdf.subject} />
            <InfoRow label="Creator / Producer" value={[analysis.pdf.creator, analysis.pdf.producer].filter(Boolean).join(" · ")} />
            <InfoRow label="Creation date" value={analysis.pdf.creationDate} testId="forensics-analysis-pdf-created" />
            <InfoRow label="Modification date" value={analysis.pdf.modDate} />
            <InfoRow label="XMP marker" value={analysis.pdf.xmpPresent ? "Present in scanned bytes" : "Not observed"} />
          </div>
          <p className="mt-3 text-[10px] leading-5 text-[#77847e]">{analysis.pdf.limitation}</p>
        </div>
      )}
      {analysis.integrityNotes.length > 0 && (
        <div className="rounded-lg border border-white/[0.06] p-3" data-testid="forensics-integrity-notes">
          <p className={labelClass}>Integrity observations</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] leading-5 text-[#9ba8a1]">
            {analysis.integrityNotes.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
      )}
      {analysis.warnings.length > 0 && (
        <div className="rounded-lg border border-[#ffca8a]/25 bg-[#ffca8a]/[0.04] p-3" data-testid="forensics-analysis-warnings">
          <p className="font-mono text-[9px] uppercase tracking-[.12em] text-[#ffca8a]">Parser warnings</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] leading-5 text-[#dfe7e3]">
            {analysis.warnings.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ForensicsLab() {
  const [state, setState] = useState<ForensicState>(EMPTY_FORENSIC_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("cases");
  const [activeCaseId, setActiveCaseId] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [storageWarning, setStorageWarning] = useState("");

  const [caseForm, setCaseForm] = useState(emptyCaseForm);
  const [caseModalOpen, setCaseModalOpen] = useState(false);
  const [caseSearch, setCaseSearch] = useState("");
  const [caseStatusFilter, setCaseStatusFilter] = useState<"All" | CaseStatus>("All");
  const [caseSort, setCaseSort] = useState<"updated" | "created" | "title" | "priority">("updated");
  const [observationNote, setObservationNote] = useState("");
  const [observationTime, setObservationTime] = useState("");
  const [caseNotesDraft, setCaseNotesDraft] = useState("");

  const [evidenceForm, setEvidenceForm] = useState(emptyEvidenceForm);
  const [manualHash, setManualHash] = useState("");
  const [selectedEvidenceId, setSelectedEvidenceId] = useState("");
  const [verifyEvidenceId, setVerifyEvidenceId] = useState("");
  const [fileAnalysis, setFileAnalysis] = useState<FileAnalysis | null>(null);
  const [busy, setBusy] = useState(false);

  const [artifactText, setArtifactText] = useState("");
  const [artifactName, setArtifactName] = useState("artifact-export.txt");
  const [artifactKind, setArtifactKind] = useState<ArtifactKind>("auto");
  const [assumedYear, setAssumedYear] = useState(String(new Date().getUTCFullYear()));
  const [artifactResult, setArtifactResult] = useState<ArtifactParseResult | null>(null);

  const [timelineFilters, setTimelineFilters] = useState<TimelineFilters>(EMPTY_TIMELINE_FILTERS);
  const [custodyEvidenceId, setCustodyEvidenceId] = useState("");
  const [custodyForm, setCustodyForm] = useState({
    action: "Received" as CustodyAction,
    receivedBy: "",
    previousCustodian: "",
    newCustodian: "",
    occurredAt: "",
    notes: "",
  });
  const [custodyStatus, setCustodyStatus] = useState<CustodyVerification | null>(null);

  const notify = useCallback((kind: NoticeKind, text: string) => setNotice({ kind, text }), []);

  useEffect(() => {
    const loaded = readLocalState();
    setState(loaded);
    setActiveCaseId((current) => current || loaded.cases[0]?.id || "");
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const error = writeLocalState(state);
    setStorageWarning(error ?? "");
  }, [state, hydrated]);

  useEffect(() => {
    let cancelled = false;
    if (!state.custody.length) {
      setCustodyStatus({ verified: true, checked: 0, issues: [] });
      return;
    }
    void verifyCustodyChain(state.custody).then((result) => {
      if (!cancelled) setCustodyStatus(result);
    });
    return () => { cancelled = true; };
  }, [state.custody]);

  const activeCase = useMemo(
    () => state.cases.find((item) => item.id === activeCaseId) ?? null,
    [state.cases, activeCaseId],
  );

  useEffect(() => {
    setCaseNotesDraft(activeCase?.notes ?? "");
  }, [activeCase?.id, activeCase?.notes]);
  const caseEvidence = useMemo(
    () => state.evidence.filter((item) => !activeCaseId || item.caseId === activeCaseId),
    [state.evidence, activeCaseId],
  );
  const caseCustody = useMemo(
    () => state.custody.filter((item) => !activeCaseId || item.caseId === activeCaseId),
    [state.custody, activeCaseId],
  );
  const artifactEvents = useMemo<ArtifactEvent[]>(() => artifactResult?.events ?? [], [artifactResult]);
  const timelineEvents = useMemo(
    () => buildTimeline(state, artifactEvents, activeCaseId),
    [state, artifactEvents, activeCaseId],
  );
  const visibleTimeline = useMemo(() => filterTimeline(timelineEvents, timelineFilters), [timelineEvents, timelineFilters]);
  const categoryCounts = useMemo(() => timelineCategoryCounts(timelineEvents), [timelineEvents]);

  const visibleCases = useMemo(() => {
    const query = caseSearch.trim().toLowerCase();
    const priorityRank: Record<CasePriority, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };
    return state.cases
      .filter((item) => caseStatusFilter === "All" || item.status === caseStatusFilter)
      .filter((item) => !query || [item.caseId, item.title, item.examiner, item.description, item.notes].join(" ").toLowerCase().includes(query))
      .sort((a, b) => {
        if (caseSort === "title") return a.title.localeCompare(b.title);
        if (caseSort === "priority") return priorityRank[a.priority] - priorityRank[b.priority] || b.updatedAt.localeCompare(a.updatedAt);
        if (caseSort === "created") return b.createdAt.localeCompare(a.createdAt);
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [state.cases, caseSearch, caseStatusFilter, caseSort]);

  const selectedEvidence = useMemo(
    () => state.evidence.find((item) => item.id === selectedEvidenceId) ?? null,
    [state.evidence, selectedEvidenceId],
  );
  const evidenceOptions = caseEvidence.length ? caseEvidence : state.evidence;

  const updateState = useCallback((updater: (previous: ForensicState) => ForensicState) => {
    setState((previous) => updater(previous));
  }, []);

  const addEvidenceFromAnalysis = useCallback((analysis: FileAnalysis, form: ReturnType<typeof emptyEvidenceForm>) => {
    if (!activeCaseId) {
      notify("error", "Create or open a case before adding evidence.");
      return false;
    }
    const evidenceId = createEvidenceId(state.evidence.map((item) => item.evidenceId));
    const record: EvidenceRecord = {
      id: createId(),
      caseId: activeCaseId,
      evidenceId,
      name: form.name.trim() || safeDisplay(analysis.fileName, 180),
      evidenceType: form.evidenceType,
      originalFileName: analysis.fileName,
      fileSize: analysis.size,
      fileFormat: analysis.extension.toUpperCase() || analysis.mimeType,
      mimeType: analysis.mimeType,
      sha256: analysis.sha256,
      acquiredAt: form.acquiredAt ? new Date(form.acquiredAt).toISOString() : nowIso(),
      source: form.source.trim(),
      notes: form.notes.trim(),
      verification: "computed_locally",
      verificationDetail: "SHA-256 calculated in this browser at intake. No independent reference hash was compared.",
      analysis,
      simulated: false,
      createdAt: nowIso(),
    };
    updateState((previous) => ({ ...previous, evidence: [...previous.evidence, record] }));
    setSelectedEvidenceId(record.id);
    notify("success", `Evidence ${evidenceId} added with a locally computed SHA-256.`);
    return true;
  }, [activeCaseId, notify, state.evidence, updateState]);

  const handleLoadSample = useCallback(async () => {
    setBusy(true);
    try {
      const sample = await buildSampleForensicState();
      updateState((previous) => mergeForensicStates(previous, sample));
      setActiveCaseId(sample.cases[0].id);
      notify("success", "Simulated case loaded. All sample records are labelled SIMULATED.");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Could not build the simulated case.");
    } finally {
      setBusy(false);
    }
  }, [notify, updateState]);

  const handleCreateCase = () => {
    if (!caseForm.title.trim()) {
      notify("error", "A case title is required.");
      return;
    }
    const timestamp = nowIso();
    const record: ForensicCase = {
      id: createId(),
      caseId: createCaseId(state.cases.map((item) => item.caseId)),
      title: caseForm.title.trim(),
      description: caseForm.description.trim(),
      investigationType: caseForm.investigationType,
      priority: caseForm.priority,
      status: caseForm.status,
      examiner: caseForm.examiner.trim(),
      createdAt: timestamp,
      updatedAt: timestamp,
      notes: caseForm.notes.trim(),
      simulated: false,
    };
    updateState((previous) => ({ ...previous, cases: [record, ...previous.cases] }));
    setActiveCaseId(record.id);
    setCaseForm(emptyCaseForm());
    setCaseModalOpen(false);
    notify("success", `Case ${record.caseId} created locally.`);
  };

  const handleSaveCaseDetails = () => {
    if (!activeCase) return;
    updateState((previous) => ({
      ...previous,
      cases: previous.cases.map((item) => item.id === activeCase.id
        ? { ...item, status: caseForm.status, priority: caseForm.priority, notes: caseNotesDraft, examiner: caseForm.examiner.trim() || item.examiner, updatedAt: nowIso() }
        : item),
    }));
    notify("success", "Case details updated in this browser.");
  };

  const handleAddObservation = () => {
    if (!activeCaseId) {
      notify("error", "Open a case before adding an observation.");
      return;
    }
    if (!observationNote.trim()) {
      notify("error", "Enter an observation before saving.");
      return;
    }
    const timestamp = observationTime ? new Date(observationTime).toISOString() : nowIso();
    const observation: CaseObservation = {
      id: createId(),
      caseId: activeCaseId,
      occurredAt: timestamp,
      author: activeCase?.examiner || "Analyst",
      note: observationNote.trim(),
      sourceReference: "Manual analyst observation",
      createdAt: nowIso(),
      simulated: false,
    };
    updateState((previous) => ({ ...previous, observations: [...previous.observations, observation] }));
    setObservationNote("");
    setObservationTime("");
    notify("success", "Observation added to the case timeline.");
  };

  const handleAnalyzeUploadedFile = async (file: File | undefined, mode: "inspect" | "evidence" | "image") => {
    if (!file) return;
    setBusy(true);
    try {
      const hashed = await hashFile(file);
      const analysis = await analyzeFile(file, hashed.bytes, hashed.sha256);
      setFileAnalysis(analysis);
      if (mode === "evidence") {
        addEvidenceFromAnalysis(analysis, evidenceForm);
      } else if (mode === "inspect") {
        notify("success", "File inspected locally. No content was executed or uploaded.");
      } else {
        notify("success", analysis.image
          ? "Image metadata inspection complete."
          : "File inspected, but no supported image structure was recognized.");
      }
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "File analysis failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleManualEvidence = () => {
    if (!activeCaseId) {
      notify("error", "Create or open a case before adding evidence.");
      return;
    }
    if (!evidenceForm.name.trim()) {
      notify("error", "Evidence name is required.");
      return;
    }
    if (!isSha256(manualHash)) {
      notify("error", "Enter a complete 64-character hexadecimal SHA-256 hash.");
      return;
    }
    if (evidenceForm.acquiredAt && Number.isNaN(Date.parse(evidenceForm.acquiredAt))) {
      notify("error", "Acquisition timestamp is not a valid date and time.");
      return;
    }
    const evidenceId = createEvidenceId(state.evidence.map((item) => item.evidenceId));
    const record: EvidenceRecord = {
      id: createId(),
      caseId: activeCaseId,
      evidenceId,
      name: evidenceForm.name.trim(),
      evidenceType: evidenceForm.evidenceType,
      originalFileName: "",
      fileSize: null,
      fileFormat: "Reference hash",
      mimeType: "unknown",
      sha256: normalizeSha256(manualHash),
      acquiredAt: evidenceForm.acquiredAt ? new Date(evidenceForm.acquiredAt).toISOString() : nowIso(),
      source: evidenceForm.source.trim(),
      notes: evidenceForm.notes.trim(),
      verification: "not_checked",
      verificationDetail: "Manually recorded reference hash. No bytes were supplied and no computed hash was compared.",
      analysis: null,
      simulated: false,
      createdAt: nowIso(),
    };
    updateState((previous) => ({ ...previous, evidence: [...previous.evidence, record] }));
    setSelectedEvidenceId(record.id);
    setManualHash("");
    notify("success", `Evidence ${evidenceId} added from a manually recorded SHA-256. Hash links are manual only.`);
  };

  const handleVerifyEvidence = async (file: File | undefined) => {
    if (!file || !verifyEvidenceId) return;
    const target = state.evidence.find((item) => item.id === verifyEvidenceId);
    if (!target) {
      notify("error", "Select an evidence record to verify.");
      return;
    }
    setBusy(true);
    try {
      const hashed = await hashFile(file);
      const result = compareHashes(target.sha256, hashed.sha256);
      updateState((previous) => ({
        ...previous,
        evidence: previous.evidence.map((item) => item.id === target.id ? {
          ...item,
          verification: result,
          verificationDetail: result === "match"
            ? `Uploaded file hash matches the recorded SHA-256 (${formatSha256(hashed.sha256)}) at this check.`
            : result === "mismatch"
              ? `Uploaded file hash differs from the recorded SHA-256 (observed ${formatSha256(hashed.sha256)}).`
              : "The recorded or observed hash is not a valid SHA-256 value.",
        } : item),
      }));
      notify(result === "match" ? "success" : "error", result === "match"
        ? "Byte-for-byte hash match. This does not establish authenticity."
        : "Hash comparison did not match; investigate before drawing conclusions.");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleParseArtifact = useCallback((text: string, name: string, kind: ArtifactKind) => {
    if (!text.trim()) {
      notify("error", "Paste or load an artifact export before parsing.");
      return;
    }
    if (new TextEncoder().encode(text).byteLength > MAX_ARTIFACT_TEXT_BYTES) {
      notify("error", `Artifact text exceeds the ${Math.round(MAX_ARTIFACT_TEXT_BYTES / (1024 * 1024))} MB browser limit.`);
      return;
    }
    const result = parseArtifactText(text, safeDisplay(name || "artifact-export", 120), kind, {
      assumedYear: Number.parseInt(assumedYear, 10) || new Date().getUTCFullYear(),
    });
    setArtifactResult(result);
    notify("success", `Parsed ${result.events.length} event${result.events.length === 1 ? "" : "s"} from ${result.kind}.`);
  }, [assumedYear, notify]);

  const handleArtifactFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_ARTIFACT_TEXT_BYTES) {
      notify("error", `Artifact file exceeds the ${Math.round(MAX_ARTIFACT_TEXT_BYTES / (1024 * 1024))} MB text limit.`);
      return;
    }
    try {
      const text = await file.text();
      setArtifactText(text);
      setArtifactName(safeDisplay(file.name, 120));
      setArtifactKind(detectArtifactKind(file.name, text));
      handleParseArtifact(text, file.name, detectArtifactKind(file.name, text));
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Could not read the artifact export.");
    }
  };

  const handleSaveArtifactEvents = () => {
    if (!artifactEvents.length) {
      notify("error", "Parse an artifact before saving events.");
      return;
    }
    if (!activeCaseId) {
      notify("error", "Open a case before saving artifact events.");
      return;
    }
    const observations: CaseObservation[] = artifactEvents.slice(0, 100).map((item, index) => ({
      id: createId(),
      caseId: activeCaseId,
      occurredAt: item.timestamp || nowIso(),
      author: "Artifact parser",
      note: `${item.title}${item.detail ? ` — ${item.detail}` : ""}`,
      sourceReference: `${item.sourceReference} (${item.category})`,
      createdAt: nowIso(),
      simulated: false,
    }));
    updateState((previous) => ({ ...previous, observations: [...previous.observations, ...observations] }));
    notify("success", `Saved ${observations.length} artifact events as analyst observations.`);
  };

  const handleAddCustody = async () => {
    if (!custodyEvidenceId) {
      notify("error", "Select an evidence item for the custody entry.");
      return;
    }
    const previous = state.custody
      .filter((item) => item.evidenceId === custodyEvidenceId)
      .sort((a, b) => b.sequence - a.sequence)[0];
    try {
      const entry = await createCustodyEntry({
        caseId: activeCaseId || state.evidence.find((item) => item.id === custodyEvidenceId)?.caseId || "",
        evidenceId: custodyEvidenceId,
        action: custodyForm.action,
        receivedBy: custodyForm.receivedBy.trim(),
        previousCustodian: custodyForm.previousCustodian.trim(),
        newCustodian: custodyForm.newCustodian.trim(),
        occurredAt: custodyForm.occurredAt ? new Date(custodyForm.occurredAt).toISOString() : nowIso(),
        notes: custodyForm.notes.trim(),
      }, { id: createId(), createdAt: nowIso(), previous });
      updateState((previousState) => ({ ...previousState, custody: [...previousState.custody, entry] }));
      setCustodyForm({ action: "Received", receivedBy: "", previousCustodian: "", newCustodian: "", occurredAt: "", notes: "" });
      notify("success", `Custody entry #${entry.sequence} appended; it cannot be edited or deleted in this workspace.`);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Could not append custody entry.");
    }
  };

  const handleExportCsv = (kind: "cases" | "evidence" | "custody" | "timeline") => {
    const map = {
      cases: () => downloadCsv("forensic-cases.csv", casesToCsv(state.cases, state.evidence)),
      evidence: () => downloadCsv("forensic-evidence.csv", evidenceToCsv(caseEvidence)),
      custody: () => downloadCsv("forensic-custody.csv", custodyToCsv(caseCustody)),
      timeline: () => downloadCsv("forensic-timeline.csv", timelineToCsv(visibleTimeline)),
    };
    map[kind]();
    notify("success", `${kind} CSV exported with formula-injection neutralization.`);
  };

  const timelineCaseEvents = timelineEvents.filter((item) => !activeCaseId || item.caseId === activeCaseId);

  const renderCasesTab = () => (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard testId="forensics-stat-cases" label="Cases" value={state.cases.length} hint="Stored in this browser only" />
        <StatCard testId="forensics-stat-evidence" label="Evidence" value={state.evidence.length} hint="Metadata snapshots, never file bytes" tone="green" />
        <StatCard testId="forensics-stat-timeline" label="Timeline events" value={timelineEvents.length} hint="Across all available sources" tone="amber" />
        <StatCard testId="forensics-stat-custody" label="Custody records" value={state.custody.length} hint="Append-only local view" tone="cyan" />
      </div>

      <Panel title="Simulated workflow" subtitle="Explore the full workflow without uploading any real evidence.">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="sm" onClick={() => void handleLoadSample()} disabled={busy} data-testid="forensics-sample-load">
            <ShieldCheck size={12} /> Load simulated case
          </Button>
          {SAMPLE_FILES.map((file, index) => (
            <Button key={file.name} variant="outline" size="sm" onClick={() => downloadSampleFile(file)} data-testid={`forensics-sample-download-${index}`}>
              <Download size={11} /> {file.name}
            </Button>
          ))}
        </div>
        <p className="mt-3 text-[10px] leading-5 text-[#77847e]">{SAMPLE_CASE_NOTE}</p>
      </Panel>

      <Panel title="Case dashboard" subtitle="Search, sort, and filter locally stored investigation cases.">
        <div className="mb-4 grid gap-3 md:grid-cols-[1.4fr_0.8fr_0.8fr]">
          <Input id="forensics-case-search" label="Search cases" placeholder="Case ID, title, examiner, notes" value={caseSearch} onChange={(event) => setCaseSearch(event.target.value)} data-testid="forensics-case-search" />
          <div className="flex flex-col gap-1.5">
            <span className={labelClass}>Status filter</span>
            <select className={fieldClass} value={caseStatusFilter} onChange={(event) => setCaseStatusFilter(event.target.value as "All" | CaseStatus)} data-testid="forensics-case-status-filter">
              <option value="All">All statuses</option>
              {CASE_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={labelClass}>Sort by</span>
            <select className={fieldClass} value={caseSort} onChange={(event) => setCaseSort(event.target.value as typeof caseSort)} data-testid="forensics-case-sort">
              <option value="updated">Recently updated</option>
              <option value="created">Newest created</option>
              <option value="title">Title A–Z</option>
              <option value="priority">Priority</option>
            </select>
          </div>
        </div>
        <div className="mb-4 flex justify-end">
          <Button variant="primary" size="sm" onClick={() => setCaseModalOpen(true)} data-testid="forensics-case-create">
            <Plus size={12} /> New case
          </Button>
        </div>
        {visibleCases.length === 0 ? (
          <EmptyState title="No cases match" detail="Create a case, adjust filters, or load the clearly labelled simulated case." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left">
              <thead>
                <tr className="border-b border-white/[0.08] font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">
                  <th className="py-2">Case ID</th><th className="py-2">Title</th><th className="py-2">Type</th>
                  <th className="py-2">Priority</th><th className="py-2">Status</th><th className="py-2">Evidence</th><th className="py-2">Updated</th>
                </tr>
              </thead>
              <tbody>
                {visibleCases.map((item) => (
                  <tr key={item.id} className="border-b border-white/[0.04] text-[11px]" data-testid="forensics-case-row">
                    <td className="py-3 font-mono text-[#58d7f7]">{item.caseId}</td>
                    <td className="py-3 text-[#dfe7e3]">
                      <button type="button" onClick={() => { setActiveCaseId(item.id); setActiveTab("cases"); }} className="text-left hover:text-[#00ff91]" data-testid={`forensics-case-open-${item.id}`}>
                        {item.title}
                      </button>
                      {item.simulated && <span className="ml-2 font-mono text-[8px] text-[#ffca8a]">SIMULATED</span>}
                    </td>
                    <td className="py-3 text-[#9ba8a1]">{item.investigationType}</td>
                    <td className="py-3"><Badge variant={item.priority === "Critical" ? "critical" : item.priority === "High" ? "high" : item.priority === "Medium" ? "medium" : "low"}>{item.priority}</Badge></td>
                    <td className="py-3"><Badge variant={item.status === "Closed" ? "success" : item.status === "Active" ? "info" : "default"}>{item.status}</Badge></td>
                    <td className="py-3 font-mono text-[#9ba8a1]">{state.evidence.filter((evidence) => evidence.caseId === item.id).length}</td>
                    <td className="py-3 font-mono text-[#77847e]">{formatTime(item.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {activeCase ? (
        <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
          <Panel title={`Case details — ${activeCase.caseId}`} subtitle="Only status, priority, examiner, and notes are editable.">
            <div className="grid gap-3 sm:grid-cols-2">
              <InfoRow label="Title" value={activeCase.title} testId="forensics-case-title" />
              <InfoRow label="Investigation type" value={activeCase.investigationType} />
              <InfoRow label="Created" value={formatTime(activeCase.createdAt)} />
              <InfoRow label="Examiner" value={activeCase.examiner || "Not recorded"} />
              <InfoRow label="Evidence count" value={state.evidence.filter((item) => item.caseId === activeCase.id).length} />
              <InfoRow label="Case timeline entries" value={state.observations.filter((item) => item.caseId === activeCase.id).length} />
            </div>
            <p className="mt-4 text-[11px] leading-6 text-[#9ba8a1]">{activeCase.description || "No description recorded."}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <span className={labelClass}>Status</span>
                <select className={fieldClass} value={caseForm.status} onChange={(event) => setCaseForm((form) => ({ ...form, status: event.target.value as CaseStatus }))}>
                  {CASE_STATUSES.map((status) => <option key={status}>{status}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className={labelClass}>Priority</span>
                <select className={fieldClass} value={caseForm.priority} onChange={(event) => setCaseForm((form) => ({ ...form, priority: event.target.value as CasePriority }))}>
                  {CASE_PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}
                </select>
              </div>
              <Input id="forensics-case-examiner" label="Examiner" value={caseForm.examiner} placeholder={activeCase.examiner || "Analyst name"} onChange={(event) => setCaseForm((form) => ({ ...form, examiner: event.target.value }))} />
            </div>
            <div className="mt-3">
              <Textarea id="forensics-case-notes" label="Investigation notes" value={caseNotesDraft} onChange={(event) => setCaseNotesDraft(event.target.value)} />
            </div>
            <div className="mt-3 flex justify-end">
              <Button variant="outline" size="sm" onClick={handleSaveCaseDetails} data-testid="forensics-case-save">Save case details</Button>
            </div>
          </Panel>
          <Panel title="Add analyst observation" subtitle="Creates a dated case-timeline entry. Source references should be explicit.">
            <div className="space-y-3">
              <Input id="forensics-observation-time" label="Observed at (ISO, optional)" placeholder="2026-11-26T09:30:00Z" value={observationTime} onChange={(event) => setObservationTime(event.target.value)} />
              <Textarea id="forensics-observation-note" label="Observation" placeholder="Describe what was observed and its source" value={observationNote} onChange={(event) => setObservationNote(event.target.value)} />
              <div className="flex justify-end">
                <Button variant="primary" size="sm" onClick={handleAddObservation} data-testid="forensics-observation-add"><Plus size={12} /> Add to timeline</Button>
              </div>
            </div>
          </Panel>
        </div>
      ) : (
        <EmptyState title="No case open" detail="Select a case row or create a new case to see case details and add observations." />
      )}
    </div>
  );

  const renderEvidenceTab = () => (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <Panel title="Add evidence from a file" subtitle="Bytes are read locally, hashed with Web Crypto, and never persisted or uploaded.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input id="forensics-evidence-name" label="Evidence name" placeholder="e.g. Workstation note" value={evidenceForm.name} onChange={(event) => setEvidenceForm((form) => ({ ...form, name: event.target.value }))} />
            <div className="flex flex-col gap-1.5">
              <span className={labelClass}>Evidence type</span>
              <select className={fieldClass} value={evidenceForm.evidenceType} onChange={(event) => setEvidenceForm((form) => ({ ...form, evidenceType: event.target.value as EvidenceType }))}>
                {EVIDENCE_TYPES.map((type) => <option key={type}>{type}</option>)}
              </select>
            </div>
            <Input id="forensics-evidence-source" label="Evidence source" placeholder="System, location, or custodian" value={evidenceForm.source} onChange={(event) => setEvidenceForm((form) => ({ ...form, source: event.target.value }))} />
            <Input id="forensics-evidence-acquired" label="Acquisition timestamp (ISO, optional)" placeholder="2026-11-26T09:00:00Z" value={evidenceForm.acquiredAt} onChange={(event) => setEvidenceForm((form) => ({ ...form, acquiredAt: event.target.value }))} />
          </div>
          <div className="mt-3">
            <Textarea id="forensics-evidence-notes" label="Examiner notes" value={evidenceForm.notes} onChange={(event) => setEvidenceForm((form) => ({ ...form, notes: event.target.value }))} />
          </div>
          <div className="mt-4 rounded-lg border border-dashed border-white/[0.12] p-4">
            <Input id="forensics-evidence-file" type="file" label="Supported file upload (25 MB limit)" onChange={(event) => void handleAnalyzeUploadedFile(event.target.files?.[0], "evidence")} data-testid="forensics-evidence-file-input" />
            <p className="mt-2 text-[10px] leading-5 text-[#77847e]">
              Any file type may be inspected, but only documented signatures, image EXIF, and PDF information fields are interpreted.
            </p>
          </div>
          <div className="mt-3 rounded-lg border border-[#58d7f7]/15 bg-[#58d7f7]/[0.02] p-4">
            <Input
              id="forensics-evidence-manual-hash"
              label="Or add a reference hash manually (64 hex characters)"
              placeholder="SHA-256 supplied by another tool"
              value={manualHash}
              maxLength={64}
              onChange={(event) => setManualHash(event.target.value)}
              data-testid="forensics-evidence-manual-hash"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <HashLinks hash={manualHash} testId="forensics-evidence-manual-links" />
              <Button variant="outline" size="sm" onClick={handleManualEvidence} data-testid="forensics-evidence-manual-add">
                <Plus size={11} /> Add reference hash
              </Button>
            </div>
          </div>
          {busy && <p className="mt-3 font-mono text-[10px] text-[#58d7f7]">Reading and hashing locally…</p>}
        </Panel>
        <Panel title="Hash verification" subtitle="Compare a re-uploaded file against a recorded hash. This is a byte comparison, not authenticity.">
          <div className="space-y-3">
            <div className="flex flex-col gap-1.5">
              <span className={labelClass}>Evidence record</span>
              <select className={fieldClass} value={verifyEvidenceId} onChange={(event) => setVerifyEvidenceId(event.target.value)} data-testid="forensics-evidence-verify-select">
                <option value="">Select evidence</option>
                {state.evidence.map((item) => <option key={item.id} value={item.id}>{item.evidenceId} — {item.name}</option>)}
              </select>
            </div>
            {selectedEvidence && (
              <div className="rounded border border-white/[0.06] p-3">
                <p className={labelClass}>Recorded SHA-256</p>
                <p className="mt-1 break-all font-mono text-[10px] text-[#dfe7e3]">{selectedEvidence.sha256}</p>
                <p className="mt-2 font-mono text-[10px] text-[#58d7f7]" data-testid="forensics-verification-status">
                  {selectedEvidence.verification} — {selectedEvidence.verificationDetail}
                </p>
              </div>
            )}
            <Input id="forensics-evidence-verify-file" type="file" label="Re-upload same file for comparison" onChange={(event) => void handleVerifyEvidence(event.target.files?.[0])} data-testid="forensics-evidence-verify-input" />
          </div>
        </Panel>
      </div>

      <Panel title="Evidence inventory" subtitle="Metadata snapshots only. File bytes are discarded when the tab or page is closed.">
        <div className="mb-3 flex justify-end">
          <Button variant="outline" size="sm" onClick={() => handleExportCsv("evidence")} data-testid="forensics-evidence-export"><Download size={11} /> Export CSV</Button>
        </div>
        {caseEvidence.length === 0 ? (
          <EmptyState title="No evidence in this case" detail="Upload a file above, load the simulated case, or open another case." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left">
              <thead>
                <tr className="border-b border-white/[0.08] font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">
                  <th className="py-2">Evidence ID</th><th className="py-2">Name</th><th className="py-2">Original file</th>
                  <th className="py-2">Size</th><th className="py-2">SHA-256</th><th className="py-2">Verification</th><th className="py-2">Acquired</th>
                </tr>
              </thead>
              <tbody>
                {caseEvidence.map((item) => (
                  <tr key={item.id} className="border-b border-white/[0.04] text-[11px]" data-testid="forensics-evidence-row">
                    <td className="py-3 font-mono text-[#58d7f7]">{item.evidenceId}{item.simulated && <span className="ml-1 text-[8px] text-[#ffca8a]">SIM</span>}</td>
                    <td className="py-3 text-[#dfe7e3]">
                      <button type="button" onClick={() => setSelectedEvidenceId(item.id)} className="text-left hover:text-[#00ff91]">{item.name}</button>
                    </td>
                    <td className="py-3 font-mono text-[#9ba8a1]">{item.originalFileName || "—"}</td>
                    <td className="py-3 font-mono text-[#9ba8a1]">{formatBytes(item.fileSize)}</td>
                    <td className="py-3 font-mono text-[10px] text-[#dfe7e3]">{formatSha256(item.sha256)}</td>
                    <td className="py-3"><Badge variant={item.verification === "match" ? "success" : item.verification === "mismatch" ? "danger" : item.verification === "computed_locally" ? "info" : "default"}>{item.verification}</Badge></td>
                    <td className="py-3 font-mono text-[#77847e]">{formatTime(item.acquiredAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Modal isOpen={Boolean(selectedEvidence)} onClose={() => setSelectedEvidenceId("")} title="EVIDENCE DETAIL">
        {selectedEvidence && (
          <div className="space-y-4" data-testid="forensics-evidence-detail">
            <div className="grid gap-x-6 sm:grid-cols-2">
              <InfoRow label="Evidence ID" value={selectedEvidence.evidenceId} />
              <InfoRow label="Type" value={selectedEvidence.evidenceType} />
              <InfoRow label="Original filename" value={selectedEvidence.originalFileName} />
              <InfoRow label="Size / format" value={`${formatBytes(selectedEvidence.fileSize)} · ${selectedEvidence.fileFormat}`} />
              <InfoRow label="Source" value={selectedEvidence.source} />
              <InfoRow label="Acquired" value={formatTime(selectedEvidence.acquiredAt)} />
            </div>
            <div className="rounded border border-white/[0.06] p-3">
              <p className={labelClass}>SHA-256</p>
              <p className="mt-1 break-all font-mono text-[10px] text-[#00ff91]">{selectedEvidence.sha256}</p>
              <p className="mt-2 text-[10px] leading-5 text-[#77847e]">{selectedEvidence.verificationDetail}</p>
            </div>
            <HashLinks hash={selectedEvidence.sha256} testId="forensics-evidence-links" />
            {selectedEvidence.notes && <p className="text-[11px] leading-6 text-[#9ba8a1]">{selectedEvidence.notes}</p>}
            <p className="text-[10px] leading-5 text-[#ffca8a]">{FORENSIC_CAVEAT}</p>
          </div>
        )}
      </Modal>
    </div>
  );

  const renderFilesTab = () => (
    <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
      <Panel title="File metadata analyzer" subtitle="Local signature, MIME, size, timestamp, SHA-256, EXIF, and PDF information inspection.">
        <Input id="forensics-file-input" type="file" label="Select any file (25 MB limit)" onChange={(event) => void handleAnalyzeUploadedFile(event.target.files?.[0], "inspect")} data-testid="forensics-file-input" />
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => fileAnalysis && addEvidenceFromAnalysis(fileAnalysis, evidenceForm)} disabled={!fileAnalysis} data-testid="forensics-file-add-evidence">Add to evidence inventory</Button>
          <Button variant="ghost" size="sm" onClick={() => setFileAnalysis(null)} disabled={!fileAnalysis}>Clear analysis</Button>
        </div>
        {busy && <p className="mt-3 font-mono text-[10px] text-[#58d7f7]">Analyzing locally…</p>}
        <div className="mt-5 rounded-lg border border-white/[0.06] p-3">
          <p className={labelClass}>Parsing boundary</p>
          <p className="mt-2 text-[10px] leading-5 text-[#77847e]">
            Files are read as bytes only. Uploaded content is never executed, rendered as active HTML, or sent to an external service.
            Unknown formats are reported rather than guessed.
          </p>
        </div>
      </Panel>
      <Panel title="Analysis result" subtitle="Filesystem timestamps and embedded metadata are displayed as separate sources.">
        {fileAnalysis
          ? <AnalysisView analysis={fileAnalysis} testId="forensics-file-analysis" />
          : <EmptyState title="No file analyzed" detail="Choose a file to inspect its locally observable metadata." />}
      </Panel>
    </div>
  );

  const renderImagesTab = () => (
    <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
      <Panel title="Image metadata inspector" subtitle="JPEG, PNG eXIf, WebP EXIF, TIFF, GIF, and BMP structure checks.">
        <Input id="forensics-image-input" type="file" accept="image/jpeg,image/png,image/webp,image/tiff,image/gif,image/bmp" label="Select a supported image (25 MB limit)" onChange={(event) => void handleAnalyzeUploadedFile(event.target.files?.[0], "image")} data-testid="forensics-image-input" />
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => fileAnalysis && addEvidenceFromAnalysis(fileAnalysis, { ...evidenceForm, evidenceType: "File" })} disabled={!fileAnalysis}>Add image as evidence</Button>
        </div>
        <div className="mt-5 space-y-2 text-[10px] leading-5 text-[#77847e]">
          <p>· EXIF camera, dimensions, timestamps, and GPS are reported only when observed.</p>
          <p>· No pixel-level manipulation detection or authenticity conclusion is made.</p>
          <p>· Missing EXIF does not prove metadata removal; producers and formats vary.</p>
        </div>
      </Panel>
      <Panel title="Image inspection result" testId="forensics-image-result" subtitle="Embedded metadata is producer-controlled and is not correlated with filesystem timestamps.">
        {fileAnalysis
          ? <AnalysisView analysis={fileAnalysis} testId="forensics-image-analysis" />
          : <EmptyState title="No image inspected" detail="Load a supported image to view bounded EXIF and structural metadata." />}
      </Panel>
    </div>
  );

  const renderArtifactsTab = () => (
    <div className="space-y-5">
      <Panel title="Artifact parser workspace" subtitle={ARTIFACT_PRIVACY_CAVEAT}>
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
          <div className="space-y-3">
            <Input id="forensics-artifact-input" type="file" label="Load a text/JSON/CSV/XML export (8 MB limit)" onChange={(event) => void handleArtifactFile(event.target.files?.[0])} data-testid="forensics-artifact-input" />
            <Input id="forensics-artifact-name" label="Source name" value={artifactName} onChange={(event) => setArtifactName(event.target.value)} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span className={labelClass}>Artifact type</span>
                <select className={fieldClass} value={artifactKind} onChange={(event) => setArtifactKind(event.target.value as ArtifactKind)} data-testid="forensics-artifact-kind">
                  {ARTIFACT_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
                </select>
              </div>
              <Input id="forensics-artifact-year" label="Assumed syslog year" value={assumedYear} onChange={(event) => setAssumedYear(event.target.value)} data-testid="forensics-artifact-year" />
            </div>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_ARTIFACTS.map((sample, index) => (
                <Button key={sample.name} variant="outline" size="sm" onClick={() => {
                  setArtifactText(sample.content);
                  setArtifactName(sample.name);
                  setArtifactKind(sample.kind);
                  handleParseArtifact(sample.content, sample.name, sample.kind);
                }} data-testid={`forensics-artifact-sample-${index}`}>{sample.label}</Button>
              ))}
            </div>
          </div>
          <div className="space-y-3">
            <Textarea id="forensics-artifact-text" label="Export content" value={artifactText} onChange={(event) => setArtifactText(event.target.value)} className="min-h-[260px]" />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="primary" size="sm" onClick={() => handleParseArtifact(artifactText, artifactName, artifactKind)} data-testid="forensics-artifact-parse">Parse export</Button>
              <Button variant="outline" size="sm" onClick={handleSaveArtifactEvents} disabled={!artifactEvents.length} data-testid="forensics-artifact-save">Save events to case timeline</Button>
            </div>
          </div>
        </div>
      </Panel>

      {artifactResult && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard testId="forensics-artifact-events" label="Parsed events" value={artifactResult.events.length} />
            <StatCard testId="forensics-artifact-warnings" label="Warnings" value={artifactResult.warnings.length} tone="amber" />
            <StatCard testId="forensics-artifact-placed" label="Chronologically placed" value={artifactResult.events.filter((item) => item.timestamp).length} tone="green" />
          </div>
          <Panel title={`Parsed events — ${artifactResult.kind}`} subtitle="Unparseable values are retained with explicit uncertainty rather than discarded silently.">
            {artifactResult.warnings.length > 0 && (
              <ul className="mb-4 list-disc space-y-1 pl-4 text-[10px] leading-5 text-[#ffca8a]" data-testid="forensics-artifact-parse-warnings">
                {artifactResult.warnings.map((item) => <li key={item}>{item}</li>)}
              </ul>
            )}
            {artifactResult.events.length === 0 ? (
              <EmptyState title="No events parsed" detail="The selected parser found no matching records. Try another artifact type." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[960px] text-left">
                  <thead>
                    <tr className="border-b border-white/[0.08] font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">
                      <th className="py-2">UTC</th><th className="py-2">Category</th><th className="py-2">Event</th><th className="py-2">Source reference</th><th className="py-2">Timezone</th>
                    </tr>
                  </thead>
                  <tbody>
                    {artifactResult.events.slice(0, 120).map((item) => (
                      <tr key={item.id} className="border-b border-white/[0.04] text-[11px]" data-testid="forensics-artifact-event-row">
                        <td className="py-3 font-mono text-[#58d7f7]">{formatTime(item.timestamp) || item.rawTimestamp || "Unplaced"}</td>
                        <td className="py-3 text-[#9ba8a1]">{item.category}</td>
                        <td className="py-3 text-[#dfe7e3]">
                          {item.title}
                          {item.detail && <span className="block text-[10px] text-[#77847e]">{item.detail}</span>}
                          <InvestigationLinks values={[item.detail, ...item.fields.map((field) => field.value)].filter((value) => /^[a-fA-F0-9]{64}$|https?:\/\//.test(value)).slice(0, 2)} />
                        </td>
                        <td className="py-3 font-mono text-[10px] text-[#9ba8a1]">{item.sourceReference}</td>
                        <td className="py-3 text-[10px] text-[#77847e]">{item.timezone}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-4 rounded-lg border border-white/[0.06] p-3">
              <p className={labelClass}>Unsupported formats and boundaries</p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] leading-5 text-[#77847e]">
                {artifactResult.unsupportedNotes.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
          </Panel>
        </>
      )}
    </div>
  );

  const renderTimelineTab = () => (
    <div className="space-y-5">
      <Panel title="Timeline reconstruction" subtitle="Chronological sorting is UTC-normalized. Original raw values, timezone assumptions, and uncertainty remain visible.">
        <div className="grid gap-3 md:grid-cols-4">
          <Input id="forensics-timeline-from" label="From date (UTC)" type="date" value={timelineFilters.from} onChange={(event) => setTimelineFilters((filters) => ({ ...filters, from: event.target.value }))} data-testid="forensics-timeline-from" />
          <Input id="forensics-timeline-to" label="To date (UTC)" type="date" value={timelineFilters.to} onChange={(event) => setTimelineFilters((filters) => ({ ...filters, to: event.target.value }))} data-testid="forensics-timeline-to" />
          <div className="flex flex-col gap-1.5">
            <span className={labelClass}>Event category</span>
            <select className={fieldClass} value={timelineFilters.category} onChange={(event) => setTimelineFilters((filters) => ({ ...filters, category: event.target.value as "All" | TimelineCategory }))} data-testid="forensics-timeline-category">
              <option value="All">All categories</option>
              {TIMELINE_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
            </select>
          </div>
          <Input id="forensics-timeline-query" label="Search events" placeholder="Title, source, reference, uncertainty" value={timelineFilters.query} onChange={(event) => setTimelineFilters((filters) => ({ ...filters, query: event.target.value }))} data-testid="forensics-timeline-query" />
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {categoryCounts.slice(0, 6).map((item) => (
              <Badge key={item.category} variant="secondary">{item.category}: {item.count}</Badge>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={() => downloadCsv("forensic-timeline.csv", timelineToCsv(visibleTimeline))} data-testid="forensics-timeline-export"><Download size={11} /> Export timeline CSV</Button>
        </div>
      </Panel>

      {visibleTimeline.length === 0 ? (
        <EmptyState title="No timeline events" detail="Load a case, upload evidence, parse artifacts, or widen the date filters." />
      ) : (
        <Panel title={`Events (${visibleTimeline.length})`} subtitle="Unplaced events appear last and are excluded from date-range placement.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] text-left">
              <thead>
                <tr className="border-b border-white/[0.08] font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">
                  <th className="py-2">UTC</th><th className="py-2">Category</th><th className="py-2">Event</th><th className="py-2">Source</th><th className="py-2">Reference</th><th className="py-2">Timezone</th><th className="py-2">Uncertainty</th>
                </tr>
              </thead>
              <tbody>
                {visibleTimeline.map((item) => (
                  <tr key={item.id} className="border-b border-white/[0.04] text-[11px] align-top" data-testid="forensics-timeline-row" data-timestamp={item.timestamp ?? ""}>
                    <td className="py-3 font-mono text-[#58d7f7]">{formatTime(item.timestamp) || "Unplaced"}</td>
                    <td className="py-3 text-[#9ba8a1]">{item.category}</td>
                    <td className="py-3 text-[#dfe7e3]">{item.title}{item.simulated && <span className="ml-1 font-mono text-[8px] text-[#ffca8a]">SIM</span>}<span className="block text-[10px] text-[#77847e]">{item.detail}</span></td>
                    <td className="py-3 text-[#9ba8a1]">{item.source}</td>
                    <td className="py-3 font-mono text-[10px] text-[#9ba8a1]">{item.sourceReference}</td>
                    <td className="py-3 text-[10px] text-[#77847e]">{item.timezone}</td>
                    <td className="py-3 text-[10px] text-[#ffca8a]">{item.uncertainty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );

  const renderCustodyTab = () => {
    const evidenceForChain = state.evidence.find((item) => item.id === custodyEvidenceId);
    const chain = state.custody
      .filter((item) => !custodyEvidenceId || item.evidenceId === custodyEvidenceId)
      .slice()
      .sort((a, b) => a.sequence - b.sequence);
    return (
      <div className="space-y-5">
        <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
          <Panel title="Append custody entry" subtitle={CUSTODY_CAVEAT}>
            <div className="space-y-3">
              <div className="flex flex-col gap-1.5">
                <span className={labelClass}>Evidence item</span>
                <select className={fieldClass} value={custodyEvidenceId} onChange={(event) => setCustodyEvidenceId(event.target.value)} data-testid="forensics-custody-evidence">
                  <option value="">All evidence (chain view)</option>
                  {evidenceOptions.map((item) => <option key={item.id} value={item.id}>{item.evidenceId} — {item.name}</option>)}
                </select>
              </div>
              {!evidenceForChain && custodyEvidenceId && <p className="text-[10px] text-[#ffca8a]">Select an evidence item to append a record.</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <span className={labelClass}>Action</span>
                  <select className={fieldClass} value={custodyForm.action} onChange={(event) => setCustodyForm((form) => ({ ...form, action: event.target.value as CustodyAction }))}>
                    {CUSTODY_ACTIONS.map((action) => <option key={action}>{action}</option>)}
                  </select>
                </div>
                <Input id="forensics-custody-time" label="Transfer date/time (ISO, optional)" placeholder="2026-11-26T10:00:00Z" value={custodyForm.occurredAt} onChange={(event) => setCustodyForm((form) => ({ ...form, occurredAt: event.target.value }))} />
                <Input id="forensics-custody-received-by" label="Received by" value={custodyForm.receivedBy} onChange={(event) => setCustodyForm((form) => ({ ...form, receivedBy: event.target.value }))} />
                <Input id="forensics-custody-previous" label="Previous custodian" value={custodyForm.previousCustodian} onChange={(event) => setCustodyForm((form) => ({ ...form, previousCustodian: event.target.value }))} />
                <Input id="forensics-custody-new" label="New custodian" value={custodyForm.newCustodian} onChange={(event) => setCustodyForm((form) => ({ ...form, newCustodian: event.target.value }))} />
              </div>
              <Textarea id="forensics-custody-notes" label="Action notes" value={custodyForm.notes} onChange={(event) => setCustodyForm((form) => ({ ...form, notes: event.target.value }))} />
              <div className="flex justify-end">
                <Button variant="primary" size="sm" onClick={() => void handleAddCustody()} disabled={!evidenceForChain} data-testid="forensics-custody-add"><Plus size={12} /> Append record</Button>
              </div>
            </div>
          </Panel>
          <Panel title="Chain status" subtitle="The check recomputes local hashes only. It cannot attest to identity, clock accuracy, or legal admissibility.">
            <div className="flex flex-wrap items-center gap-3" data-testid="forensics-custody-status">
              {custodyStatus?.verified ? (
                <Badge variant="success"><CheckCircle2 size={11} /> {custodyStatus.checked} local record hashes verified</Badge>
              ) : (
                <Badge variant="danger"><XCircle size={11} /> {(custodyStatus?.issues.length ?? 0)} chain issues</Badge>
              )}
              <Button variant="outline" size="sm" onClick={() => handleExportCsv("custody")}><Download size={11} /> Export CSV</Button>
            </div>
            {custodyStatus?.issues.length ? (
              <ul className="mt-3 list-disc space-y-1 pl-4 text-[10px] text-[#ff7b72]">
                {custodyStatus.issues.map((issue) => <li key={issue}>{issue}</li>)}
              </ul>
            ) : (
              <p className="mt-3 text-[11px] leading-6 text-[#77847e]">
                Each new record references the previous record hash. Existing records have no edit or delete control in this workspace.
              </p>
            )}
          </Panel>
        </div>
        <Panel title="Custody audit history" subtitle="Sequences and hashes are displayed for review; no inline editing is provided.">
          {chain.length === 0 ? (
            <EmptyState title="No custody records" detail="Select an evidence item and append the first received record." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-left">
                <thead>
                  <tr className="border-b border-white/[0.08] font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">
                    <th className="py-2">Evidence</th><th className="py-2">Seq</th><th className="py-2">Action</th><th className="py-2">Occurred</th>
                    <th className="py-2">Previous custodian</th><th className="py-2">New custodian</th><th className="py-2">Previous hash</th><th className="py-2">Record hash</th>
                  </tr>
                </thead>
                <tbody>
                  {chain.map((item) => (
                    <tr key={item.id} className="border-b border-white/[0.04] text-[11px]" data-testid="forensics-custody-row">
                      <td className="py-3 font-mono text-[#58d7f7]">{item.evidenceId}{item.simulated && <span className="ml-1 text-[8px] text-[#ffca8a]">SIM</span>}</td>
                      <td className="py-3 font-mono">{item.sequence}</td>
                      <td className="py-3">{item.action}</td>
                      <td className="py-3 font-mono text-[#9ba8a1]">{formatTime(item.occurredAt)}</td>
                      <td className="py-3 text-[#9ba8a1]">{item.previousCustodian || "—"}</td>
                      <td className="py-3 text-[#dfe7e3]">{item.newCustodian || "—"}</td>
                      <td className="py-3 font-mono text-[9px] text-[#77847e]">{formatSha256(item.previousHash)}</td>
                      <td className="py-3 font-mono text-[9px] text-[#00ff91]">{formatSha256(item.recordHash)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    );
  };

  const renderReportTab = () => {
    const reportEvidence = caseEvidence;
    const reportCustody = caseCustody;
    const reportTimeline = timelineCaseEvents.filter((item) => !timelineFilters.query || filterTimeline([item], { ...timelineFilters, query: timelineFilters.query }).length > 0);
    return (
      <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <Panel title="Investigation report" subtitle="A printable, self-contained HTML report generated from local case records.">
          <div className="space-y-3">
            <InfoRow label="Case" value={activeCase ? `${activeCase.caseId} — ${activeCase.title}` : "No case selected"} testId="forensics-report-case" />
            <InfoRow label="Evidence items" value={reportEvidence.length} />
            <InfoRow label="Timeline events" value={reportTimeline.length} />
            <InfoRow label="Custody entries" value={reportCustody.length} />
            <InfoRow label="Status" value={activeCase?.status || "—"} />
            <div className="flex flex-wrap gap-2 pt-2">
              <Button variant="primary" size="sm" onClick={() => openPrintableReport(
                `forensic-report-${activeCase?.caseId ?? "case"}`,
                buildInvestigationReport({
                  forensicCase: activeCase,
                  evidence: reportEvidence,
                  custody: reportCustody,
                  timeline: reportTimeline,
                  observations: state.observations.filter((item) => !activeCaseId || item.caseId === activeCaseId).map((item) => item.note),
                  notes: activeCase?.notes ?? "",
                }),
              )} data-testid="forensics-report-open"><FileText size={12} /> Open printable report</Button>
              <Button variant="outline" size="sm" onClick={() => downloadJson("forensic-case-bundle.json", forensicBundleToJson({
                cases: activeCase ? [activeCase] : state.cases,
                evidence: reportEvidence,
                custody: reportCustody,
                timeline: reportTimeline,
              }))} data-testid="forensics-report-json"><Download size={11} /> Download JSON bundle</Button>
              <Button variant="outline" size="sm" onClick={() => handleExportCsv("cases")}>Cases CSV</Button>
            </div>
          </div>
        </Panel>
        <Panel title="Reporting boundaries" subtitle="What this report does and does not establish.">
          <ul className="space-y-2 text-[11px] leading-6 text-[#9ba8a1]">
            <li>· <span className="text-[#00ff91]">Does:</span> summarize locally recorded metadata, hashes, custody entries, source references, and timestamp uncertainty.</li>
            <li>· <span className="text-[#ffca8a]">Does not:</span> certify authenticity, prove manipulation or absence of manipulation, image a disk, recover deleted files, or acquire memory.</li>
            <li>· <span className="text-[#ffca8a]">Does not:</span> claim legal admissibility or independently verified identity of custodians.</li>
            <li>· <span className="text-[#58d7f7]">Privacy:</span> no file bytes or private evidence are transmitted by report generation.</li>
          </ul>
          <div className="mt-5 rounded-lg border border-white/[0.06] p-3">
            <p className={labelClass}>Connected modules — manual navigation only</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CONNECTED_MODULES.map((module) => (
                <Link key={module.href} href={module.href} title={module.detail} className="inline-flex items-center gap-1 rounded border border-white/[0.08] px-2 py-1 font-mono text-[9px] text-[#9ba8a1] hover:border-[#58d7f7]/50 hover:text-[#58d7f7]">
                  {module.label} <ExternalLink size={9} />
                </Link>
              ))}
            </div>
          </div>
          <p className="mt-4 text-[10px] leading-5 text-[#77847e]">{FORENSIC_CAVEAT}</p>
        </Panel>
      </div>
    );
  };

  return (
    <main className="min-h-screen bg-[#06090b] text-[#dfe7e3]" data-testid="forensics-root">
      <div className="mx-auto max-w-[1600px] px-4 py-10 lg:px-8">
        <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link href="/" className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[.14em] text-[#77847e] transition-colors hover:text-[#58d7f7]">
              <ArrowLeft size={12} /> Portfolio
            </Link>
            <h1 className="mt-3 font-mono text-3xl font-semibold text-[#dfe7e3] md:text-4xl" data-testid="forensics-page-title">
              Digital Forensics Investigation Lab
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#77847e]">
              Browser-local case management, evidence metadata inspection, educational artifact parsing, timeline reconstruction,
              hash handoff, and append-only custody records — with explicit limitations.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <Badge variant="warning" data-testid="forensics-mode-badge">LOCAL ONLY · NO AUTOMATIC UPLOAD</Badge>
            <span className="font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">Not disk imaging · Not legal certification</span>
          </div>
        </div>

        <div className="mb-6 flex gap-1 overflow-x-auto rounded-lg border border-white/[0.07] bg-[#070b10]/70 p-1">
          {TABS.map(([tab, label, Icon]) => (
            <button key={tab} type="button" onClick={() => setActiveTab(tab)} data-testid={`forensics-tab-${tab}`} className={cn(
              "inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 font-mono text-[10px] uppercase tracking-[.08em] transition-colors",
              activeTab === tab ? "bg-[#58d7f7]/10 text-[#58d7f7]" : "text-[#77847e] hover:bg-white/[0.03] hover:text-[#dfe7e3]",
            )}>
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>

        {notice && (
          <div className={cn(
            "mb-5 flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-[11px] leading-5",
            notice.kind === "error" ? "border-[#ff7b72]/30 bg-[#ff7b72]/[0.05] text-[#ff9a94]"
              : notice.kind === "success" ? "border-[#00ff91]/25 bg-[#00ff91]/[0.04] text-[#8ff5c5]"
                : "border-[#58d7f7]/25 bg-[#58d7f7]/[0.04] text-[#9ce6fa]",
          )} data-testid="forensics-notice" role="status">
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice" className="text-current opacity-70 hover:opacity-100"><X size={13} /></button>
          </div>
        )}
        {storageWarning && (
          <div className="mb-5 flex items-start gap-2 rounded-lg border border-[#ffca8a]/25 bg-[#ffca8a]/[0.04] px-4 py-3 text-[11px] text-[#ffca8a]" data-testid="forensics-storage-warning">
            <AlertTriangle size={14} /> {storageWarning}
          </div>
        )}
        {!hydrated && (
          <div className="mb-5 font-mono text-[10px] text-[#77847e]">Loading local case records…</div>
        )}

        {activeTab === "cases" && renderCasesTab()}
        {activeTab === "evidence" && renderEvidenceTab()}
        {activeTab === "files" && renderFilesTab()}
        {activeTab === "images" && renderImagesTab()}
        {activeTab === "artifacts" && renderArtifactsTab()}
        {activeTab === "timeline" && renderTimelineTab()}
        {activeTab === "custody" && renderCustodyTab()}
        {activeTab === "report" && renderReportTab()}
      </div>

      <Modal isOpen={caseModalOpen} onClose={() => setCaseModalOpen(false)} title="NEW FORENSIC CASE">
        <div className="space-y-3">
          <Input id="forensics-new-case-title" label="Case title" placeholder="Investigation title" value={caseForm.title} onChange={(event) => setCaseForm((form) => ({ ...form, title: event.target.value }))} data-testid="forensics-new-case-title" />
          <Textarea id="forensics-new-case-description" label="Description" value={caseForm.description} onChange={(event) => setCaseForm((form) => ({ ...form, description: event.target.value }))} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className={labelClass}>Investigation type</span>
              <select className={fieldClass} value={caseForm.investigationType} onChange={(event) => setCaseForm((form) => ({ ...form, investigationType: event.target.value as InvestigationType }))}>
                {INVESTIGATION_TYPES.map((type) => <option key={type}>{type}</option>)}
              </select>
            </div>
            <Input id="forensics-new-case-examiner" label="Examiner / analyst" value={caseForm.examiner} onChange={(event) => setCaseForm((form) => ({ ...form, examiner: event.target.value }))} />
            <div className="flex flex-col gap-1.5">
              <span className={labelClass}>Priority</span>
              <select className={fieldClass} value={caseForm.priority} onChange={(event) => setCaseForm((form) => ({ ...form, priority: event.target.value as CasePriority }))}>
                {CASE_PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className={labelClass}>Status</span>
              <select className={fieldClass} value={caseForm.status} onChange={(event) => setCaseForm((form) => ({ ...form, status: event.target.value as CaseStatus }))}>
                {CASE_STATUSES.map((status) => <option key={status}>{status}</option>)}
              </select>
            </div>
          </div>
          <Textarea id="forensics-new-case-notes" label="Investigation notes" value={caseForm.notes} onChange={(event) => setCaseForm((form) => ({ ...form, notes: event.target.value }))} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setCaseModalOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" onClick={handleCreateCase} data-testid="forensics-case-create-submit">Create case</Button>
          </div>
        </div>
      </Modal>
    </main>
  );
}

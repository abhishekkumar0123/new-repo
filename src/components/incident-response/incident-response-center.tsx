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
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  ClipboardList,
  Clock,
  Database,
  ExternalLink,
  FileText,
  Filter,
  Gauge,
  GitBranch,
  Info,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Network,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Target,
  Trash2,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import {
  createSupabaseBrowser,
  getSupabaseConfigError,
} from "@/lib/supabase/browser";
import {
  INCIDENT_CATEGORIES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  TIMELINE_TYPES,
} from "@/lib/incident/types";
import type {
  ChecklistProgress,
  ChecklistStepState,
  IncidentCategory,
  IncidentRecord,
  IncidentSeverity,
  IncidentState,
  IncidentStatus,
  IncidentTimelineEntry,
  IndicatorGroup,
  MitreTechniqueRef,
  PlaybookId,
  PlaybookStep,
  StorageMode,
  TimelineType,
} from "@/lib/incident/types";
import {
  incidentInputSchema,
  timelineInputSchema,
  validationMessages,
} from "@/lib/incident/schema";
import {
  findPlaybook,
  PLAYBOOK_GUIDANCE_CAVEAT,
  SOC_PLAYBOOKS,
} from "@/lib/incident/playbooks";
import {
  MITRE_CAVEAT,
  MITRE_SOURCE_LABEL,
  MITRE_SOURCE_URL,
  MITRE_STIX_SOURCE_URL,
} from "@/lib/incident/mitre";
import {
  computeIncidentStats,
  formatDateTime,
  percent,
  relativeTime,
} from "@/lib/incident/stats";
import { buildIndicatorGroups } from "@/lib/incident/integrations";
import {
  createId,
  createIncidentId,
  deleteRemoteChecklist,
  deleteRemoteIncident,
  deleteRemoteTimeline,
  EMPTY_INCIDENT_STATE,
  getAuthenticatedUser,
  loadRemoteState,
  mergeRemoteState,
  readLocalState,
  upsertRemoteChecklist,
  upsertRemoteIncident,
  upsertRemoteTimeline,
  writeLocalState,
} from "@/lib/incident/storage";

type Tab = "dashboard" | "incidents" | "playbooks" | "mitre";
type SortKey = "updatedAt" | "createdAt" | "severity" | "status" | "title";
type SortOrder = "asc" | "desc";
type NoticeKind = "success" | "error" | "info";
type Tone = "accent" | "green" | "amber" | "red";

interface IncidentFormState {
  title: string;
  description: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  status: IncidentStatus;
  detectionSource: string;
  affectedAssetsText: string;
  ipsText: string;
  domainsText: string;
  urlsText: string;
  hashesText: string;
  cvesText: string;
  assignedAnalyst: string;
  investigationNotes: string;
  resolutionSummary: string;
  playbookId: PlaybookId | "";
}

interface TimelineFormState {
  type: TimelineType;
  note: string;
  author: string;
  occurredAt: string;
}

interface FilterState {
  query: string;
  severity: IncidentSeverity | "All";
  status: IncidentStatus | "All";
  category: IncidentCategory | "All";
  sortBy: SortKey;
  order: SortOrder;
  page: number;
}

interface RemoteChange {
  incidents?: IncidentRecord[];
  deletedIncidentIds?: string[];
  timeline?: IncidentTimelineEntry[];
  deletedTimelineIds?: string[];
  checklists?: ChecklistProgress[];
  deletedChecklistIds?: string[];
}

const PAGE_SIZE = 8;

const LOCAL_MODULES = [
  { label: "IP Reputation", href: "/ip-reputation" },
  { label: "Domain Intelligence", href: "/domain-intelligence" },
  { label: "URL Analyzer", href: "/url-analyzer" },
  { label: "Hash Lookup", href: "/hash-lookup" },
  { label: "IOC Enrichment", href: "/ioc-enrichment" },
  { label: "CVE Explorer", href: "/vulnerabilities" },
  { label: "Threat Intelligence", href: "/threat-intelligence" },
] as const;

const STATUS_TIMELINE_TYPE: Record<IncidentStatus, TimelineType> = {
  New: "Creation",
  Investigating: "Investigation",
  Contained: "Containment",
  Eradicated: "Investigation",
  Recovered: "Recovery",
  Closed: "Resolution",
};

const SEVERITY_RANK: Record<IncidentSeverity, number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

const selectClass =
  "h-11 w-full rounded-md border border-white/[0.08] bg-[#070b10]/80 px-3 font-mono text-xs text-[#dfe7e3] outline-none transition-all focus:border-[#58d7f7]/40";

const inputClass =
  "h-10 w-full rounded-md border border-white/[0.08] bg-[#070b10]/80 px-3 font-mono text-xs text-[#dfe7e3] outline-none transition-all placeholder:text-[#77847e] focus:border-[#58d7f7]/40";

const textareaClass =
  "min-h-[96px] w-full rounded-md border border-white/[0.08] bg-[#070b10]/80 px-3 py-2 font-mono text-xs leading-5 text-[#dfe7e3] outline-none transition-all placeholder:text-[#77847e] focus:border-[#58d7f7]/40 resize-y";

const EMPTY_FORM: IncidentFormState = {
  title: "",
  description: "",
  category: "Phishing",
  severity: "Medium",
  status: "New",
  detectionSource: "",
  affectedAssetsText: "",
  ipsText: "",
  domainsText: "",
  urlsText: "",
  hashesText: "",
  cvesText: "",
  assignedAnalyst: "",
  investigationNotes: "",
  resolutionSummary: "",
  playbookId: "",
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown error";
}

function parseList(value: string, limit = 30) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const line of value.split("\n")) {
    const item = line.trim();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
    if (result.length >= limit) break;
  }
  return result;
}

function makeTimelineForm(author = ""): TimelineFormState {
  return {
    type: "Observation",
    note: "",
    author,
    occurredAt: new Date().toISOString().slice(0, 16),
  };
}

function formFromIncident(incident: IncidentRecord): IncidentFormState {
  return {
    title: incident.title,
    description: incident.description,
    category: incident.category,
    severity: incident.severity,
    status: incident.status,
    detectionSource: incident.detectionSource,
    affectedAssetsText: incident.affectedAssets.join("\n"),
    ipsText: incident.ips.join("\n"),
    domainsText: incident.domains.join("\n"),
    urlsText: incident.urls.join("\n"),
    hashesText: incident.hashes.join("\n"),
    cvesText: incident.cves.join("\n"),
    assignedAnalyst: incident.assignedAnalyst,
    investigationNotes: incident.investigationNotes,
    resolutionSummary: incident.resolutionSummary,
    playbookId: incident.playbookId,
  };
}

function buildChecklistRecord(
  incidentId: string,
  playbookId: PlaybookId,
  steps: ChecklistStepState[],
  existingId?: string,
): ChecklistProgress {
  return {
    id: existingId ?? createId(),
    incidentId,
    playbookId,
    steps,
    updatedAt: new Date().toISOString(),
  };
}

const TONE_STYLES: Record<Tone, { border: string; text: string; bar: string }> =
  {
    accent: {
      border: "border-[#58d7f7]/30",
      text: "text-[#58d7f7]",
      bar: "bg-[#58d7f7]",
    },
    green: {
      border: "border-[#00ff91]/30",
      text: "text-[#00ff91]",
      bar: "bg-[#00ff91]",
    },
    amber: {
      border: "border-[#ffca8a]/30",
      text: "text-[#ffca8a]",
      bar: "bg-[#ffca8a]",
    },
    red: {
      border: "border-[#ff7b72]/30",
      text: "text-[#ff7b72]",
      bar: "bg-[#ff7b72]",
    },
  };

const SEVERITY_BAR: Record<IncidentSeverity, string> = {
  Critical: "bg-[#ff7b72]",
  High: "bg-[#ffca8a]",
  Medium: "bg-[#ffb86b]",
  Low: "bg-[#58d7f7]",
};

const SEVERITY_VARIANT: Record<
  IncidentSeverity,
  "critical" | "high" | "medium" | "low"
> = {
  Critical: "critical",
  High: "high",
  Medium: "medium",
  Low: "low",
};

const STATUS_VARIANT: Record<
  IncidentStatus,
  "info" | "warning" | "secondary" | "success" | "default"
> = {
  New: "info",
  Investigating: "warning",
  Contained: "secondary",
  Eradicated: "secondary",
  Recovered: "success",
  Closed: "default",
};

export function IncidentResponseCenter() {
  const [state, setState] = useState<IncidentState>(EMPTY_INCIDENT_STATE);
  const stateRef = useRef<IncidentState>(EMPTY_INCIDENT_STATE);
  const supabaseRef = useRef<ReturnType<typeof createSupabaseBrowser>>(null);
  const userIdRef = useRef<string | null>(null);

  const [initialized, setInitialized] = useState(false);
  const [storageMode, setStorageMode] = useState<StorageMode>("checking");
  const [storageNote, setStorageNote] = useState(
    "Checking available persistence…",
  );
  const [notice, setNotice] = useState<{
    kind: NoticeKind;
    message: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<Tab>("dashboard");
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(
    null,
  );
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<PlaybookId>(
    SOC_PLAYBOOKS[0].id,
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingIncidentId, setEditingIncidentId] = useState<string | null>(
    null,
  );
  const [form, setForm] = useState<IncidentFormState>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [savingIncident, setSavingIncident] = useState(false);

  const [timelineForm, setTimelineForm] = useState<TimelineFormState>(() =>
    makeTimelineForm(),
  );
  const [timelineErrors, setTimelineErrors] = useState<string[]>([]);
  const [timelineFilter, setTimelineFilter] = useState<TimelineType | "All">(
    "All",
  );
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const [filters, setFilters] = useState<FilterState>({
    query: "",
    severity: "All",
    status: "All",
    category: "All",
    sortBy: "updatedAt",
    order: "desc",
    page: 1,
  });

  const notify = useCallback((kind: NoticeKind, message: string) => {
    setNotice({ kind, message });
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      try {
        const local = readLocalState();
        stateRef.current = local;
        setState(local);

        const configError = getSupabaseConfigError();
        if (configError) {
          if (!cancelled) {
            setStorageMode("unavailable");
            setStorageNote(
              `Supabase sync is not configured (${configError}); local browser storage is active.`,
            );
          }
          return;
        }

        const supabase = createSupabaseBrowser();
        if (!supabase) {
          if (!cancelled) {
            setStorageMode("local");
            setStorageNote(
              "Supabase sync is unavailable; local browser storage is active.",
            );
          }
          return;
        }

        try {
          const user = await getAuthenticatedUser(supabase);
          if (!user) {
            if (!cancelled) {
              setStorageMode("local");
              setStorageNote(
                "Signed out — incident records stay in this browser. Sign in to sync your own records.",
              );
            }
            return;
          }

          const remote = await loadRemoteState(supabase, user.id);
          const merged = mergeRemoteState(local, remote);
          if (cancelled) return;
          stateRef.current = merged;
          setState(merged);
          supabaseRef.current = supabase;
          userIdRef.current = user.id;
          setStorageMode("supabase");
          setStorageNote(
            "Signed in — incidents, timeline entries, and checklists sync to your Supabase account.",
          );
        } catch (error) {
          if (!cancelled) {
            setStorageMode("unavailable");
            setStorageNote(
              `Supabase sync is unavailable (${errorMessage(error)}). Local browser storage is still active.`,
            );
          }
        }
      } finally {
        if (!cancelled) setInitialized(true);
      }
    }

    void initialize();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    stateRef.current = state;
    if (!initialized) return;
    const error = writeLocalState(state);
    if (error) setNotice({ kind: "error", message: error });
  }, [state, initialized]);

  const syncChange = useCallback(
    async (change: RemoteChange) => {
      const supabase = supabaseRef.current;
      const userId = userIdRef.current;
      if (!supabase || !userId || storageMode !== "supabase") return;

      try {
        for (const id of change.deletedChecklistIds ?? []) {
          await deleteRemoteChecklist(supabase, userId, id);
        }
        for (const id of change.deletedTimelineIds ?? []) {
          await deleteRemoteTimeline(supabase, userId, id);
        }
        for (const id of change.deletedIncidentIds ?? []) {
          await deleteRemoteIncident(supabase, userId, id);
        }
        for (const record of change.incidents ?? []) {
          await upsertRemoteIncident(supabase, userId, record);
        }
        for (const entry of change.timeline ?? []) {
          await upsertRemoteTimeline(supabase, userId, entry);
        }
        for (const progress of change.checklists ?? []) {
          await upsertRemoteChecklist(supabase, userId, progress);
        }
      } catch (error) {
        notify(
          "error",
          `Saved locally, but Supabase sync failed: ${errorMessage(error)}`,
        );
      }
    },
    [notify, storageMode],
  );

  const commit = useCallback(
    (next: IncidentState, change?: RemoteChange) => {
      stateRef.current = next;
      setState(next);
      if (change) void syncChange(change);
    },
    [syncChange],
  );

  const stats = useMemo(() => computeIncidentStats(state), [state]);
  const selectedIncident = useMemo(
    () =>
      state.incidents.find((incident) => incident.id === selectedIncidentId) ??
      null,
    [state.incidents, selectedIncidentId],
  );
  const selectedPlaybook = useMemo(
    () => findPlaybook(selectedPlaybookId) ?? SOC_PLAYBOOKS[0],
    [selectedPlaybookId],
  );
  const indicatorGroups = useMemo(
    () => buildIndicatorGroups(selectedIncident, state.timeline),
    [selectedIncident, state.timeline],
  );

  const filteredIncidents = useMemo(() => {
    const query = filters.query.trim().toLowerCase();
    const matches = state.incidents.filter((incident) => {
      if (filters.severity !== "All" && incident.severity !== filters.severity)
        return false;
      if (filters.status !== "All" && incident.status !== filters.status)
        return false;
      if (filters.category !== "All" && incident.category !== filters.category)
        return false;
      if (!query) return true;

      const haystack = [
        incident.incidentId,
        incident.title,
        incident.description,
        incident.category,
        incident.detectionSource,
        incident.assignedAnalyst,
        incident.investigationNotes,
        incident.resolutionSummary,
        ...incident.affectedAssets,
        ...incident.ips,
        ...incident.domains,
        ...incident.urls,
        ...incident.hashes,
        ...incident.cves,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });

    const direction = filters.order === "asc" ? 1 : -1;
    return [...matches].sort((a, b) => {
      let comparison = 0;
      if (filters.sortBy === "severity") {
        comparison = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
      } else if (filters.sortBy === "status") {
        comparison =
          INCIDENT_STATUSES.indexOf(a.status) -
          INCIDENT_STATUSES.indexOf(b.status);
      } else if (filters.sortBy === "title") {
        comparison = a.title.localeCompare(b.title);
      } else {
        comparison =
          Date.parse(a[filters.sortBy]) - Date.parse(b[filters.sortBy]);
      }
      if (comparison !== 0) return comparison * direction;
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });
  }, [filters, state.incidents]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredIncidents.length / PAGE_SIZE),
  );
  const safePage = Math.min(filters.page, totalPages);
  const pageIncidents = filteredIncidents.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const mitreRows = useMemo(() => {
    const map = new Map<
      string,
      { ref: MitreTechniqueRef; playbooks: string[] }
    >();
    SOC_PLAYBOOKS.forEach((playbook) => {
      playbook.mitreTechniques.forEach((ref) => {
        const existing = map.get(ref.id);
        if (existing) {
          if (!existing.playbooks.includes(playbook.title))
            existing.playbooks.push(playbook.title);
          return;
        }
        map.set(ref.id, { ref, playbooks: [playbook.title] });
      });
    });
    return Array.from(map.values()).sort((a, b) =>
      a.ref.id.localeCompare(b.ref.id),
    );
  }, []);

  const priorityQueue = useMemo(
    () =>
      state.incidents
        .filter(
          (incident) =>
            incident.status !== "Closed" &&
            (incident.severity === "Critical" || incident.severity === "High"),
        )
        .slice(0, 5),
    [state.incidents],
  );

  useEffect(() => {
    const incident = stateRef.current.incidents.find(
      (item) => item.id === selectedIncidentId,
    );
    setTimelineForm(makeTimelineForm(incident?.assignedAnalyst ?? ""));
    setTimelineErrors([]);
    setNoteDrafts({});
  }, [selectedIncidentId]);

  const updateFilter = <K extends keyof FilterState>(
    key: K,
    value: FilterState[K],
  ) => {
    setFilters((previous) => ({ ...previous, [key]: value, page: 1 }));
  };

  const openCreate = () => {
    setEditingIncidentId(null);
    setForm(EMPTY_FORM);
    setFormErrors([]);
    setFormOpen(true);
  };

  const openEdit = (incident: IncidentRecord) => {
    setEditingIncidentId(incident.id);
    setForm(formFromIncident(incident));
    setFormErrors([]);
    setFormOpen(true);
  };

  const submitIncident = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = incidentInputSchema.safeParse({
      title: form.title,
      description: form.description,
      category: form.category,
      severity: form.severity,
      status: form.status,
      detectionSource: form.detectionSource,
      affectedAssets: parseList(form.affectedAssetsText),
      ips: parseList(form.ipsText),
      domains: parseList(form.domainsText),
      urls: parseList(form.urlsText),
      hashes: parseList(form.hashesText),
      cves: parseList(form.cvesText),
      assignedAnalyst: form.assignedAnalyst,
      investigationNotes: form.investigationNotes,
      resolutionSummary: form.resolutionSummary,
      playbookId: form.playbookId,
    });

    if (!parsed.success) {
      setFormErrors(validationMessages(parsed.error));
      return;
    }

    setSavingIncident(true);
    try {
      const current = stateRef.current;
      const now = new Date().toISOString();
      const input = parsed.data;
      let record: IncidentRecord;
      const newTimeline: IncidentTimelineEntry[] = [];

      if (editingIncidentId) {
        const existing = current.incidents.find(
          (item) => item.id === editingIncidentId,
        );
        if (!existing) {
          notify("error", "That incident no longer exists.");
          return;
        }
        record = { ...existing, ...input, updatedAt: now };
      } else {
        const id = createId();
        record = {
          ...input,
          id,
          incidentId: createIncidentId(
            current.incidents.map((item) => item.incidentId),
          ),
          createdAt: now,
          updatedAt: now,
        };
        newTimeline.push({
          id: createId(),
          incidentId: id,
          type: "Creation",
          note: `Incident ${record.incidentId} created: ${record.title}`,
          author: "System",
          occurredAt: now,
          createdAt: now,
        });
        if (input.detectionSource) {
          newTimeline.push({
            id: createId(),
            incidentId: id,
            type: "Detection",
            note: `Detection source: ${input.detectionSource}`,
            author: "System",
            occurredAt: now,
            createdAt: now,
          });
        }
      }

      const incidents = editingIncidentId
        ? current.incidents.map((item) =>
            item.id === record.id ? record : item,
          )
        : [record, ...current.incidents];

      commit(
        {
          ...current,
          incidents,
          timeline: [...newTimeline, ...current.timeline],
        },
        { incidents: [record], timeline: newTimeline },
      );

      setSelectedIncidentId(record.id);
      setActiveTab("incidents");
      setFormOpen(false);
      setFormErrors([]);
      notify(
        "success",
        editingIncidentId
          ? "Incident updated."
          : `Incident ${record.incidentId} created.`,
      );
    } finally {
      setSavingIncident(false);
    }
  };

  const updateStatus = (incident: IncidentRecord, status: IncidentStatus) => {
    if (incident.status === status) return;
    const current = stateRef.current;
    const now = new Date().toISOString();
    const updated: IncidentRecord = { ...incident, status, updatedAt: now };
    const entry: IncidentTimelineEntry = {
      id: createId(),
      incidentId: incident.id,
      type: STATUS_TIMELINE_TYPE[status],
      note: `Status changed from ${incident.status} to ${status}.`,
      author: incident.assignedAnalyst || "System",
      occurredAt: now,
      createdAt: now,
    };
    commit(
      {
        ...current,
        incidents: current.incidents.map((item) =>
          item.id === incident.id ? updated : item,
        ),
        timeline: [entry, ...current.timeline],
      },
      { incidents: [updated], timeline: [entry] },
    );
    notify("success", `Status updated to ${status}.`);
  };

  const deleteIncident = (incident: IncidentRecord) => {
    if (
      !window.confirm(
        `Delete ${incident.incidentId}? This also removes its timeline and checklists.`,
      )
    ) {
      return;
    }
    const current = stateRef.current;
    const timelineIds = current.timeline
      .filter((entry) => entry.incidentId === incident.id)
      .map((entry) => entry.id);
    const checklistIds = current.checklists
      .filter((progress) => progress.incidentId === incident.id)
      .map((progress) => progress.id);
    commit(
      {
        incidents: current.incidents.filter((item) => item.id !== incident.id),
        timeline: current.timeline.filter(
          (entry) => entry.incidentId !== incident.id,
        ),
        checklists: current.checklists.filter(
          (item) => item.incidentId !== incident.id,
        ),
      },
      {
        deletedIncidentIds: [incident.id],
        deletedTimelineIds: timelineIds,
        deletedChecklistIds: checklistIds,
      },
    );
    if (selectedIncidentId === incident.id) setSelectedIncidentId(null);
    notify("success", `${incident.incidentId} deleted.`);
  };

  const submitTimeline = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedIncident) return;

    const parsed = timelineInputSchema.safeParse({
      type: timelineForm.type,
      note: timelineForm.note.trim(),
      author: timelineForm.author.trim(),
      occurredAt: timelineForm.occurredAt,
    });
    if (!parsed.success) {
      setTimelineErrors(validationMessages(parsed.error));
      return;
    }

    const current = stateRef.current;
    const now = new Date().toISOString();
    const entry: IncidentTimelineEntry = {
      ...parsed.data,
      id: createId(),
      incidentId: selectedIncident.id,
      createdAt: now,
    };
    commit(
      { ...current, timeline: [entry, ...current.timeline] },
      { timeline: [entry] },
    );
    setTimelineForm((previous) => ({
      ...previous,
      note: "",
      occurredAt: now.slice(0, 16),
    }));
    setTimelineErrors([]);
    notify("success", "Timeline entry added.");
  };

  const checklistProgressFor = (playbookId: PlaybookId, incidentId: string) => {
    const saved = state.checklists.find(
      (progress) =>
        progress.incidentId === incidentId &&
        progress.playbookId === playbookId,
    );
    const playbook = findPlaybook(playbookId) ?? SOC_PLAYBOOKS[0];
    const stepStates = playbook.investigationChecklist.map((step) => ({
      step,
      state: saved?.steps.find((item) => item.stepId === step.id) ?? {
        stepId: step.id,
        completed: false,
        note: "",
        completedAt: "",
      },
    }));
    const completed = stepStates.filter((item) => item.state.completed).length;
    return {
      saved,
      stepStates,
      completed,
      total: stepStates.length,
      remaining: stepStates.length - completed,
      percentage: stepStates.length
        ? Math.round((completed / stepStates.length) * 100)
        : 0,
    };
  };

  const persistChecklistSteps = (
    playbookId: PlaybookId,
    incidentId: string,
    steps: ChecklistStepState[],
    existingId?: string,
  ) => {
    const current = stateRef.current;
    const progress = buildChecklistRecord(
      incidentId,
      playbookId,
      steps,
      existingId,
    );
    const exists = current.checklists.some((item) => item.id === progress.id);
    commit(
      {
        ...current,
        checklists: exists
          ? current.checklists.map((item) =>
              item.id === progress.id ? progress : item,
            )
          : [progress, ...current.checklists],
      },
      { checklists: [progress] },
    );
  };

  const toggleChecklistStep = (step: PlaybookStep) => {
    if (!selectedIncident) return;
    const progress = checklistProgressFor(
      selectedPlaybook.id,
      selectedIncident.id,
    );
    const now = new Date().toISOString();
    const steps = progress.stepStates.map(({ step: item, state }) => {
      let next: ChecklistStepState = state;
      if (item.id === step.id) {
        next = {
          ...state,
          completed: !state.completed,
          completedAt: state.completed ? "" : now,
        };
      }
      const draft = noteDrafts[item.id];
      if (draft !== undefined && draft.trim() !== next.note) {
        next = { ...next, note: draft.trim().slice(0, 4000) };
      }
      return next;
    });
    persistChecklistSteps(
      selectedPlaybook.id,
      selectedIncident.id,
      steps,
      progress.saved?.id,
    );
    setNoteDrafts((previous) => {
      const next = { ...previous };
      delete next[step.id];
      return next;
    });
  };

  const commitChecklistNote = (stepId: string, value: string) => {
    if (!selectedIncident) return;
    const normalized = value.trim().slice(0, 4000);
    const progress = checklistProgressFor(
      selectedPlaybook.id,
      selectedIncident.id,
    );
    const existing = progress.stepStates.find(
      (item) => item.step.id === stepId,
    )?.state;
    if (!existing || existing.note === normalized) {
      setNoteDrafts((previous) => {
        const next = { ...previous };
        delete next[stepId];
        return next;
      });
      return;
    }
    const steps = progress.stepStates.map(({ step, state }) =>
      step.id === stepId ? { ...state, note: normalized } : state,
    );
    persistChecklistSteps(
      selectedPlaybook.id,
      selectedIncident.id,
      steps,
      progress.saved?.id,
    );
    setNoteDrafts((previous) => {
      const next = { ...previous };
      delete next[stepId];
      return next;
    });
  };

  const resetChecklist = () => {
    if (!selectedIncident) return;
    const saved = state.checklists.find(
      (progress) =>
        progress.incidentId === selectedIncident.id &&
        progress.playbookId === selectedPlaybook.id,
    );
    if (!saved) {
      notify(
        "info",
        "This playbook has no saved progress for the selected incident.",
      );
      return;
    }
    if (
      !window.confirm("Reset checklist progress and notes for this incident?")
    )
      return;
    const current = stateRef.current;
    commit(
      {
        ...current,
        checklists: current.checklists.filter((item) => item.id !== saved.id),
      },
      { deletedChecklistIds: [saved.id] },
    );
    setNoteDrafts({});
    notify("success", "Checklist reset.");
  };

  const openPlaybookForIncident = (playbookId?: PlaybookId | "") => {
    const resolved =
      playbookId || selectedIncident?.playbookId || SOC_PLAYBOOKS[0].id;
    setSelectedPlaybookId(resolved);
    setActiveTab("playbooks");
  };

  const selectedWorkflow = selectedIncident
    ? checklistProgressFor(selectedPlaybook.id, selectedIncident.id)
    : null;

  return (
    <div
      className="min-h-screen bg-[#06090b] text-[#dfe7e3]"
      data-testid="incident-root"
    >
      <div className="border-b border-white/[0.06] bg-[#090c0f]/80 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-5 py-7 lg:px-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl">
              <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.22em] text-[#00ff91]">
                <ShieldAlert size={14} />
                Security Operations Center
              </div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                Incident Response &amp; SOC Playbook Center
              </h1>
              <p className="mt-3 font-mono text-xs leading-6 text-[#9ba8a1]">
                Document incidents, follow ten defensive response playbooks,
                correlate indicators with existing investigation modules, and
                preserve an evidence-focused timeline.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="font-mono text-[9px] uppercase tracking-[.16em] text-[#77847e]">
                  Connected modules
                </span>
                {LOCAL_MODULES.map((module) => (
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
              <Button onClick={openCreate}>
                <Plus size={14} />
                New incident
              </Button>
            </div>
          </div>

          <div
            className="mt-7 flex flex-wrap gap-2"
            role="tablist"
            aria-label="SOC workspace sections"
          >
            {(
              [
                ["dashboard", "Dashboard", LayoutDashboard],
                ["incidents", "Incidents", ClipboardList],
                ["playbooks", "Playbooks", BookOpen],
                ["mitre", "MITRE ATT&CK", GitBranch],
              ] as Array<[Tab, string, LucideIcon]>
            ).map(([id, label, Icon]) => (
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

      <div
        className={cn(
          "border-b",
          storageMode === "supabase"
            ? "border-[#00ff91]/20 bg-[#00ff91]/[0.04]"
            : "border-[#ffca8a]/20 bg-[#ffca8a]/[0.04]",
        )}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-5 py-2.5 font-mono text-[10px] leading-5 text-[#9ba8a1] lg:px-8">
          <Database
            size={13}
            className={
              storageMode === "supabase" ? "text-[#00ff91]" : "text-[#ffca8a]"
            }
          />
          <span>{storageNote}</span>
          <span className="text-[#77847e]">
            · Local fallback is always available; no credentials are displayed
            or stored here.
          </span>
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
                  ? "border-[#00ff91]/30 bg-[#00ff91]/[0.05] text-[#00ff91]"
                  : "border-[#58d7f7]/30 bg-[#58d7f7]/[0.05] text-[#58d7f7]",
            )}
          >
            <div className="flex items-start gap-2">
              {notice.kind === "error" ? (
                <AlertCircle size={15} />
              ) : (
                <Info size={15} />
              )}
              <span>{notice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded p-1 hover:bg-white/[0.05]"
              aria-label="Dismiss message"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-5 py-8 lg:px-8">
        {!initialized ? (
          <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-white/[0.06] bg-[#090c0f]/70">
            <div className="flex items-center gap-3 font-mono text-xs text-[#77847e]">
              <Loader2 size={16} className="animate-spin text-[#58d7f7]" />
              Loading incident records…
            </div>
          </div>
        ) : (
          <>
            {activeTab === "dashboard" && (
              <div className="space-y-6">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <StatCard
                    icon={ClipboardList}
                    label="Total incidents"
                    value={stats.total}
                    detail="All stored records"
                    tone="accent"
                    testId="stat-total"
                  />
                  <StatCard
                    icon={CircleDot}
                    label="Open incidents"
                    value={stats.open}
                    detail="Every status except Closed"
                    tone="amber"
                    testId="stat-open"
                  />
                  <StatCard
                    icon={Activity}
                    label="Investigating"
                    value={stats.investigating}
                    detail="Status: Investigating"
                    tone="accent"
                    testId="stat-investigating"
                  />
                  <StatCard
                    icon={CheckCircle2}
                    label="Resolved"
                    value={stats.resolved}
                    detail="Status: Closed"
                    tone="green"
                    testId="stat-resolved"
                  />
                  <StatCard
                    icon={AlertTriangle}
                    label="Critical + High"
                    value={stats.criticalAndHigh}
                    detail={`Critical ${stats.critical} · High ${stats.high}`}
                    tone="red"
                    testId="stat-critical-high"
                  />
                </div>

                <div className="grid gap-6 xl:grid-cols-3">
                  <Panel eyebrow="Live distribution" title="Incident severity">
                    {stats.total === 0 ? (
                      <EmptyState
                        icon={Gauge}
                        title="No incidents recorded"
                        message="Severity distribution will appear after you create an incident."
                        action={
                          <Button size="sm" onClick={openCreate}>
                            <Plus size={12} /> New incident
                          </Button>
                        }
                      />
                    ) : (
                      <div className="space-y-4">
                        {stats.bySeverity.map((item) => (
                          <BarRow
                            key={item.severity}
                            label={item.severity}
                            count={item.count}
                            total={stats.total}
                            color={SEVERITY_BAR[item.severity]}
                          />
                        ))}
                      </div>
                    )}
                  </Panel>

                  <Panel
                    eyebrow="Live distribution"
                    title="Incident status overview"
                  >
                    {stats.total === 0 ? (
                      <EmptyState
                        icon={CircleDot}
                        title="No status data"
                        message="Status counts are calculated from stored incident records."
                      />
                    ) : (
                      <div className="space-y-4">
                        {stats.byStatus.map((item) => (
                          <BarRow
                            key={item.status}
                            label={item.status}
                            count={item.count}
                            total={stats.total}
                            color="bg-[#58d7f7]"
                          />
                        ))}
                      </div>
                    )}
                  </Panel>

                  <Panel
                    eyebrow="Live distribution"
                    title="Incident categories"
                  >
                    {stats.byCategory.every((item) => item.count === 0) ? (
                      <EmptyState
                        icon={Target}
                        title="No categories yet"
                        message="Assigned categories will be summarized here."
                      />
                    ) : (
                      <div className="space-y-4">
                        {stats.byCategory
                          .filter((item) => item.count > 0)
                          .sort((a, b) => b.count - a.count)
                          .slice(0, 6)
                          .map((item) => (
                            <BarRow
                              key={item.category}
                              label={item.category}
                              count={item.count}
                              total={stats.total}
                              color="bg-[#00ff91]"
                            />
                          ))}
                      </div>
                    )}
                  </Panel>
                </div>

                <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.8fr)]">
                  <Panel
                    eyebrow="Actual timeline entries"
                    title="Recent incident activity"
                    action={
                      <span className="font-mono text-[9px] text-[#77847e]">
                        {stats.timelineEntries} timeline entries
                      </span>
                    }
                  >
                    {stats.recentActivity.length === 0 ? (
                      <EmptyState
                        icon={Clock}
                        title="No activity recorded"
                        message="Creation, detection, status changes, and analyst entries appear here."
                      />
                    ) : (
                      <div className="divide-y divide-white/[0.05]">
                        {stats.recentActivity.map((entry) => {
                          const incident = state.incidents.find(
                            (item) => item.id === entry.incidentId,
                          );
                          return (
                            <div
                              key={entry.id}
                              className="grid gap-2 py-3 sm:grid-cols-[110px_minmax(0,1fr)_90px] sm:items-start"
                            >
                              <Badge
                                variant="secondary"
                                size="sm"
                                className="w-fit"
                              >
                                {entry.type}
                              </Badge>
                              <div className="min-w-0">
                                <p className="break-words font-mono text-xs leading-5 text-[#dfe7e3]">
                                  {entry.note}
                                </p>
                                <p className="mt-1 truncate font-mono text-[9px] text-[#77847e]">
                                  {incident
                                    ? `${incident.incidentId} · ${incident.title}`
                                    : "Linked incident no longer available"}
                                </p>
                              </div>
                              <span className="font-mono text-[9px] text-[#77847e] sm:text-right">
                                {relativeTime(
                                  entry.occurredAt || entry.createdAt,
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Panel>

                  <Panel
                    eyebrow="Open records only"
                    title="Priority queue"
                    action={
                      <button
                        type="button"
                        onClick={() => setActiveTab("incidents")}
                        className="font-mono text-[9px] uppercase text-[#58d7f7] hover:text-[#91e8fb]"
                      >
                        View all
                      </button>
                    }
                  >
                    {priorityQueue.length === 0 ? (
                      <EmptyState
                        icon={ShieldAlert}
                        title="No open critical/high incidents"
                        message="This queue is derived only from stored severity and status fields."
                      />
                    ) : (
                      <div className="space-y-3">
                        {priorityQueue.map((incident) => (
                          <button
                            key={incident.id}
                            type="button"
                            onClick={() => {
                              setSelectedIncidentId(incident.id);
                              setActiveTab("incidents");
                            }}
                            className="w-full rounded-md border border-white/[0.07] bg-white/[0.02] p-3 text-left transition-colors hover:border-[#58d7f7]/30"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <SeverityBadge severity={incident.severity} />
                              <StatusBadge status={incident.status} />
                              <span className="font-mono text-[9px] text-[#77847e]">
                                {incident.incidentId}
                              </span>
                            </div>
                            <p className="mt-2 truncate font-mono text-xs text-[#dfe7e3]">
                              {incident.title}
                            </p>
                            <p className="mt-1 font-mono text-[9px] text-[#77847e]">
                              Updated {relativeTime(incident.updatedAt)}
                            </p>
                          </button>
                        ))}
                        {stats.openCriticalAndHigh > priorityQueue.length && (
                          <p className="font-mono text-[9px] text-[#77847e]">
                            +{stats.openCriticalAndHigh - priorityQueue.length}{" "}
                            more in the incident list
                          </p>
                        )}
                      </div>
                    )}
                  </Panel>
                </div>

                <div className="rounded-xl border border-white/[0.06] bg-[#090c0f]/70 p-4 font-mono text-[10px] leading-5 text-[#77847e]">
                  <div className="flex items-start gap-2">
                    <Info
                      size={14}
                      className="mt-0.5 shrink-0 text-[#58d7f7]"
                    />
                    <p>
                      Dashboard values are computed directly from incident,
                      timeline, and checklist records in this workspace. No
                      sample incidents, seeded counters, or simulated live feeds
                      are used.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "incidents" && (
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,0.85fr)]">
                <div className="min-w-0 space-y-5">
                  <Panel
                    eyebrow="Incident management"
                    title="Incident register"
                    action={
                      <Button size="sm" onClick={openCreate}>
                        <Plus size={12} /> New incident
                      </Button>
                    }
                  >
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      <div className="relative md:col-span-2 xl:col-span-1">
                        <Search
                          size={14}
                          className="pointer-events-none absolute left-3 top-3.5 text-[#77847e]"
                        />
                        <input
                          value={filters.query}
                          onChange={(event) =>
                            updateFilter("query", event.target.value)
                          }
                          placeholder="Search ID, title, asset, indicator…"
                          aria-label="Search incidents"
                          className={cn(inputClass, "pl-9")}
                        />
                      </div>
                      <select
                        value={filters.severity}
                        onChange={(event) =>
                          updateFilter(
                            "severity",
                            event.target.value as FilterState["severity"],
                          )
                        }
                        aria-label="Filter by severity"
                        className={selectClass}
                      >
                        <option value="All">All severities</option>
                        {INCIDENT_SEVERITIES.map((severity) => (
                          <option key={severity} value={severity}>
                            {severity}
                          </option>
                        ))}
                      </select>
                      <select
                        value={filters.status}
                        onChange={(event) =>
                          updateFilter(
                            "status",
                            event.target.value as FilterState["status"],
                          )
                        }
                        aria-label="Filter by status"
                        className={selectClass}
                      >
                        <option value="All">All statuses</option>
                        {INCIDENT_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>
                      <select
                        value={filters.category}
                        onChange={(event) =>
                          updateFilter(
                            "category",
                            event.target.value as FilterState["category"],
                          )
                        }
                        aria-label="Filter by category"
                        className={selectClass}
                      >
                        <option value="All">All categories</option>
                        {INCIDENT_CATEGORIES.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                      <select
                        value={filters.sortBy}
                        onChange={(event) =>
                          updateFilter("sortBy", event.target.value as SortKey)
                        }
                        aria-label="Sort incidents"
                        className={selectClass}
                      >
                        <option value="updatedAt">Sort: updated</option>
                        <option value="createdAt">Sort: created</option>
                        <option value="severity">Sort: severity</option>
                        <option value="status">Sort: status</option>
                        <option value="title">Sort: title</option>
                      </select>
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                        <select
                          value={filters.order}
                          onChange={(event) =>
                            updateFilter(
                              "order",
                              event.target.value as SortOrder,
                            )
                          }
                          aria-label="Sort order"
                          className={selectClass}
                        >
                          <option value="desc">Descending</option>
                          <option value="asc">Ascending</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setFilters({
                              query: "",
                              severity: "All",
                              status: "All",
                              category: "All",
                              sortBy: "updatedAt",
                              order: "desc",
                              page: 1,
                            })
                          }
                          className="grid h-11 w-11 place-items-center rounded-md border border-white/[0.08] text-[#77847e] hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
                          aria-label="Reset filters"
                          title="Reset filters"
                        >
                          <RefreshCw size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">
                      <Filter size={12} />
                      {filteredIncidents.length} of {state.incidents.length}{" "}
                      incidents
                    </div>

                    {pageIncidents.length === 0 ? (
                      <EmptyState
                        icon={ClipboardList}
                        title={
                          state.incidents.length === 0
                            ? "No incidents yet"
                            : "No matching incidents"
                        }
                        message={
                          state.incidents.length === 0
                            ? "Create your first incident to begin tracking response work."
                            : "Adjust the search or filters to see more records."
                        }
                        action={
                          state.incidents.length === 0 ? (
                            <Button size="sm" onClick={openCreate}>
                              <Plus size={12} /> New incident
                            </Button>
                          ) : undefined
                        }
                      />
                    ) : (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full min-w-[760px] border-collapse font-mono text-xs">
                          <thead>
                            <tr className="border-b border-white/[0.08] text-left text-[9px] uppercase tracking-[.12em] text-[#77847e]">
                              <th className="py-2 pr-3 font-normal">
                                Incident
                              </th>
                              <th className="py-2 pr-3 font-normal">
                                Severity
                              </th>
                              <th className="py-2 pr-3 font-normal">Status</th>
                              <th className="py-2 pr-3 font-normal">
                                Category
                              </th>
                              <th className="py-2 pr-3 font-normal">Analyst</th>
                              <th className="py-2 text-right font-normal">
                                Updated
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {pageIncidents.map((incident) => (
                              <tr
                                key={incident.id}
                                className={cn(
                                  "border-b border-white/[0.04] transition-colors",
                                  selectedIncidentId === incident.id
                                    ? "bg-[#58d7f7]/[0.06]"
                                    : "hover:bg-white/[0.02]",
                                )}
                              >
                                <td className="py-3 pr-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedIncidentId(incident.id)
                                    }
                                    className="text-left"
                                  >
                                    <span className="block max-w-[280px] truncate text-[#dfe7e3] hover:text-[#58d7f7]">
                                      {incident.title}
                                    </span>
                                    <span className="mt-1 block text-[9px] text-[#77847e]">
                                      {incident.incidentId}
                                    </span>
                                  </button>
                                </td>
                                <td className="py-3 pr-3">
                                  <SeverityBadge severity={incident.severity} />
                                </td>
                                <td className="py-3 pr-3">
                                  <StatusBadge status={incident.status} />
                                </td>
                                <td className="py-3 pr-3 text-[10px] text-[#9ba8a1]">
                                  {incident.category}
                                </td>
                                <td className="py-3 pr-3 text-[10px] text-[#9ba8a1]">
                                  {incident.assignedAnalyst || "Unassigned"}
                                </td>
                                <td className="py-3 text-right text-[10px] text-[#77847e]">
                                  {relativeTime(incident.updatedAt)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {filteredIncidents.length > PAGE_SIZE && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 font-mono text-[10px] text-[#77847e]">
                        <span>
                          Page {safePage} of {totalPages}
                        </span>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={safePage <= 1}
                            onClick={() =>
                              setFilters((previous) => ({
                                ...previous,
                                page: previous.page - 1,
                              }))
                            }
                          >
                            <ChevronLeft size={12} /> Previous
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={safePage >= totalPages}
                            onClick={() =>
                              setFilters((previous) => ({
                                ...previous,
                                page: previous.page + 1,
                              }))
                            }
                          >
                            Next <ChevronRight size={12} />
                          </Button>
                        </div>
                      </div>
                    )}
                  </Panel>
                </div>

                <div className="min-w-0 space-y-5">
                  <Panel
                    eyebrow="Incident detail"
                    title={
                      selectedIncident
                        ? selectedIncident.incidentId
                        : "Workspace"
                    }
                  >
                    {!selectedIncident ? (
                      <EmptyState
                        icon={FileText}
                        title="Select an incident"
                        message="Choose a record from the register to review its details, timeline, playbooks, and indicators."
                      />
                    ) : (
                      <div className="space-y-5">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <SeverityBadge
                              severity={selectedIncident.severity}
                            />
                            <StatusBadge status={selectedIncident.status} />
                            <Badge variant="default" size="sm">
                              {selectedIncident.category}
                            </Badge>
                          </div>
                          <h3 className="mt-3 text-lg font-semibold text-white">
                            {selectedIncident.title}
                          </h3>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openEdit(selectedIncident)}
                            >
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => deleteIncident(selectedIncident)}
                            >
                              <Trash2 size={12} /> Delete
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openPlaybookForIncident()}
                            >
                              <BookOpen size={12} /> Playbook
                            </Button>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="incident-status"
                            className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]"
                          >
                            Update status
                          </label>
                          <select
                            id="incident-status"
                            value={selectedIncident.status}
                            onChange={(event) =>
                              updateStatus(
                                selectedIncident,
                                event.target.value as IncidentStatus,
                              )
                            }
                            className={cn(selectClass, "mt-1.5")}
                          >
                            {INCIDENT_STATUSES.map((status) => (
                              <option key={status} value={status}>
                                {status}
                              </option>
                            ))}
                          </select>
                          <p className="mt-1 font-mono text-[9px] leading-4 text-[#77847e]">
                            Status changes create a timeline entry from the
                            recorded transition.
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-3 rounded-md border border-white/[0.06] bg-black/20 p-3 font-mono text-[10px]">
                          <DetailItem
                            icon={User}
                            label="Analyst"
                            value={
                              selectedIncident.assignedAnalyst || "Unassigned"
                            }
                          />
                          <DetailItem
                            icon={Activity}
                            label="Detection"
                            value={
                              selectedIncident.detectionSource || "Not recorded"
                            }
                          />
                          <DetailItem
                            icon={CalendarClock}
                            label="Created"
                            value={formatDateTime(selectedIncident.createdAt)}
                          />
                          <DetailItem
                            icon={Clock}
                            label="Updated"
                            value={formatDateTime(selectedIncident.updatedAt)}
                          />
                        </div>

                        <DetailText
                          label="Description"
                          value={selectedIncident.description}
                        />
                        <DetailText
                          label="Investigation notes"
                          value={selectedIncident.investigationNotes}
                        />
                        <DetailText
                          label="Resolution summary"
                          value={selectedIncident.resolutionSummary}
                        />

                        <div>
                          <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">
                            Affected assets
                          </p>
                          <ChipList
                            values={selectedIncident.affectedAssets}
                            empty="No assets recorded."
                          />
                        </div>
                      </div>
                    )}
                  </Panel>

                  {selectedIncident && (
                    <>
                      <Panel
                        eyebrow="Investigation timeline"
                        title="Chronology"
                      >
                        <form onSubmit={submitTimeline} className="space-y-3">
                          <div className="grid gap-2 sm:grid-cols-2">
                            <select
                              value={timelineForm.type}
                              onChange={(event) =>
                                setTimelineForm((previous) => ({
                                  ...previous,
                                  type: event.target.value as TimelineType,
                                }))
                              }
                              aria-label="Timeline entry type"
                              className={selectClass}
                            >
                              {TIMELINE_TYPES.map((type) => (
                                <option key={type} value={type}>
                                  {type}
                                </option>
                              ))}
                            </select>
                            <input
                              type="datetime-local"
                              value={timelineForm.occurredAt}
                              onChange={(event) =>
                                setTimelineForm((previous) => ({
                                  ...previous,
                                  occurredAt: event.target.value,
                                }))
                              }
                              aria-label="Observation time"
                              className={selectClass}
                            />
                          </div>
                          <input
                            value={timelineForm.author}
                            onChange={(event) =>
                              setTimelineForm((previous) => ({
                                ...previous,
                                author: event.target.value,
                              }))
                            }
                            placeholder="Author / analyst"
                            aria-label="Timeline author"
                            className={inputClass}
                          />
                          <textarea
                            value={timelineForm.note}
                            onChange={(event) =>
                              setTimelineForm((previous) => ({
                                ...previous,
                                note: event.target.value,
                              }))
                            }
                            placeholder="Record an observation, action, or decision…"
                            aria-label="Timeline note"
                            className={textareaClass}
                          />
                          {timelineErrors.length > 0 && (
                            <ValidationList errors={timelineErrors} />
                          )}
                          <Button type="submit" size="sm">
                            <Plus size={12} /> Add timeline entry
                          </Button>
                        </form>

                        <div className="mt-5 max-h-[360px] space-y-3 overflow-y-auto border-t border-white/[0.05] pt-4">
                          {state.timeline
                            .filter(
                              (entry) =>
                                entry.incidentId === selectedIncident.id,
                            )
                            .slice(0, 25)
                            .map((entry) => (
                              <div
                                key={entry.id}
                                className="rounded-md border border-white/[0.06] bg-white/[0.02] p-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <Badge variant="secondary" size="sm">
                                    {entry.type}
                                  </Badge>
                                  <span className="font-mono text-[9px] text-[#77847e]">
                                    {formatDateTime(
                                      entry.occurredAt || entry.createdAt,
                                    )}
                                  </span>
                                </div>
                                <p className="mt-2 whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-[#dfe7e3]">
                                  {entry.note}
                                </p>
                                {entry.author && (
                                  <p className="mt-2 font-mono text-[9px] text-[#77847e]">
                                    {entry.author}
                                  </p>
                                )}
                              </div>
                            ))}
                          {state.timeline.filter(
                            (entry) => entry.incidentId === selectedIncident.id,
                          ).length === 0 && (
                            <p className="py-3 font-mono text-[10px] text-[#77847e]">
                              No timeline entries for this incident yet.
                            </p>
                          )}
                        </div>
                      </Panel>

                      <Panel
                        eyebrow="IOC correlation"
                        title="Indicator handoff"
                      >
                        <p className="mb-4 font-mono text-[10px] leading-5 text-[#77847e]">
                          Associated values come from structured incident
                          fields. Candidate values detected in notes are
                          unverified text matches. All lookups stay in the
                          existing investigation modules.
                        </p>
                        {indicatorGroups.length === 0 ? (
                          <EmptyState
                            icon={Network}
                            title="No indicators found"
                            message="Add IPs, domains, URLs, hashes, or CVEs to this incident to create module links."
                          />
                        ) : (
                          <div className="space-y-4">
                            {indicatorGroups.map((group) => (
                              <IndicatorGroupPanel
                                key={`${group.source}-${group.kind}`}
                                group={group}
                              />
                            ))}
                          </div>
                        )}
                      </Panel>
                    </>
                  )}
                </div>
              </div>
            )}

            {activeTab === "playbooks" && (
              <div className="space-y-6">
                <div className="rounded-xl border border-[#ffca8a]/20 bg-[#ffca8a]/[0.04] p-4 font-mono text-[11px] leading-6 text-[#e5d8c0]">
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      size={15}
                      className="mt-1 shrink-0 text-[#ffca8a]"
                    />
                    <div>
                      <p className="uppercase tracking-[.12em] text-[#ffca8a]">
                        Guidance vs. findings
                      </p>
                      <p className="mt-1">{PLAYBOOK_GUIDANCE_CAVEAT}</p>
                    </div>
                  </div>
                </div>

                <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
                  <Panel
                    eyebrow="10 response playbooks"
                    title="Library"
                    className="lg:sticky lg:top-6 lg:self-start"
                  >
                    <div className="space-y-2">
                      {SOC_PLAYBOOKS.map((playbook, index) => (
                        <button
                          key={playbook.id}
                          type="button"
                          onClick={() => setSelectedPlaybookId(playbook.id)}
                          className={cn(
                            "w-full rounded-md border p-3 text-left transition-colors",
                            selectedPlaybook.id === playbook.id
                              ? "border-[#00ff91]/30 bg-[#00ff91]/[0.07]"
                              : "border-white/[0.06] hover:border-[#58d7f7]/30",
                          )}
                        >
                          <span className="font-mono text-[9px] text-[#77847e]">
                            {String(index + 1).padStart(2, "0")} ·{" "}
                            {playbook.category}
                          </span>
                          <span className="mt-1 block font-mono text-[11px] leading-5 text-[#dfe7e3]">
                            {playbook.title}
                          </span>
                          <span className="mt-1 block font-mono text-[9px] text-[#77847e]">
                            {playbook.investigationChecklist.length} checklist
                            steps
                          </span>
                        </button>
                      ))}
                    </div>
                  </Panel>

                  <div className="space-y-6">
                    <Panel
                      eyebrow="Response playbook"
                      title={selectedPlaybook.title}
                      action={
                        <Badge variant="default" size="sm">
                          {selectedPlaybook.category}
                        </Badge>
                      }
                    >
                      <p className="font-mono text-xs leading-6 text-[#bdc8c2]">
                        {selectedPlaybook.overview}
                      </p>

                      {selectedIncident && selectedWorkflow ? (
                        <div className="mt-6 rounded-lg border border-[#58d7f7]/20 bg-[#58d7f7]/[0.03] p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[.14em] text-[#58d7f7]">
                                <ListChecks size={14} />
                                Interactive workflow ·{" "}
                                {selectedIncident.incidentId}
                              </p>
                              <p className="mt-1 font-mono text-[10px] text-[#77847e]">
                                Progress is saved with this incident and
                                playbook.
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={resetChecklist}
                            >
                              <RefreshCw size={12} /> Reset
                            </Button>
                          </div>
                          <div className="mt-4">
                            <div className="flex items-center justify-between font-mono text-[10px] text-[#9ba8a1]">
                              <span>
                                {selectedWorkflow.percentage}% complete
                              </span>
                              <span>
                                {selectedWorkflow.completed}/
                                {selectedWorkflow.total} steps ·{" "}
                                {selectedWorkflow.remaining} remaining
                              </span>
                            </div>
                            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.06]">
                              <div
                                className="h-full rounded-full bg-[#00ff91] transition-all"
                                style={{
                                  width: `${selectedWorkflow.percentage}%`,
                                }}
                              />
                            </div>
                          </div>
                          <div className="mt-5 space-y-3">
                            {selectedWorkflow.stepStates.map(
                              ({ step, state }, index) => (
                                <div
                                  key={step.id}
                                  className={cn(
                                    "rounded-md border p-3 transition-colors",
                                    state.completed
                                      ? "border-[#00ff91]/20 bg-[#00ff91]/[0.03]"
                                      : "border-white/[0.07] bg-black/20",
                                  )}
                                >
                                  <div className="flex items-start gap-3">
                                    <input
                                      type="checkbox"
                                      checked={state.completed}
                                      onChange={() => toggleChecklistStep(step)}
                                      aria-label={`Complete step ${index + 1}: ${step.title}`}
                                      className="mt-1 size-4 accent-[#00ff91]"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <p
                                        className={cn(
                                          "font-mono text-xs text-[#dfe7e3]",
                                          state.completed &&
                                            "line-through text-[#77847e]",
                                        )}
                                      >
                                        {String(index + 1).padStart(2, "0")} ·{" "}
                                        {step.title}
                                      </p>
                                      <p className="mt-1 font-mono text-[10px] leading-5 text-[#77847e]">
                                        {step.detail}
                                      </p>
                                      <textarea
                                        value={
                                          noteDrafts[step.id] ?? state.note
                                        }
                                        onChange={(event) =>
                                          setNoteDrafts((previous) => ({
                                            ...previous,
                                            [step.id]: event.target.value,
                                          }))
                                        }
                                        onBlur={(event) =>
                                          commitChecklistNote(
                                            step.id,
                                            event.currentTarget.value,
                                          )
                                        }
                                        placeholder="Analyst note for this step (saved on blur)…"
                                        aria-label={`Note for ${step.title}`}
                                        className={cn(
                                          textareaClass,
                                          "mt-2 min-h-[64px]",
                                        )}
                                      />
                                      <p className="mt-1 font-mono text-[9px] text-[#77847e]">
                                        {state.completed && state.completedAt
                                          ? `Completed ${formatDateTime(state.completedAt)}`
                                          : "Not completed"}
                                      </p>
                                    </div>
                                  </div>
                                </div>
                              ),
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-6 rounded-lg border border-white/[0.08] bg-white/[0.02] p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex items-start gap-2">
                              <Info
                                size={15}
                                className="mt-0.5 text-[#58d7f7]"
                              />
                              <div>
                                <p className="font-mono text-[10px] uppercase tracking-[.14em] text-[#58d7f7]">
                                  Guidance-only mode
                                </p>
                                <p className="mt-1 font-mono text-[10px] leading-5 text-[#77847e]">
                                  Select an incident to mark steps, save notes,
                                  record timestamps, and track progress.
                                </p>
                              </div>
                            </div>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setActiveTab("incidents")}
                            >
                              <ClipboardList size={12} /> Choose incident
                            </Button>
                          </div>
                          <ol className="mt-4 space-y-2">
                            {selectedPlaybook.investigationChecklist.map(
                              (step, index) => (
                                <li
                                  key={step.id}
                                  className="rounded border border-white/[0.05] p-3"
                                >
                                  <p className="font-mono text-[11px] text-[#dfe7e3]">
                                    {String(index + 1).padStart(2, "0")} ·{" "}
                                    {step.title}
                                  </p>
                                  <p className="mt-1 font-mono text-[10px] leading-5 text-[#77847e]">
                                    {step.detail}
                                  </p>
                                </li>
                              ),
                            )}
                          </ol>
                        </div>
                      )}
                    </Panel>

                    <div className="grid gap-4 md:grid-cols-2">
                      <GuidanceList
                        title="Detection indicators"
                        items={selectedPlaybook.detectionIndicators}
                      />
                      <GuidanceList
                        title="Initial triage"
                        items={selectedPlaybook.initialTriage}
                      />
                      <GuidanceList
                        title="Evidence collection"
                        items={selectedPlaybook.evidenceCollection}
                      />
                      <GuidanceList
                        title="Containment"
                        items={selectedPlaybook.containment}
                      />
                      <GuidanceList
                        title="Eradication"
                        items={selectedPlaybook.eradication}
                      />
                      <GuidanceList
                        title="Recovery"
                        items={selectedPlaybook.recovery}
                      />
                      <GuidanceList
                        title="Post-incident review"
                        items={selectedPlaybook.postIncidentReview}
                      />
                      <Panel
                        eyebrow="Defensive tooling"
                        title="Tools & references"
                      >
                        <div className="space-y-4">
                          <div>
                            <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">
                              Suggested tools
                            </p>
                            <ul className="mt-2 space-y-1.5">
                              {selectedPlaybook.tools.map((tool) => (
                                <li
                                  key={tool}
                                  className="font-mono text-[10px] leading-5 text-[#bdc8c2]"
                                >
                                  · {tool}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">
                              Official references
                            </p>
                            <div className="mt-2 space-y-2">
                              {selectedPlaybook.references.map((reference) => (
                                <ExternalRef
                                  key={reference.url}
                                  href={reference.url}
                                >
                                  {reference.label}
                                </ExternalRef>
                              ))}
                            </div>
                          </div>
                          <div>
                            <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">
                              MITRE techniques
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {selectedPlaybook.mitreTechniques.map(
                                (technique) => (
                                  <a
                                    key={technique.id}
                                    href={technique.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="rounded border border-[#58d7f7]/20 bg-[#58d7f7]/[0.04] px-2 py-1 font-mono text-[9px] text-[#58d7f7] hover:border-[#58d7f7]/50"
                                  >
                                    {technique.id}
                                  </a>
                                ),
                              )}
                            </div>
                          </div>
                        </div>
                      </Panel>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "mitre" && (
              <div className="space-y-6">
                <Panel
                  eyebrow="MITRE ATT&CK"
                  title="Verified defensive context"
                >
                  <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
                    <div className="space-y-3 font-mono text-[11px] leading-6 text-[#bdc8c2]">
                      <p>{MITRE_CAVEAT}</p>
                      <p>
                        Technique names, tactics, and sub-technique identifiers
                        were checked against the official MITRE ATT&amp;CK
                        Enterprise STIX dataset. They are descriptive references
                        for the playbooks, not incident findings.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <ExternalRef href={MITRE_SOURCE_URL}>
                        {MITRE_SOURCE_LABEL} · website
                      </ExternalRef>
                      <ExternalRef href={MITRE_STIX_SOURCE_URL}>
                        Official attack-stix-data repository
                      </ExternalRef>
                    </div>
                  </div>
                </Panel>

                <Panel
                  eyebrow={`${mitreRows.length} verified references`}
                  title="Techniques & sub-techniques used by playbooks"
                >
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] border-collapse font-mono text-xs">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-left text-[9px] uppercase tracking-[.12em] text-[#77847e]">
                          <th className="py-2 pr-3 font-normal">ID</th>
                          <th className="py-2 pr-3 font-normal">Name</th>
                          <th className="py-2 pr-3 font-normal">Tactics</th>
                          <th className="py-2 pr-3 font-normal">Type</th>
                          <th className="py-2 pr-3 font-normal">Playbooks</th>
                          <th className="py-2 text-right font-normal">
                            Reference
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {mitreRows.map(({ ref, playbooks }) => (
                          <tr
                            key={ref.id}
                            className="border-b border-white/[0.04] align-top"
                          >
                            <td className="py-3 pr-3 text-[#58d7f7]">
                              {ref.id}
                            </td>
                            <td className="py-3 pr-3 text-[#dfe7e3]">
                              {ref.name}
                            </td>
                            <td className="py-3 pr-3 text-[10px] text-[#9ba8a1]">
                              {ref.tactics.join(", ")}
                            </td>
                            <td className="py-3 pr-3 text-[10px] text-[#9ba8a1]">
                              {ref.isSubtechnique
                                ? "Sub-technique"
                                : "Technique"}
                            </td>
                            <td className="py-3 pr-3 text-[10px] text-[#77847e]">
                              {playbooks.length} playbook
                              {playbooks.length === 1 ? "" : "s"}
                            </td>
                            <td className="py-3 text-right">
                              <a
                                href={ref.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#58d7f7] hover:text-[#91e8fb]"
                              >
                                MITRE <ExternalLink size={11} />
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              </div>
            )}
          </>
        )}
      </main>

      <Modal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editingIncidentId
            ? "Edit security incident"
            : "Create security incident"
        }
      >
        <form
          onSubmit={submitIncident}
          className="max-h-[72vh] space-y-5 overflow-y-auto pr-1"
        >
          {formErrors.length > 0 && <ValidationList errors={formErrors} />}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <Input
                id="incident-title"
                label="Incident title"
                value={form.title}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    title: event.target.value,
                  }))
                }
                placeholder="e.g. Credential phishing report from finance"
              />
            </div>
            <div>
              <label
                htmlFor="incident-category"
                className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]"
              >
                Category
              </label>
              <select
                id="incident-category"
                value={form.category}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    category: event.target.value as IncidentCategory,
                  }))
                }
                className={cn(selectClass, "mt-1.5")}
              >
                {INCIDENT_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="incident-severity"
                className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]"
              >
                Severity
              </label>
              <select
                id="incident-severity"
                value={form.severity}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    severity: event.target.value as IncidentSeverity,
                  }))
                }
                className={cn(selectClass, "mt-1.5")}
              >
                {INCIDENT_SEVERITIES.map((severity) => (
                  <option key={severity} value={severity}>
                    {severity}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="incident-form-status"
                className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]"
              >
                Status
              </label>
              <select
                id="incident-form-status"
                value={form.status}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    status: event.target.value as IncidentStatus,
                  }))
                }
                className={cn(selectClass, "mt-1.5")}
              >
                {INCIDENT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="incident-analyst"
                className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]"
              >
                Assigned analyst
              </label>
              <input
                id="incident-analyst"
                value={form.assignedAnalyst}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    assignedAnalyst: event.target.value,
                  }))
                }
                placeholder="Analyst name or team"
                className={cn(inputClass, "mt-1.5")}
              />
            </div>
            <div>
              <label
                htmlFor="incident-detection"
                className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]"
              >
                Detection source
              </label>
              <input
                id="incident-detection"
                value={form.detectionSource}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    detectionSource: event.target.value,
                  }))
                }
                placeholder="EDR alert, user report, SIEM rule…"
                className={cn(inputClass, "mt-1.5")}
              />
            </div>
            <div>
              <label
                htmlFor="incident-playbook"
                className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]"
              >
                Primary playbook
              </label>
              <select
                id="incident-playbook"
                value={form.playbookId}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    playbookId: event.target.value as PlaybookId | "",
                  }))
                }
                className={cn(selectClass, "mt-1.5")}
              >
                <option value="">No playbook assigned</option>
                {SOC_PLAYBOOKS.map((playbook) => (
                  <option key={playbook.id} value={playbook.id}>
                    {playbook.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <Textarea
                id="incident-description"
                label="Description"
                value={form.description}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    description: event.target.value,
                  }))
                }
                placeholder="What was observed? Keep findings separate from hypotheses."
              />
            </div>
            <Textarea
              id="incident-assets"
              label="Affected assets (one per line)"
              value={form.affectedAssetsText}
              onChange={(event) =>
                setForm((previous) => ({
                  ...previous,
                  affectedAssetsText: event.target.value,
                }))
              }
              className="min-h-[80px]"
            />
            <Textarea
              id="incident-ips"
              label="IPs (one per line)"
              value={form.ipsText}
              onChange={(event) =>
                setForm((previous) => ({
                  ...previous,
                  ipsText: event.target.value,
                }))
              }
              className="min-h-[80px]"
            />
            <Textarea
              id="incident-domains"
              label="Domains (one per line)"
              value={form.domainsText}
              onChange={(event) =>
                setForm((previous) => ({
                  ...previous,
                  domainsText: event.target.value,
                }))
              }
              className="min-h-[80px]"
            />
            <Textarea
              id="incident-urls"
              label="URLs (one per line)"
              value={form.urlsText}
              onChange={(event) =>
                setForm((previous) => ({
                  ...previous,
                  urlsText: event.target.value,
                }))
              }
              className="min-h-[80px]"
            />
            <Textarea
              id="incident-hashes"
              label="Hashes (one per line)"
              value={form.hashesText}
              onChange={(event) =>
                setForm((previous) => ({
                  ...previous,
                  hashesText: event.target.value,
                }))
              }
              className="min-h-[80px]"
            />
            <Textarea
              id="incident-cves"
              label="CVEs (one per line)"
              value={form.cvesText}
              onChange={(event) =>
                setForm((previous) => ({
                  ...previous,
                  cvesText: event.target.value,
                }))
              }
              className="min-h-[80px]"
            />
            <div className="md:col-span-2">
              <Textarea
                id="incident-notes"
                label="Investigation notes"
                value={form.investigationNotes}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    investigationNotes: event.target.value,
                  }))
                }
                placeholder="Analyst observations and verified findings"
              />
            </div>
            <div className="md:col-span-2">
              <Textarea
                id="incident-resolution"
                label="Resolution summary"
                value={form.resolutionSummary}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    resolutionSummary: event.target.value,
                  }))
                }
                placeholder="Root cause, actions taken, residual risk"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
            <p className="font-mono text-[9px] leading-4 text-[#77847e]">
              Values are validated before storage. Incident text is treated as
              untrusted and displayed as plain text.
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setFormOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" isLoading={savingIncident}>
                {editingIncidentId ? "Save changes" : "Create incident"}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <footer className="border-t border-white/[0.06] px-5 py-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 font-mono text-[9px] uppercase tracking-[.12em] text-[#77847e]">
          <span>Defensive incident response workspace · guidance only</span>
          <span>
            No automatic blocking · no malware execution · no external
            modifications
          </span>
        </div>
      </footer>
    </div>
  );
}

function Panel({
  eyebrow,
  title,
  action,
  children,
  className,
}: {
  eyebrow: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-xl border border-white/[0.06] bg-[#090c0f]/80 p-5 lg:p-6",
        className,
      )}
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[9px] uppercase tracking-[.18em] text-[#58d7f7]">
            {eyebrow}
          </p>
          <h2 className="mt-1 text-sm font-semibold text-white">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  detail,
  tone,
  testId,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  detail: string;
  tone: Tone;
  testId: string;
}) {
  const style = TONE_STYLES[tone];
  return (
    <div
      className={cn("rounded-xl border bg-[#090c0f]/80 p-4", style.border)}
      data-testid={testId}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[9px] uppercase tracking-[.14em] text-[#77847e]">
          {label}
        </p>
        <Icon size={16} className={style.text} />
      </div>
      <p
        className="mt-3 text-2xl font-semibold text-white"
        data-testid={`${testId}-value`}
      >
        {value}
      </p>
      <p className="mt-1 font-mono text-[9px] text-[#77847e]">{detail}</p>
    </div>
  );
}

function BarRow({
  label,
  count,
  total,
  color,
}: {
  label: string;
  count: number;
  total: number;
  color: string;
}) {
  const width = percent(count, total);
  return (
    <div>
      <div className="flex items-center justify-between gap-3 font-mono text-[10px]">
        <span className="text-[#bdc8c2]">{label}</span>
        <span className="text-[#77847e]">
          {count} · {width}%
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className={cn("h-full rounded-full transition-all", color)}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  message,
  action,
}: {
  icon: LucideIcon;
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-dashed border-white/[0.08] px-4 py-8 text-center">
      <Icon size={22} className="text-[#77847e]" />
      <p className="mt-3 font-mono text-xs text-[#bdc8c2]">{title}</p>
      <p className="mt-1 max-w-sm font-mono text-[10px] leading-5 text-[#77847e]">
        {message}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

function SeverityBadge({ severity }: { severity: IncidentSeverity }) {
  return <Badge variant={SEVERITY_VARIANT[severity]}>{severity}</Badge>;
}

function StatusBadge({ status }: { status: IncidentStatus }) {
  return (
    <Badge
      variant={STATUS_VARIANT[status]}
      className={status === "Closed" ? "opacity-70" : undefined}
    >
      {status}
    </Badge>
  );
}

function DetailItem({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1 text-[9px] uppercase tracking-[.12em] text-[#77847e]">
        <Icon size={11} />
        {label}
      </p>
      <p className="mt-1 break-words text-[#bdc8c2]">{value}</p>
    </div>
  );
}

function DetailText({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">
        {label}
      </p>
      <p className="mt-1 whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-[#bdc8c2]">
        {value || "Not recorded."}
      </p>
    </div>
  );
}

function ChipList({ values, empty }: { values: string[]; empty: string }) {
  if (values.length === 0) {
    return <p className="mt-2 font-mono text-[10px] text-[#77847e]">{empty}</p>;
  }
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {values.map((value) => (
        <span
          key={value}
          className="max-w-full break-all rounded border border-white/[0.08] bg-white/[0.02] px-2 py-1 font-mono text-[9px] text-[#9ba8a1]"
        >
          {value}
        </span>
      ))}
    </div>
  );
}

function IndicatorGroupPanel({ group }: { group: IndicatorGroup }) {
  return (
    <div
      className="rounded-md border border-white/[0.07] bg-white/[0.02] p-3"
      data-testid={`indicator-group-${group.source}-${group.kind}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[10px] uppercase tracking-[.12em] text-[#bdc8c2]">
          {group.label}
        </p>
        <Badge
          variant={group.source === "associated" ? "secondary" : "warning"}
          size="sm"
        >
          {group.source === "associated" ? "Associated" : "Unverified match"}
        </Badge>
      </div>
      <div className="mt-3 space-y-3">
        {group.values.map((value, index) => (
          <div
            key={`${group.kind}-${value}-${index}`}
            className="border-t border-white/[0.04] pt-2 first:border-0 first:pt-0"
          >
            <p className="break-all font-mono text-[10px] text-[#dfe7e3]">
              {value}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {group.links
                .filter((link) => link.label === value)
                .map((link) => (
                  <Link
                    key={link.id}
                    href={link.href}
                    className="inline-flex items-center gap-1 rounded border border-[#58d7f7]/20 bg-[#58d7f7]/[0.03] px-2 py-1 font-mono text-[9px] text-[#58d7f7] transition-colors hover:border-[#58d7f7]/50 hover:text-[#91e8fb]"
                  >
                    {link.module}
                    <ExternalLink size={9} className="mt-1 shrink-0" />
                  </Link>
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function GuidanceList({ title, items }: { title: string; items: string[] }) {
  return (
    <Panel eyebrow="Playbook section" title={title}>
      <ul className="space-y-2">
        {items.map((item, index) => (
          <li
            key={`${title}-${index}`}
            className="flex gap-2 font-mono text-[10px] leading-5 text-[#bdc8c2]"
          >
            <span className="mt-0.5 shrink-0 text-[#58d7f7]">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="whitespace-pre-wrap break-words">{item}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ExternalRef({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-start justify-between gap-2 rounded border border-white/[0.08] bg-white/[0.02] px-3 py-2 font-mono text-[10px] leading-5 text-[#9ba8a1] transition-colors hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
    >
      <span>{children}</span>
      <ExternalLink size={11} className="mt-1 shrink-0" />
    </a>
  );
}

function ValidationList({ errors }: { errors: string[] }) {
  return (
    <div className="rounded-md border border-[#ff7b72]/30 bg-[#ff7b72]/[0.05] p-3">
      <p className="flex items-center gap-2 font-mono text-[10px] uppercase text-[#ff7b72]">
        <AlertCircle size={13} />
        Fix the following
      </p>
      <ul className="mt-2 space-y-1">
        {errors.map((error, index) => (
          <li
            key={`${error}-${index}`}
            className="break-words font-mono text-[9px] leading-4 text-[#ff7b72]"
          >
            {error}
          </li>
        ))}
      </ul>
    </div>
  );
}

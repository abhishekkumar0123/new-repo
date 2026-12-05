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
  ArrowLeft,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Cloud,
  ExternalLink,
  Filter,
  GraduationCap,
  HardDrive,
  Info,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Map,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Target,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  createSupabaseBrowser,
  getSupabaseConfigError,
} from "@/lib/supabase/browser";
import { CERTIFICATIONS, CERTIFICATION_COST_NOTE, findCertification } from "@/lib/learning/certifications";
import { findLab, labStepId, LABS } from "@/lib/learning/labs";
import { generatePlan, type PlannerInput } from "@/lib/learning/planner";
import { findPath, LEARNING_PATHS } from "@/lib/learning/paths";
import {
  QUIZ_QUESTIONS,
  QUIZ_TOPICS,
  questionsForTopic,
  scoreAnswers,
} from "@/lib/learning/quizzes";
import {
  findResource,
  LEARNING_RESOURCES,
  RESOURCE_VERIFICATION_NOTE,
} from "@/lib/learning/resources";
import { learningGoalSchema } from "@/lib/learning/schema";
import {
  computeLearningStats,
  EMPTY_LEARNING_STATE,
  formatDisplayDate,
  latestQuizAttempt,
  pathProgress,
  plannerTotals,
  QUIZ_QUESTION_COUNT,
  touchActivity,
  todayIso,
} from "@/lib/learning/stats";
import {
  clearLocalState,
  createLearningId,
  getAuthenticatedUser,
  HIDDEN_LEARNING_STORAGE_MESSAGE,
  loadRemoteState,
  mergeRemoteState,
  normalizeLearningState,
  readLocalState,
  upsertRemoteState,
  writeLocalState,
} from "@/lib/learning/storage";
import {
  DIFFICULTIES,
  PLANNER_TASK_TYPES,
  type Difficulty,
  type LearningPathId,
  type LearningState,
  type LearningView,
  type PlannerPlan,
  type PlannerTask,
  type QuizQuestion,
  type StorageMode,
} from "@/lib/learning/types";

const VIEWS: Array<{ id: LearningView; label: string; icon: ReactNode; hint: string }> = [
  { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={14} />, hint: "Progress calculated from your records" },
  { id: "paths", label: "Learning Paths", icon: <Map size={14} />, hint: "11 sequenced study maps" },
  { id: "certifications", label: "Certifications", icon: <Award size={14} />, hint: "Official links and free preparation" },
  { id: "quiz", label: "Quiz Engine", icon: <ListChecks size={14} />, hint: "Original MCQs with feedback and retakes" },
  { id: "labs", label: "Simulated Labs", icon: <Terminal size={14} />, hint: "Safe reasoning exercises" },
  { id: "planner", label: "Study Planner", icon: <CalendarDays size={14} />, hint: "Generate and track a schedule" },
  { id: "resources", label: "Resources", icon: <BookOpen size={14} />, hint: "Free-first official links" },
];

const COST_COLORS: Record<string, string> = {
  Free: "#00ff91",
  "Free with optional paid content": "#58d7f7",
  "Paid exam": "#ffca8a",
};

type Banner = { kind: "success" | "error" | "info"; message: string };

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
      <p className="mt-2 text-2xl font-semibold" style={{ color: color ?? "#dfe7e3" }}>{value}</p>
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
      <GraduationCap className="mx-auto mb-3 text-[#77847e]" size={22} />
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
    primary: "border-[#00ff91]/40 bg-[#00ff91] text-[#06110b] hover:bg-[#61ffb8]",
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
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

function CostTag({ cost }: { cost: string }) {
  const color = COST_COLORS[cost] ?? "#9ba8a1";
  return (
    <span
      className="whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[9px] uppercase"
      style={{ color, borderColor: `${color}55`, backgroundColor: `${color}14` }}
    >
      {cost}
    </span>
  );
}

function ProgressBar({ percent, color = "#00ff91", testId }: { percent: number; color?: string; testId?: string }) {
  return (
    <div className="h-1.5 w-full bg-white/[0.05]" data-testid={testId} aria-label={`${percent}% complete`}>
      <div className="h-full transition-all" style={{ width: `${Math.min(100, Math.max(0, percent))}%`, backgroundColor: color }} />
    </div>
  );
}

function ResourceList({ ids }: { ids: string[] }) {
  const resources = ids.map(findResource).filter((item) => item !== null);
  if (resources.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {resources.map((resource) => (
        <a
          key={resource.id}
          href={resource.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 border border-white/[0.08] px-2 py-1 font-mono text-[9px] text-[#9ba8a1] transition hover:border-[#58d7f7]/30 hover:text-[#58d7f7]"
        >
          {resource.label} <ExternalLink size={10} />
        </a>
      ))}
    </div>
  );
}

const initialPlanner: PlannerInput = {
  label: "",
  hoursPerWeek: 4,
  weeks: 8,
  pathId: "security-foundations",
  certificationId: "",
};

export function LearningHub() {
  const [view, setView] = useState<LearningView>("dashboard");
  const [state, setState] = useState<LearningState>(EMPTY_LEARNING_STATE);
  const [loading, setLoading] = useState(true);
  const [storageMode, setStorageMode] = useState<StorageMode>("checking");
  const [storageDetail, setStorageDetail] = useState(HIDDEN_LEARNING_STORAGE_MESSAGE);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [pathSearch, setPathSearch] = useState("");
  const [pathLevel, setPathLevel] = useState("All");
  const [expandedPathId, setExpandedPathId] = useState<string | null>(null);
  const [certVendor, setCertVendor] = useState("All");
  const [certSearch, setCertSearch] = useState("");
  const [quizTopic, setQuizTopic] = useState<string>(QUIZ_TOPICS[0].id);
  const [quizDifficulty, setQuizDifficulty] = useState<Difficulty | "Mixed">("Mixed");
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizResult, setQuizResult] = useState<ReturnType<typeof scoreAnswers> | null>(null);
  const [labId, setLabId] = useState(LABS[0].id);
  const [plannerForm, setPlannerForm] = useState<PlannerInput>(initialPlanner);
  const [goalText, setGoalText] = useState("");
  const [goalDate, setGoalDate] = useState("");
  const [resourceSearch, setResourceSearch] = useState("");

  const initialized = useRef(false);
  const userIdRef = useRef<string | null>(null);
  const supabaseRef = useRef<ReturnType<typeof createSupabaseBrowser>>(null);
  const syncChainRef = useRef<Promise<void>>(Promise.resolve());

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
        `${getSupabaseConfigError() ?? "Supabase is not configured."} ${HIDDEN_LEARNING_STORAGE_MESSAGE}`,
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
            `Local browser storage is active. Sign in to a site account to sync study progress. ${HIDDEN_LEARNING_STORAGE_MESSAGE}`,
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
          `Signed in as ${user.email ?? user.id}. Study records are row-level secured to this account. ${writeError ?? ""}`.trim(),
        );
      } catch (error) {
        setStorageMode("unavailable");
        setStorageDetail(
          `Remote sync is unavailable: ${error instanceof Error ? error.message : "unknown error"}. Using local browser storage only. ${HIDDEN_LEARNING_STORAGE_MESSAGE}`,
        );
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const stats = useMemo(() => computeLearningStats(state), [state]);
  const selectedLab = useMemo(() => findLab(labId), [labId]);
  const filteredPaths = useMemo(() => {
    const query = pathSearch.trim().toLowerCase();
    return LEARNING_PATHS.filter((path) => {
      if (pathLevel !== "All" && path.level !== pathLevel) return false;
      if (!query) return true;
      return [path.title, path.summary, ...path.outcomes]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [pathSearch, pathLevel]);
  const filteredCerts = useMemo(() => {
    const query = certSearch.trim().toLowerCase();
    return CERTIFICATIONS.filter((cert) => {
      if (certVendor !== "All" && cert.vendor !== certVendor) return false;
      if (!query) return true;
      return `${cert.vendor} ${cert.name}`.toLowerCase().includes(query);
    });
  }, [certSearch, certVendor]);
  const filteredResources = useMemo(() => {
    const query = resourceSearch.trim().toLowerCase();
    if (!query) return LEARNING_RESOURCES;
    return LEARNING_RESOURCES.filter((resource) =>
      `${resource.label} ${resource.note} ${resource.url}`
        .toLowerCase()
        .includes(query),
    );
  }, [resourceSearch]);
  const latestAttempt = useMemo(() => latestQuizAttempt(state), [state]);

  const applyState = useCallback((next: LearningState, successMessage?: string) => {
    const normalized = normalizeLearningState(touchActivity(next));
    setState(normalized);
    const writeError = writeLocalState(normalized);
    if (writeError) {
      setBanner({ kind: "error", message: writeError });
      return;
    }
    if (successMessage) setBanner({ kind: "success", message: successMessage });

    // Serialize full-state writes so a slower earlier request cannot overwrite newer progress.
    if (supabaseRef.current && userIdRef.current) {
      const supabase = supabaseRef.current;
      const userId = userIdRef.current;
      syncChainRef.current = syncChainRef.current
        .catch(() => undefined)
        .then(() => upsertRemoteState(supabase, userId, normalized));
      void syncChainRef.current.catch((error: unknown) => {
        setBanner({
          kind: "error",
          message: `Saved locally, but remote sync failed: ${error instanceof Error ? error.message : "unknown error"}`,
        });
      });
    }
  }, []);

  function toggleLesson(lessonId: string) {
    const existing = state.lessonProgress.find((item) => item.lessonId === lessonId);
    const updated = {
      lessonId,
      completed: !existing?.completed,
      notes: existing?.notes ?? "",
      completedAt: !existing?.completed ? new Date().toISOString() : null,
    };
    const next = {
      ...state,
      lessonProgress: [
        ...state.lessonProgress.filter((item) => item.lessonId !== lessonId),
        updated,
      ],
    };
    applyState(next, updated.completed ? "Lesson marked complete." : "Lesson marked incomplete.");
  }

  function updateLessonNotes(lessonId: string, notes: string) {
    const existing = state.lessonProgress.find((item) => item.lessonId === lessonId);
    const updated = {
      lessonId,
      completed: existing?.completed ?? false,
      completedAt: existing?.completedAt ?? null,
      notes,
    };
    const next: LearningState = {
      ...state,
      lessonProgress: [
        ...state.lessonProgress.filter((item) => item.lessonId !== lessonId),
        updated,
      ],
    };
    applyState(next);
  }

  function startQuiz() {
    const questions = questionsForTopic(quizTopic, quizDifficulty);
    if (questions.length === 0) {
      setBanner({ kind: "info", message: "No questions match that topic and difficulty. Try Mixed." });
      return;
    }
    setQuizQuestions(questions);
    setQuizAnswers({});
    setQuizResult(null);
    setBanner(null);
  }

  function retakeQuiz() {
    setQuizAnswers({});
    setQuizResult(null);
  }

  function submitQuiz() {
    if (quizQuestions.length === 0 || quizResult) return;
    const result = scoreAnswers(quizQuestions, quizAnswers);
    setQuizResult(result);
    const pathId = quizQuestions[0]?.pathId ?? "security-foundations";
    const attempt = {
      id: createLearningId(),
      topicId: quizTopic,
      pathId,
      difficulty: quizDifficulty,
      answers: quizAnswers,
      correct: result.correct,
      total: result.total,
      score: result.score,
      completedAt: new Date().toISOString(),
    };
    applyState(
      { ...state, quizAttempts: [attempt, ...state.quizAttempts] },
      `Quiz saved: ${result.correct}/${result.total} correct (${result.score}%).`,
    );
  }

  function toggleLabStep(lab: (typeof LABS)[number], index: number) {
    const stepId = labStepId(lab.id, index);
    const current = state.labProgress.find((item) => item.labId === lab.id) ?? {
      labId: lab.id,
      completedSteps: [],
      notes: "",
      completedAt: null,
    };
    const completedSteps = current.completedSteps.includes(stepId)
      ? current.completedSteps.filter((item) => item !== stepId)
      : [...current.completedSteps, stepId];
    const updated = {
      ...current,
      completedSteps,
      completedAt:
        completedSteps.length === lab.steps.length ? new Date().toISOString() : null,
    };
    const next: LearningState = {
      ...state,
      labProgress: [
        ...state.labProgress.filter((item) => item.labId !== lab.id),
        updated,
      ],
    };
    applyState(next, updated.completedAt ? "Lab marked complete." : undefined);
  }

  function updateLabNotes(labIdValue: string, notes: string) {
    const lab = findLab(labIdValue);
    if (!lab) return;
    const current = state.labProgress.find((item) => item.labId === labIdValue) ?? {
      labId: labIdValue,
      completedSteps: [],
      completedAt: null,
      notes: "",
    };
    const next: LearningState = {
      ...state,
      labProgress: [
        ...state.labProgress.filter((item) => item.labId !== labIdValue),
        { ...current, notes },
      ],
    };
    applyState(next);
  }

  function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const plan = generatePlan(plannerForm);
    const next: LearningState = { ...state, planners: [plan, ...state.planners] };
    applyState(next, `Created “${plan.label}” with ${plan.tasks.length} tasks.`);
    setPlannerForm({ ...initialPlanner, label: "" });
  }

  function toggleTask(planId: string, taskId: string) {
    const next: LearningState = {
      ...state,
      planners: state.planners.map((plan) =>
        plan.id !== planId
          ? plan
          : {
              ...plan,
              tasks: plan.tasks.map((task) =>
                task.id === taskId
                  ? {
                      ...task,
                      completed: !task.completed,
                      completedAt: !task.completed ? new Date().toISOString() : null,
                    }
                  : task,
              ),
            },
      ),
    };
    applyState(next);
  }

  function deletePlan(planId: string) {
    if (!window.confirm("Delete this study plan and all of its task progress?")) return;
    const next: LearningState = {
      ...state,
      planners: state.planners.filter((plan) => plan.id !== planId),
    };
    applyState(next, "Study plan deleted.");
  }

  function addGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = learningGoalSchema.safeParse({
      id: createLearningId(),
      text: goalText,
      targetDate: goalDate,
      completed: false,
    });
    if (!parsed.success) {
      setBanner({ kind: "error", message: "Enter a goal of 1–240 characters and an optional valid date." });
      return;
    }
    const next: LearningState = { ...state, goals: [parsed.data, ...state.goals] };
    applyState(next, "Goal added.");
    setGoalText("");
    setGoalDate("");
  }

  function toggleGoal(id: string) {
    const next: LearningState = {
      ...state,
      goals: state.goals.map((goal) =>
        goal.id === id ? { ...goal, completed: !goal.completed } : goal,
      ),
    };
    applyState(next);
  }

  function openPath(pathId: LearningPathId) {
    setExpandedPathId(pathId);
    setView("paths");
  }

  return (
    <main className="min-h-screen px-4 pb-24 pt-24 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl" data-testid="learning-root">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[.14em] text-[#9ba8a1] transition hover:text-[#00ff91]"
          >
            <ArrowLeft size={14} /> Portfolio
          </Link>
          <div className="flex flex-wrap gap-2">
            <Link href="/cloud-security" className="border border-white/[0.08] px-3 py-1.5 font-mono text-[9px] uppercase text-[#9ba8a1] transition hover:border-[#00ff91]/30 hover:text-[#00ff91]">
              Cloud Security
            </Link>
            <Link href="/compliance-center" className="border border-white/[0.08] px-3 py-1.5 font-mono text-[9px] uppercase text-[#9ba8a1] transition hover:border-[#00ff91]/30 hover:text-[#00ff91]">
              Compliance Center
            </Link>
            <Link href="/siem-analyzer" className="border border-white/[0.08] px-3 py-1.5 font-mono text-[9px] uppercase text-[#9ba8a1] transition hover:border-[#00ff91]/30 hover:text-[#00ff91]">
              SIEM Analyzer
            </Link>
          </div>
        </div>

        <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-3xl">
            <p className="font-mono text-[10px] uppercase tracking-[.18em] text-[#00ff91]">
              // self-directed security learning hub
            </p>
            <h1 className="mt-3 text-3xl font-semibold text-white sm:text-4xl">
              Security Learning &amp; Certification Planner
            </h1>
            <p className="mt-3 text-sm leading-7 text-[#9ba8a1]">
              Follow structured study paths, practise original topic quizzes, work through safe simulated
              labs, and plan your pace. Learning records are self-reported; this hub does not award or
              verify certifications.
            </p>
          </div>
          <div className="glass-panel flex min-w-[230px] flex-col gap-2 p-4">
            <div className="flex items-center gap-2">
              {storageMode === "supabase" ? <Cloud size={14} className="text-[#00ff91]" /> : <HardDrive size={14} className="text-[#58d7f7]" />}
              <span className="font-mono text-[9px] uppercase tracking-[.15em] text-[#77847e]">Storage</span>
              <span data-testid="storage-mode" className="ml-auto font-mono text-[9px] uppercase text-[#dfe7e3]">{storageMode}</span>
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

        <nav className="mb-8 flex flex-wrap gap-2 border-b border-white/[0.06] pb-4" aria-label="Learning sections">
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
            Loading learning progress...
          </div>
        ) : (
          <>
            {view === "dashboard" && (
              <section aria-label="Learning dashboard">
                <SectionTitle
                  eyebrow="live study statistics"
                  title="Progress dashboard"
                  description="All progress values come from your own saved records. Catalog counts describe available material, not achievements."
                  actions={<ActionButton onClick={() => setView("paths")} icon={<Map size={14} />} variant="primary" testId="dashboard-open-paths">Browse paths</ActionButton>}
                />
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <MetricCard label="Lessons complete" value={`${stats.lessonsCompleted}/${stats.lessonsTotal}`} hint={`${stats.lessonPercent}% of catalog`} color="#00ff91" testId="stat-lessons" />
                  <MetricCard label="Quiz accuracy" value={`${stats.quizAccuracy}%`} hint={`${stats.quizCorrect}/${stats.quizQuestionsAnswered} answers`} color="#58d7f7" testId="stat-quiz" />
                  <MetricCard label="Labs complete" value={`${stats.labsCompleted}/${stats.labsTotal}`} hint={`${stats.stepsCompleted}/${stats.stepsTotal} steps`} color="#ffca8a" testId="stat-labs" />
                  <MetricCard label="Plan progress" value={`${stats.plannerPercent}%`} hint={`${stats.plannerTasksDone}/${stats.plannerTasksTotal} tasks`} color="#bb86fc" testId="stat-plan" />
                </div>

                <div className="mt-6 grid gap-4 lg:grid-cols-3">
                  <div className="glass-panel p-5 lg:col-span-2">
                    <h3 className="mb-4 font-mono text-[10px] uppercase tracking-[.14em] text-[#9ba8a1]">Path progress</h3>
                    {stats.lessonsCompleted === 0 ? (
                      <p className="text-xs leading-6 text-[#77847e]">No lessons are marked complete yet. Open a path to start tracking progress.</p>
                    ) : (
                      <div className="grid gap-4 sm:grid-cols-2" data-testid="path-progress-list">
                        {LEARNING_PATHS.filter((path) =>
                          state.lessonProgress.some(
                            (item) => item.completed && path.lessons.some((lesson) => lesson.id === item.lessonId),
                          ),
                        ).map((path) => {
                          const progress = pathProgress(path, state);
                          return (
                            <div key={path.id}>
                              <div className="mb-2 flex items-center justify-between gap-2 font-mono text-[9px] uppercase text-[#9ba8a1]">
                                <span className="truncate">{path.title}</span>
                                <span className="text-[#00ff91]">{progress.percent}%</span>
                              </div>
                              <ProgressBar percent={progress.percent} testId={`path-progress-${path.id}`} />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div className="glass-panel p-5">
                    <h3 className="mb-4 font-mono text-[10px] uppercase tracking-[.14em] text-[#9ba8a1]">Study activity</h3>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#9ba8a1]">Active days</span>
                        <span className="font-mono text-[#dfe7e3]">{stats.activeDays}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#9ba8a1]">Current streak</span>
                        <span className="font-mono text-[#00ff91]">{stats.currentStreak}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#9ba8a1]">Goals complete</span>
                        <span className="font-mono text-[#dfe7e3]">{stats.goalsCompleted}/{stats.goalsTotal}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#9ba8a1]">Quiz bank</span>
                        <span className="font-mono text-[#dfe7e3]">{QUIZ_QUESTION_COUNT} original questions</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-6 grid gap-4 lg:grid-cols-2">
                  <div className="glass-panel p-5">
                    <h3 className="mb-4 font-mono text-[10px] uppercase tracking-[.14em] text-[#9ba8a1]">Recent quiz attempts</h3>
                    {state.quizAttempts.length === 0 ? (
                      <p className="text-xs text-[#77847e]">No quiz attempts recorded.</p>
                    ) : (
                      <div className="space-y-2" data-testid="recent-attempts">
                        {state.quizAttempts.slice(0, 5).map((attempt) => (
                          <div key={attempt.id} className="border border-white/[0.06] bg-black/10 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs text-[#dfe7e3]">{QUIZ_TOPICS.find((topic) => topic.id === attempt.topicId)?.label ?? attempt.topicId}</p>
                              <span className="font-mono text-[10px] text-[#58d7f7]">{attempt.score}%</span>
                            </div>
                            <p className="mt-1 font-mono text-[9px] text-[#77847e]">
                              {attempt.correct}/{attempt.total} correct · {attempt.difficulty} · {formatDisplayDate(attempt.completedAt)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="glass-panel p-5">
                    <h3 className="mb-4 font-mono text-[10px] uppercase tracking-[.14em] text-[#9ba8a1]">Goals</h3>
                    <form onSubmit={addGoal} className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                      <Input id="goal-text" label="Goal" value={goalText} onChange={(event) => setGoalText(event.target.value)} placeholder="e.g. Finish Linux path" maxLength={240} testId="goal-text" />
                      <Input id="goal-date" label="Target" type="date" value={goalDate} onChange={(event) => setGoalDate(event.target.value)} testId="goal-date" />
                      <div className="flex items-end">
                        <ActionButton type="submit" icon={<Target size={14} />} variant="primary" testId="add-goal">Add</ActionButton>
                      </div>
                    </form>
                    {state.goals.length === 0 ? (
                      <p className="text-xs text-[#77847e]">No goals added yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {state.goals.slice(0, 8).map((goal) => (
                          <label key={goal.id} className="flex cursor-pointer items-start gap-3 border border-white/[0.06] bg-black/10 p-3">
                            <input type="checkbox" checked={goal.completed} onChange={() => toggleGoal(goal.id)} data-testid={`goal-${goal.id}`} className="mt-1 accent-[#00ff91]" />
                            <span className="flex-1">
                              <span className={cn("block text-xs", goal.completed ? "text-[#77847e] line-through" : "text-[#dfe7e3]")}>{goal.text}</span>
                              {goal.targetDate && <span className="mt-1 block font-mono text-[9px] text-[#77847e]">Target {goal.targetDate}</span>}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {view === "paths" && (
              <section aria-label="Learning paths">
                <SectionTitle
                  eyebrow="eleven sequenced study maps"
                  title="Learning paths"
                  description="Each path lists objectives in sequence, practical exercises, suggested tools, and free-first official resources. Sequencing is advisory, not enrolment or certification."
                />
                <div className="glass-panel mb-5 grid gap-4 p-4 sm:grid-cols-2">
                  <Input id="path-search" label="Search paths" value={pathSearch} onChange={(event) => setPathSearch(event.target.value)} placeholder="Search title, summary, or outcomes" testId="path-search" />
                  <SelectField label="Level" value={pathLevel} onChange={setPathLevel} options={[{ value: "All", label: "All levels" }, ...DIFFICULTIES.map((item) => ({ value: item, label: item }))]} testId="path-level" />
                </div>
                {filteredPaths.length === 0 ? (
                  <EmptyState title="No paths match" message="Clear the search or choose a different level." />
                ) : (
                  <div className="grid gap-3" data-testid="path-list">
                    {filteredPaths.map((path) => {
                      const progress = pathProgress(path, state);
                      const expanded = expandedPathId === path.id;
                      return (
                        <article key={path.id} className="glass-panel p-5" data-testid={`path-${path.id}`}>
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <CostTag cost={path.level === "Beginner" ? "Free" : "Free"} />
                                <span className="font-mono text-[9px] uppercase text-[#77847e]">{path.estimatedHours} h · {path.lessons.length} lessons</span>
                              </div>
                              <h3 className="mt-3 text-base font-semibold text-white">{path.title}</h3>
                              <p className="mt-2 text-xs leading-6 text-[#9ba8a1]">{path.summary}</p>
                            </div>
                            <div className="w-full min-w-[160px] sm:w-48">
                              <div className="mb-2 flex justify-between font-mono text-[9px] uppercase text-[#77847e]">
                                <span>Progress</span><span className="text-[#00ff91]">{progress.percent}%</span>
                              </div>
                              <ProgressBar percent={progress.percent} testId={`progress-${path.id}`} />
                            </div>
                          </div>
                          <div className="mt-4 flex flex-wrap gap-2">
                            <ActionButton onClick={() => setExpandedPathId(expanded ? null : path.id)} icon={expanded ? <X size={14} /> : <ChevronRight size={14} />} testId={`expand-${path.id}`}>
                              {expanded ? "Collapse" : "View lessons"}
                            </ActionButton>
                            <ActionButton onClick={() => { setQuizTopic(path.quizTopicIds[0] ?? QUIZ_TOPICS[0].id); setView("quiz"); }} icon={<ListChecks size={14} />}>
                              Quiz
                            </ActionButton>
                            <ActionButton onClick={() => { if (path.labIds[0]) setLabId(path.labIds[0]); setView("labs"); }} icon={<Terminal size={14} />}>
                              Lab
                            </ActionButton>
                            <ActionButton onClick={() => { setPlannerForm({ ...initialPlanner, pathId: path.id }); setView("planner"); }} icon={<CalendarDays size={14} />}>
                              Plan
                            </ActionButton>
                          </div>
                          {expanded && (
                            <div className="mt-5 border-t border-white/[0.06] pt-5" data-testid={`lessons-${path.id}`}>
                              <div className="mb-4 grid gap-2 sm:grid-cols-2">
                                <div>
                                  <p className="font-mono text-[9px] uppercase text-[#00ff91]">Outcomes</p>
                                  <ul className="mt-2 space-y-1 text-xs leading-5 text-[#9ba8a1]">
                                    {path.outcomes.map((outcome) => <li key={outcome}>• {outcome}</li>)}
                                  </ul>
                                </div>
                                <div>
                                  <p className="font-mono text-[9px] uppercase text-[#ffca8a]">Related certifications</p>
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    {path.certificationIds.map((id) => {
                                      const cert = findCertification(id);
                                      return cert ? <CostTag key={id} cost={cert.name} /> : null;
                                    })}
                                  </div>
                                </div>
                              </div>
                              <div className="space-y-3">
                                {path.lessons.map((lesson) => {
                                  const record = state.lessonProgress.find((item) => item.lessonId === lesson.id);
                                  return (
                                    <div key={lesson.id} className="border border-white/[0.06] bg-black/10 p-4" data-testid={`lesson-${lesson.id}`}>
                                      <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div>
                                          <p className="font-mono text-[9px] uppercase text-[#77847e]">Sequence {lesson.sequence} · {lesson.estimatedMinutes} min</p>
                                          <h4 className="mt-1 text-sm font-medium text-[#dfe7e3]">{lesson.title}</h4>
                                        </div>
                                        <label className="flex items-center gap-2 font-mono text-[9px] uppercase text-[#9ba8a1]">
                                          <input type="checkbox" checked={record?.completed ?? false} onChange={() => toggleLesson(lesson.id)} data-testid={`lesson-check-${lesson.id}`} className="accent-[#00ff91]" />
                                          Complete
                                        </label>
                                      </div>
                                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                                        <div>
                                          <p className="font-mono text-[9px] uppercase text-[#58d7f7]">Objectives</p>
                                          <ul className="mt-1 space-y-1 text-xs leading-5 text-[#9ba8a1]">{lesson.objectives.map((o) => <li key={o}>• {o}</li>)}</ul>
                                        </div>
                                        <div>
                                          <p className="font-mono text-[9px] uppercase text-[#ffca8a]">Exercises</p>
                                          <ul className="mt-1 space-y-1 text-xs leading-5 text-[#9ba8a1]">{lesson.exercises.map((e) => <li key={e}>• {e}</li>)}</ul>
                                        </div>
                                      </div>
                                      <p className="mt-3 font-mono text-[9px] uppercase text-[#77847e]">Tools: {lesson.tools.join(" · ")}</p>
                                      <div className="mt-3"><ResourceList ids={lesson.resourceIds} /></div>
                                      <Textarea
                                        id={`lesson-notes-${lesson.id}`}
                                        label="Study note"
                                        value={record?.notes ?? ""}
                                        onChange={(event) => updateLessonNotes(lesson.id, event.target.value)}
                                        placeholder="Summarise what you practised and what to revisit"
                                        maxLength={3000}
                                        className="mt-3 min-h-[80px]"
                                        testId={`lesson-notes-${lesson.id}`}
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {view === "certifications" && (
              <section aria-label="Certification library">
                <SectionTitle
                  eyebrow="paid exams · free preparation"
                  title="Certification library"
                  description="Official certification pages across CompTIA, Cisco, Microsoft, AWS, Google Cloud, EC-Council, and GIAC. Published objectives and study material may be free; every exam listed is paid."
                />
                <div className="glass-panel mb-5 grid gap-4 p-4 sm:grid-cols-2">
                  <SelectField label="Vendor" value={certVendor} onChange={setCertVendor} options={[{ value: "All", label: "All vendors" }, ...Array.from(new Set(CERTIFICATIONS.map((cert) => cert.vendor))).map((vendor) => ({ value: vendor, label: vendor }))]} testId="cert-vendor" />
                  <Input id="cert-search" label="Search certifications" value={certSearch} onChange={(event) => setCertSearch(event.target.value)} placeholder="Search vendor or certification" testId="cert-search" />
                </div>
                <div className="mb-5 border border-[#ffca8a]/20 bg-[#ffca8a]/[0.04] p-4 text-xs leading-6 text-[#b5c0ba]">
                  <span className="font-mono text-[9px] uppercase tracking-[.14em] text-[#ffca8a]">Free versus paid</span>
                  <p className="mt-1">{CERTIFICATION_COST_NOTE}</p>
                </div>
                {filteredCerts.length === 0 ? (
                  <EmptyState title="No certifications match" message="Try a different vendor or search term." />
                ) : (
                  <div className="grid gap-4 lg:grid-cols-2" data-testid="certification-list">
                    {filteredCerts.map((cert) => (
                      <article key={cert.id} className="glass-panel p-5" data-testid={`cert-${cert.id}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">{cert.vendor}</span>
                          <CostTag cost="Paid exam" />
                        </div>
                        <h3 className="mt-3 text-base font-semibold text-white">{cert.name}</h3>
                        <p className="mt-2 text-xs leading-6 text-[#9ba8a1]">{cert.examNote}</p>
                        <a href={cert.officialUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-2 font-mono text-[9px] uppercase text-[#00ff91] hover:underline" data-testid={`cert-link-${cert.id}`}>
                          Official certification page <ExternalLink size={11} />
                        </a>
                        <div className="mt-4 border-t border-white/[0.06] pt-4">
                          <p className="font-mono text-[9px] uppercase text-[#ffca8a]">Free preparation resources</p>
                          <div className="mt-2"><ResourceList ids={cert.freePrepIds} /></div>
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2">
                          {cert.relatedPathIds.map((id) => {
                            const path = findPath(id);
                            return path ? (
                              <ActionButton key={id} onClick={() => openPath(id)} icon={<BookOpen size={12} />}>{path.title}</ActionButton>
                            ) : null;
                          })}
                          <ActionButton onClick={() => { setPlannerForm({ ...initialPlanner, certificationId: cert.id }); setView("planner"); }} icon={<CalendarDays size={12} />}>Plan study</ActionButton>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {view === "quiz" && (
              <section aria-label="Topic quiz engine">
                <SectionTitle
                  eyebrow="original practice questions"
                  title="Topic-wise quiz engine"
                  description="Questions are original to this portfolio. Each attempt is scored locally, reviewed with explanations, and saved only when you submit it."
                />
                <div className="glass-panel mb-5 grid gap-4 p-4 sm:grid-cols-3">
                  <SelectField label="Topic" value={quizTopic} onChange={(value) => { setQuizTopic(value); setQuizQuestions([]); setQuizResult(null); }} options={QUIZ_TOPICS.map((topic) => ({ value: topic.id, label: topic.label }))} testId="quiz-topic" />
                  <SelectField label="Difficulty" value={quizDifficulty} onChange={(value) => { setQuizDifficulty(value as Difficulty | "Mixed"); setQuizQuestions([]); setQuizResult(null); }} options={[{ value: "Mixed", label: "Mixed" }, ...DIFFICULTIES.map((item) => ({ value: item, label: item }))]} testId="quiz-difficulty" />
                  <div className="flex items-end">
                    <ActionButton onClick={startQuiz} icon={<Play size={14} />} variant="primary" testId="start-quiz">Start quiz</ActionButton>
                  </div>
                </div>

                {latestAttempt && quizQuestions.length === 0 && (
                  <div className="glass-panel mb-5 p-4 text-xs text-[#9ba8a1]">
                    <span className="font-mono text-[9px] uppercase text-[#58d7f7]">Last attempt</span>
                    <p className="mt-2">
                      {QUIZ_TOPICS.find((topic) => topic.id === latestAttempt.topicId)?.label ?? latestAttempt.topicId}: {" "}
                      <span className="font-mono text-[#00ff91]">{latestAttempt.score}%</span> ({latestAttempt.correct}/{latestAttempt.total}) on {formatDisplayDate(latestAttempt.completedAt)}
                    </p>
                  </div>
                )}

                {quizQuestions.length === 0 ? (
                  <EmptyState title="Choose a topic and start" message="Select a topic and difficulty, then start the quiz. Feedback appears after submission." />
                ) : (
                  <div className="space-y-4" data-testid="quiz-container">
                    {quizQuestions.map((question, index) => (
                      <fieldset key={question.id} className="glass-panel p-5" data-testid={`question-${question.id}`}>
                        <legend className="font-mono text-[9px] uppercase text-[#77847e]">Question {index + 1} · {question.difficulty}</legend>
                        <p className="mt-2 text-sm font-medium text-[#dfe7e3]">{question.prompt}</p>
                        <div className="mt-4 space-y-2">
                          {question.answers.map((answer) => {
                            const selected = quizAnswers[question.id] === answer.id;
                            const isCorrect = quizResult !== null && answer.id === question.correctAnswerId;
                            const isWrongSelection = quizResult !== null && selected && !isCorrect;
                            return (
                              <label
                                key={answer.id}
                                className={cn(
                                  "flex cursor-pointer items-start gap-3 border p-3 text-xs leading-6 transition",
                                  isCorrect
                                    ? "border-[#00ff91]/40 bg-[#00ff91]/[0.06] text-[#dfe7e3]"
                                    : isWrongSelection
                                      ? "border-[#ff7b72]/40 bg-[#ff7b72]/[0.06] text-[#ff9a92]"
                                      : selected
                                        ? "border-[#58d7f7]/40 bg-[#58d7f7]/[0.05] text-[#dfe7e3]"
                                        : "border-white/[0.06] text-[#9ba8a1] hover:border-white/20",
                                )}
                              >
                                <input
                                  type="radio"
                                  name={question.id}
                                  value={answer.id}
                                  checked={selected}
                                  disabled={quizResult !== null}
                                  onChange={() => setQuizAnswers((current) => ({ ...current, [question.id]: answer.id }))}
                                  data-testid={`answer-${question.id}-${answer.id}`}
                                  className="mt-1 accent-[#58d7f7]"
                                />
                                <span className="flex-1">{answer.text}</span>
                              </label>
                            );
                          })}
                        </div>
                        {quizResult && (
                          <div className="mt-4 border-l border-[#58d7f7]/40 bg-black/20 p-3 text-xs leading-6 text-[#b5c0ba]" data-testid={`feedback-${question.id}`}>
                            <p className="font-mono text-[9px] uppercase text-[#58d7f7]">Explanation</p>
                            <p className="mt-1">{question.explanation}</p>
                            <p className="mt-2 text-[#77847e]">{question.answers.find((answer) => answer.id === question.correctAnswerId)?.explanation}</p>
                          </div>
                        )}
                      </fieldset>
                    ))}
                    {!quizResult ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <ActionButton onClick={submitQuiz} icon={<CheckCircle2 size={14} />} variant="primary" testId="submit-quiz" disabled={Object.keys(quizAnswers).length !== quizQuestions.length}>
                          Submit answers
                        </ActionButton>
                        <ActionButton onClick={retakeQuiz} icon={<RefreshCw size={14} />} testId="reset-quiz">Reset answers</ActionButton>
                        <span className="font-mono text-[9px] text-[#77847e]">{Object.keys(quizAnswers).length}/{quizQuestions.length} answered</span>
                      </div>
                    ) : (
                      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 p-5" data-testid="quiz-result">
                        <div>
                          <p className="font-mono text-[9px] uppercase text-[#00ff91]">Score</p>
                          <p className="mt-1 text-2xl font-semibold text-white">{quizResult.score}% <span className="text-sm text-[#77847e]">({quizResult.correct}/{quizResult.total})</span></p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <ActionButton onClick={retakeQuiz} icon={<RefreshCw size={14} />} variant="primary" testId="retake-quiz">Retake</ActionButton>
                          <ActionButton onClick={() => { setQuizQuestions([]); setQuizResult(null); }} icon={<X size={14} />}>Close quiz</ActionButton>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {view === "labs" && (
              <section aria-label="Simulated labs">
                <SectionTitle
                  eyebrow="safe reasoning exercises"
                  title="Simulated labs"
                  description="Labs are checklists for reasoning over supplied examples. No commands, scans, live targets, exploitation, or cloud changes are executed."
                />
                <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
                  <div className="glass-panel p-4" data-testid="lab-list">
                    <p className="mb-3 font-mono text-[9px] uppercase tracking-[.14em] text-[#58d7f7]">Lab catalog</p>
                    <div className="space-y-2">
                      {LABS.map((lab) => {
                        const record = state.labProgress.find((item) => item.labId === lab.id);
                        const done = record?.completedSteps.length ?? 0;
                        return (
                          <button
                            key={lab.id}
                            type="button"
                            onClick={() => setLabId(lab.id)}
                            className={cn(
                              "w-full border p-3 text-left transition",
                              labId === lab.id ? "border-[#00ff91]/30 bg-[#00ff91]/[0.06]" : "border-white/[0.06] hover:border-white/20",
                            )}
                            data-testid={`lab-${lab.id}`}
                          >
                            <p className="text-xs font-medium text-[#dfe7e3]">{lab.title}</p>
                            <p className="mt-1 font-mono text-[9px] text-[#77847e]">{lab.domain} · {done}/{lab.steps.length} steps</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {selectedLab ? (
                    <div className="glass-panel p-5" data-testid="lab-detail">
                      <div className="flex flex-wrap items-center gap-2">
                        <CostTag cost={selectedLab.level} />
                        <span className="font-mono text-[9px] text-[#77847e]">{selectedLab.estimatedMinutes} min · {selectedLab.domain}</span>
                      </div>
                      <h3 className="mt-3 text-lg font-semibold text-white">{selectedLab.title}</h3>
                      <p className="mt-2 text-xs leading-6 text-[#9ba8a1]">{selectedLab.summary}</p>
                      <div className="mt-4 border border-[#ffca8a]/20 bg-[#ffca8a]/[0.04] p-4 text-xs leading-6 text-[#b5c0ba]">
                        <span className="font-mono text-[9px] uppercase text-[#ffca8a]">Safety</span>
                        <p className="mt-1">{selectedLab.safety}</p>
                      </div>
                      <div className="mt-5 grid gap-4 md:grid-cols-2">
                        <div>
                          <p className="font-mono text-[9px] uppercase text-[#58d7f7]">Objectives</p>
                          <ul className="mt-2 space-y-1 text-xs leading-6 text-[#9ba8a1]">{selectedLab.objectives.map((item) => <li key={item}>• {item}</li>)}</ul>
                        </div>
                        <div>
                          <p className="font-mono text-[9px] uppercase text-[#00ff91]">Expected observations</p>
                          <ul className="mt-2 space-y-1 text-xs leading-6 text-[#9ba8a1]">{selectedLab.expectedObservations.map((item) => <li key={item}>• {item}</li>)}</ul>
                        </div>
                      </div>
                      <div className="mt-5">
                        <p className="font-mono text-[9px] uppercase text-[#ffca8a]">Steps</p>
                        <div className="mt-2 space-y-2">
                          {selectedLab.steps.map((step, index) => {
                            const stepId = labStepId(selectedLab.id, index);
                            const checked = Boolean(state.labProgress.find((item) => item.labId === selectedLab.id)?.completedSteps.includes(stepId));
                            return (
                              <label key={stepId} className="flex cursor-pointer items-start gap-3 border border-white/[0.06] bg-black/10 p-3">
                                <input type="checkbox" checked={checked} onChange={() => toggleLabStep(selectedLab, index)} data-testid={`step-${stepId}`} className="mt-1 accent-[#00ff91]" />
                                <span className="text-xs leading-6 text-[#b5c0ba]">{index + 1}. {step}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                      <div className="mt-5"><ResourceList ids={selectedLab.resourceIds} /></div>
                      <Textarea
                        id="lab-notes"
                        label="Lab notes"
                        value={state.labProgress.find((item) => item.labId === selectedLab.id)?.notes ?? ""}
                        onChange={(event) => updateLabNotes(selectedLab.id, event.target.value)}
                        placeholder="Record observations, limitations, and follow-up questions"
                        maxLength={3000}
                        className="mt-4 min-h-[120px]"
                        testId="lab-notes"
                      />
                    </div>
                  ) : (
                    <EmptyState title="Select a lab" message="Choose a simulated lab from the catalog." />
                  )}
                </div>
              </section>
            )}

            {view === "planner" && (
              <section aria-label="Study planner">
                <SectionTitle
                  eyebrow="pace-based planning"
                  title="Study planner"
                  description="Generate a suggested schedule from catalog lessons, labs, quizzes, and official certification resources. Dates are planning aids, not deadlines."
                />
                <form onSubmit={createPlan} className="glass-panel mb-6 grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4" data-testid="planner-form">
                  <Input id="plan-label" label="Plan label" value={plannerForm.label} onChange={(event) => setPlannerForm({ ...plannerForm, label: event.target.value })} placeholder="e.g. Spring study block" maxLength={180} testId="plan-label" />
                  <Input id="plan-hours" label="Hours per week" type="number" min={1} max={80} value={plannerForm.hoursPerWeek} onChange={(event) => setPlannerForm({ ...plannerForm, hoursPerWeek: Number(event.target.value) })} testId="plan-hours" />
                  <Input id="plan-weeks" label="Weeks" type="number" min={1} max={104} value={plannerForm.weeks} onChange={(event) => setPlannerForm({ ...plannerForm, weeks: Number(event.target.value) })} testId="plan-weeks" />
                  <SelectField label="Primary path" value={plannerForm.pathId} onChange={(value) => setPlannerForm({ ...plannerForm, pathId: value as LearningPathId })} options={[{ value: "", label: "No path" }, ...LEARNING_PATHS.map((path) => ({ value: path.id, label: path.title }))]} testId="plan-path" />
                  <SelectField label="Certification (optional)" value={plannerForm.certificationId} onChange={(value) => setPlannerForm({ ...plannerForm, certificationId: value })} options={[{ value: "", label: "No certification" }, ...CERTIFICATIONS.map((cert) => ({ value: cert.id, label: `${cert.vendor} ${cert.name}` }))]} testId="plan-certification" />
                  <div className="flex items-end sm:col-span-2 lg:col-span-3">
                    <ActionButton type="submit" icon={<CalendarDays size={14} />} variant="primary" testId="create-plan">Generate plan</ActionButton>
                  </div>
                </form>

                {state.planners.length === 0 ? (
                  <EmptyState title="No study plans yet" message="Choose a pace and generate a plan from the catalog. Your saved tasks will appear here." />
                ) : (
                  <div className="space-y-4" data-testid="plan-list">
                    {state.planners.map((plan: PlannerPlan) => {
                      const totals = plannerTotals(plan);
                      return (
                        <article key={plan.id} className="glass-panel p-5" data-testid={`plan-${plan.id}`}>
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                              <h3 className="text-base font-semibold text-white">{plan.label}</h3>
                              <p className="mt-1 font-mono text-[9px] text-[#77847e]">
                                {plan.hoursPerWeek} h/week · {plan.weeks} weeks · created {formatDisplayDate(plan.createdAt)}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <ActionButton onClick={() => deletePlan(plan.id)} icon={<Trash2 size={14} />} variant="danger" testId={`delete-plan-${plan.id}`}>Delete</ActionButton>
                            </div>
                          </div>
                          <div className="mt-4 grid gap-3 sm:grid-cols-3">
                            <MetricCard label="Tasks done" value={`${totals.done}/${totals.total}`} color="#00ff91" />
                            <MetricCard label="Progress" value={`${totals.percent}%`} color="#58d7f7" />
                            <MetricCard label="Minutes planned" value={totals.minutes} hint={`${totals.minutesDone} min completed`} color="#ffca8a" />
                          </div>
                          <div className="mt-4 space-y-2">
                            {plan.tasks.slice(0, 40).map((task: PlannerTask) => (
                              <label key={task.id} className="flex cursor-pointer items-start gap-3 border border-white/[0.06] bg-black/10 p-3">
                                <input type="checkbox" checked={task.completed} onChange={() => toggleTask(plan.id, task.id)} data-testid={`task-${task.id}`} className="mt-1 accent-[#00ff91]" />
                                <span className="flex-1">
                                  <span className={cn("block text-xs", task.completed ? "text-[#77847e] line-through" : "text-[#dfe7e3]")}>{task.title}</span>
                                  <span className="mt-1 block font-mono text-[9px] text-[#77847e]">{PLANNER_TASK_TYPES.includes(task.type) ? task.type : "review"} · {task.minutes} min · due {task.dueDate}</span>
                                </span>
                              </label>
                            ))}
                            {plan.tasks.length > 40 && <p className="text-center font-mono text-[9px] text-[#77847e]">Showing the first 40 tasks of {plan.tasks.length}.</p>}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {view === "resources" && (
              <section aria-label="Learning resources">
                <SectionTitle
                  eyebrow="free-first catalog"
                  title="Official resources"
                  description="Vendor, standards-body, and project documentation collected for study. Cost labels distinguish free material from paid exams."
                />
                <div className="mb-5 border border-[#58d7f7]/20 bg-[#58d7f7]/[0.04] p-4 text-xs leading-6 text-[#9ba8a1]">
                  <Info size={14} className="mb-2 text-[#58d7f7]" />
                  {RESOURCE_VERIFICATION_NOTE}
                </div>
                <Input id="resource-search" label="Search resources" value={resourceSearch} onChange={(event) => setResourceSearch(event.target.value)} placeholder="Search label, note, or URL" testId="resource-search" />
                {filteredResources.length === 0 ? (
                  <div className="mt-5"><EmptyState title="No resources match" message="Try a different search term." /></div>
                ) : (
                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="resource-list">
                    {filteredResources.map((resource) => (
                      <article key={resource.id} className="glass-panel flex flex-col gap-3 p-5" data-testid={`resource-${resource.id}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <CostTag cost={resource.cost} />
                          {resource.official && <span className="font-mono text-[9px] uppercase text-[#00ff91]">Official</span>}
                        </div>
                        <h3 className="text-sm font-medium text-[#dfe7e3]">{resource.label}</h3>
                        <p className="text-xs leading-6 text-[#77847e]">{resource.note}</p>
                        <a href={resource.url} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex items-center gap-2 font-mono text-[9px] uppercase text-[#58d7f7] hover:underline">
                          Open source <ExternalLink size={11} />
                        </a>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}

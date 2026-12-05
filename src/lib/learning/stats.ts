import { LABS } from "./labs";
import { allLessons } from "./paths";
import { QUIZ_QUESTIONS } from "./quizzes";
import type {
  LearningPath,
  LearningState,
  LearningStats,
  PlannerPlan,
} from "./types";

export const EMPTY_LEARNING_STATE: LearningState = {
  lessonProgress: [],
  quizAttempts: [],
  labProgress: [],
  planners: [],
  goals: [],
  activityDates: [],
};

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function touchActivity(state: LearningState): LearningState {
  const today = todayIso();
  if (state.activityDates.includes(today)) return state;
  return {
    ...state,
    activityDates: [...state.activityDates, today].sort().slice(-366),
  };
}

function percent(part: number, total: number) {
  return total === 0 ? 0 : Math.round((part / total) * 100);
}

function currentStreak(activityDates: string[]): number {
  const days = new Set(
    activityDates.map((value) => value.slice(0, 10)).filter(Boolean),
  );
  if (days.size === 0) return 0;
  const cursor = new Date();
  cursor.setUTCHours(0, 0, 0, 0);
  const key = () => cursor.toISOString().slice(0, 10);
  if (!days.has(key())) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streak = 0;
  while (days.has(key())) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export function computeLearningStats(state: LearningState): LearningStats {
  const lessons = allLessons();
  const lessonCompleted = new Set(
    state.lessonProgress.filter((item) => item.completed).map((item) => item.lessonId),
  );
  const labDone = new Set(
    state.labProgress
      .filter((item) => item.completedSteps.length === LABS.find((lab) => lab.id === item.labId)?.steps.length)
      .filter((item) => LABS.some((lab) => lab.id === item.labId))
      .map((item) => item.labId),
  );
  const stepsCompleted = state.labProgress.reduce(
    (sum, item) => sum + item.completedSteps.length,
    0,
  );
  const stepsTotal = LABS.reduce((sum, lab) => sum + lab.steps.length, 0);
  const attempted = state.quizAttempts.reduce((sum, attempt) => sum + attempt.total, 0);
  const correct = state.quizAttempts.reduce((sum, attempt) => sum + attempt.correct, 0);
  const tasks = state.planners.flatMap((plan) => plan.tasks);
  const goalsDone = state.goals.filter((goal) => goal.completed).length;

  return {
    lessonsCompleted: lessonCompleted.size,
    lessonsTotal: lessons.length,
    lessonPercent: percent(lessonCompleted.size, lessons.length),
    quizAttempts: state.quizAttempts.length,
    quizQuestionsAnswered: attempted,
    quizCorrect: correct,
    quizAccuracy: percent(correct, attempted),
    labsCompleted: labDone.size,
    labsTotal: LABS.length,
    labPercent: percent(labDone.size, LABS.length),
    stepsCompleted,
    stepsTotal,
    plannerTasksDone: tasks.filter((task) => task.completed).length,
    plannerTasksTotal: tasks.length,
    plannerPercent: percent(tasks.filter((task) => task.completed).length, tasks.length),
    goalsCompleted: goalsDone,
    goalsTotal: state.goals.length,
    activeDays: new Set(state.activityDates.map((value) => value.slice(0, 10))).size,
    currentStreak: currentStreak(state.activityDates),
  };
}

export function pathProgress(path: LearningPath, state: LearningState) {
  const completed = path.lessons.filter((lesson) =>
    state.lessonProgress.some(
      (item) => item.lessonId === lesson.id && item.completed,
    ),
  ).length;
  return {
    completed,
    total: path.lessons.length,
    percent: percent(completed, path.lessons.length),
  };
}

export function latestQuizAttempt(state: LearningState, topicId?: string) {
  return state.quizAttempts
    .filter((attempt) => !topicId || attempt.topicId === topicId)
    .slice()
    .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt))[0] ?? null;
}

export function plannerTotals(plan: PlannerPlan) {
  const done = plan.tasks.filter((task) => task.completed).length;
  const minutes = plan.tasks.reduce((sum, task) => sum + task.minutes, 0);
  const minutesDone = plan.tasks
    .filter((task) => task.completed)
    .reduce((sum, task) => sum + task.minutes, 0);
  return {
    done,
    total: plan.tasks.length,
    percent: percent(done, plan.tasks.length),
    minutes,
    minutesDone,
  };
}

export function formatDisplayDate(value: string): string {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return value || "—";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(new Date(timestamp));
}

export const QUIZ_QUESTION_COUNT = QUIZ_QUESTIONS.length;

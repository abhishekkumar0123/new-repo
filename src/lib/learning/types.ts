/**
 * Security learning hub domain types.
 *
 * Progress is user-authored study tracking. It is not an academic record,
 * certification status, or proof of completing an exam or lab environment.
 */

export const LEARNING_PATH_IDS = [
  "security-foundations",
  "linux-fundamentals",
  "networking-essentials",
  "web-application-security",
  "cloud-security-fundamentals",
  "soc-blue-team",
  "digital-forensics",
  "incident-response",
  "offensive-security-basics",
  "detection-engineering",
  "grc-and-risk",
] as const;
export type LearningPathId = (typeof LEARNING_PATH_IDS)[number];

export const DIFFICULTIES = ["Beginner", "Intermediate", "Advanced"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const RESOURCE_COSTS = [
  "Free",
  "Free with optional paid content",
  "Paid exam",
] as const;
export type ResourceCost = (typeof RESOURCE_COSTS)[number];

export interface LearningResource {
  id: string;
  label: string;
  url: string;
  cost: ResourceCost;
  official: boolean;
  note: string;
}

export interface Lesson {
  id: string;
  title: string;
  sequence: number;
  estimatedMinutes: number;
  objectives: string[];
  exercises: string[];
  tools: string[];
  resourceIds: string[];
}

export interface LearningPath {
  id: LearningPathId;
  title: string;
  summary: string;
  level: Difficulty;
  estimatedHours: number;
  outcomes: string[];
  lessons: Lesson[];
  quizTopicIds: string[];
  labIds: string[];
  certificationIds: string[];
}

export interface Certification {
  id: string;
  vendor: string;
  name: string;
  level: Difficulty;
  officialUrl: string;
  examCost: "Paid exam";
  examNote: string;
  freePrepIds: string[];
  relatedPathIds: LearningPathId[];
}

export interface QuizAnswer {
  id: string;
  text: string;
  explanation: string;
}

export interface QuizQuestion {
  id: string;
  topicId: string;
  pathId: LearningPathId;
  difficulty: Difficulty;
  prompt: string;
  answers: QuizAnswer[];
  correctAnswerId: string;
  explanation: string;
}

export interface QuizAttempt {
  id: string;
  topicId: string;
  pathId: LearningPathId;
  difficulty: Difficulty | "Mixed";
  answers: Record<string, string>;
  correct: number;
  total: number;
  score: number;
  completedAt: string;
}

export interface Lab {
  id: string;
  title: string;
  domain: string;
  summary: string;
  level: Difficulty;
  estimatedMinutes: number;
  objectives: string[];
  steps: string[];
  expectedObservations: string[];
  safety: string;
  tools: string[];
  resourceIds: string[];
  pathId: LearningPathId;
}

export interface LabProgress {
  labId: string;
  completedSteps: string[];
  notes: string;
  completedAt: string | null;
}

export interface LessonProgress {
  lessonId: string;
  completed: boolean;
  notes: string;
  completedAt: string | null;
}

export const PLANNER_TASK_TYPES = ["lesson", "quiz", "lab", "review"] as const;
export type PlannerTaskType = (typeof PLANNER_TASK_TYPES)[number];

export interface PlannerTask {
  id: string;
  title: string;
  type: PlannerTaskType;
  pathId: LearningPathId | "";
  certificationId: string;
  dueDate: string;
  minutes: number;
  completed: boolean;
  completedAt: string | null;
}

export interface PlannerPlan {
  id: string;
  label: string;
  createdAt: string;
  hoursPerWeek: number;
  weeks: number;
  tasks: PlannerTask[];
}

export interface LearningGoal {
  id: string;
  text: string;
  targetDate: string;
  completed: boolean;
}

export interface LearningState {
  lessonProgress: LessonProgress[];
  quizAttempts: QuizAttempt[];
  labProgress: LabProgress[];
  planners: PlannerPlan[];
  goals: LearningGoal[];
  activityDates: string[];
}

export interface LearningStats {
  lessonsCompleted: number;
  lessonsTotal: number;
  lessonPercent: number;
  quizAttempts: number;
  quizQuestionsAnswered: number;
  quizCorrect: number;
  quizAccuracy: number;
  labsCompleted: number;
  labsTotal: number;
  labPercent: number;
  stepsCompleted: number;
  stepsTotal: number;
  plannerTasksDone: number;
  plannerTasksTotal: number;
  plannerPercent: number;
  goalsCompleted: number;
  goalsTotal: number;
  activeDays: number;
  currentStreak: number;
}

export type StorageMode = "local" | "supabase" | "checking" | "unavailable";

export type LearningView =
  | "dashboard"
  | "paths"
  | "certifications"
  | "quiz"
  | "labs"
  | "planner"
  | "resources";

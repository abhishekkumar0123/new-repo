import { z } from "zod";
import { LEARNING_PATH_IDS, PLANNER_TASK_TYPES } from "./types";

const shortText = (max: number) =>
  z.string().trim().min(1, "Required.").max(max, `Maximum ${max} characters.`);
const notes = (max: number) => z.string().trim().max(max, `Maximum ${max} characters.`);
const nullableDate = z
  .string()
  .refine((value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value), {
    message: "Use YYYY-MM-DD or leave empty.",
  });
const nullableTimestamp = z
  .string()
  .refine((value) => value === "" || !Number.isNaN(Date.parse(value)), {
    message: "Use a valid timestamp or leave empty.",
  });

const lessonProgressSchema = z.object({
  lessonId: shortText(160),
  completed: z.boolean(),
  notes: notes(3000),
  completedAt: nullableTimestamp,
});

const quizAttemptSchema = z.object({
  id: shortText(120),
  topicId: shortText(80),
  pathId: z.enum(LEARNING_PATH_IDS),
  difficulty: z.enum(["Beginner", "Intermediate", "Advanced", "Mixed"]),
  answers: z.record(z.string(), z.string()).default({}),
  correct: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  score: z.number().min(0).max(100),
  completedAt: z.string().min(1).max(60),
});

const labProgressSchema = z.object({
  labId: shortText(120),
  completedSteps: z.array(shortText(160)).max(40).default([]),
  notes: notes(3000),
  completedAt: nullableTimestamp,
});

const plannerTaskSchema = z.object({
  id: shortText(120),
  title: shortText(240),
  type: z.enum(PLANNER_TASK_TYPES),
  pathId: z.union([z.literal(""), z.enum(LEARNING_PATH_IDS)]),
  certificationId: notes(120),
  dueDate: nullableDate,
  minutes: z.number().int().min(5).max(1440),
  completed: z.boolean(),
  completedAt: nullableTimestamp,
});

const plannerPlanSchema = z.object({
  id: shortText(120),
  label: shortText(180),
  createdAt: z.string().min(1).max(60),
  hoursPerWeek: z.number().min(1).max(80),
  weeks: z.number().int().min(1).max(104),
  tasks: z.array(plannerTaskSchema).max(500),
});

export const learningGoalSchema = z.object({
  id: shortText(120),
  text: shortText(240),
  targetDate: nullableDate,
  completed: z.boolean(),
});

export const learningStateSchema = z.object({
  lessonProgress: z.array(lessonProgressSchema).max(200),
  quizAttempts: z.array(quizAttemptSchema).max(500),
  labProgress: z.array(labProgressSchema).max(100),
  planners: z.array(plannerPlanSchema).max(20),
  goals: z.array(learningGoalSchema).max(100),
  activityDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(400),
});

export function validationMessages(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join(".");
    return path ? `${path}: ${issue.message}` : issue.message;
  });
}

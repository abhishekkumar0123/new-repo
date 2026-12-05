import { findCertification } from "./certifications";
import { LABS } from "./labs";
import { findPath } from "./paths";
import { QUIZ_TOPICS } from "./quizzes";
import { createLearningId } from "./storage";
import type { LearningPathId, PlannerPlan, PlannerTask, PlannerTaskType } from "./types";

export interface PlannerInput {
  label: string;
  hoursPerWeek: number;
  weeks: number;
  pathId: LearningPathId | "";
  certificationId: string;
}

interface DraftTask {
  title: string;
  type: PlannerTaskType;
  pathId: LearningPathId | "";
  certificationId: string;
  minutes: number;
}

function dateAfter(base: Date, days: number): string {
  const date = new Date(base.getTime());
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Creates a study schedule from existing catalog items. Dates are planning
 * suggestions based on the supplied pace, not enrolment deadlines.
 */
export function generatePlan(input: PlannerInput, now = new Date()): PlannerPlan {
  const path = findPath(input.pathId);
  const certification = findCertification(input.certificationId);
  const drafts: DraftTask[] = [];

  if (path) {
    path.lessons.forEach((lesson) => {
      drafts.push({
        title: `${path.title}: ${lesson.title}`,
        type: "lesson",
        pathId: path.id,
        certificationId: "",
        minutes: lesson.estimatedMinutes,
      });
    });
    LABS.filter((lab) => path.labIds.includes(lab.id)).forEach((lab) => {
      drafts.push({
        title: `Lab: ${lab.title}`,
        type: "lab",
        pathId: path.id,
        certificationId: "",
        minutes: lab.estimatedMinutes,
      });
    });
    path.quizTopicIds.forEach((topicId) => {
      const label = QUIZ_TOPICS.find((topic) => topic.id === topicId)?.label ?? topicId;
      drafts.push({
        title: `Quiz review: ${label}`,
        type: "quiz",
        pathId: path.id,
        certificationId: "",
        minutes: 30,
      });
    });
  }

  if (certification) {
    certification.freePrepIds.forEach((resourceId, index) => {
      drafts.push({
        title: `${certification.name}: review official resource ${index + 1}`,
        type: "review",
        pathId: certification.relatedPathIds[0] ?? "",
        certificationId: certification.id,
        minutes: 30,
      });
    });
    drafts.push({
      title: `${certification.name}: confirm current exam details`,
      type: "review",
      pathId: "",
      certificationId: certification.id,
      minutes: 20,
    });
  }

  if (drafts.length === 0) {
    drafts.push({
      title: "Choose a learning path or certification to build a plan",
      type: "review",
      pathId: "",
      certificationId: "",
      minutes: 30,
    });
  }

  const hoursPerWeek = Math.min(80, Math.max(1, input.hoursPerWeek));
  const weeks = Math.min(104, Math.max(1, Math.floor(input.weeks)));
  const sessionsPerWeek = Math.max(1, Math.round(hoursPerWeek * 2));
  const capacity = Math.max(1, weeks * sessionsPerWeek);
  const selected = drafts.slice(0, Math.min(capacity, 500));
  const perDay = Math.max(1, Math.ceil(sessionsPerWeek / 7));
  const start = new Date(now.getTime());
  start.setUTCDate(start.getUTCDate() + 1);
  start.setUTCHours(0, 0, 0, 0);

  const tasks: PlannerTask[] = selected.map((draft, index) => {
    const week = Math.floor(index / sessionsPerWeek);
    const slot = index % sessionsPerWeek;
    const dayOffset = week * 7 + Math.floor(slot / perDay);
    return {
      id: createLearningId(),
      title: draft.title,
      type: draft.type,
      pathId: draft.pathId,
      certificationId: draft.certificationId,
      dueDate: dateAfter(start, dayOffset),
      minutes: draft.minutes,
      completed: false,
      completedAt: null,
    };
  });

  return {
    id: createLearningId(),
    label: input.label.trim().slice(0, 180) || "Study plan",
    createdAt: new Date().toISOString(),
    hoursPerWeek,
    weeks,
    tasks,
  };
}

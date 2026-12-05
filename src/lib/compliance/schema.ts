import { z } from "zod";
import {
  ASSESSMENT_STATUSES,
  COMPLIANCE_FRAMEWORK_IDS,
  REMEDIATION_PRIORITIES,
  REMEDIATION_STATUSES,
} from "./types";

const isoDate = z
  .string()
  .refine((value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value), {
    message: "Use YYYY-MM-DD or leave empty.",
  })
  .refine(
    (value) => {
      if (!value) return true;
      const date = new Date(`${value}T00:00:00Z`);
      if (Number.isNaN(date.getTime())) return false;
      return date.toISOString().slice(0, 10) === value;
    },
    { message: "Enter a real calendar date." },
  );

const shortText = (max: number) =>
  z.string().trim().min(1, "Required.").max(max, `Maximum ${max} characters.`);
const optionalNotes = (max: number) =>
  z.string().trim().max(max, `Maximum ${max} characters.`);

export const assessmentInputSchema = z.object({
  frameworkId: z.enum(COMPLIANCE_FRAMEWORK_IDS),
  controlId: shortText(80),
  controlName: shortText(160),
  controlSummary: optionalNotes(600),
  status: z.enum(ASSESSMENT_STATUSES),
  evidenceNotes: optionalNotes(4000),
  owner: optionalNotes(120),
  lastReviewed: isoDate,
  remediationNotes: optionalNotes(4000),
});

export const remediationInputSchema = z.object({
  frameworkId: z.enum(COMPLIANCE_FRAMEWORK_IDS),
  controlId: shortText(80),
  findingTitle: shortText(180),
  priority: z.enum(REMEDIATION_PRIORITIES),
  description: optionalNotes(3000),
  action: optionalNotes(3000),
  owner: optionalNotes(120),
  dueDate: isoDate,
  status: z.enum(REMEDIATION_STATUSES),
  completionNotes: optionalNotes(3000),
});

export const assessmentRecordSchema = assessmentInputSchema.extend({
  id: z.string().min(1).max(120),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const remediationRecordSchema = remediationInputSchema.extend({
  id: z.string().min(1).max(120),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const snapshotSchema = z.object({
  id: z.string().min(1).max(120),
  label: z.string().min(1).max(180),
  createdAt: z.string().min(1),
  assessmentCount: z.number().int().nonnegative(),
  remediationCount: z.number().int().nonnegative(),
  assessedCount: z.number().int().nonnegative(),
  compliantCount: z.number().int().nonnegative(),
  progressPercent: z.number().min(0).max(100),
  assessments: z.array(assessmentRecordSchema).max(1000),
  remediations: z.array(remediationRecordSchema).max(1000),
});

export const complianceStateSchema = z.object({
  assessments: z.array(assessmentRecordSchema).max(1000),
  remediations: z.array(remediationRecordSchema).max(1000),
  history: z.array(snapshotSchema).max(60),
});

export function validationMessages(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join(".");
    return path ? `${path}: ${issue.message}` : issue.message;
  });
}

export type AssessmentInput = z.infer<typeof assessmentInputSchema>;
export type RemediationInput = z.infer<typeof remediationInputSchema>;

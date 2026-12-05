import { z } from "zod";
import {
  CLOUD_PROVIDERS,
  CLOUD_SEVERITIES,
  COMPLIANCE_FRAMEWORK_LABELS,
  FINDING_CATEGORIES,
  FINDING_STATUSES,
} from "./types";

const shortText = (max: number) =>
  z.string().trim().min(1, "Required.").max(max, `Maximum ${max} characters.`);
const notes = (max: number) => z.string().trim().max(max, `Maximum ${max} characters.`);

export const cloudReferenceSchema = z.object({
  label: shortText(160),
  url: z.string().trim().url("Use a full http(s) URL.").max(500),
});

export const complianceMappingSchema = z.object({
  framework: z.enum(COMPLIANCE_FRAMEWORK_LABELS),
  reference: shortText(400),
  note: notes(600),
  url: z.string().trim().url("Use a full http(s) URL.").max(500).optional(),
});

export const analyzedFindingSchema = z.object({
  id: shortText(240),
  ruleId: shortText(80),
  title: shortText(180),
  resource: shortText(240),
  provider: z.enum(CLOUD_PROVIDERS),
  category: z.enum(FINDING_CATEGORIES),
  severity: z.enum(CLOUD_SEVERITIES),
  evidence: notes(2000),
  explanation: notes(2000),
  remediation: notes(2000),
  references: z.array(cloudReferenceSchema).max(12),
  mappings: z.array(complianceMappingSchema).max(12),
  source: notes(240),
  detectedAt: z.string().min(1).max(60),
  status: z.enum(FINDING_STATUSES),
  owner: notes(120),
  notes: notes(3000),
});

export const analysisRunSchema = z.object({
  id: shortText(120),
  label: shortText(180),
  sourceType: z.enum(["File upload", "Pasted JSON", "Example"]),
  resourceCount: z.number().int().nonnegative(),
  findingCount: z.number().int().nonnegative(),
  criticalCount: z.number().int().nonnegative(),
  highCount: z.number().int().nonnegative(),
  createdAt: z.string().min(1).max(60),
});

export const cloudStateSchema = z.object({
  findings: z.array(analyzedFindingSchema).max(5000),
  runs: z.array(analysisRunSchema).max(200),
});

export const remediationInputSchema = z.object({
  findingId: shortText(240),
  status: z.enum(FINDING_STATUSES),
  owner: notes(120),
  notes: notes(3000),
});

export function validationMessages(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join(".");
    return path ? `${path}: ${issue.message}` : issue.message;
  });
}

export type RemediationInput = z.infer<typeof remediationInputSchema>;

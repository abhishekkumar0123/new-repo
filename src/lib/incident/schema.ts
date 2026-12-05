import { z } from "zod";
import {
  INCIDENT_CATEGORIES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  PLAYBOOK_IDS,
  TIMELINE_TYPES,
} from "./types";

const shortText = (max: number) =>
  z.string().trim().min(1, "Required.").max(max, `Maximum ${max} characters.`);
const optionalNotes = (max: number) =>
  z.string().trim().max(max, `Maximum ${max} characters.`);

const isoDateTime = z
  .string()
  .min(10, "Enter a date and time.")
  .refine((value) => /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value)), {
    message: "Enter a valid ISO date and time.",
  });

const textList = (maxItems: number, maxLength: number) =>
  z.array(shortText(maxLength)).max(maxItems, `Maximum ${maxItems} items.`);

const ipv4Part = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const ipSchema = z
  .string()
  .trim()
  .refine(
    (value) =>
      new RegExp(`^${ipv4Part}(?:\\.${ipv4Part}){3}$`).test(value) ||
      /^(?:[0-9a-fA-F]{1,4}:){2,7}[0-9a-fA-F]{0,4}$/.test(value) ||
      /^[0-9a-fA-F]{1,4}::(?:[0-9a-fA-F]{1,4}:){0,6}[0-9a-fA-F]{0,4}$/.test(value),
    { message: "Enter a valid IP address without CIDR notation." },
  );

const domainSchema = z
  .string()
  .trim()
  .max(253, "Maximum 253 characters.")
  .refine(
    (value) =>
      /^(?=.{4,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/.test(
        value,
      ),
    { message: "Enter a valid domain name." },
  );

const urlSchema = z
  .string()
  .trim()
  .max(2048, "Maximum 2048 characters.")
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Enter a valid http(s) URL." },
  );

const hashSchema = z
  .string()
  .trim()
  .regex(/^(?:[a-fA-F0-9]{32}|[a-fA-F0-9]{40}|[a-fA-F0-9]{64})$/, {
    message: "Enter an MD5, SHA-1, or SHA-256 hash.",
  });

const cveSchema = z
  .string()
  .trim()
  .regex(/^CVE-\d{4}-\d{4,7}$/i, { message: "Enter a CVE such as CVE-2026-12345." })
  .transform((value) => value.toUpperCase());

export const incidentInputSchema = z.object({
  title: shortText(180),
  description: optionalNotes(5000),
  category: z.enum(INCIDENT_CATEGORIES),
  severity: z.enum(INCIDENT_SEVERITIES),
  status: z.enum(INCIDENT_STATUSES),
  detectionSource: optionalNotes(160),
  affectedAssets: textList(30, 160),
  ips: z.array(ipSchema).max(30, "Maximum 30 IPs."),
  domains: z.array(domainSchema).max(30, "Maximum 30 domains."),
  urls: z.array(urlSchema).max(30, "Maximum 30 URLs."),
  hashes: z.array(hashSchema).max(30, "Maximum 30 hashes."),
  cves: z.array(cveSchema).max(30, "Maximum 30 CVEs."),
  assignedAnalyst: optionalNotes(120),
  investigationNotes: optionalNotes(6000),
  resolutionSummary: optionalNotes(6000),
  playbookId: z.union([z.enum(PLAYBOOK_IDS), z.literal("")]),
});

export const incidentRecordSchema = incidentInputSchema.extend({
  id: shortText(120),
  incidentId: z
    .string()
    .regex(/^INC-\d{8}-[A-Z0-9]{4}$/, "Invalid incident ID format."),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});

export const timelineInputSchema = z.object({
  type: z.enum(TIMELINE_TYPES),
  note: shortText(4000),
  author: optionalNotes(120),
  occurredAt: isoDateTime,
});

export const timelineEntrySchema = timelineInputSchema.extend({
  id: shortText(120),
  incidentId: shortText(120),
  createdAt: isoDateTime,
});

export const checklistStepStateSchema = z.object({
  stepId: shortText(120),
  completed: z.boolean(),
  note: optionalNotes(4000),
  completedAt: z.string(),
});

export const checklistProgressSchema = z.object({
  id: shortText(240),
  incidentId: shortText(120),
  playbookId: z.enum(PLAYBOOK_IDS),
  steps: z.array(checklistStepStateSchema).max(120, "Maximum 120 checklist steps."),
  updatedAt: isoDateTime,
});

export const incidentStateSchema = z.object({
  incidents: z.array(incidentRecordSchema).max(500),
  timeline: z.array(timelineEntrySchema).max(5000),
  checklists: z.array(checklistProgressSchema).max(1000),
});

export function validationMessages(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join(".");
    return path ? `${path}: ${issue.message}` : issue.message;
  });
}

export type IncidentInput = z.infer<typeof incidentInputSchema>;
export type TimelineInput = z.infer<typeof timelineInputSchema>;

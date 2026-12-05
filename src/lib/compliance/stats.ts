import { COMPLIANCE_FRAMEWORKS, allFrameworkControls, totalFrameworkControls } from "./frameworks";
import type {
  AssessmentRecord,
  AssessmentStatus,
  ComplianceStats,
  FrameworkStat,
  GapItem,
  GapSeverity,
  RemediationRecord,
} from "./types";

const SEVERITY_RANK: Record<GapSeverity, number> = {
  Low: 1,
  Medium: 2,
  High: 3,
};

function percent(value: number, total: number) {
  if (total <= 0) return 0;
  return Math.round((value / total) * 1000) / 10;
}

function isOverdue(remediation: RemediationRecord, now: Date) {
  if (remediation.status === "Done" || !remediation.dueDate) return false;
  const due = new Date(`${remediation.dueDate}T23:59:59Z`);
  return !Number.isNaN(due.getTime()) && due.getTime() < now.getTime();
}

export function computeStats(
  assessments: AssessmentRecord[],
  remediations: RemediationRecord[],
  now: Date = new Date(),
): ComplianceStats {
  const byFramework: FrameworkStat[] = COMPLIANCE_FRAMEWORKS.map((framework) => {
    const catalogControls = framework.categories.reduce(
      (sum, category) => sum + category.controls.length,
      0,
    );
    const rows = assessments.filter((item) => item.frameworkId === framework.id);
    const statusCount = (status: AssessmentStatus) =>
      rows.filter((item) => item.status === status).length;
    const assessed = rows.filter((item) => item.status !== "Not Assessed").length;
    return {
      frameworkId: framework.id,
      frameworkName: framework.shortName,
      catalogControls,
      records: rows.length,
      assessed,
      compliant: statusCount("Compliant"),
      partial: statusCount("Partially Compliant"),
      nonCompliant: statusCount("Non-Compliant"),
      notApplicable: statusCount("Not Applicable"),
      notAssessed: statusCount("Not Assessed"),
      progressPercent: percent(assessed, catalogControls),
    };
  });

  const totalCatalogControls = totalFrameworkControls();
  const totalAssessed = assessments.filter(
    (item) => item.status !== "Not Assessed",
  ).length;

  return {
    totalCatalogControls,
    totalRecords: assessments.length,
    totalAssessed,
    compliant: assessments.filter((item) => item.status === "Compliant").length,
    partial: assessments.filter(
      (item) => item.status === "Partially Compliant",
    ).length,
    nonCompliant: assessments.filter(
      (item) => item.status === "Non-Compliant",
    ).length,
    notAssessed: assessments.filter((item) => item.status === "Not Assessed")
      .length,
    notApplicable: assessments.filter((item) => item.status === "Not Applicable")
      .length,
    progressPercent: percent(totalAssessed, totalCatalogControls),
    outstandingRemediations: remediations.filter(
      (item) => item.status !== "Done",
    ).length,
    overdueRemediations: remediations.filter((item) => isOverdue(item, now))
      .length,
    byFramework,
  };
}

function improveSeverity(current: GapSeverity, candidate: GapSeverity): GapSeverity {
  return SEVERITY_RANK[candidate] > SEVERITY_RANK[current] ? candidate : current;
}

function linkedRemediationSeverity(
  remediations: RemediationRecord[],
  frameworkId: string,
  controlId: string,
): { ids: string[]; severity: GapSeverity | null } {
  const linked = remediations.filter(
    (item) =>
      item.frameworkId === frameworkId &&
      item.controlId === controlId &&
      item.status !== "Done",
  );
  let severity: GapSeverity | null = null;
  for (const item of linked) {
    if (item.priority === "Critical" || item.priority === "High")
      severity = improveSeverity(severity ?? "Low", "High");
    if (item.priority === "Medium")
      severity = improveSeverity(severity ?? "Low", "Medium");
    if (item.priority === "Low")
      severity = improveSeverity(severity ?? "Low", "Low");
  }
  return { ids: linked.map((item) => item.id), severity };
}

function guidanceFor(
  kind: GapItem["kind"],
  suggestedCheck: string,
  status: AssessmentStatus | "Missing record",
): string {
  const base = `Suggested check: ${suggestedCheck}`;
  if (kind === "Failed")
    return `${base} Guidance: confirm the failure with evidence, assign an owner and due date, implement the corrective action, then reassess and record the new status.`;
  if (kind === "Partial")
    return `${base} Guidance: identify the unmet portion, document remaining evidence, and create a linked remediation task with a realistic due date.`;
  if (kind === "Evidence gap")
    return `${base} Guidance: collect dated, scope-limited evidence (configuration exports, review notes, screenshots, or ticket references) and attach a short description in the assessment record.`;
  if (status === "Not Applicable")
    return `${base} Guidance: document why the control is out of scope and review that decision when scope changes.`;
  return `${base} Guidance: review applicability, perform the check, capture evidence notes, and set a reviewed status. Indicative priority only — not official certification advice.`;
}

export function buildGaps(
  assessments: AssessmentRecord[],
  remediations: RemediationRecord[],
): GapItem[] {
  const assessmentByControl = new Map(
    assessments.map((item) => [`${item.frameworkId}::${item.controlId}`, item]),
  );
  const gaps: GapItem[] = [];

  for (const { framework, category, control } of allFrameworkControls()) {
    const record = assessmentByControl.get(`${framework.id}::${control.id}`);
    const linked = linkedRemediationSeverity(remediations, framework.id, control.id);
    const officialUrl = framework.officialReferences[0]?.url ?? null;

    const addGap = (
      kind: GapItem["kind"],
      status: AssessmentStatus | "Missing record",
      baseSeverity: GapSeverity,
      evidenceNotes: string,
    ) => {
      const severity = linked.severity
        ? improveSeverity(baseSeverity, linked.severity)
        : baseSeverity;
      gaps.push({
        id: `${framework.id}:${control.id}:${kind}`,
        frameworkId: framework.id,
        frameworkName: framework.shortName,
        controlId: control.id,
        controlName: control.name,
        controlSummary: control.summary,
        category: category.name,
        status,
        severity,
        kind,
        evidenceNotes,
        owner: record?.owner ?? "",
        guidance: guidanceFor(kind, control.suggestedCheck, status),
        officialUrl,
        linkedRemediationIds: linked.ids,
      });
    };

    if (!record) {
      addGap("Missing", "Missing record", "Low", "");
      continue;
    }
    if (record.status === "Not Assessed") {
      addGap("Not assessed", record.status, "Low", record.evidenceNotes);
      continue;
    }
    if (record.status === "Non-Compliant") {
      addGap("Failed", record.status, "High", record.evidenceNotes);
    } else if (record.status === "Partially Compliant") {
      addGap("Partial", record.status, "Medium", record.evidenceNotes);
    }
    if (
      record.status !== "Not Applicable" &&
      record.evidenceNotes.trim().length === 0
    ) {
      addGap("Evidence gap", record.status, "Medium", "");
    }
  }

  return gaps;
}

export function formatDisplayDate(value: string | null | undefined) {
  if (!value) return "Not set";
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

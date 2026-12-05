import {
  CLOUD_PROVIDERS,
  COMPLIANCE_FRAMEWORK_LABELS,
  FINDING_CATEGORIES,
  type AnalyzedFinding,
  type CloudProvider,
  type CloudSeverity,
  type CloudStats,
  type ComplianceFrameworkLabel,
  type FindingCategory,
  type FindingFilters,
  type SortKey,
} from "./types";

const SEVERITY_RANK: Record<CloudSeverity, number> = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
  Info: 4,
};

export function computeCloudStats(findings: AnalyzedFinding[]): CloudStats {
  const counts: Record<CloudSeverity, number> = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
    Info: 0,
  };
  const statuses = {
    open: 0,
    inProgress: 0,
    resolved: 0,
    acceptedRisk: 0,
  };
  const providerCounts = new Map<CloudProvider, { count: number; critical: number }>();
  const categoryCounts = new Map<FindingCategory, number>();
  const frameworkCounts = new Map<ComplianceFrameworkLabel, number>();

  CLOUD_PROVIDERS.forEach((provider) => {
    providerCounts.set(provider, { count: 0, critical: 0 });
  });
  FINDING_CATEGORIES.forEach((category) => categoryCounts.set(category, 0));
  COMPLIANCE_FRAMEWORK_LABELS.forEach((framework) => frameworkCounts.set(framework, 0));

  for (const finding of findings) {
    counts[finding.severity] += 1;
    if (finding.status === "Open") statuses.open += 1;
    if (finding.status === "In Progress") statuses.inProgress += 1;
    if (finding.status === "Resolved") statuses.resolved += 1;
    if (finding.status === "Accepted Risk") statuses.acceptedRisk += 1;

    const providerEntry = providerCounts.get(finding.provider);
    if (providerEntry) {
      providerEntry.count += 1;
      if (finding.severity === "Critical") providerEntry.critical += 1;
    }
    categoryCounts.set(finding.category, (categoryCounts.get(finding.category) ?? 0) + 1);

    const seenFrameworks = new Set<ComplianceFrameworkLabel>();
    for (const mapping of finding.mappings) {
      if (seenFrameworks.has(mapping.framework)) continue;
      seenFrameworks.add(mapping.framework);
      frameworkCounts.set(mapping.framework, (frameworkCounts.get(mapping.framework) ?? 0) + 1);
    }
  }

  const total = findings.length;
  return {
    total,
    critical: counts.Critical,
    high: counts.High,
    medium: counts.Medium,
    low: counts.Low,
    info: counts.Info,
    ...statuses,
    unresolved: statuses.open + statuses.inProgress,
    misconfigurations: total,
    byProvider: CLOUD_PROVIDERS.map((provider) => ({
      provider,
      ...(providerCounts.get(provider) ?? { count: 0, critical: 0 }),
    })),
    byCategory: FINDING_CATEGORIES.map((category) => ({
      category,
      count: categoryCounts.get(category) ?? 0,
    })),
    byFramework: COMPLIANCE_FRAMEWORK_LABELS.map((framework) => ({
      framework,
      count: frameworkCounts.get(framework) ?? 0,
    })),
    remediationProgress:
      total === 0 ? 0 : Math.round(((statuses.resolved + statuses.acceptedRisk) / total) * 100),
  };
}

function compareValues(a: string, b: string): number {
  return a.localeCompare(b);
}

export function filterAndSortFindings(
  findings: AnalyzedFinding[],
  filters: FindingFilters,
): AnalyzedFinding[] {
  const query = filters.query.trim().toLowerCase();
  const filtered = findings.filter((finding) => {
    if (filters.provider !== "All" && finding.provider !== filters.provider) return false;
    if (filters.category !== "All" && finding.category !== filters.category) return false;
    if (filters.severity !== "All" && finding.severity !== filters.severity) return false;
    if (filters.status !== "All" && finding.status !== filters.status) return false;
    if (!query) return true;
    const haystack = [
      finding.title,
      finding.resource,
      finding.provider,
      finding.category,
      finding.severity,
      finding.ruleId,
      finding.evidence,
      finding.notes,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });

  const sortValue = (finding: AnalyzedFinding, key: SortKey): string | number => {
    switch (key) {
      case "severity":
        return SEVERITY_RANK[finding.severity];
      case "resource":
        return finding.resource.toLowerCase();
      case "provider":
        return finding.provider.toLowerCase();
      case "category":
        return finding.category.toLowerCase();
      case "detectedAt":
        return Date.parse(finding.detectedAt) || 0;
      default:
        return 0;
    }
  };

  const order = filters.sortOrder === "asc" ? 1 : -1;
  return filtered.sort((a, b) => {
    const left = sortValue(a, filters.sortKey);
    const right = sortValue(b, filters.sortKey);
    if (typeof left === "number" && typeof right === "number") {
      return (left - right) * order || compareValues(a.title, b.title);
    }
    return compareValues(String(left), String(right)) * order || compareValues(a.title, b.title);
  });
}

export function paginateFindings<T>(items: T[], page: number, pageSize: number) {
  const size = Math.max(1, Math.min(50, Math.floor(pageSize) || 10));
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const start = (current - 1) * size;
  return {
    items: items.slice(start, start + size),
    page: current,
    pageCount,
    total: items.length,
    start: items.length === 0 ? 0 : start + 1,
    end: Math.min(start + size, items.length),
  };
}

export function formatDisplayDate(value: string): string {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return value || "—";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

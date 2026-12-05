import {
  INCIDENT_CATEGORIES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
} from "./types";
import type { IncidentState, IncidentStats } from "./types";

/**
 * All values are derived from stored incident and timeline records only.
 * There are no seeded counters, simulated feeds, or placeholder activity rows.
 */
export function computeIncidentStats(state: IncidentState): IncidentStats {
  const incidents = state.incidents;

  const bySeverity = INCIDENT_SEVERITIES.map((severity) => ({
    severity,
    count: incidents.filter((incident) => incident.severity === severity).length,
  }));
  const byStatus = INCIDENT_STATUSES.map((status) => ({
    status,
    count: incidents.filter((incident) => incident.status === status).length,
  }));
  const byCategory = INCIDENT_CATEGORIES.map((category) => ({
    category,
    count: incidents.filter((incident) => incident.category === category).length,
  }));

  const timeline = [...state.timeline].sort((a, b) => {
    const aTime = Date.parse(a.occurredAt || a.createdAt);
    const bTime = Date.parse(b.occurredAt || b.createdAt);
    if (Number.isNaN(aTime)) return 1;
    if (Number.isNaN(bTime)) return -1;
    return bTime - aTime;
  });

  const critical = bySeverity.find((item) => item.severity === "Critical")?.count ?? 0;
  const high = bySeverity.find((item) => item.severity === "High")?.count ?? 0;
  const investigating =
    byStatus.find((item) => item.status === "Investigating")?.count ?? 0;
  const closed = byStatus.find((item) => item.status === "Closed")?.count ?? 0;
  const notClosed = incidents.length - closed;

  return {
    total: incidents.length,
    open: Math.max(0, notClosed),
    investigating,
    resolved: closed,
    critical,
    high,
    criticalAndHigh: critical + high,
    openCriticalAndHigh: incidents.filter(
      (incident) =>
        incident.status !== "Closed" &&
        (incident.severity === "Critical" || incident.severity === "High"),
    ).length,
    timelineEntries: state.timeline.length,
    activeChecklists: state.checklists.filter((checklist) =>
      checklist.steps.some((step) => step.completed),
    ).length,
    bySeverity,
    byStatus,
    byCategory,
    recentActivity: timeline.slice(0, 8),
  };
}

export function formatDateTime(value: string) {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return "Unknown time";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(new Date(timestamp)) + " UTC";
}

export function formatShortDate(value: string) {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return "Unknown";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(timestamp));
}

export function relativeTime(value: string, now: Date = new Date()) {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return "unknown";

  const differenceMinutes = Math.round((now.getTime() - timestamp) / 60000);
  if (differenceMinutes < 1) return "just now";
  if (differenceMinutes < 60) return `${differenceMinutes}m ago`;

  const hours = Math.floor(differenceMinutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function percent(value: number, total: number) {
  if (total <= 0) return 0;
  return Math.round((value / total) * 100);
}

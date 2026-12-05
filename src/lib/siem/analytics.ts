import {
  ALERT_STATUSES,
  SIEM_SEVERITIES,
  type AlertRecord,
  type AnalyticsResult,
  type DetectionFinding,
  type NormalizedEvent,
  type SiemSeverity,
} from "./types";

type CountMap = Map<string, number>;

function increment(map: CountMap, key: string): void {
  if (!key) return;
  map.set(key, (map.get(key) || 0) + 1);
}

function top(map: CountMap, limit = 8): Array<{ label: string; count: number }> {
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

function bucketOf(timestamp: string): string {
  if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return "unknown";
  return `${timestamp.slice(0, 13)}:00Z`;
}

function orderedBuckets(map: CountMap): Array<{ bucket: string; count: number }> {
  return [...map.entries()]
    .map(([bucket, count]) => ({ bucket, count }))
    .sort((a, b) => a.bucket.localeCompare(b.bucket));
}

export function computeAnalytics(
  events: NormalizedEvent[],
  findings: DetectionFinding[],
  alerts: AlertRecord[],
): AnalyticsResult {
  const severityMap = new Map<SiemSeverity, number>(SIEM_SEVERITIES.map((severity) => [severity, 0]));
  const typeMap: CountMap = new Map();
  const sourceMap: CountMap = new Map();
  const timelineMap: CountMap = new Map();
  const failedMap: CountMap = new Map();
  const detectionMap: CountMap = new Map();
  const alertSeverityMap = new Map<SiemSeverity, number>(
    SIEM_SEVERITIES.map((severity) => [severity, 0]),
  );
  const alertStatusMap = new Map<string, number>(ALERT_STATUSES.map((status) => [status, 0]));

  let parsedTimestamps = 0;
  for (const event of events) {
    if (severityMap.has(event.severity)) {
      severityMap.set(event.severity, (severityMap.get(event.severity) || 0) + 1);
    }
    increment(typeMap, event.eventType || "other");
    increment(sourceMap, event.sourceIp || "unknown");
    if (event.timestamp) parsedTimestamps += 1;
    increment(timelineMap, bucketOf(event.timestamp));
    if (
      event.eventType === "failed_login" ||
      /(failed password|authentication failure|invalid user|failed login)/i.test(
        event.fields.message || event.raw,
      )
    ) {
      increment(failedMap, bucketOf(event.timestamp));
    }
  }

  for (const finding of findings) {
    increment(detectionMap, finding.ruleName);
  }
  for (const alert of alerts) {
    if (alertSeverityMap.has(alert.severity)) {
      alertSeverityMap.set(alert.severity, (alertSeverityMap.get(alert.severity) || 0) + 1);
    }
    increment(alertStatusMap, alert.status);
  }

  return {
    totalEvents: events.length,
    parsedTimestamps,
    bySeverity: SIEM_SEVERITIES.map((label) => ({ label, count: severityMap.get(label) || 0 })),
    byType: top(typeMap),
    topSourceIps: top(sourceMap),
    failedAuthTrend: orderedBuckets(failedMap),
    eventTimeline: orderedBuckets(timelineMap),
    detectionCounts: top(detectionMap, 12),
    alertsBySeverity: SIEM_SEVERITIES.map((label) => ({
      label,
      count: alertSeverityMap.get(label) || 0,
    })),
    alertsByStatus: ALERT_STATUSES.map((label) => ({
      label,
      count: alertStatusMap.get(label) || 0,
    })),
  };
}

export function formatBucket(bucket: string): string {
  if (bucket === "unknown") return "No timestamp";
  const parsed = Date.parse(bucket);
  if (!Number.isFinite(parsed)) return bucket;
  return new Date(parsed).toISOString().slice(5, 16).replace("T", " ");
}

export function percent(value: number, total: number): number {
  if (!total) return 0;
  return Math.max(0, Math.min(100, (value / total) * 100));
}

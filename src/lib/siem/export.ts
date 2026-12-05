import type { AlertRecord, NormalizedEvent } from "./types";

const MAX_CELL_LENGTH = 4000;

/** Neutralizes spreadsheet formula execution in exported cells. */
export function safeCsvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (text.length > MAX_CELL_LENGTH) text = `${text.slice(0, MAX_CELL_LENGTH - 1)}…`;
  if (/^[\s\u0000-\u001f]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(rows: Array<Array<unknown>>): string {
  return rows.map((row) => row.map(safeCsvCell).join(",")).join("\r\n");
}

const EVENT_COLUMNS = [
  "timestamp",
  "line",
  "format",
  "severity",
  "event_type",
  "source_ip",
  "destination_ip",
  "username",
  "hostname",
  "process",
  "event_id",
  "raw",
] as const;

export function eventsToCsv(events: NormalizedEvent[]): string {
  const rows: Array<Array<unknown>> = [ [...EVENT_COLUMNS] ];
  for (const event of events) {
    rows.push([
      event.timestamp || event.rawTimestamp,
      event.lineNumber,
      event.format,
      event.severity,
      event.eventType,
      event.sourceIp,
      event.destinationIp,
      event.username,
      event.hostname,
      event.process,
      event.eventId,
      event.raw,
    ]);
  }
  return `\ufeff${toCsv(rows)}`;
}

export function eventsToJson(events: NormalizedEvent[]): string {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      note: "Exported from the browser SIEM lab. Events are not persisted by the application.",
      eventCount: events.length,
      events: events.map((event) => ({
        id: event.id,
        lineNumber: event.lineNumber,
        format: event.format,
        timestamp: event.timestamp,
        rawTimestamp: event.rawTimestamp,
        sourceIp: event.sourceIp,
        destinationIp: event.destinationIp,
        username: event.username,
        eventType: event.eventType,
        hostname: event.hostname,
        process: event.process,
        eventId: event.eventId,
        severity: event.severity,
        raw: event.raw,
        normalizedFields: event.fields,
        parseWarnings: event.parseWarnings,
      })),
    },
    null,
    2,
  );
}

export function alertsToCsv(alerts: AlertRecord[]): string {
  const rows: Array<Array<unknown>> = [
    ["alert_id", "rule", "severity", "status", "triggered_at", "event_ids", "notes"],
  ];
  for (const alert of alerts) {
    rows.push([
      alert.id,
      alert.ruleName,
      alert.severity,
      alert.status,
      alert.triggeredAt,
      alert.eventIds.join(" "),
      alert.notes,
    ]);
  }
  return `\ufeff${toCsv(rows)}`;
}

export function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "export";
}

export function downloadText(filename: string, content: string, mime = "text/plain"): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeFilename(filename);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSampleDataset(): void {
  // Imported lazily by the UI to keep the sample corpus out of the core bundle path.
  void import("./sample").then(({ SAMPLE_LOG_TEXT }) => {
    downloadText("siem-lab-simulated-sample.jsonl", SAMPLE_LOG_TEXT, "application/x-ndjson");
  });
}

/** Part 18 — reconstructs a chronological view from locally available records. */

import { safeDisplay } from "./metadata";
import type { ArtifactEvent, ForensicState, TimelineCategory, TimelineEvent } from "./types";

export interface TimelineFilters {
  caseId: string;
  category: "All" | TimelineCategory;
  from: string;
  to: string;
  query: string;
}

export const EMPTY_TIMELINE_FILTERS: TimelineFilters = {
  caseId: "",
  category: "All",
  from: "",
  to: "",
  query: "",
};

function pdfDateToIso(value: string): { timestamp: string | null; timezone: string; uncertainty: string } {
  const match = /^D?:?(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?(Z|([+-])(\d{2})'?(\d{2})?)?/i.exec(value.trim());
  if (!match) {
    return {
      timestamp: null,
      timezone: "Unknown",
      uncertainty: "PDF date string was not recognized.",
    };
  }
  const [, year, month, day, hour = "00", minute = "00", second = "00", zone, sign, zoneHour, zoneMinute] = match;
  const offset = zone
    ? zone === "Z"
      ? "Z"
      : `${sign}${zoneHour?.padStart(2, "0") ?? "00"}:${zoneMinute?.padStart(2, "0") ?? "00"}`
    : "Z";
  const iso = `${year}-${month}-${day}T${hour.padStart(2, "0")}:${minute.padStart(2, "0")}:${second.padStart(2, "0")}${offset}`;
  const parsed = Date.parse(iso);
  return {
    timestamp: Number.isFinite(parsed) ? new Date(parsed).toISOString() : null,
    timezone: zone === "Z" ? "UTC (PDF Z)" : zone ? "Offset from PDF date" : "UTC (assumed)",
    uncertainty: zone
      ? "Timezone taken from the PDF date string."
      : "PDF date has no explicit timezone; interpreted as UTC for sorting only.",
  };
}

function event(
  base: Omit<TimelineEvent, "simulated"> & { simulated?: boolean },
): TimelineEvent {
  return { ...base, simulated: base.simulated ?? false };
}

export function buildTimeline(
  state: ForensicState,
  artifactEvents: ArtifactEvent[] = [],
  artifactCaseId = "",
): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  for (const evidence of state.evidence) {
    events.push(event({
      id: `acq-${evidence.id}`,
      caseId: evidence.caseId,
      category: "Acquisition",
      timestamp: evidence.acquiredAt,
      rawTimestamp: evidence.acquiredAt,
      title: `Evidence acquired: ${evidence.evidenceId}`,
      detail: `${evidence.source || "Source not recorded"} · ${evidence.originalFileName || "No file name"}`,
      source: "Evidence record",
      sourceReference: evidence.evidenceId,
      timezone: "UTC (recorded value)",
      uncertainty: "Acquisition time entered by the examiner; no independent clock verification.",
      origin: "observation",
      simulated: evidence.simulated,
    }));

    const filesystemTime = evidence.analysis?.filesystemModifiedAt;
    if (filesystemTime) {
      events.push(event({
        id: `fs-${evidence.id}`,
        caseId: evidence.caseId,
        category: "Filesystem",
        timestamp: filesystemTime,
        rawTimestamp: filesystemTime,
        title: `Filesystem timestamp: ${safeDisplay(evidence.originalFileName, 100)}`,
        detail: "File API modified time for the inspected upload or simulated metadata.",
        source: "File metadata analyzer",
        sourceReference: evidence.analysis?.fileName || evidence.originalFileName,
        timezone: "Browser/OS local time converted to ISO",
        uncertainty: "Filesystem timestamps are not embedded metadata and can change during copying or handling.",
        origin: "filesystem",
        simulated: evidence.simulated,
      }));
    }

    const exif = evidence.analysis?.image?.exif;
    const embedded = [
      ["DateTimeOriginal", exif?.dateTimeOriginal],
      ["DateTimeDigitized", exif?.dateTimeDigitized],
      ["EXIF DateTime", exif?.dateTime],
      ["GPS date", exif?.gpsDate],
    ] as const;
    for (const [label, value] of embedded) {
      if (!value) continue;
      const parsed = Date.parse(/^\d{4}:\d{2}:\d{2}/.test(value) ? value.replace(/^(\d{4}):(\d{2}):(\d{2})/, "$1-$2-$3") : value);
      events.push(event({
        id: `exif-${evidence.id}-${label.replace(/\s/g, "")}`,
        caseId: evidence.caseId,
        category: "Embedded Metadata",
        timestamp: Number.isFinite(parsed) ? new Date(parsed).toISOString() : null,
        rawTimestamp: value,
        title: `${label}: ${safeDisplay(evidence.originalFileName, 100)}`,
        detail: "Camera or image-container metadata; producer-controlled and not independently verified.",
        source: "Image metadata inspector",
        sourceReference: evidence.analysis?.fileName || evidence.originalFileName,
        timezone: "No timezone in EXIF date string",
        uncertainty: "EXIF usually records local camera time without a timezone offset.",
        origin: "embedded",
        simulated: evidence.simulated,
      }));
    }

    const pdf = evidence.analysis?.pdf;
    for (const [label, value] of [["Creation date", pdf?.creationDate], ["Modification date", pdf?.modDate]] as const) {
      if (!value) continue;
      const parsed = pdfDateToIso(value);
      events.push(event({
        id: `pdf-${evidence.id}-${label.replace(/\s/g, "")}`,
        caseId: evidence.caseId,
        category: "Embedded Metadata",
        timestamp: parsed.timestamp,
        rawTimestamp: value,
        title: `PDF ${label.toLowerCase()}: ${safeDisplay(evidence.originalFileName, 100)}`,
        detail: "Document-information dictionary value; not a filesystem timestamp.",
        source: "PDF metadata inspector",
        sourceReference: evidence.analysis?.fileName || evidence.originalFileName,
        timezone: parsed.timezone,
        uncertainty: parsed.uncertainty,
        origin: "embedded",
        simulated: evidence.simulated,
      }));
    }
  }

  for (const entry of state.custody) {
    events.push(event({
      id: `custody-${entry.id}`,
      caseId: entry.caseId,
      category: "Custody",
      timestamp: entry.occurredAt,
      rawTimestamp: entry.occurredAt,
      title: `Custody ${entry.action}: ${entry.newCustodian || "custodian not recorded"}`,
      detail: `Previous: ${entry.previousCustodian || "—"} · ${entry.notes || "No notes"}`,
      source: "Chain of custody",
      sourceReference: `${entry.evidenceId} #${entry.sequence}`,
      timezone: "UTC (recorded value)",
      uncertainty: "Entered locally; the hash chain does not independently verify identity or time.",
      origin: "custody",
      simulated: entry.simulated,
    }));
  }

  for (const observation of state.observations) {
    events.push(event({
      id: `obs-${observation.id}`,
      caseId: observation.caseId,
      category: "Analyst Observation",
      timestamp: observation.occurredAt,
      rawTimestamp: observation.occurredAt,
      title: `Observation by ${observation.author || "analyst"}`,
      detail: observation.note,
      source: "Investigation notes",
      sourceReference: observation.sourceReference || "Manual entry",
      timezone: "UTC (recorded value)",
      uncertainty: "Analyst observation; requires corroboration.",
      origin: "observation",
      simulated: observation.simulated,
    }));
  }

  for (const artifact of artifactEvents) {
    events.push(event({
      id: `parsed-${artifact.id}`,
      caseId: artifactCaseId,
      category: artifact.category,
      timestamp: artifact.timestamp,
      rawTimestamp: artifact.rawTimestamp,
      title: artifact.title,
      detail: artifact.detail,
      source: "Artifact parser",
      sourceReference: artifact.sourceReference,
      timezone: artifact.timezone,
      uncertainty: artifact.uncertainty,
      origin: "artifact",
      simulated: false,
    }));
  }

  return events.sort((a, b) => {
    const aTime = a.timestamp ? Date.parse(a.timestamp) : Number.POSITIVE_INFINITY;
    const bTime = b.timestamp ? Date.parse(b.timestamp) : Number.POSITIVE_INFINITY;
    if (aTime !== bTime) return aTime - bTime;
    return `${a.category}|${a.title}`.localeCompare(`${b.category}|${b.title}`);
  });
}

export function filterTimeline(events: TimelineEvent[], filters: TimelineFilters): TimelineEvent[] {
  const query = filters.query.trim().toLowerCase();
  const from = filters.from ? Date.parse(`${filters.from}T00:00:00Z`) : null;
  const to = filters.to ? Date.parse(`${filters.to}T23:59:59Z`) : null;
  return events.filter((item) => {
    if (filters.caseId && item.caseId && item.caseId !== filters.caseId) return false;
    if (filters.category !== "All" && item.category !== filters.category) return false;
    if (!item.timestamp) return !query;
    const time = Date.parse(item.timestamp);
    if (from !== null && Number.isFinite(from) && time < from) return false;
    if (to !== null && Number.isFinite(to) && time > to) return false;
    if (!query) return true;
    return [
      item.title, item.detail, item.source, item.sourceReference, item.rawTimestamp,
      item.category, item.timezone, item.uncertainty,
    ].join(" ").toLowerCase().includes(query);
  });
}

export function timelineCategoryCounts(events: TimelineEvent[]): Array<{ category: TimelineCategory; count: number }> {
  const counts = new Map<TimelineCategory, number>();
  for (const item of events) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
  return Array.from(counts, ([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}

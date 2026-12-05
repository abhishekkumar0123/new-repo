/**
 * Part 18 — bounded educational parsing of user-provided artifact exports.
 *
 * Only text/JSON/CSV/XML exports are parsed. SQLite databases, binary EVTX,
 * IndexedDB stores, encrypted cookie values, and Safari binary plists are not
 * supported and are reported as such.
 */

import { safeDisplay } from "./metadata";
import {
  MAX_ARTIFACT_RECORDS,
  type ArtifactEvent,
  type ArtifactKind,
  type ArtifactParseResult,
  type TimelineCategory,
} from "./types";

type ResolvedKind = Exclude<ArtifactKind, "auto">;

interface TimeResult {
  timestamp: string | null;
  raw: string;
  uncertainty: string;
  timezone: string;
}

interface ParseOptions {
  assumedYear?: number;
}

const UNSUPPORTED_BASE = [
  "SQLite browser databases (History.db, Cookies, places.sqlite) are not read; export to JSON/CSV first.",
  "Binary EVTX files, memory images, disk images, and encrypted or compressed artifacts are not parsed.",
  "Cookie/session values are intentionally never displayed; only structural metadata is examined.",
  "This tool never accesses a browser profile, another device, or network resources.",
];

const CHROME_EPOCH_OFFSET_MS = Date.UTC(1601, 0, 1);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, max = 240): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return safeDisplay(JSON.stringify(value).slice(0, max), max);
  return safeDisplay(value, max);
}

function getField(record: Record<string, unknown>, keys: string[]): unknown {
  const normalized = new Map<string, unknown>();
  for (const [key, value] of Object.entries(record)) {
    normalized.set(key.toLowerCase().replace(/[^a-z0-9]/g, ""), value);
  }
  for (const key of keys) {
    const found = normalized.get(key.toLowerCase().replace(/[^a-z0-9]/g, ""));
    if (found !== undefined && found !== null && found !== "") return found;
  }
  return undefined;
}

function numeric(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value.trim())) return Number(value);
  return null;
}

/** Converts common epoch and textual timestamp formats into an ISO string for sorting. */
export function normalizeTimestamp(value: unknown): TimeResult {
  const raw = text(value, 120);
  if (!raw) return { timestamp: null, raw: "", uncertainty: "No timestamp supplied.", timezone: "Unknown" };
  const numericValue = numeric(value);
  if (numericValue !== null) {
    let milliseconds: number;
    let note: string;
    if (numericValue > 1e19) {
      milliseconds = numericValue / 1e6;
      note = "Interpreted as Unix nanoseconds.";
    } else if (numericValue > 1e16) {
      milliseconds = numericValue / 1000 + CHROME_EPOCH_OFFSET_MS;
      note = "Interpreted as microseconds since the 1601 Chromium epoch.";
    } else if (numericValue > 1e14) {
      milliseconds = numericValue / 1000;
      note = "Interpreted as Unix microseconds.";
    } else if (numericValue > 1e11) {
      milliseconds = numericValue;
      note = "Interpreted as Unix milliseconds.";
    } else {
      milliseconds = numericValue * 1000;
      note = "Interpreted as Unix seconds.";
    }
    const date = new Date(milliseconds);
    return {
      timestamp: Number.isFinite(date.getTime()) ? date.toISOString() : null,
      raw,
      uncertainty: `${note} Epoch origin was inferred from magnitude, not declared by the export.`,
      timezone: "UTC (inferred epoch)",
    };
  }

  const hasOffset = /(?:z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const parsed = Date.parse(hasOffset ? raw : `${raw}Z`);
  if (Number.isFinite(parsed)) {
    return {
      timestamp: new Date(parsed).toISOString(),
      raw,
      uncertainty: hasOffset
        ? "Timezone offset taken from the source string."
        : "No timezone in source; interpreted as UTC for sorting only.",
      timezone: hasOffset ? "Offset from source" : "UTC (assumed)",
    };
  }
  return {
    timestamp: null,
    raw,
    uncertainty: "Timestamp format was not recognized; event retained without chronological placement.",
    timezone: "Unknown",
  };
}

const TIMESTAMP_KEYS = [
  "timestamp", "time", "datetime", "date", "@timestamp", "occurredat", "eventtime",
  "visit_time", "last_visit_time", "visitTime", "dateAdded", "dateadded",
  "creation_utc", "expires_utc", "start_time", "end_time", "time_usec",
  "system_time", "TimeCreated", "SystemTime", "DateTime", "created", "createdAt",
];

function timestampFromRecord(record: Record<string, unknown>): TimeResult {
  const value = getField(record, TIMESTAMP_KEYS);
  if (value === undefined) return normalizeTimestamp(undefined);
  return normalizeTimestamp(value);
}

function flattenRecord(value: unknown, prefix = "", depth = 0, output: Array<[string, unknown]> = []): Array<[string, unknown]> {
  if (depth > 5 || output.length >= 20 || !isRecord(value)) return output;
  for (const [key, item] of Object.entries(value)) {
    const label = prefix ? `${prefix}.${key}` : key;
    if (isRecord(item)) {
      flattenRecord(item, label, depth + 1, output);
    } else if (Array.isArray(item)) {
      output.push([label, item.slice(0, 8).map((entry) => text(entry, 80)).join("; ")]);
    } else {
      output.push([label, item]);
    }
    if (output.length >= 20) break;
  }
  return output;
}

function fieldsFromRecord(record: Record<string, unknown>, omit: string[] = [], limit = 10) {
  const blocked = new Set(omit.map((key) => key.toLowerCase().replace(/[^a-z0-9]/g, "")));
  return flattenRecord(record)
    .filter(([key]) => !blocked.has(key.toLowerCase().replace(/[^a-z0-9]/g, "")))
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .slice(0, limit)
    .map(([label, value]) => ({ label, value: text(value, 220) }));
}

function makeEvent(
  index: number,
  sourceName: string,
  category: TimelineCategory,
  title: string,
  detail: string,
  time: TimeResult,
  sourceReference: string,
  fields: Array<{ label: string; value: string }>,
): ArtifactEvent {
  return {
    id: `artifact-${index}-${sourceReference.replace(/[^a-zA-Z0-9]/g, "").slice(-24)}`,
    category,
    timestamp: time.timestamp,
    rawTimestamp: time.raw,
    title: safeDisplay(title, 240) || `Record ${index + 1}`,
    detail: safeDisplay(detail, 1200),
    sourceReference: safeDisplay(sourceReference, 240),
    timezone: time.timezone,
    uncertainty: time.uncertainty,
    fields,
  };
}

function recordsFromJson(textInput: string): unknown[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(textInput);
  } catch {
    return [];
  }
  if (Array.isArray(parsed)) return parsed.slice(0, MAX_ARTIFACT_RECORDS);
  if (isRecord(parsed)) {
    for (const key of ["records", "events", "items", "history", "downloads", "cookies", "visits", "log", "Rows", "data"]) {
      const nested = parsed[key];
      if (Array.isArray(nested)) return nested.slice(0, MAX_ARTIFACT_RECORDS);
    }
    return [parsed];
  }
  return [];
}

function recordsFromJsonLines(textInput: string): unknown[] {
  const records: unknown[] = [];
  for (const line of textInput.split(/\r?\n/)) {
    if (records.length >= MAX_ARTIFACT_RECORDS) break;
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (isRecord(parsed)) records.push(parsed);
    } catch {
      // Non-JSON lines are handled by the line-based parsers.
    }
  }
  return records;
}

function parseCsv(textInput: string): Array<Record<string, unknown>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < textInput.length; index += 1) {
    const char = textInput[index];
    if (quoted) {
      if (char === '"' && textInput[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      if (rows.length >= MAX_ARTIFACT_RECORDS + 1) break;
    } else if (char !== "\r") {
      cell += char;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  if (rows.length < 2) return [];
  const headers = rows[0].map((header, index) => safeDisplay(header, 80) || `column_${index + 1}`);
  return rows.slice(1, MAX_ARTIFACT_RECORDS + 1).map((values) => {
    const record: Record<string, unknown> = {};
    headers.forEach((header, index) => {
      record[header] = values[index] ?? "";
    });
    return record;
  });
}

function categoryForLogLine(line: string): TimelineCategory {
  if (/failed password|invalid user|authentication failure|accepted password|session (?:opened|closed)|sudo|\bsu\b/i.test(line)) {
    return "Authentication";
  }
  if (/chromium|chrome|firefox|safari|browser/i.test(line)) return "Browser History";
  return "System Event";
}

function parseAuthLog(textInput: string, sourceName: string, options: ParseOptions): ArtifactEvent[] {
  const year = options.assumedYear ?? new Date().getUTCFullYear();
  const monthMap: Record<string, string> = {
    Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
    Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
  };
  const events: ArtifactEvent[] = [];
  const lines = textInput.split(/\r?\n/);
  for (let index = 0; index < lines.length && events.length < MAX_ARTIFACT_RECORDS; index += 1) {
    const line = lines[index];
    const match = /^([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{2}:\d{2}:\d{2})\s+(\S+)\s+([\w.-]+)(?:\[(\d+)\])?:\s+(.*)$/.exec(line);
    if (!match) continue;
    const [, monthName, day, clock, host, process, pid, message] = match;
    const month = monthMap[monthName];
    if (!month) continue;
    const iso = `${year}-${month}-${day.padStart(2, "0")}T${clock}`;
    const time = normalizeTimestamp(iso);
    // The process name is part of the log line and is needed to classify sudo/su records.
    const classifiedText = `${process} ${message}`;
    const category = categoryForLogLine(classifiedText);
    const title = /failed password|invalid user|authentication failure/i.test(classifiedText)
      ? "Failed authentication"
      : /accepted password/i.test(classifiedText)
        ? "Successful authentication"
        : /session opened|session closed/i.test(classifiedText)
          ? "Session state change"
          : /sudo|\bsu\b/i.test(classifiedText)
            ? "Privilege escalation command"
            : "System log event";
    events.push(makeEvent(
      events.length,
      sourceName,
      category,
      title,
      message,
      { ...time, timezone: "Syslog local time (timezone absent)", uncertainty: `Year ${year} assumed; source provides no year or timezone.` },
      `${sourceName}:${index + 1}`,
      [
        { label: "host", value: text(host, 120) },
        { label: "process", value: text(process, 120) },
        { label: "pid", value: text(pid, 40) },
        { label: "message", value: text(message, 400) },
      ],
    ));
  }
  return events;
}

function parseWindowsXml(textInput: string, sourceName: string): ArtifactEvent[] {
  if (typeof DOMParser === "undefined") return [];
  const document = new DOMParser().parseFromString(textInput, "application/xml");
  if (document.querySelector("parsererror")) return [];
  const nodes = Array.from(document.getElementsByTagName("Event")).slice(0, MAX_ARTIFACT_RECORDS);
  const childText = (parent: Element | null, tag: string): string => {
    const node = parent?.getElementsByTagName(tag)[0];
    return node?.textContent?.trim() ?? "";
  };
  return nodes.map((node, index) => {
    const system = node.getElementsByTagName("System")[0] ?? null;
    const eventId = childText(system, "EventID") || "unknown";
    const provider = system?.getElementsByTagName("Provider")[0]?.getAttribute("Name") ?? "";
    const timeCreated = system?.getElementsByTagName("TimeCreated")[0]?.getAttribute("SystemTime") ?? "";
    const time = normalizeTimestamp(timeCreated);
    const dataNodes = Array.from(node.getElementsByTagName("Data"));
    const fields = dataNodes.slice(0, 10).map((data) => ({
      label: data.getAttribute("Name") || `data_${dataNodes.indexOf(data) + 1}`,
      value: text(data.textContent, 300),
    }));
    return makeEvent(
      index,
      sourceName,
      "System Event",
      `Windows event ${eventId}`,
      [provider, childText(system, "Computer"), childText(system, "Channel")].filter(Boolean).join(" · "),
      time,
      `${sourceName}:event:${index + 1}`,
      [
        { label: "provider", value: text(provider, 160) },
        { label: "computer", value: text(childText(system, "Computer"), 160) },
        { label: "channel", value: text(childText(system, "Channel"), 160) },
        { label: "level", value: text(childText(system, "Level"), 80) },
        ...fields,
      ],
    );
  });
}

function parseGenericLines(textInput: string, sourceName: string): ArtifactEvent[] {
  const events: ArtifactEvent[] = [];
  const lines = textInput.split(/\r?\n/);
  for (let index = 0; index < lines.length && events.length < MAX_ARTIFACT_RECORDS; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;
    const bracketed = /^\[([^\]]{4,80})\]\s*(.*)$/.exec(line);
    const timestampText = bracketed?.[1] ?? line.match(/^(\d{4}-\d{2}-\d{2}[T ][^\s]+)/)?.[1] ?? "";
    const time = normalizeTimestamp(timestampText);
    const remainder = bracketed?.[2] ?? (timestampText ? line.slice(timestampText.length).trim() : line);
    const severity = /\b(TRACE|DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL|CRITICAL)\b/i.exec(remainder)?.[1] ?? "";
    const title = severity ? `${severity.toUpperCase()} log event` : "Application log event";
    events.push(makeEvent(
      events.length,
      sourceName,
      "Application Log",
      title,
      remainder,
      time,
      `${sourceName}:${index + 1}`,
      [{ label: "raw", value: text(line, 500) }],
    ));
  }
  return events;
}

function eventsFromRecords(records: unknown[], kind: ResolvedKind, sourceName: string): ArtifactEvent[] {
  const events: ArtifactEvent[] = [];
  for (let index = 0; index < records.length && events.length < MAX_ARTIFACT_RECORDS; index += 1) {
    const record = records[index];
    if (!isRecord(record)) continue;
    const time = timestampFromRecord(record);
    let category: TimelineCategory = "Application Log";
    let title = "";
    let detail = "";
    let omit: string[] = [];

    if (kind === "browser-history") {
      category = "Browser History";
      const nestedUrl = getField(record, ["urlurl"]);
      const urlValue = nestedUrl ?? getField(record, ["url", "tab_url"]) ?? "";
      title = text(getField(record, ["title", "name"]) || urlValue, 240);
      detail = text(urlValue, 500);
      omit = ["title", "url", "taburl", "urlurl"];
    } else if (kind === "browser-downloads") {
      category = "Download History";
      const target = getField(record, ["target_path", "targetPath", "path", "filename", "tab_url", "url"]);
      title = text(getField(record, ["name", "title", "filename"]) || target, 240);
      detail = text(target, 500);
      omit = ["name", "title", "targetpath", "filename", "taburl", "url"];
    } else if (kind === "cookie-metadata") {
      category = "Cookie Metadata";
      const host = getField(record, ["host_key", "domain", "host"]);
      const name = getField(record, ["name"]);
      title = text(name ? `${host} · ${name}` : host || "Cookie record", 240);
      detail = "Cookie value withheld. Only structural metadata was inspected.";
      omit = ["value", "encrypted_value", "encryptedvalue"];
    } else if (kind === "windows-eventlog") {
      category = "System Event";
      const eventId = getField(record, ["EventID", "eventId", "id", "event_id"]);
      const provider = getField(record, ["Provider", "provider", "Source", "source"]);
      title = `Windows event ${text(eventId, 40) || "unknown"}`;
      detail = [text(provider, 120), text(getField(record, ["Message", "message", "description"]), 400)].filter(Boolean).join(" · ");
      omit = ["EventID", "eventid", "id", "event_id", "Provider", "provider", "Message", "message", "description"];
    } else if (kind === "generic-csv") {
      detail = text(getField(record, ["message", "description", "detail", "raw"]), 500);
      title = text(getField(record, ["title", "name", "event", "action", "message", "description"]) || `CSV record ${index + 1}`, 240);
    } else {
      detail = text(getField(record, ["message", "description", "detail", "raw"]), 500);
      title = text(getField(record, ["title", "name", "event", "message", "description"]) || `Event record ${index + 1}`, 240);
    }

    events.push(makeEvent(
      events.length,
      sourceName,
      category,
      title,
      detail,
      time,
      `${sourceName}:record:${index + 1}`,
      fieldsFromRecord(record, omit),
    ));
  }
  return events;
}

export function detectArtifactKind(fileName: string, content: string): ResolvedKind {
  const name = fileName.toLowerCase();
  const sample = content.slice(0, 20000);
  if (/<\s*Event[\s>]/i.test(sample) || name.endsWith(".evtx.txt") || name.endsWith(".evtx.xml")) return "windows-eventlog";
  if (/(accepted password|failed password|authentication failure|session opened for user)/i.test(sample) && /\b(sshd|sudo|cron|systemd)\b/i.test(sample)) return "linux-auth";
  if (/auth\.log|secure\.log|messages$/.test(name)) return "linux-auth";
  if (/"?(visit_time|last_visit_time|date_added|dateAdded|target_path)"?\s*:/i.test(sample)) return "browser-history";
  if (/"?(host_key|encrypted_value|is_httponly|expires_utc)"?\s*:/i.test(sample)) return "cookie-metadata";
  if (name.endsWith(".csv")) return "generic-csv";
  if (name.endsWith(".json") || name.endsWith(".jsonl") || name.endsWith(".ndjson")) return "generic-json";
  return "application-log";
}

export function parseArtifactText(
  content: string,
  sourceName: string,
  requested: ArtifactKind,
  options: ParseOptions = {},
): ArtifactParseResult {
  const kind = requested === "auto" ? detectArtifactKind(sourceName, content) : requested;
  const warnings: string[] = [];
  const unsupportedNotes = [...UNSUPPORTED_BASE];
  let events: ArtifactEvent[] = [];

  if (kind === "windows-eventlog" && content.includes("<")) {
    events = parseWindowsXml(content, sourceName);
    if (!events.length) {
      const records = [...recordsFromJson(content), ...recordsFromJsonLines(content)];
      events = eventsFromRecords(records, kind, sourceName);
    }
    if (!events.length) warnings.push("No XML <Event> elements or JSON event records were recognized.");
    unsupportedNotes.push("Binary EVTX input must be exported to XML or JSON first; raw EVTX bytes are not decoded.");
  } else if (kind === "linux-auth") {
    events = parseAuthLog(content, sourceName, options);
    if (!events.length) {
      const records = recordsFromJsonLines(content);
      events = eventsFromRecords(records, kind, sourceName);
    }
    if (!events.length) warnings.push("No syslog-prefixed lines matched; check that this is a text auth.log export.");
  } else if (kind === "generic-csv") {
    const records = parseCsv(content);
    events = eventsFromRecords(records, kind, sourceName);
    if (!events.length) warnings.push("CSV parsing produced no data rows with a header row.");
  } else {
    const records = [...recordsFromJson(content), ...recordsFromJsonLines(content)];
    events = eventsFromRecords(records, kind, sourceName);
    if (!events.length) {
      events = parseGenericLines(content, sourceName);
      if (kind !== "application-log") {
        warnings.push("Structured export parsing produced no records; line-based fallback was used.");
      }
    }
    if (!events.length) warnings.push("No recognizable records were parsed from this export.");
  }

  if (kind === "browser-history") {
    unsupportedNotes.push("Browser History SQLite databases are unsupported; use a JSON/CSV export owned by the reviewer.");
  }
  if (kind === "browser-downloads") {
    unsupportedNotes.push("Download history schemas vary by browser; unmapped fields appear as generic metadata.");
  }
  if (kind === "cookie-metadata") {
    unsupportedNotes.push("Encrypted cookie values are deliberately not decrypted or displayed.");
    warnings.push("Cookie values are redacted in every parsed event.");
  }
  if (kind === "application-log" || kind === "generic-json") {
    unsupportedNotes.push("Unstructured or proprietary log formats may yield line summaries only.");
  }

  return { kind, sourceName, events, warnings, unsupportedNotes };
}

export const SAMPLE_ARTIFACTS: Array<{ label: string; name: string; kind: ResolvedKind; content: string }> = [
  {
    label: "Browser history JSON",
    name: "simulated-browser-history.json",
    kind: "browser-history",
    content: JSON.stringify([
      { title: "Intranet portal", url: "https://intranet.lab.example/", visit_time: 13404278400000000 },
      { title: "=1+1.suspicious.lab", url: "https://=1+1.suspicious.lab/login", visit_time: 13404282000000000 },
      { title: "Knowledge base", url: "https://kb.lab.example/article/42", visit_time: 13404285600000000 },
    ], null, 2),
  },
  {
    label: "Linux auth log",
    name: "simulated-auth.log",
    kind: "linux-auth",
    content: [
      "Nov 26 08:12:04 workstation sshd[3121]: Accepted password for analyst from 192.0.2.10 port 54321 ssh2",
      "Nov 26 08:14:19 workstation sshd[3180]: Failed password for invalid user admin from 192.0.2.77 port 55410 ssh2",
      "Nov 26 08:15:02 workstation sudo: analyst : TTY=pts/0 ; PWD=/home/analyst ; USER=root ; COMMAND=/usr/bin/less /var/log/auth.log",
    ].join("\n"),
  },
  {
    label: "Windows event XML",
    name: "simulated-events.xml",
    kind: "windows-eventlog",
    content: `<Events><Event><System><Provider Name="Microsoft-Windows-Security-Auditing"/><EventID>4624</EventID><TimeCreated SystemTime="2026-11-26T08:20:11.000Z"/><Computer>WKS-LAB-01</Computer><Channel>Security</Channel></System><EventData><Data Name="TargetUserName">analyst</Data><Data Name="IpAddress">192.0.2.10</Data></EventData></Event><Event><System><Provider Name="Microsoft-Windows-Security-Auditing"/><EventID>4625</EventID><TimeCreated SystemTime="2026-11-26T08:22:47.000Z"/><Computer>WKS-LAB-01</Computer><Channel>Security</Channel></System><EventData><Data Name="TargetUserName">admin</Data><Data Name="IpAddress">192.0.2.77</Data></EventData></Event></Events>`,
  },
  {
    label: "Cookie metadata JSON",
    name: "simulated-cookie-metadata.json",
    kind: "cookie-metadata",
    content: JSON.stringify([
      { host_key: ".lab.example", name: "session", path: "/", creation_utc: 13404278400000000, expires_utc: 13404350400000000, is_secure: true, is_httponly: true, value: "DO-NOT-DISPLAY" },
    ], null, 2),
  },
];

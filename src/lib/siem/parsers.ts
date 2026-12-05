import {
  MAX_EVENTS,
  MAX_FILE_BYTES,
  MAX_LINE_LENGTH,
  LOG_FORMATS,
  type FieldValue,
  type LogFormat,
  type NormalizedEvent,
  type ParseIssue,
  type ParseResult,
  type SiemSeverity,
} from "./types";

type JsonObject = Record<string, unknown>;

const IPV4_PATTERN = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;
const SYSLOG_PREFIX =
  /^(?:<(\d{1,3})>)?([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{2}:\d{2}:\d{2})\s+(\S+)\s+(.+)$/;
const WEB_ACCESS =
  /^(\S+)\s+(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+"([^"]*)"\s+(\d{3})\s+(\S+)(?:\s+"([^"]*)"\s+"([^"]*)")?/;
const EVENT_ID = /(?:event\s*_?id|eventid|eid)\s*[:=]?\s*(\d{3,6})/i;
const USER_FROM = /(?:invalid user|user|for)\s+([A-Za-z0-9._\\@-]+)\s+from\s+/i;
const USER_EQUALS = /\b(?:user|username|account|subjectusername|targetusername)\s*[:=]\s*([A-Za-z0-9._\\@-]+)/i;

const FIELD_ALIASES: Record<string, string[]> = {
  timestamp: [
    "timestamp",
    "@timestamp",
    "time",
    "datetime",
    "date",
    "eventtime",
    "event_time",
    "systemtime",
    "system_time",
    "utctime",
    "utc_time",
  ],
  sourceip: [
    "sourceip",
    "source_ip",
    "srcip",
    "src_ip",
    "ipaddress",
    "ip_address",
    "clientip",
    "client_ip",
    "remoteaddress",
    "remote_ip",
    "sourceaddress",
    "c_ip",
  ],
  destinationip: [
    "destinationip",
    "destination_ip",
    "dstip",
    "dst_ip",
    "dest_ip",
    "destinationaddress",
    "targetip",
    "serverip",
    "d_ip",
  ],
  username: [
    "username",
    "user",
    "user_name",
    "targetusername",
    "subjectusername",
    "accountname",
    "logname",
    "upn",
  ],
  hostname: [
    "hostname",
    "host",
    "computer",
    "computername",
    "workstationname",
    "systemname",
    "device_name",
  ],
  process: [
    "process",
    "processname",
    "process_name",
    "application",
    "appname",
    "program",
    "executable",
    "image",
    "commandline",
    "command_line",
    "logger",
  ],
  eventid: ["eventid", "event_id", "eventid_value", "eid"],
  severity: ["severity", "level", "priority", "loglevel", "log_level", "verdict"],
  eventtype: ["eventtype", "event_type", "type", "action", "category", "operation"],
  message: ["message", "msg", "description", "details", "text", "raw", "reason"],
};

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, maxLength = MAX_LINE_LENGTH): string {
  if (value === null || value === undefined) return "";
  const text = String(value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

function scalar(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return cleanText(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return cleanText(JSON.stringify(value));
}

function flatten(
  value: unknown,
  prefix = "",
  out: Record<string, string> = {},
  depth = 0,
): Record<string, string> {
  if (depth > 8) return out;
  if (Array.isArray(value)) {
    const values = value.map((item) => scalar(item)).filter(Boolean);
    if (values.length) out[prefix.toLowerCase()] = values.join(", ");
    return out;
  }
  if (!isObject(value)) {
    if (prefix) out[prefix.toLowerCase()] = scalar(value);
    return out;
  }
  for (const [key, item] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isObject(item) || Array.isArray(item)) {
      flatten(item, path, out, depth + 1);
    } else {
      out[path.toLowerCase()] = scalar(item);
    }
    // Also expose leaf names for Sigma rules that omit the dotted parent path.
    const leaf = key.toLowerCase();
    if (!isObject(item) && !Array.isArray(item) && out[leaf] === undefined) {
      out[leaf] = scalar(item);
    }
  }
  return out;
}

function hashText(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function firstIp(text: string): string {
  const match = text.match(IPV4_PATTERN);
  return match?.[0] ?? "";
}

function parseTimestamp(raw: string): string {
  const value = cleanText(raw, 200);
  if (!value || /^-+$/.test(value)) return "";
  const direct = Date.parse(value);
  if (Number.isFinite(direct)) return new Date(direct).toISOString();

  const syslog = value.match(/^([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{2}:\d{2}:\d{2})$/);
  if (syslog) {
    const [, month, day, time] = syslog;
    const year = new Date().getUTCFullYear();
    const parsed = Date.parse(`${month} ${day}, ${year} ${time} GMT`);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }

  const apache = value.match(/^(\d{1,2})\/([A-Z][a-z]{2})\/(\d{4}):(\d{2}:\d{2}:\d{2})\s+([+-]\d{4})$/);
  if (apache) {
    const [, day, month, year, time, offset] = apache;
    const parsed = Date.parse(`${month} ${day}, ${year} ${time} GMT${offset.slice(0, 3)}:${offset.slice(3)}`);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }

  if (/^\d{10,13}$/.test(value)) {
    const numeric = Number(value);
    const millis = value.length === 10 ? numeric * 1000 : numeric;
    if (Number.isFinite(millis)) return new Date(millis).toISOString();
  }
  return "";
}

function normalizeSeverity(value: unknown, raw = ""): SiemSeverity {
  const text = cleanText(value, 80).toLowerCase();
  if (/(critical|emergency|emerg|fatal|panic)/.test(text)) return "Critical";
  if (/(^|\W)(alert|error|err|high|severe)(\W|$)/.test(text)) return "High";
  if (/(warning|warn|medium|moderate|notice)/.test(text)) return "Medium";
  if (/(info|informational|debug|trace|low)/.test(text)) return "Low";
  const lower = raw.toLowerCase();
  if (/(denied|refused|failed password|authentication failure|unauthorized|blocked)/.test(lower)) return "Medium";
  if (/(cleared|tamper|privilege escalation|encodedcommand|malware|exploit)/.test(lower)) return "High";
  return "Low";
}

function getByAliases(fields: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    const value = fields[alias.toLowerCase()];
    if (value && value !== "-") return value;
  }
  return "";
}

function classifyEvent(message: string, raw: string, status = ""): string {
  const text = `${message} ${raw}`.toLowerCase();
  if (/failed password|authentication failure|failed login|failed logon|invalid user|status=401|401 unauthorized/.test(text)) return "failed_login";
  if (/accepted password|successful login|session opened|logon success/.test(text)) return "successful_login";
  if (/sudo|runas|privilege escalation|elevated|added .*(admin|root)|member added|assigned special privileges/.test(text)) return "privilege_escalation";
  if (/powershell|encodedcommand|-enc\b|bypass/.test(text)) return "script_execution";
  if (/log cleared|event log was cleared|auditd stopp|syslog.*stopp|delet.*log|tamper/.test(text)) return "log_clearing";
  if (/outbound|connection established|firewall allow|egress/.test(text)) return "network_connection";
  if (/\.\.\/|%2e%2e|union select|<script|etc\/passwd|wp-login|xmlrpc|or 1=1/.test(text)) return "web_attack";
  if (status === "401" || status === "403") return "failed_login";
  if (/web|http|get |post |put |delete /.test(text)) return "web_request";
  if (/kernel|cron|systemd|sshd|service|auditd/.test(text)) return "system_event";
  return "other";
}

interface CanonicalValues {
  timestamp: string;
  rawTimestamp: string;
  sourceIp: string;
  destinationIp: string;
  username: string;
  eventType: string;
  hostname: string;
  process: string;
  eventId: string;
  severity: SiemSeverity;
  message: string;
}

function canonicalFromFields(
  fields: Record<string, string>,
  raw: string,
  format: LogFormat,
  explicit?: Partial<CanonicalValues>,
): CanonicalValues {
  const rawTimestamp = explicit?.rawTimestamp || getByAliases(fields, FIELD_ALIASES.timestamp);
  const message = explicit?.message || getByAliases(fields, FIELD_ALIASES.message) || raw;
  const severityValue = getByAliases(fields, FIELD_ALIASES.severity);
  const status = fields.status || fields.http_status || "";
  const eventType =
    explicit?.eventType ||
    getByAliases(fields, FIELD_ALIASES.eventtype) ||
    classifyEvent(message, raw, status);
  const sourceIp = explicit?.sourceIp || getByAliases(fields, FIELD_ALIASES.sourceip) || "";
  const destinationIp = explicit?.destinationIp || getByAliases(fields, FIELD_ALIASES.destinationip) || "";
  const username = explicit?.username || getByAliases(fields, FIELD_ALIASES.username) || "";
  const hostname = explicit?.hostname || getByAliases(fields, FIELD_ALIASES.hostname) || "";
  const process = explicit?.process || getByAliases(fields, FIELD_ALIASES.process) || "";
  const eventId = explicit?.eventId || getByAliases(fields, FIELD_ALIASES.eventid) || "";

  const derivedSeverity = severityValue
    ? normalizeSeverity(severityValue, raw)
    : normalizeSeverity("", raw);
  void status;
  void format;

  return {
    timestamp: parseTimestamp(rawTimestamp),
    rawTimestamp,
    sourceIp,
    destinationIp,
    username,
    eventType,
    hostname,
    process,
    eventId,
    severity: derivedSeverity,
    message,
  };
}

function makeEvent(
  lineNumber: number,
  format: LogFormat,
  raw: string,
  canonical: CanonicalValues,
  fields: Record<string, string>,
  warnings: string[],
): NormalizedEvent {
  const finalFields: Record<string, string> = {
    ...fields,
    timestamp: canonical.timestamp,
    raw_timestamp: canonical.rawTimestamp,
    source_ip: canonical.sourceIp,
    destination_ip: canonical.destinationIp,
    username: canonical.username,
    user: canonical.username,
    event_type: canonical.eventType,
    hostname: canonical.hostname,
    host: canonical.hostname,
    process: canonical.process,
    process_name: canonical.process,
    eventid: canonical.eventId,
    event_id: canonical.eventId,
    severity: canonical.severity.toLowerCase(),
    severity_label: canonical.severity,
    message: canonical.message,
    format,
  };
  return {
    id: `e${lineNumber}-${hashText(raw)}`,
    lineNumber,
    format,
    timestamp: canonical.timestamp,
    rawTimestamp: canonical.rawTimestamp,
    sourceIp: canonical.sourceIp,
    destinationIp: canonical.destinationIp,
    username: canonical.username,
    eventType: canonical.eventType,
    hostname: canonical.hostname,
    process: canonical.process,
    eventId: canonical.eventId,
    severity: canonical.severity,
    raw,
    fields: finalFields,
    parseWarnings: warnings,
  };
}

function normalizeObject(
  value: unknown,
  lineNumber: number,
  format: LogFormat,
  raw?: string,
): NormalizedEvent {
  const fields = flatten(value);
  const rawText = cleanText(raw || JSON.stringify(value));
  const canonical = canonicalFromFields(fields, rawText, format);
  return makeEvent(lineNumber, format, rawText, canonical, fields, []);
}

function parseCsvRows(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < content.length; i += 1) {
    const char = content[i];
    if (char === '"') {
      if (inQuotes && content[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      row.push(cell.trim());
      cell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && content[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((candidate) => candidate.some((item) => item.length > 0));
}

function parseWebLine(line: string, lineNumber: number): NormalizedEvent | null {
  const match = line.match(WEB_ACCESS);
  if (!match) return null;
  const [, client, , remoteUser, date, request, status, bytes, referer, agent] = match;
  const [method = "", path = ""] = request.split(/\s+/);
  const fields = flatten({
    client_ip: client,
    remote_user: remoteUser !== "-" ? remoteUser : "",
    timestamp: date,
    request,
    method,
    uri: path,
    status,
    bytes,
    referer: referer || "",
    user_agent: agent || "",
    message: request,
  });
  const canonical = canonicalFromFields(fields, line, "web", {
    rawTimestamp: date,
    sourceIp: client,
    username: remoteUser !== "-" ? remoteUser : "",
    process: "http_access",
    eventType: status === "401" || status === "403" ? "failed_login" : "web_request",
    message: `${method} ${path} ${status}`,
  });
  return makeEvent(lineNumber, "web", line, canonical, fields, []);
}

function parseSyslogLine(
  line: string,
  lineNumber: number,
  format: LogFormat,
): NormalizedEvent {
  const match = line.match(SYSLOG_PREFIX);
  if (!match) {
    const fields = flatten({ message: line });
    const canonical = canonicalFromFields(fields, line, format);
    return makeEvent(lineNumber, format, line, canonical, fields, [
      "Line did not match a known structured format; stored as raw text.",
    ]);
  }
  const [, priority, month, day, time, hostname, remainder] = match;
  const procMatch = remainder.match(/^([\w.\-/]+)(?:\[(\d+)\])?:\s*(.*)$/);
  const process = procMatch?.[1] || "system";
  const pid = procMatch?.[2] || "";
  const message = procMatch?.[3] || remainder;
  const userMatch = message.match(USER_FROM) || message.match(USER_EQUALS);
  const fields = flatten({
    priority: priority || "",
    timestamp: `${month} ${day} ${time}`,
    hostname,
    process,
    pid,
    message,
    user: userMatch?.[1] || "",
    source_ip: firstIp(message),
  });
  const eventIdMatch = message.match(EVENT_ID);
  const canonical = canonicalFromFields(fields, line, format, {
    rawTimestamp: `${month} ${day} ${time}`,
    hostname,
    process,
    username: userMatch?.[1] || "",
    sourceIp: firstIp(message),
    eventId: eventIdMatch?.[1] || "",
    message,
  });
  return makeEvent(lineNumber, format, line, canonical, fields, []);
}

function parseWindowsTextLine(line: string, lineNumber: number): NormalizedEvent {
  const fields = flatten({ message: line });
  const eventIdMatch = line.match(EVENT_ID);
  const userMatch = line.match(USER_EQUALS) || line.match(USER_FROM);
  const hostMatch = line.match(/(?:computer|host(?:name)?)\s*[:=]\s*([\w.-]+)/i);
  const canonical = canonicalFromFields(fields, line, "windows", {
    eventId: eventIdMatch?.[1] || "",
    username: userMatch?.[1] || "",
    hostname: hostMatch?.[1] || "",
    sourceIp: firstIp(line),
    message: line,
  });
  return makeEvent(lineNumber, "windows", line, canonical, fields, []);
}

export function detectFormat(content: string, filename = ""): LogFormat {
  const head = content.trim().slice(0, 8000);
  const extension = filename.toLowerCase().split(".").pop() || "";
  if (!head) return (extension as LogFormat) || "text";

  if (head.startsWith("[") || head.startsWith("{")) {
    if (/^\{/.test(head) && head.split(/\r?\n/).filter((line) => line.trim()).every((line) => {
      try {
        return isObject(JSON.parse(line));
      } catch {
        return false;
      }
    })) {
      return "jsonl";
    }
    return "json";
  }
  if (extension === "jsonl" || extension === "ndjson") return "jsonl";
  if (extension === "json") return "json";
  if (extension === "csv") return "csv";

  const lines = head.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length > 1 && lines[0].includes(",") && lines[1].includes(",")) {
    return "csv";
  }
  if (WEB_ACCESS.test(head.split(/\r?\n/)[0] || "")) return "web";
  if (/event\s*_?id\s*[:=]\s*\d{3,6}/i.test(head) || /provider(?:name)?\s*[:=]/i.test(head)) return "windows";
  if (/sshd\[|auth(?:entication)? failure|failed password|accepted password|sudo\s*:/i.test(head)) return "auth";
  if (/systemd|kernel:|cron\[|auditd|journal/i.test(head)) return "linux";
  if (SYSLOG_PREFIX.test(head.split(/\r?\n/)[0] || "")) return "syslog";
  return "text";
}

export function parseLogs(content: string, formatHint?: LogFormat, filename = ""): ParseResult {
  const issues: ParseIssue[] = [];
  const truncatedContent = content.length > MAX_FILE_BYTES;
  const safeContent = truncatedContent ? content.slice(0, MAX_FILE_BYTES) : content;
  const detectedFormat = formatHint && LOG_FORMATS.includes(formatHint) ? formatHint : detectFormat(safeContent, filename);
  const events: NormalizedEvent[] = [];
  let skipped = 0;
  let truncated = truncatedContent;
  let lineCounter = 0;

  const push = (event: NormalizedEvent): boolean => {
    if (events.length >= MAX_EVENTS) {
      truncated = true;
      return false;
    }
    events.push(event);
    return true;
  };

  const lines = safeContent.split(/\r?\n/);

  if (detectedFormat === "json") {
    const trimmed = safeContent.trim();
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!isObject(item)) {
            skipped += 1;
            continue;
          }
          if (!push(normalizeObject(item, lines.indexOf(JSON.stringify(item)) + 1 || 1, "json"))) break;
        }
      } else if (isObject(parsed)) {
        if (Array.isArray(parsed.Records) || Array.isArray(parsed.events) || Array.isArray(parsed.logs)) {
          const nested = (parsed.Records || parsed.events || parsed.logs) as unknown[];
          nested.forEach((item, index) => {
            if (isObject(item)) push(normalizeObject(item, index + 1, "json"));
            else skipped += 1;
          });
        } else {
          push(normalizeObject(parsed, 1, "json"));
        }
      } else {
        issues.push({ line: 1, message: "JSON root must be an object or array of objects." });
        skipped += 1;
      }
    } catch (error) {
      issues.push({ line: 1, message: `Invalid JSON: ${error instanceof Error ? error.message : "unknown error"}` });
      skipped += 1;
    }
  } else if (detectedFormat === "jsonl") {
    lines.forEach((line, index) => {
      if (!line.trim()) return;
      if (line.length > MAX_LINE_LENGTH) {
        issues.push({ line: index + 1, message: `Line exceeds ${MAX_LINE_LENGTH} characters and was skipped.` });
        skipped += 1;
        return;
      }
      try {
        const parsed: unknown = JSON.parse(line);
        if (!isObject(parsed)) {
          issues.push({ line: index + 1, message: "JSONL line is not an object." });
          skipped += 1;
          return;
        }
        push(normalizeObject(parsed, index + 1, "jsonl", line));
      } catch (error) {
        issues.push({
          line: index + 1,
          message: `Invalid JSONL: ${error instanceof Error ? error.message : "parse error"}`,
        });
        skipped += 1;
      }
    });
  } else if (detectedFormat === "csv") {
    const rows = parseCsvRows(safeContent);
    if (rows.length === 0) {
      issues.push({ line: 1, message: "CSV contains no rows." });
    } else {
      const header = rows[0].map((cell) => cell.trim().toLowerCase().replace(/^\ufeff/, ""));
      if (!header.some((cell) => /time|event|user|ip|message|severity|host/.test(cell))) {
        issues.push({ line: 1, message: "CSV header does not contain recognizable log fields; values were kept as generic columns." });
      }
      rows.slice(1).forEach((row, index) => {
        const lineNumber = index + 2;
        if (row.join("").length > MAX_LINE_LENGTH) {
          issues.push({ line: lineNumber, message: "CSV row exceeds safe length and was skipped." });
          skipped += 1;
          return;
        }
        const record: JsonObject = {};
        header.forEach((key, column) => {
          if (!key) return;
          record[key] = row[column] ?? "";
        });
        record.raw = row.join(",");
        push(makeEvent(lineNumber, "csv", cleanText(record.raw), canonicalFromFields(flatten(record), cleanText(record.raw), "csv"), flatten(record), []));
      });
    }
  } else {
    lines.forEach((line, index) => {
      if (!line.trim()) return;
      const lineNumber = index + 1;
      if (line.length > MAX_LINE_LENGTH) {
        issues.push({ line: lineNumber, message: `Line exceeds ${MAX_LINE_LENGTH} characters and was skipped.` });
        skipped += 1;
        return;
      }
      const webEvent = detectedFormat === "web" ? parseWebLine(line, lineNumber) : null;
      if (webEvent) {
        push(webEvent);
        return;
      }
      if (detectedFormat === "windows" && EVENT_ID.test(line)) {
        push(parseWindowsTextLine(line, lineNumber));
        return;
      }
      push(parseSyslogLine(line, lineNumber, detectedFormat));
    });
  }

  lineCounter = events.length;
  void lineCounter;
  return { events, issues, detectedFormat, skipped, truncated };
}

export function getField(event: NormalizedEvent, field: string): string {
  const key = field.toLowerCase();
  if (event.fields[key] !== undefined) return event.fields[key];
  const aliasKey = Object.keys(FIELD_ALIASES).find((canonical) =>
    FIELD_ALIASES[canonical].some((alias) => alias.toLowerCase() === key),
  );
  if (aliasKey) {
    for (const alias of FIELD_ALIASES[aliasKey]) {
      const value = event.fields[alias.toLowerCase()];
      if (value !== undefined) return value;
    }
    const canonicalValue = (event as unknown as Record<string, unknown>)[
      ({ sourceip: "sourceIp", destinationip: "destinationIp", username: "username", hostname: "hostname", process: "process", eventid: "eventId", timestamp: "timestamp", severity: "severity", eventtype: "eventType" } as Record<string, string>)[aliasKey]
    ];
    if (typeof canonicalValue === "string") return canonicalValue;
  }
  const leaf = key.split(".").pop() || key;
  return event.fields[leaf] ?? "";
}

export function lookupValue(value: FieldValue): string {
  return scalar(value);
}

import { getField } from "./parsers";
import type {
  DetectionFinding,
  DetectionMatch,
  NormalizedEvent,
  SiemSeverity,
} from "./types";

interface RuleDefinition {
  id: string;
  name: string;
  severity: SiemSeverity;
  why: string;
  investigation: string[];
  mitreIds: string[];
}

function hash(text: string): string {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(36);
}

function timeOf(event: NormalizedEvent): number {
  const parsed = Date.parse(event.timestamp);
  return Number.isFinite(parsed) ? parsed : event.lineNumber;
}

function snippet(text: string, length = 180): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length - 1)}…` : clean;
}

function fieldsFor(event: NormalizedEvent, names: string[]): string[] {
  return names.filter((name) => Boolean(getField(event, name)));
}

function valuesFor(event: NormalizedEvent, names: string[]): string[] {
  return names
    .map((name) => {
      const value = getField(event, name);
      return value ? `${name}=${snippet(value, 80)}` : "";
    })
    .filter(Boolean);
}

const DETAIL_FIELDS = [
  "timestamp",
  "source_ip",
  "destination_ip",
  "username",
  "hostname",
  "process",
  "event_id",
  "event_type",
  "status",
  "uri",
  "command_line",
  "message",
];

function buildFinding(
  rule: RuleDefinition,
  matches: DetectionMatch[],
  source: "built-in" | "sigma" = "built-in",
): DetectionFinding | null {
  const capped = matches.slice(0, 25);
  if (!capped.length) return null;
  const allIds = capped.flatMap((match) => match.eventIds);
  const allValues = capped.flatMap((match) => match.matchedValues);
  return {
    findingId: hash(`${rule.id}:${allIds.join(",")}:${allValues.join(",")}`),
    ruleId: rule.id,
    ruleName: rule.name,
    source,
    severity: rule.severity,
    triggeredAt:
      capped
        .flatMap((match) => match.matchedValues)
        .filter((value) => value.startsWith("timestamp="))
        .map((value) => value.slice("timestamp=".length))
        .sort()
        .at(-1) || ruleNameTime(capped),
    why: rule.why,
    investigation: rule.investigation,
    mitreIds: rule.mitreIds,
    matches: capped,
  };
}

/** Fallback used when parsed records have no timestamps; never invented clock data. */
function ruleNameTime(matches: DetectionMatch[]): string {
  return matches[0]?.matchedValues.find((value) => value.startsWith("timestamp="))?.slice(10) || "";
}

function grouped(
  events: NormalizedEvent[],
  keyOf: (event: NormalizedEvent) => string,
): Map<string, NormalizedEvent[]> {
  const map = new Map<string, NormalizedEvent[]>();
  for (const event of events) {
    const key = keyOf(event);
    if (!key) continue;
    const bucket = map.get(key) || [];
    bucket.push(event);
    map.set(key, bucket);
  }
  for (const bucket of map.values()) bucket.sort((a, b) => timeOf(a) - timeOf(b));
  return map;
}

function slidingWindow(
  events: NormalizedEvent[],
  windowMs: number,
  minimum: number,
): NormalizedEvent[] {
  let best: NormalizedEvent[] = [];
  for (let start = 0; start < events.length; start += 1) {
    const subset: NormalizedEvent[] = [];
    for (let index = start; index < events.length; index += 1) {
      if (timeOf(events[index]) - timeOf(events[start]) > windowMs) break;
      subset.push(events[index]);
    }
    if (subset.length >= minimum && subset.length > best.length) best = subset;
  }
  return best;
}

function isFailure(event: NormalizedEvent): boolean {
  return (
    event.eventType === "failed_login" ||
    /(failed password|authentication failure|failed login|invalid user|status=401|access denied)/i.test(
      getField(event, "message") || event.raw,
    )
  );
}

function isSuccess(event: NormalizedEvent): boolean {
  return (
    event.eventType === "successful_login" ||
    /(accepted password|successful login|logon success|session opened)/i.test(
      getField(event, "message") || event.raw,
    )
  );
}

function identityOf(event: NormalizedEvent): string {
  return event.username || event.sourceIp || event.hostname;
}

function short(values: string[]): string {
  return values.length ? values.slice(0, 4).join("; ") : "no additional fields";
}

const RULES: RuleDefinition[] = [
  {
    id: "SIEM-001",
    name: "Multiple failed login attempts",
    severity: "High",
    why: "Repeated authentication failures from the same identity within a short window can indicate password guessing or credential stuffing.",
    investigation: [
      "Confirm whether the account owner recognizes the source IP and host.",
      "Review surrounding events for subsequent successful authentication or privilege changes.",
      "Check for failures against other accounts from the same source within the dataset.",
      "Apply account lockout or rate limiting according to your organization's policy.",
    ],
    mitreIds: ["T1110.001", "T1110"],
  },
  {
    id: "SIEM-002",
    name: "Successful login after repeated failures",
    severity: "Critical",
    why: "A successful authentication shortly after repeated failures may mean an attacker eventually guessed a password.",
    investigation: [
      "Contact the account owner and verify the successful session.",
      "Inspect the session for privilege escalation, new processes, or outbound connections.",
      "Reset credentials and revoke active sessions if the activity is not explained.",
      "Preserve the full authentication sequence as evidence.",
    ],
    mitreIds: ["T1078", "T1110"],
  },
  {
    id: "SIEM-003",
    name: "Suspicious privilege escalation",
    severity: "High",
    why: "Privilege assignment, admin group changes, or elevation commands can indicate an account gaining higher access than expected.",
    investigation: [
      "Identify who initiated the elevation and whether a change ticket exists.",
      "Review the target account and group membership before and after the event.",
      "Look for follow-on administrative or script execution activity.",
      "Validate the event against your privileged access baseline.",
    ],
    mitreIds: ["T1098", "T1548"],
  },
  {
    id: "SIEM-004",
    name: "Unusual administrative activity",
    severity: "Medium",
    why: "Administrative action from a source or host observed only once in this dataset is worth reviewing against expected admin workflows.",
    investigation: [
      "Compare the source IP, host, and process against known administrative jump hosts.",
      "Confirm the action with the account owner or change management records.",
      "Check for concurrent sessions from unexpected locations.",
      "Escalate if the activity is unexplained or paired with other detections.",
    ],
    mitreIds: ["T1078"],
  },
  {
    id: "SIEM-005",
    name: "Suspicious PowerShell execution",
    severity: "High",
    why: "Encoded, bypassed, or download-cradled PowerShell commands are commonly used to execute code while avoiding simple inspection.",
    investigation: [
      "Decode captured command-line content offline in a controlled environment.",
      "Identify the parent process and the user account that launched it.",
      "Check for downloaded payloads, subsequent process creation, and network connections.",
      "Isolate the host if execution cannot be attributed to approved administration.",
    ],
    mitreIds: ["T1059.001"],
  },
  {
    id: "SIEM-006",
    name: "Possible brute-force behavior",
    severity: "Critical",
    why: "A single source attempting many usernames in a short period is consistent with password spraying or account discovery.",
    investigation: [
      "Enumerate all usernames targeted by the source and check for any successes.",
      "Block or rate-limit the source at the appropriate network boundary.",
      "Review whether the source is a legitimate vulnerability scanner or proxy.",
      "Check for shared accounts that were later used from the same source.",
    ],
    mitreIds: ["T1110.003", "T1110"],
  },
  {
    id: "SIEM-007",
    name: "Unusual outbound connection",
    severity: "Medium",
    why: "A destination observed only once among outbound records can represent a rare but legitimate service, so it requires correlation rather than automatic escalation.",
    investigation: [
      "Identify the destination owner, reputation, and expected business use.",
      "Determine which process initiated the connection and under which account.",
      "Look for data transfer volume or repeated connections outside the loaded window.",
      "Correlate with script execution or authentication detections before concluding.",
    ],
    mitreIds: ["T1071"],
  },
  {
    id: "SIEM-008",
    name: "Web application attack pattern",
    severity: "High",
    why: "Request paths or parameters containing traversal, injection, or known probe markers can indicate attempts to exploit a web application.",
    investigation: [
      "Check the HTTP status and response size to determine whether the attempt succeeded.",
      "Review the source IP for additional probes against other paths.",
      "Inspect application logs for errors or unexpected file access at the same time.",
      "Validate whether the endpoint or plugin is patched and correctly configured.",
    ],
    mitreIds: ["T1190"],
  },
  {
    id: "SIEM-009",
    name: "Potential log clearing or tampering",
    severity: "High",
    why: "Log clearance or logging service shutdown can be an attempt to hide other activity and weaken future investigations.",
    investigation: [
      "Determine who authorized the log service change or deletion.",
      "Compare logs from neighboring hosts and upstream collectors for gaps.",
      "Look for related administrative or script execution before the event.",
      "Restore centralized collection and preserve remaining evidence immediately.",
    ],
    mitreIds: ["T1562.002", "T1070"],
  },
  {
    id: "SIEM-010",
    name: "Suspicious authentication time",
    severity: "Medium",
    why: "Authentication between 00:00 and 05:59 UTC falls outside typical business hours for many environments and should be verified rather than treated as confirmed malicious.",
    investigation: [
      "Confirm whether the user works in another timezone or has an approved maintenance task.",
      "Review the source IP and device for consistency with the user's normal activity.",
      "Check for additional actions during the same off-hours session.",
      "Do not escalate solely on time-of-day without supporting evidence.",
    ],
    mitreIds: ["T1078"],
  },
];

function failureMatches(events: NormalizedEvent[]): DetectionMatch[] {
  const failures = events.filter(isFailure);
  const matches: DetectionMatch[] = [];
  for (const [key, bucket] of grouped(failures, (event) =>
    `${event.sourceIp || "no-ip"}|${identityOf(event) || "no-user"}|${event.hostname || "no-host"}`,
  )) {
    const window = slidingWindow(bucket, 10 * 60 * 1000, 5);
    if (!window.length) continue;
    const [ip, user, host] = key.split("|");
    matches.push({
      eventIds: window.map((event) => event.id),
      matchedFields: fieldsFor(window[0], ["timestamp", "source_ip", "username", "hostname", "event_type"]),
      matchedValues: [
        `source_ip=${ip}`,
        `username=${user}`,
        `hostname=${host}`,
        `count=${window.length} failures in a 10 minute window`,
      ],
      explanation: `${window.length} failed authentication events for ${user} from ${ip}${host !== "no-host" ? ` on ${host}` : ""} within 10 minutes.`,
    });
  }
  return matches;
}

function successAfterFailureMatches(events: NormalizedEvent[]): DetectionMatch[] {
  const matches: DetectionMatch[] = [];
  const buckets = grouped(events, (event) =>
    `${event.username || "no-user"}|${event.sourceIp || event.hostname || "no-source"}`,
  );
  for (const [, bucket] of buckets) {
    for (const success of bucket.filter(isSuccess)) {
      const prior = bucket.filter(
        (event) =>
          isFailure(event) &&
          timeOf(event) < timeOf(success) &&
          timeOf(success) - timeOf(event) <= 15 * 60 * 1000,
      );
      if (prior.length < 3) continue;
      matches.push({
        eventIds: [...prior.map((event) => event.id), success.id],
        matchedFields: fieldsFor(success, ["timestamp", "source_ip", "username", "hostname", "event_type"]),
        matchedValues: [
          ...valuesFor(success, ["timestamp", "source_ip", "username", "hostname"]),
          `preceding_failures=${prior.length} within 15 minutes`,
        ],
        explanation: `A successful login for ${success.username || "unknown user"} occurred after ${prior.length} failures from the same identity within 15 minutes.`,
      });
    }
  }
  return matches;
}

function privilegeMatches(events: NormalizedEvent[]): DetectionMatch[] {
  return events
    .filter(
      (event) =>
        event.eventType === "privilege_escalation" ||
        /(sudo|runas|added .*(admin|administrators|root)|assigned special privileges|privilege escalation|elevation)/i.test(
          getField(event, "message") || event.raw,
        ),
    )
    .map((event) => ({
      eventIds: [event.id],
      matchedFields: fieldsFor(event, DETAIL_FIELDS),
      matchedValues: valuesFor(event, DETAIL_FIELDS).slice(0, 8),
      explanation: `Privilege-related event: ${snippet(getField(event, "message") || event.raw)}`,
    }));
}

function adminMatches(events: NormalizedEvent[]): DetectionMatch[] {
  const isAdminEvent = (event: NormalizedEvent): boolean =>
    /(^|\W)(admin|administrator|root)(\W|$)/i.test(event.username) ||
    /(admin|administrator|root account)/i.test(getField(event, "message") || event.raw);
  const admins = events.filter(isAdminEvent);
  if (!admins.length) return [];
  const ipCounts = new Map<string, number>();
  const hostCounts = new Map<string, number>();
  for (const event of admins) {
    if (event.sourceIp) ipCounts.set(event.sourceIp, (ipCounts.get(event.sourceIp) || 0) + 1);
    if (event.hostname) hostCounts.set(event.hostname, (hostCounts.get(event.hostname) || 0) + 1);
  }
  const seen = new Set<string>();
  return admins
    .filter((event) => {
      const rareIp = event.sourceIp && (ipCounts.get(event.sourceIp) || 0) === 1;
      const rareHost = event.hostname && (hostCounts.get(event.hostname) || 0) === 1;
      if (!rareIp && !rareHost) return false;
      const key = `${event.username}|${event.sourceIp}|${event.hostname}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((event) => ({
      eventIds: [event.id],
      matchedFields: fieldsFor(event, DETAIL_FIELDS),
      matchedValues: [
        ...valuesFor(event, ["timestamp", "username", "source_ip", "hostname", "process", "message"]),
        "source/host observed once among administrative events in this dataset",
      ],
      explanation: `Administrative activity for ${event.username || "unknown user"} from a source or host seen only once in the loaded dataset.`,
    }));
}

function powershellMatches(events: NormalizedEvent[]): DetectionMatch[] {
  const suspicious = /(powershell|pwsh|encodedcommand|\s-enc\b|executionpolicy\s+bypass|-nop\b|downloadstring|invoke-webrequest|\biwr\b|\biex\b|frombase64string)/i;
  return events
    .filter((event) => {
      const command = `${getField(event, "command_line")} ${getField(event, "message")} ${event.raw}`;
      return suspicious.test(command) && /(powershell|pwsh|encodedcommand|-enc\b)/i.test(command);
    })
    .map((event) => ({
      eventIds: [event.id],
      matchedFields: fieldsFor(event, ["timestamp", "username", "hostname", "process", "command_line", "message"]),
      matchedValues: valuesFor(event, ["timestamp", "username", "hostname", "process", "command_line", "message"]),
      explanation: `Command-line content contains PowerShell with suspicious execution indicators: ${snippet(getField(event, "command_line") || getField(event, "message") || event.raw)}`,
    }));
}

function bruteForceMatches(events: NormalizedEvent[]): DetectionMatch[] {
  const matches: DetectionMatch[] = [];
  for (const [ip, bucket] of grouped(events.filter(isFailure), (event) => event.sourceIp)) {
    const window = slidingWindow(bucket, 30 * 60 * 1000, 8);
    if (!window.length) continue;
    const usernames = new Set(window.map((event) => event.username).filter(Boolean));
    if (usernames.size < 3) continue;
    matches.push({
      eventIds: window.map((event) => event.id),
      matchedFields: fieldsFor(window[0], ["timestamp", "source_ip", "username", "hostname"]),
      matchedValues: [
        `source_ip=${ip}`,
        `distinct_usernames=${usernames.size}`,
        `count=${window.length} failures in a 30 minute window`,
        `usernames=${[...usernames].slice(0, 8).join(", ")}`,
      ],
      explanation: `${window.length} failures from ${ip} targeted ${usernames.size} distinct usernames within 30 minutes.`,
    });
  }
  return matches;
}

function outboundMatches(events: NormalizedEvent[]): DetectionMatch[] {
  const outbound = events.filter(
    (event) =>
      event.eventType === "network_connection" ||
      /(outbound|egress|connection established|firewall allow)/i.test(getField(event, "message") || event.raw),
  );
  if (outbound.length < 2) return [];
  const destinationCounts = new Map<string, number>();
  for (const event of outbound) {
    const destination = event.destinationIp || getField(event, "destination_domain") || getField(event, "domain");
    if (destination) destinationCounts.set(destination, (destinationCounts.get(destination) || 0) + 1);
  }
  return outbound
    .filter((event) => {
      const destination = event.destinationIp || getField(event, "destination_domain") || getField(event, "domain");
      return destination && destinationCounts.get(destination) === 1;
    })
    .map((event) => ({
      eventIds: [event.id],
      matchedFields: fieldsFor(event, ["timestamp", "source_ip", "destination_ip", "username", "hostname", "process", "message"]),
      matchedValues: [
        ...valuesFor(event, ["timestamp", "source_ip", "destination_ip", "destination_domain", "process", "message"]),
        `outbound_destinations_in_dataset=${destinationCounts.size}`,
      ],
      explanation: `Outbound connection to ${event.destinationIp || getField(event, "destination_domain") || "unknown"}, a destination observed once among ${outbound.length} outbound records.`,
    }));
}

function webAttackMatches(events: NormalizedEvent[]): DetectionMatch[] {
  const pattern = /(\.\.\/|%2e%2e|union\s+select|<script|etc\/passwd|wp-login\.php|xmlrpc\.php|\bor\s+1\s*=\s*1|"\s*or\s*"?|cmd=|%00|\.env\b|wget\s+http|curl\s+http)/i;
  const matches: DetectionMatch[] = [];
  const seen = new Set<string>();
  for (const event of events) {
    const haystack = `${getField(event, "uri")} ${getField(event, "request")} ${getField(event, "user_agent")} ${getField(event, "message")} ${event.raw}`;
    const hit = haystack.match(pattern);
    if (!hit) continue;
    const key = `${event.sourceIp || "no-ip"}|${hit[0].toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push({
      eventIds: [event.id],
      matchedFields: fieldsFor(event, ["timestamp", "source_ip", "uri", "request", "status", "user_agent", "message"]),
      matchedValues: [
        ...valuesFor(event, ["timestamp", "source_ip", "uri", "status", "user_agent"]),
        `matched_pattern=${hit[0]}`,
      ],
      explanation: `Web request contains attack-like marker ${hit[0]} in ${event.eventType || "web"} content.`,
    });
  }
  return matches;
}

function logClearingMatches(events: NormalizedEvent[]): DetectionMatch[] {
  return events
    .filter(
      (event) =>
        event.eventType === "log_clearing" ||
        ["1102", "104", "517"].includes(event.eventId) ||
        /(log.{0,20}(cleared|deleted|purged)|clear.{0,20}log|auditd.{0,20}stopp|syslog.{0,20}stopp|event log.{0,20}clear)/i.test(
          getField(event, "message") || event.raw,
        ),
    )
    .map((event) => ({
      eventIds: [event.id],
      matchedFields: fieldsFor(event, ["timestamp", "username", "hostname", "process", "event_id", "message"]),
      matchedValues: valuesFor(event, ["timestamp", "username", "hostname", "process", "event_id", "message"]),
      explanation: `Log-related event indicates clearing or shutdown: ${snippet(getField(event, "message") || event.raw)}`,
    }));
}

function suspiciousTimeMatches(events: NormalizedEvent[]): DetectionMatch[] {
  const matches: DetectionMatch[] = [];
  const seen = new Set<string>();
  for (const event of events) {
    if (!isFailure(event) && !isSuccess(event)) continue;
    const timestamp = Date.parse(event.timestamp);
    if (!Number.isFinite(timestamp)) continue;
    const hour = new Date(timestamp).getUTCHours();
    if (hour >= 6) continue;
    const key = `${event.username}|${event.sourceIp}|${hour}`;
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push({
      eventIds: [event.id],
      matchedFields: fieldsFor(event, ["timestamp", "source_ip", "username", "hostname", "event_type"]),
      matchedValues: [
        ...valuesFor(event, ["timestamp", "source_ip", "username", "hostname", "event_type"]),
        `utc_hour=${hour}`,
      ],
      explanation: `Authentication event recorded at ${event.timestamp} (${hour}:00 UTC) for ${event.username || "unknown user"}.`,
    });
  }
  return matches;
}

export const BUILTIN_DETECTION_RULES = RULES.map((rule) => ({
  id: rule.id,
  name: rule.name,
  severity: rule.severity,
  why: rule.why,
  investigation: rule.investigation,
  mitreIds: rule.mitreIds,
}));

export function runBuiltInDetections(events: NormalizedEvent[]): DetectionFinding[] {
  const matchFunctions: Array<(events: NormalizedEvent[]) => DetectionMatch[]> = [
    failureMatches,
    successAfterFailureMatches,
    privilegeMatches,
    adminMatches,
    powershellMatches,
    bruteForceMatches,
    outboundMatches,
    webAttackMatches,
    logClearingMatches,
    suspiciousTimeMatches,
  ];
  return RULES.flatMap((rule, index) => {
    const finding = buildFinding(rule, matchFunctions[index](events));
    return finding ? [finding] : [];
  }).sort((a, b) => {
    const order: Record<SiemSeverity, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };
    return order[a.severity] - order[b.severity] || b.triggeredAt.localeCompare(a.triggeredAt);
  });
}

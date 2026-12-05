import { load } from "js-yaml";
import { getField } from "./parsers";
import { getSiemMitreRefs } from "./mitre";
import type {
  DetectionFinding,
  DetectionMatch,
  LogFormat,
  NormalizedEvent,
  SigmaLogSource,
  SigmaMatchResult,
  SigmaResult,
  SigmaRule,
  SiemSeverity,
} from "./types";

const SUPPORTED_MODIFIERS = new Set(["contains", "startswith", "endswith", "re", "exists", "all"]);
const MAX_SIGMA_BYTES = 200000;
const MAX_PATTERN_LENGTH = 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function stringList(value: unknown): string[] {
  if (typeof value === "string") return value.trim() ? [value] : [];
  if (Array.isArray(value)) return value.map(text).filter(Boolean);
  return [];
}

function levelFromSigma(value: unknown): { level: SiemSeverity; sigmaLevel: string } {
  const raw = text(value).toLowerCase() || "informational";
  const map: Record<string, SiemSeverity> = {
    critical: "Critical",
    high: "High",
    medium: "Medium",
    low: "Low",
    informational: "Low",
    info: "Low",
  };
  return { level: map[raw] || "Low", sigmaLevel: raw };
}

function logSourceFrom(value: unknown): SigmaLogSource {
  const source = isRecord(value) ? value : {};
  return {
    category: text(source.category),
    product: text(source.product),
    service: text(source.service),
    definition: text(source.definition),
  };
}

function collectUnsupported(detection: Record<string, unknown>): string[] {
  const unsupported = new Set<string>();
  for (const [name, selection] of Object.entries(detection)) {
    if (name === "condition" || name === "timeframe" || name === "keywords") continue;
    const entries: unknown[] = Array.isArray(selection)
      ? selection
      : isRecord(selection)
        ? [selection]
        : [];
    for (const entry of entries) {
      if (!isRecord(entry)) {
        unsupported.add(`Selection "${name}" uses a value type that is not supported.`);
        continue;
      }
      for (const field of Object.keys(entry)) {
        const modifiers = field.split("|").slice(1);
        for (const modifier of modifiers) {
          if (!SUPPORTED_MODIFIERS.has(modifier)) {
            unsupported.add(`Modifier "|${modifier}" in "${field}" is not implemented; that clause is ignored.`);
          }
        }
      }
    }
  }
  return [...unsupported];
}

export function parseSigmaRule(rawYaml: string): SigmaResult {
  if (!rawYaml.trim()) return { rule: null, error: "Paste a Sigma YAML rule first." };
  if (rawYaml.length > MAX_SIGMA_BYTES) {
    return { rule: null, error: `Sigma rule exceeds the safe size limit of ${MAX_SIGMA_BYTES} characters.` };
  }
  let parsed: unknown;
  try {
    parsed = load(rawYaml, { json: true });
  } catch (error) {
    return {
      rule: null,
      error: `YAML parse error: ${error instanceof Error ? error.message : "invalid YAML"}`,
    };
  }
  if (!isRecord(parsed)) return { rule: null, error: "Sigma rule root must be a YAML mapping." };
  const title = text(parsed.title).trim();
  const detection = isRecord(parsed.detection) ? parsed.detection : null;
  const condition = parsed.detection && detection ? detection.condition : undefined;
  if (!title) return { rule: null, error: "Sigma rule is missing a title." };
  if (!detection) return { rule: null, error: "Sigma rule is missing a detection mapping." };
  if (!condition || (!Array.isArray(condition) && !text(condition))) {
    return { rule: null, error: "Sigma rule is missing a condition." };
  }

  const detectionRecord: Record<string, unknown> = { ...detection };
  delete detectionRecord.timeframe;
  const { level, sigmaLevel } = levelFromSigma(parsed.level);
  const rule: SigmaRule = {
    title,
    id: text(parsed.id),
    name: text(parsed.name),
    description: text(parsed.description),
    status: text(parsed.status) || "unsupported",
    level,
    sigmaLevel,
    logsource: logSourceFrom(parsed.logsource),
    detection: detectionRecord,
    condition: Array.isArray(condition) ? stringList(condition) : text(condition),
    tags: stringList(parsed.tags),
    falsepositives: stringList(parsed.falsepositives),
    fields: stringList(parsed.fields),
    references: stringList(parsed.references),
    author: text(parsed.author),
    unsupported: collectUnsupported(detectionRecord),
    warnings: [],
    rawYaml,
  };

  if (/\bcorrelation\s*:/m.test(rawYaml)) {
    rule.unsupported.push("Sigma correlation rules are not supported; only plain detection rules are evaluated.");
  }
  if (/\btimeframe\s*:/m.test(rawYaml)) {
    rule.unsupported.push("Detection-level timeframe is metadata only; no correlation window is evaluated.");
  }
  if (/\bnear\b|\bby\s+[A-Za-z_]/i.test(text(rule.condition))) {
    rule.unsupported.push("Condition aggregation (near/by) is not supported and was not evaluated.");
  }
  return { rule, error: "" };
}

function escapeRegex(value: string): string {
  return value.replace(/[.+^${}()|[\]\\]/g, "\\$&");
}

function wildcardRegex(pattern: string, wrap?: "contains" | "startswith" | "endswith"): RegExp {
  let source = "";
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === "\\" && i + 1 < pattern.length) {
      source += escapeRegex(pattern[i + 1]);
      i += 1;
    } else if (char === "*") {
      source += ".*";
    } else if (char === "?") {
      source += ".";
    } else {
      source += escapeRegex(char);
    }
  }
  if (wrap === "contains") source = `.*${source}.*`;
  if (wrap === "startswith") source = `${source}.*`;
  if (wrap === "endswith") source = `.*${source}`;
  return new RegExp(`^${source}$`, "i");
}

interface ClauseResult {
  matched: boolean;
  fields: string[];
  warnings: string[];
}

function matchesValue(
  actual: string,
  expected: unknown,
  modifiers: string[],
  warnings: string[],
): boolean {
  const modifier = modifiers.find((item) => item !== "all") || "";
  if (modifier && !SUPPORTED_MODIFIERS.has(modifier)) {
    warnings.push(`Unsupported modifier |${modifier} was not evaluated.`);
    return false;
  }
  if (modifier === "exists") {
    const shouldExist = typeof expected === "boolean" ? expected : text(expected).toLowerCase() === "true";
    return shouldExist ? actual.length > 0 : actual.length === 0;
  }
  if (expected === null || expected === undefined) return actual.length === 0;

  const candidates = Array.isArray(expected) ? expected : [expected];
  const regexes: RegExp[] = [];
  for (const candidate of candidates) {
    const value = text(candidate);
    if (value.length > MAX_PATTERN_LENGTH) {
      warnings.push("A Sigma pattern exceeded the safe length limit and was skipped.");
      continue;
    }
    try {
      if (modifier === "re") {
        regexes.push(new RegExp(value, "i"));
      } else if (modifier === "contains") {
        regexes.push(wildcardRegex(value, "contains"));
      } else if (modifier === "startswith") {
        regexes.push(wildcardRegex(value, "startswith"));
      } else if (modifier === "endswith") {
        regexes.push(wildcardRegex(value, "endswith"));
      } else {
        regexes.push(wildcardRegex(value));
      }
    } catch (error) {
      warnings.push(`Invalid Sigma pattern was skipped: ${error instanceof Error ? error.message : "invalid regex"}`);
    }
  }
  const values = modifiers.includes("all")
    ? actual.split(",").map((item) => item.trim())
    : [actual];
  return values.some((item) => regexes.some((regex) => regex.test(item)));
}

function evaluateSelection(selection: unknown, event: NormalizedEvent, warnings: string[]): ClauseResult {
  if (Array.isArray(selection)) {
    const results = selection.map((item) => evaluateSelection(item, event, warnings));
    return {
      matched: results.some((result) => result.matched),
      fields: results.flatMap((result) => result.fields),
      warnings: results.flatMap((result) => result.warnings),
    };
  }
  if (!isRecord(selection)) return { matched: false, fields: [], warnings: [] };
  const fields: string[] = [];
  const allWarnings: string[] = [];
  let matched = true;
  for (const [fieldExpression, expected] of Object.entries(selection)) {
    const [field, ...modifiers] = fieldExpression.split("|");
    const value = getField(event, field);
    const result = matchesValue(value, expected, modifiers, allWarnings);
    if (result) fields.push(fieldExpression);
    else matched = false;
  }
  return { matched, fields, warnings: allWarnings };
}

interface ConditionContext {
  selections: Map<string, ClauseResult>;
  allNames: string[];
}

type Predicate = (context: ConditionContext) => boolean;

function tokenize(condition: string): string[] {
  return condition.match(/\(|\)|\*|\d+|[A-Za-z_][A-Za-z0-9_]*|\S/g) || [];
}

class ConditionParser {
  private index = 0;

  constructor(private readonly tokens: string[]) {}

  parse(): Predicate | null {
    const predicate = this.parseOr();
    return this.index === this.tokens.length ? predicate : null;
  }

  private peek(offset = 0): string | undefined {
    return this.tokens[this.index + offset];
  }

  private consume(token: string): boolean {
    if (this.peek()?.toLowerCase() !== token.toLowerCase()) return false;
    this.index += 1;
    return true;
  }

  private parseOr(): Predicate | null {
    let left: Predicate | null = this.parseAnd();
    if (!left) return null;
    while (this.consume("or")) {
      const right = this.parseAnd();
      if (!right) return null;
      const previous: Predicate = left;
      left = (context) => previous(context) || right(context);
    }
    return left;
  }

  private parseAnd(): Predicate | null {
    let left: Predicate | null = this.parseNot();
    if (!left) return null;
    while (this.consume("and")) {
      const right = this.parseNot();
      if (!right) return null;
      const previous: Predicate = left;
      left = (context) => previous(context) && right(context);
    }
    return left;
  }

  private parseNot(): Predicate | null {
    if (this.consume("not")) {
      const inner = this.parseNot();
      return inner ? (context) => !inner(context) : null;
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Predicate | null {
    if (this.consume("(")) {
      const inner = this.parseOr();
      if (!inner || !this.consume(")")) return null;
      return inner;
    }

    const first = this.peek();
    if (!first) return null;
    const lower = first.toLowerCase();
    if ((lower === "1" || lower === "all" || /^\d+$/.test(lower)) && this.peek(1)?.toLowerCase() === "of") {
      this.index += 2;
      const target = this.peek();
      if (!target || target === "(" || target === ")") return null;
      this.index += 1;
      let pattern: string | null = null;
      if (this.peek() === "*") {
        this.index += 1;
        pattern = `${target.toLowerCase()}*`;
      } else if (target.toLowerCase() === "them") {
        pattern = null;
      } else {
        pattern = target.toLowerCase();
      }
      const count = lower === "all" ? Number.POSITIVE_INFINITY : Number(lower);
      if (!Number.isFinite(count) && lower !== "all") return null;
      return (context) => {
        const names = pattern
          ? context.allNames.filter((name) =>
              pattern.endsWith("*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern,
            )
          : context.allNames;
        if (!names.length) return false;
        const hits = names.filter((name) => context.selections.get(name)?.matched).length;
        return lower === "all" ? hits === names.length : hits >= count;
      };
    }

    this.index += 1;
    if (this.peek()?.toLowerCase() === "by") {
      this.index += 1;
      while (this.peek() && this.peek()?.toLowerCase() !== "and" && this.peek()?.toLowerCase() !== "or" && this.peek() !== ")") {
        this.index += 1;
      }
      return null;
    }
    const name = first.toLowerCase();
    return (context) => Boolean(context.selections.get(name)?.matched);
  }
}

function keywordResult(rule: SigmaRule, event: NormalizedEvent): ClauseResult {
  const keywords = rule.detection.keywords;
  if (keywords === undefined) return { matched: false, fields: [], warnings: [] };
  const values = stringList(keywords);
  if (!values.length) return { matched: false, fields: [], warnings: [] };
  const haystack = `${event.raw} ${getField(event, "message")}`.toLowerCase();
  const matched = values.every((keyword) => haystack.includes(keyword.toLowerCase()));
  return { matched, fields: matched ? ["keywords"] : [], warnings: [] };
}

function conditionPredicates(rule: SigmaRule): Predicate[] {
  const conditions = Array.isArray(rule.condition) ? rule.condition : [rule.condition];
  return conditions.flatMap((condition) => {
    const parser = new ConditionParser(tokenize(condition));
    const predicate = parser.parse();
    return predicate ? [predicate] : [];
  });
}

export function evaluateSigma(rule: SigmaRule | null, events: NormalizedEvent[]): SigmaMatchResult {
  if (!rule) return { eventIds: [], matchedFields: [], evaluated: 0 };
  const predicates = conditionPredicates(rule);
  if (!predicates.length) {
    rule.warnings.push("No supported condition could be parsed; no events were matched.");
    return { eventIds: [], matchedFields: [], evaluated: 0 };
  }
  const selectionNames = Object.keys(rule.detection).filter(
    (name) => name !== "condition" && name !== "timeframe",
  );
  const eventIds: string[] = [];
  const matchedFields = new Set<string>();
  const warnings = new Set(rule.warnings);

  for (const event of events) {
    const selections = new Map<string, ClauseResult>();
    for (const name of selectionNames) {
      if (name === "keywords") {
        selections.set(name, keywordResult(rule, event));
        continue;
      }
      const result = evaluateSelection(rule.detection[name], event, rule.warnings);
      result.warnings.forEach((warning) => warnings.add(warning));
      selections.set(name, result);
    }
    const context: ConditionContext = { selections, allNames: selectionNames };
    if (!predicates.some((predicate) => predicate(context))) continue;
    eventIds.push(event.id);
    for (const result of selections.values()) {
      if (result.matched) result.fields.forEach((field) => matchedFields.add(field));
    }
    if (eventIds.length >= 1000) break;
  }
  rule.warnings = [...warnings];
  return { eventIds, matchedFields: [...matchedFields], evaluated: events.length };
}

function hash(textValue: string): string {
  let value = 2166136261;
  for (let i = 0; i < textValue.length; i += 1) {
    value ^= textValue.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(36);
}

function mitreIdsFromTags(tags: string[]): string[] {
  const ids = tags
    .filter((tag) => /^attack\.t\d{4}(?:\.\d{3})?$/i.test(tag))
    .map((tag) => tag.replace(/^attack\./i, "").toUpperCase());
  return getSiemMitreRefs(ids).map((ref) => ref.id);
}

export function sigmaFinding(
  rule: SigmaRule,
  result: SigmaMatchResult,
  events: NormalizedEvent[],
): DetectionFinding | null {
  if (!result.eventIds.length) return null;
  const byId = new Map(events.map((event) => [event.id, event]));
  const matchedEvents = result.eventIds
    .map((id) => byId.get(id))
    .filter((event): event is NormalizedEvent => Boolean(event));
  const matchedValues = result.matchedFields.slice(0, 10).map((field) => {
    const event = matchedEvents[0];
    const value = event ? getField(event, field.split("|")[0]) : "";
    return value ? `${field}=${value.slice(0, 120)}` : field;
  });
  const match: DetectionMatch = {
    eventIds: result.eventIds,
    matchedFields: result.matchedFields,
    matchedValues,
    explanation: `${result.eventIds.length} normalized event(s) matched the Sigma selection and condition for "${rule.title}".`,
  };
  return {
    findingId: hash(`sigma:${rule.id}:${rule.title}:${result.eventIds.join(",")}`),
    ruleId: rule.id || `sigma-${hash(rule.title)}`,
    ruleName: rule.title,
    source: "sigma",
    severity: rule.level,
    triggeredAt:
      matchedEvents
        .map((event) => event.timestamp)
        .filter(Boolean)
        .sort()
        .at(-1) || "",
    why: rule.description || "Sigma rule matched events in the loaded dataset.",
    investigation: [
      "Review each matched event and confirm the field values shown by the rule.",
      "Check the rule's false-positive notes before escalating.",
      "Correlate matched events with built-in detections and other log sources.",
      "Record your disposition in the alert workspace.",
    ],
    mitreIds: mitreIdsFromTags(rule.tags),
    matches: [match],
  };
}

/** Fictional demonstration rules authored for this lab; not official SigmaHQ rules. */
export const SAMPLE_SIGMA_YAML = [
  `title: Failed SSH Password Attempt
id: 7d4a4d8e-6f47-4a05-9a36-2aeef9cd6c01
status: test
description: Detects SSH password failures recorded by authentication logs.
author: SIEM Lab Demo
level: medium
logsource:
  category: authentication
  product: linux
  service: sshd
detection:
  selection:
    event_type: failed_login
  filter:
    username: ""
  condition: selection and not filter
falsepositives:
  - User mistyped a password
tags:
  - attack.credential-access
  - attack.t1110.001
`,
  `title: Encoded PowerShell Command
id: 7d4a4d8e-6f47-4a05-9a36-2aeef9cd6c02
status: test
description: Detects PowerShell command lines with encoded or bypass execution flags.
author: SIEM Lab Demo
level: high
logsource:
  category: process_creation
  product: windows
detection:
  selection:
    command_line|contains: powershell
  encoded:
    command_line|contains:
      - -enc
      - -nop
      - bypass
      - downloadstring
  condition: selection and encoded
falsepositives:
  - Approved administrative automation
tags:
  - attack.execution
  - attack.t1059.001
`,
  `title: Web Path Traversal Probe
id: 7d4a4d8e-6f47-4a05-9a36-2aeef9cd6c03
status: test
description: Detects web requests containing path traversal markers.
author: SIEM Lab Demo
level: high
logsource:
  category: webserver
detection:
  selection:
    uri|contains:
      - ../..
      - /etc/passwd
      - "%2e%2e"
  condition: 1 of selection*
falsepositives:
  - Application test scanner with authorization
tags:
  - attack.initial-access
  - attack.t1190
`,
];

export const SIGMA_SUPPORT_NOTES = [
  "Supported: title, id, description, status, author, references, falsepositives, level, tags, logsource metadata.",
  "Supported selection types: field maps, lists of maps, keywords, wildcards (* and ?), lists of values, null values for empty fields.",
  "Supported modifiers: contains, startswith, endswith, re, exists, all. Conditions support and/or/not, parentheses, 1/all of them, and 1/all of selection*.",
  "Not supported: correlation rules, aggregation windows, field references, base64/cidr/wide/windash/expand/compare modifiers, near/by conditions, and full logsource pipeline translation.",
  "Logsource is displayed for context. Matching runs against normalized fields from this lab, not against a vendor-specific Sigma backend.",
  "These demonstration rules are fictional examples written for this portfolio lab and are not official SigmaHQ detections.",
];

export const SIGMA_SPEC_URL = "https://github.com/SigmaHQ/sigma-specification";
export const SIGMA_REPO_URL = "https://github.com/SigmaHQ/sigma";

export function sigmaLogSourceLabel(source: SigmaLogSource): string {
  return [source.category, source.product, source.service].filter(Boolean).join(" / ") || "Not specified";
}

export function sigmaSeverity(level: string): SiemSeverity {
  return levelFromSigma(level).level;
}

export function isLogFormat(value: string): value is LogFormat {
  return ["json", "jsonl", "csv", "syslog", "auth", "linux", "windows", "web", "text"].includes(value);
}

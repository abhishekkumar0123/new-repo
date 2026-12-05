import type { CandidateResource } from "./types";

export const MAX_INPUT_BYTES = 512 * 1024;
export const MAX_NODES = 20000;
export const MAX_DEPTH = 40;
export const MAX_STRING_LENGTH = 20000;
export const MAX_KEY_LENGTH = 200;

const SENSITIVE_KEY =
  /(pass(word|wd)?|secret|token|credential|private[_-]?key|access[_-]?key|secret[_-]?access|api[_-]?key|client[_-]?secret|session)/i;
const UNSAFE_KEY = /^(__proto__|constructor|prototype)$/;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function cleanText(value: unknown, max = 240): string {
  if (typeof value === "string") {
    return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, 12)
      .map((item) => cleanText(item, 80))
      .filter(Boolean)
      .join(", ")
      .slice(0, max);
  }
  if (isRecord(value)) {
    return JSON.stringify(value)
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .slice(0, max);
  }
  return "";
}

export function redactValue(key: string, value: unknown): string {
  if (SENSITIVE_KEY.test(key)) return "[redacted]";
  return cleanText(value);
}

export function readString(data: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export function readBool(data: Record<string, unknown>, keys: string[]): boolean | null {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      if (["true", "yes", "enabled", "allow", "1"].includes(normalized)) return true;
      if (["false", "no", "disabled", "deny", "0"].includes(normalized)) return false;
    }
  }
  return null;
}

export function evidenceLines(
  resource: CandidateResource,
  keys: string[],
  maxLines = 8,
): string {
  const lines: string[] = [];
  for (const key of keys) {
    if (!(key in resource.data)) continue;
    if (UNSAFE_KEY.test(key)) continue;
    const value = redactValue(key, resource.data[key]);
    if (value) lines.push(`${key} = ${value}`);
    if (lines.length >= maxLines) break;
  }
  if (lines.length === 0) return `${resource.kind}: no matching fields in supplied configuration`;
  return lines.join("\n").slice(0, 1400);
}

export function normalizedStrings(value: unknown): string[] {
  return asArray(value)
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function isPublicCidr(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    normalized === "0.0.0.0/0" ||
    normalized === "::/0" ||
    normalized === "*" ||
    normalized === "internet" ||
    normalized === "any"
  );
}

export function isAdminPort(value: string): boolean {
  const normalized = value.trim();
  if (["*", "all", "0-65535", "1-65535", "-1"].includes(normalized)) return true;
  return /(^|[^0-9])(22|23|3389|5985|5986|1433|3306|5432|6379|27017)([^0-9]|$)/.test(
    normalized,
  );
}

export function hasFullWildcard(actions: string[]): boolean {
  return actions.some((action) => action === "*" || action === "*:*" || action === "*:*");
}

export function hasServiceWildcard(actions: string[]): boolean {
  return actions.some(
    (action) =>
      /^[a-z0-9-]+\:\*$/i.test(action) ||
      action === "*/*" ||
      action === "microsoft.*/*" ||
      action === "Microsoft.*/*",
  );
}

export function isPublicPrincipal(principal: unknown): boolean {
  if (typeof principal === "string") {
    return ["*", "allusers", "allauthenticatedusers"].includes(principal.trim().toLowerCase());
  }
  if (Array.isArray(principal)) return principal.some(isPublicPrincipal);
  if (isRecord(principal)) {
    return Object.values(principal).some(isPublicPrincipal);
  }
  return false;
}

export function isAllowEffect(value: unknown): boolean {
  return typeof value === "string" && value.toLowerCase() === "allow";
}

export function containsCredentialMaterial(value: unknown): boolean {
  if (typeof value !== "string") return false;
  return (
    /AKIA[0-9A-Z]{16}/.test(value) ||
    /ASIA[0-9A-Z]{16}/.test(value) ||
    /AIza[0-9A-Za-z_-]{30,}/.test(value) ||
    /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/.test(value)
  );
}

/**
 * Validates untrusted JSON before analysis. No code execution, no network
 * access, and hard limits on size, depth, node count, and key/string length.
 */
export function parseUntrustedJson(text: string): { value: unknown; warnings: string[] } {
  const warnings: string[] = [];
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Provide JSON before analyzing.");
  const bytes = new TextEncoder().encode(trimmed).length;
  if (bytes > MAX_INPUT_BYTES) {
    throw new Error(`Input is too large (${Math.round(bytes / 1024)} KiB). The limit is 512 KiB.`);
  }

  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "invalid JSON";
    throw new Error(`Could not parse JSON: ${detail}`);
  }

  let nodes = 0;
  const walk = (node: unknown, depth: number): void => {
    nodes += 1;
    if (nodes > MAX_NODES) throw new Error("JSON contains too many nodes (limit 20,000).");
    if (depth > MAX_DEPTH) throw new Error("JSON nesting is too deep (limit 40 levels).");
    if (typeof node === "string" && node.length > MAX_STRING_LENGTH) {
      throw new Error("A JSON string is too long (limit 20,000 characters).");
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    if (isRecord(node)) {
      for (const [key, item] of Object.entries(node)) {
        if (key.length > MAX_KEY_LENGTH) {
          throw new Error("A JSON key is too long (limit 200 characters).");
        }
        if (UNSAFE_KEY.test(key)) {
          warnings.push(`Ignored unsafe key "${key}" in supplied JSON.`);
          continue;
        }
        walk(item, depth + 1);
      }
    }
  };
  walk(value, 0);

  if (containsCredentialMaterial(trimmed)) {
    warnings.push(
      "Possible credential material was detected. Evidence is redacted; remove secrets from documents before sharing them. No raw configuration is stored by this tool.",
    );
  }

  return { value, warnings };
}

export function deterministicId(...parts: Array<string | number>): string {
  const normalized = parts
    .join("|")
    .replace(/[^a-zA-Z0-9._:-]/g, "_")
    .slice(0, 180);
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${normalized.slice(0, 80)}-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

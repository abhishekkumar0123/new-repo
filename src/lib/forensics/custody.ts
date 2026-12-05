/** Part 18 — append-only custody view with a local integrity chain. */

import { sha256Text } from "./hash";
import type { CustodyAction, CustodyEntry } from "./types";

export interface CustodyInput {
  caseId: string;
  evidenceId: string;
  action: CustodyAction;
  receivedBy: string;
  previousCustodian: string;
  newCustodian: string;
  occurredAt: string;
  notes: string;
  simulated?: boolean;
}

/** Stable field order so the same record always hashes to the same value. */
export function canonicalCustodyRecord(entry: Omit<CustodyEntry, "recordHash">): string {
  return JSON.stringify({
    id: entry.id,
    caseId: entry.caseId,
    evidenceId: entry.evidenceId,
    action: entry.action,
    receivedBy: entry.receivedBy,
    previousCustodian: entry.previousCustodian,
    newCustodian: entry.newCustodian,
    occurredAt: entry.occurredAt,
    notes: entry.notes,
    createdAt: entry.createdAt,
    sequence: entry.sequence,
    previousHash: entry.previousHash,
    simulated: entry.simulated,
  });
}

export async function createCustodyEntry(
  input: CustodyInput,
  options: { id: string; createdAt: string; previous?: CustodyEntry },
): Promise<CustodyEntry> {
  const previousHash = options.previous?.recordHash ?? "0".repeat(64);
  const sequence = options.previous ? options.previous.sequence + 1 : 1;
  const base: Omit<CustodyEntry, "recordHash"> = {
    id: options.id,
    caseId: input.caseId,
    evidenceId: input.evidenceId,
    action: input.action,
    receivedBy: input.receivedBy,
    previousCustodian: input.previousCustodian,
    newCustodian: input.newCustodian,
    occurredAt: input.occurredAt,
    notes: input.notes,
    createdAt: options.createdAt,
    sequence,
    previousHash,
    simulated: input.simulated ?? false,
  };
  return { ...base, recordHash: await sha256Text(canonicalCustodyRecord(base)) };
}

export interface CustodyVerification {
  verified: boolean;
  checked: number;
  issues: string[];
}

export async function verifyCustodyChain(entries: CustodyEntry[]): Promise<CustodyVerification> {
  const issues: string[] = [];
  const grouped = new Map<string, CustodyEntry[]>();
  for (const entry of entries) {
    const list = grouped.get(entry.evidenceId) ?? [];
    list.push(entry);
    grouped.set(entry.evidenceId, list);
  }
  let checked = 0;
  for (const [evidenceId, list] of grouped.entries()) {
    const sorted = [...list].sort((a, b) => a.sequence - b.sequence);
    let expectedPrevious = "0".repeat(64);
    let expectedSequence = 1;
    for (const entry of sorted) {
      checked += 1;
      const withoutHash: Omit<CustodyEntry, "recordHash"> = { ...entry };
      const calculated = await sha256Text(canonicalCustodyRecord(withoutHash));
      if (calculated !== entry.recordHash) {
        issues.push(`${evidenceId} sequence ${entry.sequence}: record hash does not match stored fields.`);
      }
      if (entry.previousHash !== expectedPrevious) {
        issues.push(`${evidenceId} sequence ${entry.sequence}: previous-hash link is broken.`);
      }
      if (entry.sequence !== expectedSequence) {
        issues.push(`${evidenceId} sequence ${entry.sequence}: unexpected sequence number.`);
      }
      expectedPrevious = entry.recordHash;
      expectedSequence += 1;
    }
  }
  return { verified: issues.length === 0, checked, issues: issues.slice(0, 50) };
}

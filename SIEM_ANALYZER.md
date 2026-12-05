# SIEM Log Analyzer & Detection Rules Lab — Part 16

Route: `/siem-analyzer` (GitHub Pages: `/new-repo/siem-analyzer/`)

A client-side SOC investigation workspace built on the existing Next.js static-export architecture. It parses user-provided logs in the browser, normalizes them into a common event model, runs defensive detections, evaluates a practical subset of Sigma rules, and manages alert triage state locally.

## Features implemented

- **Log ingestion** — file upload and paste, format auto-detection or explicit format hint, timestamp parsing, field normalization, parse warnings/errors, preview, safe size and line limits, and non-blocking parsing handoff.
- **Log explorer** — full-text search, severity/type/source/date filters, sortable columns, pagination, raw and normalized event detail, and CSV/JSON export of filtered results.
- **Detection engine** — ten documented defensive rules evaluated only against fields in the loaded dataset. Each finding explains matched fields/values, why it matters, severity, investigation steps, and verified MITRE ATT&CK references where reliable.
- **Sigma lab** — parses YAML rules using `js-yaml`, displays metadata and logsource, evaluates supported selections/conditions against normalized events, lists matched records, and explicitly reports unsupported Sigma features.
- **Alert workspace** — deterministic alert IDs, status workflow (New → Investigating → False Positive → Resolved), analyst notes, status/distribution metrics, CSV export, and a handoff link to the Incident Response Center.
- **Analytics dashboard** — totals, severity/type/source distributions, failed-auth trend, detection counts, alert distribution, and hourly timeline calculated only from loaded events. Clearly labeled as dataset-scope, not live monitoring.
- **Sample dataset** — a deterministic, fictional JSONL corpus with 38 events containing normal activity, failed logins, a success-after-failures sequence, brute force, admin and PowerShell activity, web attacks, log clearing, and off-hours authentication. One-click demo load and direct JSONL download are provided.
- **MITRE integration** — reuses Part 15's verified technique module and adds only IDs checked against the official Enterprise ATT&CK 20.1 STIX collection. Mapping context is never presented as confirmed adversary behavior.

## Supported log formats

| Format | Examples |
| --- | --- |
| JSON | Single object/array or objects with nested event fields |
| JSONL / NDJSON | One JSON object per line |
| CSV | Header row plus quoted/unquoted values |
| Syslog | RFC 3164-style lines with optional `<priority>` |
| Authentication logs | OpenSSH `sshd` failures, successes, invalid users |
| Linux system logs | `systemd`, `kernel`, `cron`, `auditd` messages |
| Windows events | Structured JSON events and text lines with `Event ID:` / `CommandLine=` fields |
| Web access logs | Apache/Nginx combined-style access lines |
| Plain text | Retained as raw records with best-effort field extraction |

Safe limits: 5 MB file size, 20,000 characters per line, and 10,000 parsed events. Exceeding limits produces a visible truncation warning rather than failing silently.

## Detection rules

1. `SIEM-001` Multiple failed login attempts — 5+ failures from the same identity in 10 minutes.
2. `SIEM-002` Successful login after repeated failures — success within 15 minutes of 3+ failures.
3. `SIEM-003` Suspicious privilege escalation — privilege/admin-group/elevation indicators.
4. `SIEM-004` Unusual administrative activity — admin source/host observed once in the current dataset.
5. `SIEM-005` Suspicious PowerShell execution — encoded, bypass, or download-cradle command lines.
6. `SIEM-006` Possible brute-force behavior — 8+ failures and 3+ usernames from one source in 30 minutes.
7. `SIEM-007` Unusual outbound connection — destination appearing once among outbound records.
8. `SIEM-008` Web application attack pattern — traversal, injection, probe, or known risky-path markers.
9. `SIEM-009` Potential log clearing or tampering — clear/delete/shutdown markers and relevant event IDs.
10. `SIEM-010` Suspicious authentication time — authentication between 00:00 and 05:59 UTC.

All thresholds are deterministic detection logic. No alert is created from hardcoded sample counters, and no remote enrichment is called from this page.

## Sigma compatibility

**Supported:** metadata (title, ID, name, description, status, author, references, level, tags, false positives), logsource display, field maps, lists of maps, `keywords`, wildcards (`*` and `?`), value lists, null values for empty fields, modifiers `contains`, `startswith`, `endswith`, `re`, `exists`, and `all`; conditions using `and`, `or`, `not`, parentheses, `1/all of them`, and `1/all of selection*`.

**Not supported:** correlation rules, aggregation windows, `near`/`by`, field references, and modifiers such as `base64`, `cidr`, `wide`, `windash`, `expand`, and comparison operators. Unsupported constructs are reported in the rule panel and ignored rather than silently accepted.

Matching is performed against this lab's normalized field set, **not** a full vendor Sigma pipeline. Logsource is shown for context only. The three included YAML rules are fictional examples authored for this lab, not official SigmaHQ detections. References: [Sigma specification](https://github.com/SigmaHQ/sigma-specification) and [SigmaHQ repository](https://github.com/SigmaHQ/sigma).

## Security and privacy

- Files are read with `File.text()` in the browser; there is no upload endpoint and no third-party request.
- Uploaded content is never executed, injected as HTML, or rendered as markup; React text rendering and `<pre>` are used throughout.
- CSV exports use BOM plus cell quoting and neutralize formula-leading cells (`=`, `+`, `-`, `@`, control whitespace).
- Raw logs remain in memory for the session. Only alert status, notes, and update timestamps are written to `localStorage` under `siem-analyzer:alerts:v1`.
- Malformed lines and unsupported file types are reported visibly and skipped safely.
- No API keys, credentials, paid dependencies, or backend-only assumptions are introduced. `js-yaml@4.3.2` (MIT) is now an explicit dependency.

## Files created

- `src/app/siem-analyzer/page.tsx`
- `src/components/siem/siem-analyzer.tsx`
- `src/lib/siem/parsers.ts`
- `src/lib/siem/detections.ts`
- `src/lib/siem/sigma.ts`
- `src/lib/siem/analytics.ts`
- `src/lib/siem/export.ts`
- `src/lib/siem/sample.ts`
- `src/lib/siem/storage.ts`
- `src/lib/siem/mitre.ts`
- `src/types/js-yaml.d.ts`
- `SIEM_ANALYZER.md`

## Files modified

- `package.json` and `package-lock.json` — declare `js-yaml@4.3.2`.
- `src/components/site-header.tsx` — add `/siem-analyzer` navigation entry.
- `src/components/command-palette.tsx` — add SIEM Analyzer command.
- `src/lib/siem/types.ts` — extend analytics result with detection/alert distributions.

## Verification results

- `npx tsc --noEmit`: pass.
- `npm run lint`: 0 errors; only pre-existing repository warnings.
- `npm run build`: pass, `/siem-analyzer` statically generated.
- `GITHUB_PAGES=1 npm run build`: pass, static export generated with basePath.
- Part 16 browser harness: 62/62 checks passed (all formats, malformed input, detections, Sigma parsing/conditions/unsupported reporting, alert status + notes persistence, filters, pagination, exports, formula-injection guard, sample download/demo, responsive layout, no page/console errors).
- Part 15 harness: 46/46 passed.
- Part 14 compliance harness: 29/29 passed.
- Static route regression: 21/21 non-baseline routes healthy; only the pre-existing `/kev/` basePath issue remains.

## Known limitations

- Processing is client-side and bounded to 5 MB / 10,000 events; larger corpora should be split before analysis.
- Timestamp years are inferred for syslog lines that omit a year; timezone is UTC for time-of-day logic and hourly buckets.
- Sigma evaluation covers a documented subset; complex real-world rule packs may contain unsupported modifiers or correlation logic.
- Heuristic format detection can be overridden with the explicit format hint when logs are ambiguous.
- "Unusual" detections are relative to the currently loaded dataset only and require analyst validation.
- No Supabase table or remote sync is used for Part 16; alert notes remain local to the browser profile that created them.

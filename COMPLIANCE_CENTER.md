# Part 14 — Security Compliance & Framework Assessment Center

Route: `/compliance-center`

## Purpose

The Compliance Center is a client-side GRC workspace for **self-assessment and learning**. It lets a user record a status, evidence notes, owner, review date, and remediation notes against a small public-summary catalog of major security frameworks, then derive dashboard metrics, gap analysis, remediation tasks, CSV/text/JSON reports, and printable summaries from those records.

It is **not** an audit engine, certification authority, or official conformance checker. It does not validate evidence files, perform live control testing, or issue attestations.

## What is included

| View | Function |
|---|---|
| Dashboard | Live counts and progress calculated from the current records; per-framework status breakdown; open and overdue remediation totals. |
| Framework Library | Searchable frameworks with purpose, scope, version, licensing caveats, categories/controls, official references, and app-authored suggested checks. |
| Assessments | Create, edit, filter, sort, and delete control assessments using the exact five statuses. Each record stores control ID/name/summary, status, evidence notes, owner, last reviewed date, and remediation notes. |
| Gap Analysis | Derives Missing, Not assessed, Partial, Failed, and Evidence-gap items from catalog controls, assessment records, and linked open remediation priorities. |
| Remediation | A status board for Open, In Progress, Blocked, and Done findings with priority, owner, due date, action, and completion notes. |
| Cross-Mapping | A deliberately small, verified NIST CSF 2.0 informative-reference crosswalk to CIS Controls v8.1, ISO/IEC 27001:2022, and PCI DSS 4.0.1 identifiers. |
| Reports | CSV exports, a plain-text summary, a workspace JSON export, named snapshots with history, and a print-friendly self-assessment sheet. |

All displayed statistics are computed from `src/lib/compliance/stats.ts` against actual stored records. There are no seeded or hard-coded metrics.

## Assessment status vocabulary

The status field accepts only:

- `Not Assessed`
- `Compliant`
- `Partially Compliant`
- `Non-Compliant`
- `Not Applicable`

These values are enforced by zod in `src/lib/compliance/schema.ts`, in the browser UI, and by SQL `CHECK` constraints in the optional Supabase tables.

## Framework catalog

The catalog in `src/lib/compliance/frameworks.ts` contains concise, non-normative public summaries. It reproduces no full standard text. Each framework entry separates:

- **Framework reference** — official identifier, short name, paraphrased public summary, and official source link.
- **Suggested check** — an app-authored practical prompt. It is not a requirement of the source framework.

| Framework | Version shown | Scope represented | Official reference |
|---|---|---|---|
| NIST CSF | 2.0 (February 2024) | Selected GOVERN, IDENTIFY, PROTECT, DETECT, RESPOND, and RECOVER outcomes | [NIST CSF 2.0](https://doi.org/10.6028/NIST.CSWP.29) · [Informative References](https://www.nist.gov/cyberframework/informative-references) |
| CIS Controls | v8, with v8.1 mapping references where shown | The 18 Control topics, not every safeguard | [CIS Controls v8](https://www.cisecurity.org/controls/v8) |
| ISO/IEC 27001 | 2022 edition | Selected ISMS clauses and Annex A control identifiers/themes | [ISO/IEC 27001:2022](https://www.iso.org/standard/82875.html) |
| OWASP Top 10 | 2025 | The ten official 2025 risk-category names with short summaries | [OWASP Top 10:2025](https://top10.owasp.org/2025/) |
| SOC 2 TSC | 2017 TSC with Revised Points of Focus — 2022 | Common Criteria CC1–CC9 and additional Availability, Processing Integrity, Confidentiality, and Privacy families | [AICPA & CIMA](https://www.aicpa-cima.com/resources/download/2017-trust-services-criteria-with-revised-points-of-focus-2022) |
| PCI DSS | 4.0.1 (June 2024) | The twelve requirement topics grouped by the six PCI DSS goals | [PCI SSC document library](https://www.pcisecuritystandards.org/document_library/) |
| MITRE ATT&CK | v20.1 (October 13, 2026 release) | The fourteen Enterprise tactic names used as coverage discussion prompts | [ATT&CK v20.1](https://attack.mitre.org/versions/v20/) |

### Licensing and attribution caveats

- NIST CSF 2.0 is US Government work and is generally public domain; outcome text here is shortened paraphrase, and Implementation Examples / Informative References are not requirements.
- CIS Controls content is copyrighted by CIS and licensed under CC BY-NC-ND 4.0; only short names and non-normative paraphrases are shown.
- ISO/IEC and PCI DSS standards are copyrighted. Criterion/control identifiers and brief summaries here are not substitutes for the licensed documents.
- SOC 2 Trust Services Criteria are copyrighted by AICPA & CIMA. This center does not perform a SOC 2 examination and cannot issue a SOC 2 report.
- OWASP Top 10 material is published under OWASP's stated license (commonly CC BY-SA); official category names are used with short paraphrases.
- MITRE ATT&CK and the ATT&CK design are trademarks of The MITRE Corporation. ATT&CK is a knowledge base of adversary behavior, **not** a compliance framework or pass/fail standard.

Always consult the linked official source for authoritative requirements.

## Cross-mapping provenance

`src/lib/compliance/mappings.ts` contains a small number of rows transcribed from the NIST CSF 2.0 Informative References download retrieved on 2026-11-26:

- Catalog page: <https://www.nist.gov/cyberframework/informative-references>
- Download: <https://csrc.nist.gov/extensions/nudp/services/json/csf/download?olirids=all>
- CIS Controls v8.1: OLIR reference 185
- ISO/IEC 27001:2022: OLIR reference 218
- PCI DSS 4.0.1: OLIR reference 183

Rows are shown only for `GV.RR-01`, `GV.SC-04`, `ID.AM-01`, `ID.AM-05`, `PR.AA-01`, `DE.CM-01`, `DE.AE-03`, and `RS.MA-01`. No mapping is inferred or invented.

NIST states that it does not conduct correctness testing on non-NIST submitted mappings and that catalog listing does not imply endorsement. A related reference is not evidence of compliance, equivalence, or certification.

No SOC 2 row is shown: the consulted NIST catalog did not provide an AICPA TSC-to-CSF mapping at review time, and fabricating one would be misleading.

## Storage and privacy

A local-first hybrid model is used; both paths are implemented:

1. **Local storage (default for every visitor)** — assessments, remediations, and snapshots are saved in `localStorage` under `compliance-center:state:v1`. Records are validated with zod and deduplicated by ID before being written. Maximums are 1,000 assessments, 1,000 remediations, and 60 history snapshots.
2. **Optional Supabase sync (signed-in users only)** — when `getUser()` succeeds, remote rows are fetched with `.eq('user_id', user.id)`, merged into the workspace, and individual writes are upserted/deleted with the same user scope. The anonymous role has no grants on these tables. Three new tables (`compliance_assessments`, `compliance_remediations`, `compliance_snapshots`) have row-level security policies restricting every operation to `auth.uid() = user_id` and cascading deletes from `auth.users`.

The UI displays the active storage mode and warns that local data is private only to the current browser. There is no public signup route in this app; anonymous/static visitors remain on the local-storage path. Do not enter sensitive evidence, credentials, or production secrets. No service-role key, new environment variable, or frontend secret is introduced.

Migration: `supabase/migrations/202611260001_compliance_assessment_center.sql` must be applied to a Supabase project before remote sync can succeed. If the migration or Supabase configuration is unavailable, the center continues to work locally and reports the limitation instead of exposing an error.

## Gap and remediation logic

`buildGaps()` examines every catalog control:

- No assessment record → **Missing** gap.
- `Not Assessed` → **Not assessed** gap.
- `Non-Compliant` → **Failed** gap (High severity base).
- `Partially Compliant` → **Partial** gap (Medium severity base).
- A reviewed status other than `Not Applicable` with empty evidence notes → **Evidence gap**.

Severity can be raised by a linked open remediation: Critical/High → High, Medium → Medium, Low → Low. Guidance text always points back to the app-authored suggested check and links to the framework's official reference where available. Severity labels are indicative only and are not official audit findings.

## Reports and exports

- **Assessments CSV**, **Findings CSV**, and **Gap analysis CSV** are generated from current records.
- **Summary TXT** includes framework coverage, status counts, gaps, and outstanding remediations.
- **Workspace JSON** includes generated-at time, computed stats, assessments, remediations, and history.
- **Named snapshots** preserve a copy of assessments, remediations, and computed metrics; history can be restored or deleted.
- **Print** opens a self-assessment sheet styled by `src/app/globals.css` with `@media print` rules that hide navigation and controls.

CSV values are escaped to reduce formula-injection risk. Exports are generated in the browser with Blob URLs; no route handler or server action is used.

## Static-export and architecture notes

- Route: thin `"use client"` wrapper at `src/app/compliance-center/page.tsx`; no `useSearchParams`, route handlers, or server actions are used, so `next.config.ts` static export remains valid.
- Navigation is additive in `src/components/site-header.tsx` and `src/components/command-palette.tsx`; command navigation uses `withBasePath()` from `src/lib/base-path.ts`.
- Data modules under `src/lib/compliance/` are client-safe and import no server APIs.
- Styling uses existing design tokens and hard-coded hex utility classes consistent with the rest of the app; no new CSS framework, chart library, or npm dependency is added.
- Responsive layouts, loading/error/empty states, filters, sorting, and `data-testid` hooks are included for browser verification.

## Verification performed

- `npx tsc --noEmit`
- `npm run lint` (0 errors; pre-existing warnings only)
- `npm run build`
- `GITHUB_PAGES=1 npm run build` (static export includes `out/compliance-center/index.html`)
- Headless browser harness at `/tmp/opencode/compliance-harness.mjs` against the static export: 29/29 checks passed for create/update, live stats, gaps, remediation, CSV download, snapshots, print report, library detail, mapping provenance, localStorage persistence, basePath navigation, desktop/mobile layout, and console errors. The harness and browser binaries live outside the repository; no npm dependency was added to the app.

No commit or deployment was made as part of Part 14.

## Known limitations

- The catalog is a representative subset, not a complete implementation of any standard.
- Statuses are self-declared; the app does not verify evidence authenticity or scope.
- Percentages are `reviewed records / catalog controls`, not compliance scores.
- `Not Applicable` still requires a documented rationale in judgment; the app records the owner and notes but cannot enforce rationale quality.
- Cross-mappings are indicative references, not official equivalence determinations.
- Local storage is browser/device-specific and can be cleared by the user or browser.
- Remote sync requires the migration, valid public Supabase env vars, and an authenticated session.
- Printing a report creates a non-official summary, not an audit report or certificate.

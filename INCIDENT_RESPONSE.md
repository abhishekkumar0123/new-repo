# Part 15 — Security Incident Response & SOC Playbook Center

Route: `/incident-response` (GitHub Pages: `/new-repo/incident-response/`)

A local-first, defensive SOC workspace for recording security incidents, following ten general
response playbooks, preserving an investigation timeline, and handing indicators off to the
project's existing investigation modules.

## Implemented features

### Incident dashboard

All values are computed from stored incident, timeline, and checklist records. There are no
seeded incidents, sample counters, or simulated live feeds.

- Total incidents, open incidents (every status except `Closed`), investigating incidents,
  resolved (`Closed`) incidents, and Critical + High counts.
- Severity, status, and category distributions with proportional bars.
- Recent activity from actual timeline entries, with links back to the associated incident.
- Open Critical/High priority queue derived from stored severity and status fields.

### Incident management

- Create, edit, delete, search, filter, sort, and paginate incidents.
- Fields: incident ID, title, description, category, severity, status, detection source,
  affected assets, IPs, domains, URLs, hashes, CVEs, assigned analyst, timestamps,
  investigation notes, resolution summary, and primary playbook.
- Exact severities: `Critical`, `High`, `Medium`, `Low`.
- Exact statuses: `New`, `Investigating`, `Contained`, `Eradicated`, `Recovered`, `Closed`.
- Status changes create a timeline entry from the recorded transition.
- Incident creation also records `Creation` and, when supplied, `Detection` timeline entries.

### Ten SOC playbooks

Playbooks cover phishing email investigation, malware infection, ransomware, brute force,
suspicious login, account compromise, data exfiltration, suspicious network traffic, web
application attacks, and vulnerability exploitation. Each includes overview, detection
indicators, initial triage, investigation checklist, evidence collection, containment,
eradication, recovery, post-incident review, MITRE ATT&CK references, tools, and references.

Playbook content is explicitly **general guidance**, not a verified finding. It does not replace
organizational policy, legal review, or an approved change process.

### Interactive response workflow

When an incident is selected, each playbook checklist can be marked complete, annotated with
analyst notes, timestamped, reset, and tracked by percentage and remaining steps. Without a
selected incident, playbooks remain readable guidance and are intentionally non-interactive.

### Investigation timeline

Each incident has a chronological timeline supporting creation, detection, observation,
investigation, containment, recovery, resolution, and general note entries. Analysts can add
entries with a type, author, occurrence time, and note. Notes render as plain text.

### IOC correlation

Associated indicators come from structured incident fields. Additional candidate indicators are
detected in incident notes and timeline notes and are clearly labeled unverified. Each value
links to the correct existing module; this feature performs no lookups itself:

- IP → `/ip-reputation?ip=…`, `/ioc-enrichment?ioc=…`, `/threat-intelligence?q=…`
- Domain → `/domain-intelligence?domain=…`, `/ioc-enrichment?ioc=…`, `/threat-intelligence?q=…`
- URL → `/url-analyzer?url=…`, `/ioc-enrichment?ioc=…`, `/threat-intelligence?q=…`
- Hash → `/hash-lookup?hash=…`, `/ioc-enrichment?ioc=…`, `/threat-intelligence?q=…`
- CVE → `/vulnerabilities?q=…`, `/threat-intelligence?q=…`

CVE links use the CVE Explorer query parameter rather than a dynamic detail route, because the
static export only pre-renders a fixed set of clean CVE paths.

### MITRE ATT&CK mapping

Technique names, tactics, sub-techniques, and IDs were verified against the official MITRE
ATT&CK Enterprise STIX dataset (`attack-stix-data`, collection modified `2026-11-05`) and the
ATT&CK website (`v20.1`, October 2026 release). References are descriptive only: presence in a
playbook never asserts that a technique was observed in an incident.

Sources:

- https://attack.mitre.org/versions/v20/
- https://github.com/mitre-attack/attack-stix-data/tree/master/enterprise-attack

## Storage and sync

- **All visitors:** records are validated with zod and stored in `localStorage` under
  `incident-response:center:v1`. A failed write is reported and the current session remains usable.
- **Signed-in visitors:** if Supabase is configured, records are loaded from three per-user tables,
  merged with local records by ID, and subsequent changes are upserted/deleted through the existing
  browser Supabase client. Sync failure leaves the local copy intact and shows a notice.
- **Anonymous or unconfigured Supabase:** clearly reported; local storage remains active.

New tables:

- `public.security_incidents`
- `public.security_incident_timeline`
- `public.security_incident_checklists`

All are scoped with `auth.uid()`-based Row Level Security policies: select, insert, update, and
delete for `authenticated`; no `anon` grants. Migration:
`supabase/migrations/202611260002_incident_response_center.sql`.

## Security posture

- Input is validated before local or remote storage; list fields have item and length limits.
- Incident notes, timeline notes, and detected indicators are untrusted and rendered as text.
  No `dangerouslySetInnerHTML` is used.
- Indicator values are URL-encoded before module handoff.
- No credentials, API keys, tokens, or secrets are displayed or stored by this feature.
- No malware or exploit code runs. No automatic blocking, unauthorized access, destructive
  action, or modification of external systems occurs. All response steps are informational.
- The page is fully client-side and uses `next/link` with base-path-less hrefs; no API routes,
  server actions, or query-string synchronization are introduced, so GitHub Pages static export
  remains valid.

## Known limitations

- Checklist progress is tied to an incident and playbook; guidance-only steps are not tracked
  without a selected incident.
- Supabase sync requires the application's existing public URL/anon-key configuration, a signed-in
  user, and the Part 15 migration applied. Local storage is the fallback in every other case.
- IOC candidates found in notes are regex-based hints, not verified intelligence. Analysts must
  confirm them in the existing investigation modules.
- MITRE mappings are playbook-level descriptive references. The tool does not infer an incident's
  techniques automatically.
- No evidence files, packet captures, malware samples, or external case-management systems are
  integrated by this part.

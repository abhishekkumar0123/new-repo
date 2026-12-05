# Part 13 — Attack Surface Management Dashboard

Route: `/attack-surface`

## Purpose

The Attack Surface Management (ASM) dashboard provides passive, evidence-only external asset visibility for a domain the user owns or is authorized to assess. It normalizes observations from existing OSINT integrations into an asset inventory, exposure findings, an interactive relationship graph, and investigation links into the existing security modules.

It is deliberately **not** a scanner. No port scans, HTTP probes, banner grabs, exploitation attempts, brute forcing, or intrusive requests are performed against discovered assets.

## Workflow

1. Enter a domain you own or are authorized to assess.
2. Explicitly confirm authorization.
3. Validate the domain format using the existing `extractDomain()` bounds plus stricter DNS label checks.
4. Query existing passive integrations: DNS over HTTPS, RDAP, and Certificate Transparency.
5. Normalize assets: root domain, in-scope subdomains, associated DNS targets, resolved IPs, certificates, and DNS-derived technology hints.
6. Correlate only explicit CVE identifiers found in collected evidence with NVD, EPSS, and CISA KEV.
7. Attribute every asset, finding, and source status to the source that produced it.
8. Open detailed investigations in Domain Intelligence, IP Reputation, Certificate Inspector, CVE Explorer, IOC Enrichment, or Threat Intelligence.

## Features

- **Asset discovery**: root domain, CT-observed subdomains, CNAME/MX/NS/PTR targets, A/AAAA addresses, CT certificates, and conservative DNS provider hints.
- **Asset inventory**: search, type/risk/source filters, sorting, pagination, first/last seen dates when available, risk labels, status, CVE references, and asset detail drawers.
- **Exposure dashboard**: risk distribution, high-risk assets, certificate validity windows, DNS-derived service hints, suspicious-name review candidates, DNS configuration observations, and KEV-linked CVE references.
- **Relationship graph**: custom SVG graph (no new dependency) connecting domains, subdomains, IPs, certificates, technologies, and CVE references, with zoom and keyboard-selectable nodes.
- **Source attribution**: per-investigation source state, scope, detail, and limitation panel.
- **Investigation links**: deep links to existing modules from each asset detail view.
- **Export**: JSON export of the current snapshot.

## Reused modules

The ASM layer reuses, rather than duplicates:

- `src/lib/cyber-intel/api/dns.ts` — Cloudflare/Google DNS-over-HTTPS JSON records.
- `src/lib/cyber-intel/api/rdap.ts` — IANA bootstrap and domain RDAP lookup.
- `src/lib/cyber-intel/api/certificate-transparency.ts` — crt.sh JSON-lines parsing, SAN extraction, certificate status.
- `src/lib/cyber-intel/api/domain-intelligence.ts` — existing orchestration and caching.
- `src/lib/cyber-intel/api/ip-reputation.ts` — validated public IP enrichment via the existing Supabase proxy.
- `src/lib/cyber-intel/api/nvd.ts`, `epss.ts`, `cisa-kev.ts` — batch CVE, exploit-probability, and known-exploited correlation.
- `src/lib/cyber-intel/api/security-news.ts` — explicit CVE identifier extraction.
- `src/lib/cyber-intel/utils/normalize.ts` — CVSS severity/score helpers.

## Source decisions

| Source | Integration | Notes |
|---|---|---|
| Cloudflare DNS JSON | Reused direct | Keyless, CORS-enabled. Resolver snapshot only; does not enumerate subdomains. |
| Google DNS JSON | Reused direct | Keyless, CORS-enabled fallback in existing helper. Resolver/cache/EDNS views vary. |
| crt.sh CT JSON | Reused direct | Keyless and CORS-enabled on successful responses; best-effort with historical/wildcard/historical entries and 5xx/429 behavior. |
| IANA RDAP bootstrap | Reused direct | CORS-enabled; routing may change. |
| Registry/RIR RDAP | Reused via existing helper | CORS varies by operator; redaction and HTTP 429 are expected and handled as unavailable/no-data. |
| IP reputation providers | Reused via existing Supabase proxy | Secrets remain server-side; missing provider data is omitted, never guessed. |
| CISA KEV | Reused via existing proxy-first helper | Official feed has no browser CORS; existing allowlisted proxy is required. Catalog membership is not asset-level proof. |
| NVD 2.0 | Reused direct | Keyless and CORS-enabled; 5 requests/30s without an API key. Only explicit CVE IDs are queried. |
| FIRST EPSS | Reused direct | Keyless and CORS-enabled; population-level probability, not severity or asset exploitation evidence. |
| AdGuard DNS JSON | Excluded | No CORS observed; redundant with Cloudflare/Google. |
| Cert Spotter | Evaluated, not integrated | Keyless tier is personal/evaluation and low-volume; commercial use needs a licensed backend integration. |
| Common Crawl | Evaluated, not integrated | Passive and keyless but historical/crawl-biased; would add another large result set without changing the core workflow. |
| Wayback CDX | Excluded | No browser CORS; would require a new proxy. |
| SecurityTrails, Shodan, Censys, VirusTotal, SecurityScorecard | Excluded | Require API keys/tokens or paid plans; unsuitable for a static browser build and no-frontend-secrets rule. |

## Risk rules

Risk is a label, not a fabricated numeric score. The dashboard assigns:

- **High** only for malicious reputation evidence, KEV-listed CVE references observed in evidence, or high/critical IP reputation from an existing enrichment provider.
- **Medium** for suspicious reputation, expiring/expired certificate records from CT dates, review-name subdomains, medium CVSS, or medium IP reputation.
- **Low** for clean/no-detection reputation, valid certificate windows, non-public DNS answers, or low/clean IP reputation.
- **Unknown** when the source did not provide enough evidence to classify exposure.

Every non-unknown asset carries a human-readable risk explanation. No CVE is assigned to an asset unless a CVE identifier was explicitly observed in that evidence path.

## Security boundaries

- User input is validated before any lookup; arbitrary URLs are never fetched.
- All upstream URLs are constructed by existing helpers against fixed known endpoints with encoded/validated hostnames.
- No active scanning, exploitation, brute forcing, or intrusive probing.
- No API keys or secrets are added to frontend environment variables.
- Private, loopback, link-local, multicast, and reserved DNS answers are tagged as non-public and excluded from internet-facing IP enrichment.
- Static export compatibility is preserved: no Next.js API routes, no server-only runtime dependencies, and no new npm dependencies.

## Known limitations

- Discovery is not exhaustive. DNS validates names already known; CT is historical and incomplete.
- Certificate Transparency records certificates, not live hosts.
- DNS results are resolver observations and can vary by cache, DNSSEC settings, EDNS client subnet, and authoritative behavior.
- RDAP does not enumerate subdomains and may be redacted, stale, or unavailable.
- Technology hints are conservative DNS naming heuristics, not verified fingerprints.
- “Exposed services” are DNS-derived hints only; no ports or banners are checked.
- KEV/EPSS/CVSS describe vulnerability intelligence, not asset-specific exploitability.
- Public keyless APIs are best-effort and rate-limited; unavailable sources degrade to explicit no-data/unavailable states.

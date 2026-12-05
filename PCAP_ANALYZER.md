# Part 17 — Network Traffic & PCAP Analyzer

Route: `/pcap-analyzer` (GitHub Pages: `/new-repo/pcap-analyzer/`)

A browser-only, offline packet-inspection workspace for defensive triage. Captures are decoded
locally with a bounded `DataView` parser; no capture bytes are uploaded, persisted, executed, or
sent to a third-party service. All statistics, flows, DNS records, and findings are derived only
from the loaded file or the explicitly labelled simulated sample.

## Features implemented

### Capture ingestion

- Drag-and-drop and file-picker upload for `.pcap`, `.pcapng`, and `.cap` files.
- Header validation before reading the whole file, with distinct errors for unsupported magic,
  truncated classic headers, invalid PCAPNG byte order, empty files, and unsupported extensions.
- File-read and decode progress indicators plus a visible parse-status line.
- Safe bounds: 25 MB per file, 65,535 bytes per packet, and 50,000 decoded packets.
- Parse issues are listed with record numbers; errors can be cleared and the workspace reset.
- Downloadable deterministic sample PCAP and PCAPNG files, plus one-click loading. Both are
  labelled `SIMULATED LAB CAPTURE`, while user files are labelled `UPLOADED CAPTURE · LOCAL ONLY`.

### Packet explorer

- Columns for number, timestamp, source/destination IP and port, protocol, length, TCP flags, and
  human-readable summary.
- Full-text search across addresses, ports, flags, layers, DNS names, HTTP paths, TLS SNI, and
  warnings.
- Filters for protocol, source IP, destination IP, source/destination port, and time range.
- Sortable columns, 15-row pagination, and a detail modal with normalized fields, parsed layer
  chain, TCP/UDP/DNS/HTTP/TLS/ICMP/ARP/DHCP details, investigation links, and the first 256 raw
  bytes in hex.

### Protocol analytics and flows

- Protocol distribution by packet count and byte count, top communicating IPs, top ports, an
  adaptive traffic timeline, and TCP/UDP/ICMP flow counts.
- Directional 5-tuple flow aggregation with packet/byte totals, first/last seen, inferred state
  (`SYN observed`, `Handshake in progress`, `Established`, `FIN/RST observed`, UDP/ICMP/ARP
  exchange), flags, and observed DNS/HTTP/TLS metadata.
- Flow detail view with supporting packet buttons and handoff links to the existing IP Reputation,
  IOC Enrichment, Threat Intelligence, and Incident Response modules.

### Defensive heuristics

Eight transparent pattern checks run against the loaded capture only:

1. Unusual destination port activity — ports outside the lab's common-service baseline.
2. Repeated TCP connection attempts — repeated SYN-only packets without an established session.
3. Possible port scanning pattern — one source contacting many addresses or ports.
4. Unexpected traffic volume for one flow — volume relative to the current capture only.
5. Suspicious DNS query pattern — high-frequency, NXDOMAIN, long-label, or broad subdomain sets.
6. Unusual outbound connection pattern — private-source to non-private destinations on odd ports.
7. Potential cleartext credential exposure indicator — metadata or cleartext service ports only.
8. Unusual ICMP activity — volume, destination spread, echo requests, or oversized payloads.

Every finding includes severity, confidence, the reason it matched, supporting evidence, linked
packet numbers and flows, three investigation steps, a limitation statement, and verified MITRE
ATT&CK references where reliable. Findings are explicitly **heuristic observations, not confirmed
attacks**, and require corroboration before any response action.

### DNS investigation

- Aggregates query and response counts, query types, response codes, answers, and observation
  windows by lowercase domain/type pair.
- Searchable table, record detail with clickable supporting packets, and direct links to Domain
  Intelligence, URL Analyzer, IOC Enrichment, and Threat Intelligence.

### Exports and report

- CSV and JSON export of the currently filtered packet view, CSV/JSON for all flows and findings,
  and DNS CSV. CSV files are UTF-8 BOM-prefixed and reuse Part 16's `safeCsvCell()` guard against
  spreadsheet formula injection.
- Self-contained printable HTML report with summary metrics, protocol distribution, top IPs, flow
  summary, findings, DNS records, parse issues, and a print button. The report contains no external
  assets and escapes all untrusted values.

## Parser scope

| Area | Support |
| --- | --- |
| Classic PCAP | Little- and big-endian, microsecond and nanosecond magic variants |
| PCAPNG | Section Header, Interface Description, Enhanced Packet, and Simple Packet blocks; `if_tsresol` option is read |
| Link types | Ethernet (including single/double 802.1Q), raw IP, loopback, Linux cooked and cooked v2 |
| Network | IPv4 and IPv6, including common IPv6 extension headers |
| Transport | TCP, UDP, ICMP, ARP |
| Application metadata | DNS question/answer decoding, HTTP request/response headers, TLS record/handshake metadata, DHCP/BOOTP options |
| Unknown data | Reported as an issue or warning; raw bytes remain available in packet detail |

This is a defensive metadata decoder, not a full Wireshark-compatible dissector. It does not
reassemble TCP streams, decrypt TLS, follow DNS over HTTPS, reconstruct files, or execute payloads.
Supported PCAPNG coverage is limited to the block types above; other blocks are skipped safely.

## Security and privacy

- Parsing uses only `ArrayBuffer`/`DataView` in the browser. No `fetch`, upload endpoint, WebSocket,
  backend, or paid enrichment service is introduced.
- Capture bytes are kept only in component memory for the current session. There is no
  `localStorage`, Supabase table, or server persistence for Part 17.
- Untrusted values render as React text. The printable report HTML escapes all interpolated values.
- CSV exports neutralize formula-leading cells (`=`, `+`, `-`, `@`, and control whitespace) and
  quote all cells.
- Sample traffic is generated locally from fictional events using private, loopback, and RFC 5737
  documentation addresses. It contains no real credentials or external traffic.
- Links to existing modules and MITRE ATT&CK are plain navigations opened only by user action.
- No credentials, API keys, tokens, or malware samples are added.

## Files created

- `src/app/pcap-analyzer/page.tsx`
- `src/components/pcap/pcap-analyzer.tsx`
- `src/lib/pcap/types.ts`
- `src/lib/pcap/parser.ts`
- `src/lib/pcap/analytics.ts`
- `src/lib/pcap/detections.ts`
- `src/lib/pcap/sample.ts`
- `src/lib/pcap/export.ts`
- `src/lib/pcap/integrations.ts`
- `PCAP_ANALYZER.md`

## Files modified

- `src/components/site-header.tsx` — add `/pcap-analyzer` navigation entry.
- `src/components/command-palette.tsx` — add Network Traffic & PCAP Analyzer command.

No package dependency, Supabase migration, or backend configuration was changed for Part 17.

## Verification results

- `npx tsc --noEmit`: pass.
- `npm run lint`: 0 errors; only pre-existing repository warnings.
- `npm run build`: pass, `/pcap-analyzer` statically generated.
- `GITHUB_PAGES=1 npm run build`: pass, static export generated with basePath `/new-repo`.
- Part 17 browser harness: 84/84 checks passed. Covered sample downloads/load, upload of generated
  PCAP and PCAPNG, malformed/unsupported/truncated/oversized files, packet search/filters/sort/
  pagination/detail views, protocol stats, flows, all eight findings, DNS links, all exports, CSV
  formula-injection neutralization, printable report, a 1,200-packet capture (~0.4 s), no external
  requests, and no page/console errors.
- Part 15 harness: 46/46 passed.
- Part 14 compliance harness: 29/29 passed.
- Part 16 harness: 62/62 passed.
- Static route regression: 22/22 non-baseline routes healthy, including `/pcap-analyzer/`; only the
  pre-existing `/kev/` double-basePath redirect remains as a baseline exception.

## Known limitations

- The 25 MB / 50,000-packet bounds are intentional browser limits; larger captures should be split
  or filtered before analysis.
- PCAPNG support covers only the documented block types. Captures using other blocks still load,
  but those blocks are ignored with the parse result reporting only decoded packets.
- Detection thresholds are relative to the loaded capture and a small lab common-port baseline.
  They can produce both false positives and negatives and are not evidence of compromise.
- Timestamps are shown as UTC ISO strings. Simple Packet Blocks have no timestamp and are marked
  accordingly.
- MITRE technique labels follow Enterprise ATT&CK v20.1, where older tactic names may appear as
  `Stealth` rather than `Defense Evasion`.
- Pre-existing baseline issues remain unrelated to this part: `/kev/` double-basePath redirect and
  intermittent `/network-topology/` React error `#418`.

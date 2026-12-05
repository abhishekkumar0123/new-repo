# Part 18 — Digital Forensics Investigation Lab

Route: `/digital-forensics` (GitHub Pages: `/new-repo/digital-forensics/`)

A browser-local investigation workspace for educational digital-forensics workflows. Cases, evidence metadata,
observations, custody entries, parsed artifact events, and reports are constructed only from records entered in this
browser or from the explicitly labelled simulated case. Uploaded bytes are read into memory for hashing and bounded
metadata inspection, then discarded. Nothing is uploaded, executed, persisted as file content, or sent to a third
party automatically.

## Features implemented

### Case and evidence management

- Create, search, sort, and filter cases locally; open a case to edit status, priority, examiner, and notes.
- Add analyst observations with explicit source references; observations participate in timeline reconstruction.
- Create evidence records from a locally hashed upload or from a manually recorded SHA-256 value.
- Re-upload a file and compare its locally computed SHA-256 with an evidence record. A match proves only that the
  observed bytes matched at that check.
- Evidence inventory, detail view, JSON bundle, and formula-injection-safe CSV exports.
- A clearly labelled simulated case with fictional people, hosts, timestamps, downloads, custody entries, and hashes.

### Local file and image metadata analysis

- Web Crypto SHA-256 over bytes held only in browser memory.
- File size (25 MB), artifact text (8 MB), and record-count bounds to prevent accidental large allocations.
- Magic-byte signature detection for images, PDFs, archives, executables, SQLite, OLE, XML, and HTML.
- Separate display of the File API filesystem modified time and embedded metadata. The UI explicitly labels the
  former as filesystem data and the latter as producer-controlled metadata.
- Bounded JPEG segment walking, PNG chunk walking, WebP RIFF chunk walking, TIFF IFD parsing, GIF/BMP dimensions,
  common EXIF fields, camera properties, and EXIF GPS when present.
- Best-effort uncompressed PDF `Info` dictionary and XMP-marker inspection. Compressed object streams, signatures,
  and page content are not parsed.
- Sanitized text display, extension/signature mismatch notes, parser warnings, and visible limitations.

### Artifact parsing and timeline reconstruction

- Browser-history, download-history, cookie-metadata, Windows event XML, Linux auth/syslog, CSV, JSON/JSONL, and
  generic application-log exports are parsed locally.
- Common Chromium, Unix-epoch, ISO, and syslog timestamp formats are normalized for sorting. Raw values, inferred
  timezone, and uncertainty remain visible for every chronological event.
- Cookie values are redacted. SQLite databases, binary EVTX, IndexedDB, encrypted cookie values, Safari binary plists,
  disk images, memory images, and deleted files are explicitly unsupported.
- Timeline merges acquisition, filesystem, embedded EXIF/PDF, custody, observations, and parsed artifact events.
- Date, category, and text filters; chronological sorting; category counts; filtered CSV export.

### Custody and reporting

- Append-only custody records with no inline edit or delete control.
- Each record stores a canonical-field SHA-256 and references the previous record hash; local verification recomputes
  the chain and reports issues.
- The UI states that this local hash chain is not legally admissible and does not independently verify identity or
  clock accuracy.
- Self-contained printable HTML report, JSON bundle, and case/evidence/custody/timeline CSV exports. Generated HTML
  escapes all displayed values; CSV cells are neutralized against spreadsheet formula injection.

## Reuse and integrations

Part 18 reuses existing repository functionality without duplicating it:

- `safeCsvCell()` and `downloadText()` from the SIEM analyzer export helpers.
- Manual navigation links to Hash Lookup & Malware Intelligence, IOC Enrichment, Threat Intelligence, Incident
  Response, SIEM Analyzer, PCAP Analyzer, and URL Analyzer.
- Existing UI primitives (`Button`, `Input`, `Textarea`, `Badge`, `Modal`), design tokens, and static-route patterns.
- Next.js `Link` and the existing basePath configuration; no custom router or server API is introduced.

Hash and artifact handoff links are navigations only. No hash, file, or metadata is transmitted automatically.

## Privacy and storage boundary

- `localStorage` key: `forensics:lab:v1`, validated with zod on read and write.
- Stored data: bounded case, observation, evidence-metadata, custody, and analysis snapshots only.
- Never stored: uploaded file bytes, raw artifact content, parsed field values beyond bounded event snapshots, cookies,
  credentials, or Supabase rows.
- No Supabase client, migrations, credentials, API keys, paid services, or runtime dependencies were added.
- Web Crypto requires a secure context. `localhost` and HTTPS GitHub Pages qualify; opening exported static files over
  `file://` may not provide `crypto.subtle`.

## Scope and limitations

Browser-based inspection provides educational metadata and locally computed hashes only. It is not disk imaging,
deleted-file recovery, memory acquisition, or a full forensic suite. A hash proves byte-for-byte comparison within
the observed data, not authenticity, origin, legal admissibility, or absence of manipulation. Missing EXIF does not
prove removal, file signatures are not proof of content validity, and producer-controlled timestamps require
corroboration.

## Files added

- `src/app/digital-forensics/page.tsx`
- `src/components/forensics/forensics-lab.tsx`
- `src/lib/forensics/types.ts`
- `src/lib/forensics/hash.ts`
- `src/lib/forensics/metadata.ts`
- `src/lib/forensics/artifacts.ts`
- `src/lib/forensics/storage.ts`
- `src/lib/forensics/custody.ts`
- `src/lib/forensics/sample.ts`
- `src/lib/forensics/timeline.ts`
- `src/lib/forensics/integrations.ts`
- `src/lib/forensics/export.ts`
- `DIGITAL_FORENSICS.md`

## Files modified

- `src/components/site-header.tsx` — added the Digital Forensics navigation entry.
- `src/components/command-palette.tsx` — added the Digital Forensics command.

## Verification

Run from the repository root:

```bash
npx tsc --noEmit
npm run lint
npm run build
GITHUB_PAGES=1 npm run build
```

Browser verification covers simulated-case loading and downloads, file/evidence upload and local SHA-256, PNG/JPEG/PDF
and signature fixtures, malformed and oversized files, artifact parsing and cookie redaction, timeline sorting,
filtering, and export, manual hash entry, hash verification, append-only custody and chain verification, module links,
local-only storage, no external requests, and static-export route rendering with `/new-repo/digital-forensics/`.

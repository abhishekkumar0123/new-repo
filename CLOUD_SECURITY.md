# Cloud Security Posture Analyzer

Route: `/cloud-security`

The Cloud Security Posture Analyzer is an **offline configuration review workspace**. It parses a JSON document supplied by the visitor, applies deterministic heuristic rules, and records structured findings for study and remediation tracking.

## Scope and safety boundary

This module **does not**:

- authenticate to AWS, Azure, or Google Cloud;
- ask for or store root credentials, access keys, service principals, or API tokens;
- call cloud provider APIs or third-party scanning services;
- scan an account, subscription, project, or network;
- change, create, or delete any cloud resource;
- issue audit reports, certifications, or attestations;
- claim that a finding is verified against live infrastructure.

Every result is explicitly a configuration observation from the supplied document. Missing fields are reported as “not present in supplied configuration”, not as proof that a control is disabled in the real environment.

## How to use it

1. Open **Analyzer**.
2. Paste a JSON configuration document, upload a `.json` file, or load the clearly labelled illustrative sample.
3. Select **Analyze configuration**.
4. Review findings, then use **Findings** for search/filter/sort/pagination and **Remediation** for status, owner, and notes.
5. Export a CSV or text report when needed.

Each new analysis **replaces the current finding set** so that stale results do not accumulate. Run metadata is retained in **Dashboard** → Recent analysis runs.

### Supported document shapes

The analyzer recognizes records in a top-level array, an object collection, or nested collection. Recognized records include:

- AWS S3 buckets, IAM policies, security groups, and CloudTrail trails;
- Azure storage accounts, role definitions, and network security groups;
- GCP Cloud Storage buckets, IAM bindings, and VPC firewall rules.

Records are classified by explicit provider/kind fields where present, otherwise by characteristic configuration keys. Unrecognized records are ignored and reported as a warning.

### Input limits

| Limit | Value |
| --- | --- |
| Input size | 512 KiB |
| JSON nodes | 20,000 |
| Nesting depth | 40 |
| String length | 20,000 characters |
| Key length | 200 characters |
| Upload type | `.json` or `application/json` |

`JSON.parse` is used instead of code evaluation. `__proto__`, `constructor`, and `prototype` keys are ignored. Credential-shaped strings are redacted from evidence, and a warning is shown if possible key material is detected. No raw uploaded JSON is written to browser storage or Supabase.

## Detection coverage

Rules are grouped into the requested categories:

- Public Access
- IAM & Permissions
- Excessive Permissions
- Encryption
- Logging & Monitoring
- Network Security
- Weak Configuration

Each finding contains a stable rule ID, resource name, provider, category, severity, redacted evidence, plain-language explanation, suggested remediation, official references, and indicative framework references. Severities are heuristic: Critical is reserved for patterns such as public administrative access, full wildcard permissions, or credential-shaped material.

The illustrative sample is synthetic and hand-written. It is not live data and must not be presented as a real assessment.

## Framework mappings

Framework references are **indicative study aids only**:

- **CIS**: benchmark family is named, but control numbers are intentionally omitted because they vary by provider benchmark and version.
- **NIST CSF 2.0**: function/category-level orientation only.
- **ISO/IEC 27001:2022**: broad Annex A orientation only.
- **SOC 2**: broad Common Criteria orientation only.
- **Provider guidance**: official AWS, Azure, and GCP documentation links.

No mapping in this module is a formal control mapping, audit conclusion, certification, or attestation. See `src/lib/cloud/frameworks.ts` for the source catalog and caveat text.

## Integrations

Integration cards link to existing portfolio modules:

- Compliance Center — record self-assessments and remediation tasks.
- Incident Response — open an investigation when follow-up is needed.
- SIEM Analyzer — search local logs for related activity.
- Attack Surface and PCAP Analyzer — review exposure and traffic context.
- Vulnerability Explorer — review related public vulnerability intelligence.

Links are navigation only. No finding is transmitted, no ticket is created, and no remote module is modified.

## Persistence

- **Anonymous visitors**: browser `localStorage` key `cloud-security:state:v1`.
- **Signed-in visitors**: Supabase tables `cloud_posture_findings` and `cloud_posture_runs`.

Supabase rows are scoped by `user_id = auth.uid()` with RLS enabled for select/insert/update/delete. Default anonymous grants are revoked. All values are validated with zod before local write or remote upsert. Remote records are authoritative after sign-in; local records from an anonymous session are intentionally not merged to avoid resurrecting deleted records. This is a deliberate last-write/sync limitation rather than multi-device conflict resolution.

Storage contains only structured finding metadata, run summaries, status, owner, and reviewer notes. It does not contain uploaded configuration, secrets, provider tokens, or scan results.

## Static export

The module is fully client-side and compatible with `output: "export"` and GitHub Pages. There are no server API routes and no runtime secret requirements. Supabase sync is optional and activates only when public environment variables are configured and the visitor signs in through the existing site auth flow.

## Known limitations

- Heuristic detection can produce false positives and false negatives.
- Missing fields are not equivalent to verified disabled controls.
- Provider defaults differ by service, region, account policy, and configuration history.
- The analyzer does not evaluate effective permissions, resource relationships, encryption key policies, or live network reachability.
- No CIS control numbers, NIST conformance levels, ISO certification claims, or SOC 2 attestations are produced.
- Bulk remote sync is chunked but still depends on the signed-in user's Supabase limits and network availability.

# Security Learning & Certification Planner

Route: `/security-learning`

This hub is a **self-directed study workspace**. It organizes free, official learning material into sequenced paths, records quiz and lab practice, and generates a personal study schedule. Progress is self-reported and is not an academic record, certification status, or proof of exam completion.

## Scope and safety boundary

This module **does not**:

- award, renew, verify, or simulate certification exams;
- claim that studying a path makes a visitor exam-ready;
- execute shell commands, scans, exploitation, adversary emulation, or cloud changes;
- contact live systems as part of a lab;
- collect credentials, personal documents, or exam result evidence;
- replace official exam objectives, vendor documentation, or an employer's training records.

Every lab is a **checklist for reasoning over supplied examples**. Every framework or certification note is a study aid; the linked official page is authoritative.

## Catalog

| Item | Count | Notes |
| --- | --- | --- |
| Learning paths | 11 | Sequenced study maps with objectives, exercises, tools, and resources |
| Lessons | 44 | Each has an ID, order, time estimate, outcomes, exercises, and official links |
| Certifications | 12 | CompTIA, Cisco, Microsoft, AWS, Google Cloud, EC-Council, GIAC |
| Quiz questions | 43 | Original multiple-choice questions across 14 topics |
| Simulated labs | 8 | Linux, networking, logs, IOC/CVE, detection, IR, MITRE, PCAP |
| Resources | 35 | Free-first, official vendor, standards body, or project documentation |

### Learning paths

1. Cybersecurity Foundations
2. Linux Fundamentals
3. Networking Essentials
4. Web Application Security
5. Cloud Security Fundamentals
6. SOC & Blue Team Operations
7. Digital Forensics
8. Incident Response
9. Offensive Security Basics
10. Detection Engineering
11. GRC & Risk

Path sequencing is advisory. Each path links to relevant quiz topics, simulated labs, certifications, and free-first resources. Dashboard progress is calculated only from records saved by the visitor.

## Certification library

Certification entries link to official vendor pages and separately list free preparation resources. **Every listed exam is paid.** Free objectives, documentation, and introductory learning do not include exam fees.

The library deliberately distinguishes:

- **Free** — free official documentation or learning content.
- **Free with optional paid content** — a free tier exists, but some paths or subscriptions are paid.
- **Paid exam** — certification assessment requires payment.

Time-sensitive details are stated as study cautions rather than guarantees:

- CompTIA Security+ guidance recommends checking the current version; V7 retirement dates are published for 2026, so V8 should be confirmed on the official page.
- Microsoft AZ-500 was retired on 2026-08-31. SC-500, Cloud and AI Security Engineer Associate, is shown as the current successor.
- Microsoft SC-200 exam details, passing score, and renewal requirements must be confirmed on the official certification page.
- GIAC URLs use the singular `/certification/` path.
- EC-Council, NVD, and CISA pages may block automated clients but remain valid browser destinations.

No price, passing score, renewal status, or exam version is presented as verified live data. The official link governs.

## Quiz engine

Quizzes are original portfolio-authored MCQs. Each question has a difficulty, one correct answer, per-answer feedback, and a plain-language explanation. Visitors choose a topic and difficulty, submit answers, see a scored result, review explanations, and retake the quiz.

Quiz attempts store the topic, related path, difficulty, answer map, score, and timestamp. The dashboard reports attempts, answer count, and accuracy. These values measure completed practice, not competence or exam readiness.

## Simulated labs

Labs are safe reasoning exercises for:

- Linux filesystem and permission interpretation
- Network flow and port reasoning
- Log triage and correlation
- IOC and CVE prioritization
- Detection rule field and test-case reasoning
- Incident timeline and handoff writing
- MITRE ATT&CK technique mapping
- PCAP metadata interpretation

No lab executes commands or contacts external systems. Each lab states its safety boundary, expected observations, tools, resources, and completion steps. Checking a step records self-completion only; it does not validate the answer or prove practical skill.

## Study planner

The planner builds suggested tasks from selected path lessons, labs, quiz topics, and certification preparation resources. It respects the chosen hours per week and week count, clamps unrealistic input, and limits plans to 500 tasks. Due dates are planning suggestions, not enrolment deadlines.

Visitors can complete tasks, delete a plan, add goals, and see planner progress on the dashboard. No calendar invitation, email, reminder, or external account is created.

## Persistence

- **Anonymous visitors**: browser `localStorage` key `security-learning:state:v1`.
- **Signed-in visitors**: one Supabase `learning_hub_state` row per user.

The Supabase payload is a single validated JSON object containing lesson progress, quiz attempts, lab progress, planners, goals, and activity dates. RLS restricts all operations to `user_id = auth.uid()`, default anonymous grants are revoked, and a database check function enforces structure and size limits. No raw personal documents, credentials, exam results, or lab execution logs are stored.

Remote state is authoritative after sign-in and is not merged with anonymous local data; this avoids resurrecting progress intentionally cleared on another device. This is a documented last-write/sync limitation, not multi-device conflict resolution. Remote writes are serialized so a slower earlier request cannot overwrite newer progress.

## Static export

The module is fully client-side and compatible with `output: "export"` and GitHub Pages. There are no server API routes and no runtime secrets. Supabase sync activates only when public environment variables are configured and the visitor signs in through the existing site auth flow.

## Known limitations

- Progress is self-reported and cannot verify knowledge, lab performance, or certification status.
- Quiz questions are educational examples, not exam simulations or copied vendor questions.
- Resource availability, exam pricing, versions, and renewal rules can change; official pages are authoritative.
- The planner provides suggested pacing only and does not adapt to assessment results.
- Browser storage can be cleared or blocked. Signed-in sync depends on Supabase availability and configuration.
- This hub does not integrate with the CMS `certifications` table, which powers the homepage credentials display; the two serve different purposes.

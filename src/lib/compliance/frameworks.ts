import type { ComplianceFramework } from "./types";

/**
 * Public, non-normative summaries only. Control text is paraphrased, shortened,
 * or expressed as an app-authored check. No full standard text is reproduced.
 * Always consult the linked official source for authoritative requirements.
 */
export const COMPLIANCE_FRAMEWORKS: ComplianceFramework[] = [
  {
    id: "nist-csf-2-0",
    name: "NIST Cybersecurity Framework 2.0",
    shortName: "NIST CSF 2.0",
    version: "2.0 (February 2024)",
    publisher: "National Institute of Standards and Technology (NIST)",
    purpose:
      "A voluntary, outcome-based framework for managing cybersecurity risk across an organization, including governance and supply-chain risk.",
    scope:
      "Any organization; the Core is organized as Govern, Identify, Protect, Detect, Respond, and Recover outcomes. It does not prescribe a specific control implementation.",
    caveat:
      "NIST CSF 2.0 is US Government work and is generally public domain. Outcome statements here are shortened paraphrases; Implementation Examples and Informative References are not requirements.",
    officialReferences: [
      {
        label: "NIST CSF 2.0 (CSWP 29)",
        url: "https://doi.org/10.6028/NIST.CSWP.29",
      },
      {
        label: "NIST Cybersecurity Framework home",
        url: "https://www.nist.gov/cyberframework",
      },
      {
        label: "CSF 2.0 Informative References",
        url: "https://www.nist.gov/cyberframework/informative-references",
      },
    ],
    categories: [
      {
        id: "gv",
        name: "GOVERN (GV)",
        description:
          "Cybersecurity risk strategy, expectations, roles, policy, and oversight are established and managed.",
        controls: [
          {
            id: "GV.RR-01",
            name: "Leadership accountability and culture",
            summary:
              "Organizational leadership is accountable for cybersecurity risk and promotes a risk-aware, ethical culture.",
            suggestedCheck:
              "Record who owns cybersecurity risk, where responsibility is documented, and how leadership reviews it.",
            category: "GOVERN (GV)",
          },
          {
            id: "GV.SC-04",
            name: "Supplier criticality",
            summary:
              "Suppliers and third parties are identified and prioritized by criticality.",
            suggestedCheck:
              "Keep a supplier register with criticality ratings and review high-criticality relationships periodically.",
            category: "GOVERN (GV)",
          },
        ],
      },
      {
        id: "id",
        name: "IDENTIFY (ID)",
        description:
          "Assets, data, dependencies, and risk are understood so that protection decisions are risk-informed.",
        controls: [
          {
            id: "ID.AM-01",
            name: "Hardware inventory",
            summary:
              "Inventories of managed hardware are maintained.",
            suggestedCheck:
              "Document a current asset inventory with owner, location, and review date for each critical asset.",
            category: "IDENTIFY (ID)",
          },
          {
            id: "ID.AM-05",
            name: "Asset prioritization",
            summary:
              "Assets are prioritized by classification, criticality, resources, and mission impact.",
            suggestedCheck:
              "Assign a criticality/classification label to each in-scope asset and record the rationale.",
            category: "IDENTIFY (ID)",
          },
        ],
      },
      {
        id: "pr",
        name: "PROTECT (PR)",
        description:
          "Safeguards manage identity, access, data, platforms, and resilient technology.",
        controls: [
          {
            id: "PR.AA-01",
            name: "Identity and credential management",
            summary:
              "Identities and credentials for authorized users, services, and hardware are managed.",
            suggestedCheck:
              "Review account provisioning, privileged access, service credentials, and removal of stale accounts.",
            category: "PROTECT (PR)",
          },
          {
            id: "PR.DS-01",
            name: "Data-at-rest protection",
            summary:
              "Confidentiality, integrity, and availability of data at rest are protected.",
            suggestedCheck:
              "Record where sensitive data is stored, how it is encrypted or access-controlled, and how integrity is checked.",
            category: "PROTECT (PR)",
          },
        ],
      },
      {
        id: "de",
        name: "DETECT (DE)",
        description:
          "Events and anomalies are monitored, analyzed, and understood.",
        controls: [
          {
            id: "DE.CM-01",
            name: "Network monitoring",
            summary:
              "Networks and network services are monitored to find potentially adverse events.",
            suggestedCheck:
              "List monitored network sources, alert routes, and evidence that reviews actually occur.",
            category: "DETECT (DE)",
          },
          {
            id: "DE.AE-03",
            name: "Correlation of events",
            summary:
              "Information is correlated from multiple sources.",
            suggestedCheck:
              "Describe which logs are combined, correlation rules in use, and how alerts reach analysts.",
            category: "DETECT (DE)",
          },
        ],
      },
      {
        id: "rs",
        name: "RESPOND (RS)",
        description:
          "Incidents are analyzed, contained, reported, and coordinated with relevant parties.",
        controls: [
          {
            id: "RS.MA-01",
            name: "Incident plan execution",
            summary:
              "The incident response plan is executed and coordinated with relevant third parties once an incident is declared.",
            suggestedCheck:
              "Retain an incident exercise or case record showing roles, communications, and third-party coordination.",
            category: "RESPOND (RS)",
          },
        ],
      },
      {
        id: "rc",
        name: "RECOVER (RC)",
        description:
          "Recovery planning and improvements restore capabilities after an incident.",
        controls: [
          {
            id: "RC.RP-01",
            name: "Recovery plan execution",
            summary:
              "The recovery portion of the incident response plan is executed once initiated.",
            suggestedCheck:
              "Document a restore test, recovery owner, target system, and lessons captured from the exercise.",
            category: "RECOVER (RC)",
          },
        ],
      },
    ],
  },
  {
    id: "cis-controls-v8",
    name: "CIS Controls Version 8",
    shortName: "CIS Controls v8",
    version: "v8 (v8.1 mappings shown where available)",
    publisher: "Center for Internet Security (CIS)",
    purpose:
      "A prioritized set of defensive safeguards organized into Basic, Foundational, and Organizational groups.",
    scope:
      "Enterprise IT environments. This library summarizes the 18 Control topics, not the individual safeguards beneath them.",
    caveat:
      "CIS Controls names and safeguard text are copyrighted by CIS and licensed by CIS under CC BY-NC-ND 4.0. Only short names and non-normative paraphrases appear here; consult the official release for authoritative safeguards.",
    officialReferences: [
      { label: "CIS Controls v8", url: "https://www.cisecurity.org/controls/v8" },
      {
        label: "CIS Controls download page",
        url: "https://www.cisecurity.org/controls/download",
      },
    ],
    categories: [
      {
        id: "cis-basic",
        name: "Basic Controls (1-6)",
        description: "Asset and software inventory, data protection, account management, and secure configuration.",
        controls: [
          { id: "CIS 1", name: "Enterprise asset inventory", summary: "Maintain an inventory of enterprise assets and address unauthorized devices.", suggestedCheck: "Compare an authoritative inventory against observed managed endpoints.", category: "Basic Controls (1-6)" },
          { id: "CIS 2", name: "Software asset inventory", summary: "Maintain a software inventory and control unauthorized or unsupported software.", suggestedCheck: "Review installed software against an approved list and record exceptions.", category: "Basic Controls (1-6)" },
          { id: "CIS 3", name: "Data protection", summary: "Manage data inventory, classification, handling, retention, and disposal.", suggestedCheck: "Document data classes, storage locations, retention rules, and disposal evidence.", category: "Basic Controls (1-6)" },
          { id: "CIS 4", name: "Account management", summary: "Control account creation, assignment, review, and removal.", suggestedCheck: "Review joiner/mover/leaver records and privileged account approvals.", category: "Basic Controls (1-6)" },
          { id: "CIS 5", name: "Access management", summary: "Apply least privilege and managed authentication for users, services, and administrators.", suggestedCheck: "Sample accounts and verify that access matches current job responsibilities.", category: "Basic Controls (1-6)" },
          { id: "CIS 6", name: "Secure configuration", summary: "Establish and maintain secure configurations for assets and software.", suggestedCheck: "Store hardened baselines and record deviations with approvals.", category: "Basic Controls (1-6)" },
        ],
      },
      {
        id: "cis-foundational",
        name: "Foundational Controls (7-11)",
        description: "Vulnerability, endpoint, network, and log management practices.",
        controls: [
          { id: "CIS 7", name: "Vulnerability management", summary: "Find, prioritize, and remediate vulnerabilities across assets and software.", suggestedCheck: "Review scan results, remediation SLAs, and exception approvals.", category: "Foundational Controls (7-11)" },
          { id: "CIS 8", name: "Audit log management", summary: "Collect, protect, review, and retain audit logs to support investigations.", suggestedCheck: "Confirm log sources, retention, time synchronization, and review cadence.", category: "Foundational Controls (7-11)" },
          { id: "CIS 9", name: "Email and web browser protections", summary: "Reduce exposure from email and browser-delivered threats.", suggestedCheck: "Document filtering, attachment controls, and user reporting paths.", category: "Foundational Controls (7-11)" },
          { id: "CIS 10", name: "Malware defenses", summary: "Prevent, detect, and contain malicious software on endpoints and servers.", suggestedCheck: "Record EDR/AV coverage, alert handling, and containment steps.", category: "Foundational Controls (7-11)" },
          { id: "CIS 11", name: "Network monitoring and defense", summary: "Segment, monitor, and defend network boundaries and internal traffic.", suggestedCheck: "Review network diagrams, segmentation rules, and monitoring coverage.", category: "Foundational Controls (7-11)" },
        ],
      },
      {
        id: "cis-organizational",
        name: "Organizational Controls (12-18)",
        description: "Governance, awareness, service provider management, incident response, and recovery.",
        controls: [
          { id: "CIS 12", name: "Security awareness training", summary: "Provide role-appropriate security awareness and keep skills current.", suggestedCheck: "Retain training completion records and targeted follow-up for gaps.", category: "Organizational Controls (12-18)" },
          { id: "CIS 13", name: "Backup and recovery", summary: "Maintain backups and test restoration for critical data and systems.", suggestedCheck: "Record backup scope, isolation, restore tests, and recovery owners.", category: "Organizational Controls (12-18)" },
          { id: "CIS 14", name: "Security governance", summary: "Establish cybersecurity roles, responsibilities, and oversight.", suggestedCheck: "Record named owners, decision rights, and management review cadence.", category: "Organizational Controls (12-18)" },
          { id: "CIS 15", name: "Service provider management", summary: "Assess, monitor, and manage third-party service provider risk.", suggestedCheck: "Keep vendor risk reviews, contractual requirements, and exit plans.", category: "Organizational Controls (12-18)" },
          { id: "CIS 16", name: "Application security", summary: "Manage software security through the development and acquisition lifecycle.", suggestedCheck: "Document code review, dependency review, and secure release approvals.", category: "Organizational Controls (12-18)" },
          { id: "CIS 17", name: "Incident response", summary: "Prepare for, detect, contain, and learn from security incidents.", suggestedCheck: "Keep the incident plan, contact tree, exercise notes, and post-incident actions.", category: "Organizational Controls (12-18)" },
          { id: "CIS 18", name: "Penetration testing", summary: "Validate defensive effectiveness through authorized, scoped testing.", suggestedCheck: "Record authorization, scope, findings, remediation, and retest evidence.", category: "Organizational Controls (12-18)" },
        ],
      },
    ],
  },
  {
    id: "iso-27001-2022",
    name: "ISO/IEC 27001:2022",
    shortName: "ISO 27001:2022",
    version: "ISO/IEC 27001:2022",
    publisher: "ISO/IEC",
    purpose:
      "Specifies requirements for an information security management system (ISMS) and provides a reference set of Annex A controls.",
    scope:
      "Organization-wide ISMS governance, risk assessment, leadership, support, operation, performance evaluation, and improvement, with 93 Annex A controls in four themes.",
    caveat:
      "ISO standards are copyrighted and licensed by ISO. This page includes only identifiers and brief non-normative summaries; it is not a substitute for the purchased standard or a certification audit.",
    officialReferences: [
      { label: "ISO/IEC 27001:2022 official page", url: "https://www.iso.org/standard/82875.html" },
    ],
    categories: [
      {
        id: "iso-clauses",
        name: "ISMS mandatory clauses (4-10)",
        description: "Context, leadership, planning, support, operation, performance evaluation, and improvement.",
        controls: [
          { id: "Clause 4", name: "Context of the organization", summary: "Define ISMS scope, interested parties, and the boundaries of the management system.", suggestedCheck: "Write a current ISMS scope statement and review it with stakeholders.", category: "ISMS mandatory clauses (4-10)" },
          { id: "Clause 5", name: "Leadership", summary: "Management sets information security policy, roles, and responsibilities.", suggestedCheck: "Record policy approval, security roles, and management commitment evidence.", category: "ISMS mandatory clauses (4-10)" },
          { id: "Clause 6", name: "Planning", summary: "Risk assessment, treatment, objectives, and change planning are defined.", suggestedCheck: "Keep a risk register with treatment decisions, owners, and acceptance approvals.", category: "ISMS mandatory clauses (4-10)" },
          { id: "Clause 7", name: "Support", summary: "Resources, competence, awareness, communication, and documented information are managed.", suggestedCheck: "Track competence, awareness, communications, and controlled documents.", category: "ISMS mandatory clauses (4-10)" },
          { id: "Clause 8", name: "Operation", summary: "Risk treatment plans and operational controls are implemented and evaluated.", suggestedCheck: "Link risk treatments to implemented controls and evidence of operation.", category: "ISMS mandatory clauses (4-10)" },
          { id: "Clause 9", name: "Performance evaluation", summary: "Monitoring, measurement, internal audit, and management review are performed.", suggestedCheck: "Retain audit results, metrics, and management review minutes.", category: "ISMS mandatory clauses (4-10)" },
          { id: "Clause 10", name: "Improvement", summary: "Nonconformities and corrective actions are addressed continuously.", suggestedCheck: "Record findings, root causes, corrective actions, and verification of closure.", category: "ISMS mandatory clauses (4-10)" },
        ],
      },
      {
        id: "iso-organizational",
        name: "Annex A - Organizational controls",
        description: "Policies, asset and access governance, supplier relationships, and incident management.",
        controls: [
          { id: "A.5.9", name: "Inventory of information and assets", summary: "Information and other associated assets are inventoried and owned.", suggestedCheck: "Maintain an asset register with classification and assigned owner.", category: "Annex A - Organizational controls" },
          { id: "A.5.15", name: "Access control", summary: "Access to information and assets is governed by business and security requirements.", suggestedCheck: "Review access rules against role requirements and record approvals.", category: "Annex A - Organizational controls" },
          { id: "A.5.19", name: "Supplier relationships", summary: "Supplier risk is addressed throughout the relationship lifecycle.", suggestedCheck: "Document supplier due diligence, security terms, and periodic review.", category: "Annex A - Organizational controls" },
          { id: "A.5.26", name: "Incident response", summary: "Information security incidents are managed through a defined process.", suggestedCheck: "Keep the response procedure, contact list, incident log, and post-incident review.", category: "Annex A - Organizational controls" },
        ],
      },
      {
        id: "iso-people-physical",
        name: "Annex A - People and physical controls",
        description: "Human-resource security, remote work, and physical perimeter protections.",
        controls: [
          { id: "A.6.3", name: "Information security awareness", summary: "Personnel receive appropriate security awareness and training.", suggestedCheck: "Keep training records and follow-up for identified knowledge gaps.", category: "Annex A - People and physical controls" },
          { id: "A.6.7", name: "Remote working", summary: "Remote work is protected by defined security measures.", suggestedCheck: "Document approved remote-access methods, device expectations, and user guidance.", category: "Annex A - People and physical controls" },
          { id: "A.7.7", name: "Physical access", summary: "Physical access to information and assets is controlled.", suggestedCheck: "Record badge/access reviews and visitor handling for relevant sites.", category: "Annex A - People and physical controls" },
        ],
      },
      {
        id: "iso-technological",
        name: "Annex A - Technological controls",
        description: "Logging, monitoring, vulnerability management, and secure configuration.",
        controls: [
          { id: "A.8.8", name: "Technical vulnerability management", summary: "Technical vulnerabilities are identified and treated in a timely manner.", suggestedCheck: "Document scan cadence, prioritization, remediation, and exceptions.", category: "Annex A - Technological controls" },
          { id: "A.8.12", name: "Data leakage prevention", summary: "Measures help prevent unauthorized disclosure of sensitive data.", suggestedCheck: "Record channels monitored, rules applied, and incident handling.", category: "Annex A - Technological controls" },
          { id: "A.8.15", name: "Logging", summary: "Logs are generated, stored, protected, and reviewed.", suggestedCheck: "List log sources, retention, access restrictions, and review evidence.", category: "Annex A - Technological controls" },
          { id: "A.8.16", name: "Monitoring activities", summary: "Networks, systems, and applications are monitored for anomalous behavior.", suggestedCheck: "Describe monitoring coverage, alert triage, and escalation paths.", category: "Annex A - Technological controls" },
          { id: "A.8.24", name: "Cryptographic controls", summary: "Cryptography is used to protect confidentiality and integrity where appropriate.", suggestedCheck: "Record algorithms, key management, and certificate lifecycle practices.", category: "Annex A - Technological controls" },
        ],
      },
    ],
  },
  {
    id: "owasp-top-10-2025",
    name: "OWASP Top 10:2025",
    shortName: "OWASP Top 10:2025",
    version: "2025",
    publisher: "OWASP Foundation",
    purpose:
      "A widely used awareness document describing the ten most critical web application security risk categories for this release cycle.",
    scope:
      "Web application and API security risk categories. It is not a certification standard or a complete control catalog.",
    caveat:
      "OWASP Top 10 material is published by OWASP under its stated license (commonly CC BY-SA). Category names are official; descriptions here are short paraphrases. Consult the official pages and CWE mapping for detail.",
    officialReferences: [
      { label: "OWASP Top 10:2025", url: "https://top10.owasp.org/2025/" },
      {
        label: "OWASP Top 10 project",
        url: "https://owasp.org/projects/top-ten/",
      },
    ],
    categories: [
      {
        id: "owasp-2025",
        name: "Top 10:2025 risk categories",
        description: "Official category identifiers and names with short public summaries.",
        controls: [
          { id: "A01:2025", name: "Broken Access Control", summary: "Access restrictions are not correctly enforced, allowing actions outside intended permissions.", suggestedCheck: "Test authorization on every privileged request and record negative test results.", category: "Top 10:2025 risk categories" },
          { id: "A02:2025", name: "Security Misconfiguration", summary: "Insecure defaults, incomplete configuration, or exposed configuration details weaken defenses.", suggestedCheck: "Review deployed configuration against a hardened baseline and remove sample content.", category: "Top 10:2025 risk categories" },
          { id: "A03:2025", name: "Software Supply Chain Failures", summary: "Compromises in dependencies, build systems, or distribution infrastructure reach deployed software.", suggestedCheck: "Record dependency provenance, build pipeline controls, and update validation.", category: "Top 10:2025 risk categories" },
          { id: "A04:2025", name: "Cryptographic Failures", summary: "Weak or misapplied cryptography exposes sensitive data in transit or at rest.", suggestedCheck: "Inventory sensitive data flows and verify TLS, storage encryption, and key handling.", category: "Top 10:2025 risk categories" },
          { id: "A05:2025", name: "Injection", summary: "Untrusted input is interpreted as commands or queries by a downstream component.", suggestedCheck: "Verify parameterized queries, output encoding, and input validation tests.", category: "Top 10:2025 risk categories" },
          { id: "A06:2025", name: "Insecure Design", summary: "Design-level flaws leave business or security logic open to abuse.", suggestedCheck: "Document threat models and security design reviews for critical flows.", category: "Top 10:2025 risk categories" },
          { id: "A07:2025", name: "Authentication Failures", summary: "Weak identity verification or session handling allows account compromise.", suggestedCheck: "Review password policy, MFA, session lifecycle, and credential recovery flows.", category: "Top 10:2025 risk categories" },
          { id: "A08:2025", name: "Software or Data Integrity Failures", summary: "Untrusted code or data changes bypass integrity checks.", suggestedCheck: "Verify signed artifacts, update validation, and integrity monitoring.", category: "Top 10:2025 risk categories" },
          { id: "A09:2025", name: "Security Logging and Alerting Failures", summary: "Insufficient logging or alerting prevents timely detection and investigation.", suggestedCheck: "Confirm security events are logged, correlated, and routed to an owner.", category: "Top 10:2025 risk categories" },
          { id: "A10:2025", name: "Mishandling of Exceptional Conditions", summary: "Error handling, race conditions, and unexpected states create exploitable behavior.", suggestedCheck: "Test failure paths, error messages, and concurrent requests for unsafe behavior.", category: "Top 10:2025 risk categories" },
        ],
      },
    ],
  },
  {
    id: "soc-2-tsc-2017-2022",
    name: "SOC 2 Trust Services Criteria",
    shortName: "SOC 2 TSC",
    version: "2017 TSC with Revised Points of Focus - 2022",
    publisher: "AICPA & CIMA",
    purpose:
      "Criteria used by practitioners to evaluate controls over security, availability, processing integrity, confidentiality, and privacy of information systems.",
    scope:
      "Service organizations in scope for a SOC 2 engagement. Common Criteria CC1-CC9 apply to every report; additional criteria apply only when the related trust services category is committed to.",
    caveat:
      "The Trust Services Criteria are copyrighted by AICPA. Only criterion-family identifiers and high-level paraphrases are shown. This center does not perform a SOC 2 examination and cannot issue a SOC 2 report.",
    officialReferences: [
      {
        label: "AICPA: 2017 TSC with Revised Points of Focus - 2022",
        url: "https://www.aicpa-cima.com/resources/download/2017-trust-services-criteria-with-revised-points-of-focus-2022",
      },
    ],
    categories: [
      {
        id: "soc-common",
        name: "Common Criteria (CC1-CC9)",
        description: "Control environment, information and communication, risk assessment, monitoring, and control activities.",
        controls: [
          { id: "CC1", name: "Control environment", summary: "Integrity, ethical values, oversight, structure, competence, and accountability shape internal control.", suggestedCheck: "Document code of conduct, reporting lines, competence expectations, and accountability.", category: "Common Criteria (CC1-CC9)" },
          { id: "CC2", name: "Information and communication", summary: "Quality information is generated, maintained, and communicated internally and externally.", suggestedCheck: "Verify policies are current, accessible, acknowledged, and communicated to relevant parties.", category: "Common Criteria (CC1-CC9)" },
          { id: "CC3", name: "Risk assessment", summary: "Objectives are set and risks, including fraud risk, are identified and analyzed.", suggestedCheck: "Maintain a risk register with objectives, likelihood, impact, and treatment owners.", category: "Common Criteria (CC1-CC9)" },
          { id: "CC4", name: "Monitoring activities", summary: "Controls are evaluated through ongoing and separate evaluations, with deficiencies communicated.", suggestedCheck: "Record control evaluations, deficiencies, responsible parties, and closure evidence.", category: "Common Criteria (CC1-CC9)" },
          { id: "CC5", name: "Control activities", summary: "Policies and procedures establish controls and define how they are applied.", suggestedCheck: "Link policies to implemented procedures and retain evidence of execution.", category: "Common Criteria (CC1-CC9)" },
          { id: "CC6", name: "Logical and physical access controls", summary: "Access is restricted to authorized users and protected at logical and physical boundaries.", suggestedCheck: "Review provisioning, authentication, privileged access, facility access, and removals.", category: "Common Criteria (CC1-CC9)" },
          { id: "CC7", name: "System operations", summary: "Systems are monitored, incidents are managed, and configurations and data are recovered.", suggestedCheck: "Keep monitoring records, incident logs, change records, and restore-test evidence.", category: "Common Criteria (CC1-CC9)" },
          { id: "CC8", name: "Change management", summary: "Changes are authorized, tested, and documented before deployment.", suggestedCheck: "Verify change tickets include approval, test evidence, and rollback plans.", category: "Common Criteria (CC1-CC9)" },
          { id: "CC9", name: "Risk mitigation", summary: "Risks from external threats and vendors are identified and mitigated.", suggestedCheck: "Document vendor risk reviews and mitigation decisions for critical suppliers.", category: "Common Criteria (CC1-CC9)" },
        ],
      },
      {
        id: "soc-additional",
        name: "Additional criteria (A, PI, C, P)",
        description: "Criteria that apply only when the corresponding trust services category is in scope.",
        controls: [
          { id: "A1", name: "Availability", summary: "System availability commitments are defined, monitored, and supported by recovery planning.", suggestedCheck: "Record uptime commitments, monitoring, capacity decisions, and recovery tests.", category: "Additional criteria (A, PI, C, P)" },
          { id: "PI1", name: "Processing integrity", summary: "Processing is complete, valid, accurate, timely, and authorized.", suggestedCheck: "Document input validation, reconciliation, error handling, and correction processes.", category: "Additional criteria (A, PI, C, P)" },
          { id: "C1", name: "Confidentiality", summary: "Confidential information is identified and protected through its lifecycle.", suggestedCheck: "Record classification, encryption, access restrictions, and disposal practices.", category: "Additional criteria (A, PI, C, P)" },
          { id: "P1", name: "Privacy notice and choice", summary: "Privacy commitments and notices are communicated and honored.", suggestedCheck: "Verify privacy notices, consent records, and alignment with stated practices.", category: "Additional criteria (A, PI, C, P)" },
        ],
      },
    ],
  },
  {
    id: "pci-dss-4-0-1",
    name: "PCI DSS v4.0.1",
    shortName: "PCI DSS 4.0.1",
    version: "4.0.1 (June 2024)",
    publisher: "PCI Security Standards Council",
    purpose:
      "A baseline of technical and operational requirements intended to protect account data in payment card environments.",
    scope:
      "Entities that store, process, or transmit account data and systems connected to the cardholder data environment. Applicability depends on the entity and validation type.",
    caveat:
      "PCI DSS is copyrighted by PCI SSC. Requirement titles and summaries here are abbreviated and non-normative. Use the official standard and a qualified assessor for authoritative interpretation.",
    officialReferences: [
      { label: "PCI SSC: PCI DSS v4.0.1", url: "https://www.pcisecuritystandards.org/document_library/" },
      {
        label: "PCI SSC announcement",
        url: "https://blog.pcisecuritystandards.org/just-published-pci-dss-v4-0-1",
      },
    ],
    categories: [
      {
        id: "pci-network",
        name: "Goal 1 - Secure network and systems",
        description: "Network security controls and secure configurations.",
        controls: [
          { id: "Req 1", name: "Network security controls", summary: "Install and maintain network security controls to protect the cardholder data environment.", suggestedCheck: "Review firewall/router rules, network diagrams, and periodic rule reviews.", category: "Goal 1 - Secure network and systems" },
          { id: "Req 2", name: "Secure configurations", summary: "Apply secure configuration standards to system components.", suggestedCheck: "Compare deployed settings to a hardened baseline and document exceptions.", category: "Goal 1 - Secure network and systems" },
        ],
      },
      {
        id: "pci-data",
        name: "Goal 2 - Protect account data",
        description: "Storage, retention, and transmission protection for account data.",
        controls: [
          { id: "Req 3", name: "Protect stored account data", summary: "Protect stored account data throughout its retention period.", suggestedCheck: "Record data locations, encryption/tokenization, key management, and deletion.", category: "Goal 2 - Protect account data" },
          { id: "Req 4", name: "Protect data in transit", summary: "Protect account data during transmission over open or untrusted networks.", suggestedCheck: "Verify strong cryptography, certificate validation, and protocol configuration.", category: "Goal 2 - Protect account data" },
        ],
      },
      {
        id: "pci-vuln",
        name: "Goal 3 - Vulnerability management",
        description: "Malware protection and secure software development.",
        controls: [
          { id: "Req 5", name: "Anti-malware protections", summary: "Protect systems from malicious software.", suggestedCheck: "Document deployment coverage, scan cadence, and alert handling.", category: "Goal 3 - Vulnerability management" },
          { id: "Req 6", name: "Secure systems and software", summary: "Develop and maintain secure systems and software.", suggestedCheck: "Record patch prioritization, code review, dependency review, and release approval.", category: "Goal 3 - Vulnerability management" },
        ],
      },
      {
        id: "pci-access",
        name: "Goal 4 - Access control",
        description: "Restriction, identification, authentication, and physical access.",
        controls: [
          { id: "Req 7", name: "Restrict access", summary: "Restrict access to system components and cardholder data by business need.", suggestedCheck: "Review user access lists against current roles and remove unnecessary access.", category: "Goal 4 - Access control" },
          { id: "Req 8", name: "Identify and authenticate access", summary: "Assign unique identifiers and authenticate users and administrators appropriately.", suggestedCheck: "Verify unique IDs, MFA coverage, password policy, and account lifecycle records.", category: "Goal 4 - Access control" },
          { id: "Req 9", name: "Physical access", summary: "Restrict physical access to cardholder data and systems.", suggestedCheck: "Record badge access, visitor logs, and media handling controls.", category: "Goal 4 - Access control" },
        ],
      },
      {
        id: "pci-monitor",
        name: "Goal 5 - Monitor and test",
        description: "Logging, monitoring, and regular security testing.",
        controls: [
          { id: "Req 10", name: "Log and monitor access", summary: "Log and monitor access to system components and cardholder data.", suggestedCheck: "Verify log sources, synchronization, retention, review, and alert follow-up.", category: "Goal 5 - Monitor and test" },
          { id: "Req 11", name: "Test security regularly", summary: "Test the security of systems and networks regularly.", suggestedCheck: "Retain authorized scan reports, penetration test scope, findings, and retests.", category: "Goal 5 - Monitor and test" },
        ],
      },
      {
        id: "pci-policy",
        name: "Goal 6 - Information security policy",
        description: "Organizational policies and programs.",
        controls: [
          { id: "Req 12", name: "Security policies and programs", summary: "Support information security with organizational policies, responsibilities, and training.", suggestedCheck: "Confirm annual policy review, assigned responsibilities, and staff acknowledgements.", category: "Goal 6 - Information security policy" },
        ],
      },
    ],
  },
  {
    id: "mitre-attack-v20-1",
    name: "MITRE ATT&CK v20.1",
    shortName: "MITRE ATT&CK v20.1",
    version: "v20.1 (October 13, 2026 release)",
    publisher: "The MITRE Corporation",
    purpose:
      "A curated knowledge base of real-world adversary tactics and techniques used to reason about detection and response coverage.",
    scope:
      "Enterprise, Mobile, and ICS adversary behavior. It is not a compliance framework and has no certification or pass/fail status.",
    caveat:
      "ATT&CK and the ATT&CK design are trademarks of The MITRE Corporation; content is subject to MITRE's stated terms. Only tactic names and brief summaries are shown.",
    officialReferences: [
      { label: "ATT&CK v20.1 website", url: "https://attack.mitre.org/versions/v20/" },
      { label: "ATT&CK version history", url: "https://attack.mitre.org/resources/versions/" },
      { label: "ATT&CK data and tools", url: "https://attack.mitre.org/resources/attack-data-and-tools/" },
    ],
    categories: [
      {
        id: "attack-enterprise",
        name: "Enterprise tactics",
        description: "High-level adversary goals in the Enterprise matrix.",
        controls: [
          { id: "TA0043", name: "Reconnaissance", summary: "Adversaries gather information to plan future operations.", suggestedCheck: "Record whether external reconnaissance is visible in available telemetry.", category: "Enterprise tactics" },
          { id: "TA0042", name: "Resource Development", summary: "Adversaries establish resources used to support operations.", suggestedCheck: "Review monitoring for infrastructure, accounts, and tooling preparation.", category: "Enterprise tactics" },
          { id: "TA0001", name: "Initial Access", summary: "Adversaries gain an initial foothold in a system or network.", suggestedCheck: "Map detection coverage for phishing, external services, and valid accounts.", category: "Enterprise tactics" },
          { id: "TA0002", name: "Execution", summary: "Adversaries run malicious code on a local or remote system.", suggestedCheck: "Verify process and script telemetry covers suspicious execution patterns.", category: "Enterprise tactics" },
          { id: "TA0003", name: "Persistence", summary: "Adversaries maintain access across restarts and credential changes.", suggestedCheck: "Review detections for startup items, scheduled tasks, and account changes.", category: "Enterprise tactics" },
          { id: "TA0004", name: "Privilege Escalation", summary: "Adversaries gain higher-level permissions.", suggestedCheck: "Check alerting for unusual privilege changes and administrative token use.", category: "Enterprise tactics" },
          { id: "TA0005", name: "Defense Evasion", summary: "Adversaries avoid detection or hide artifacts.", suggestedCheck: "Review log integrity, tamper protection, and evasion-related alerts.", category: "Enterprise tactics" },
          { id: "TA0006", name: "Credential Access", summary: "Adversaries obtain or misuse credentials.", suggestedCheck: "Verify coverage for suspicious logons, dumping, and token misuse.", category: "Enterprise tactics" },
          { id: "TA0007", name: "Discovery", summary: "Adversaries learn about systems, accounts, and internal resources.", suggestedCheck: "Check whether internal enumeration generates reviewable telemetry.", category: "Enterprise tactics" },
          { id: "TA0008", name: "Lateral Movement", summary: "Adversaries move through systems and accounts.", suggestedCheck: "Review remote logon and admin-share monitoring across network segments.", category: "Enterprise tactics" },
          { id: "TA0009", name: "Collection", summary: "Adversaries gather data of interest before exfiltration.", suggestedCheck: "Document monitoring for unusual staging and archive creation.", category: "Enterprise tactics" },
          { id: "TA0011", name: "Command and Control", summary: "Adversaries communicate with compromised systems.", suggestedCheck: "Verify network and DNS telemetry covers suspicious beaconing patterns.", category: "Enterprise tactics" },
          { id: "TA0010", name: "Exfiltration", summary: "Adversaries transfer collected data out of the environment.", suggestedCheck: "Review egress controls, DLP signals, and large-transfer detection.", category: "Enterprise tactics" },
          { id: "TA0040", name: "Impact", summary: "Adversaries disrupt availability or integrity of systems and data.", suggestedCheck: "Record detection and recovery playbooks for destructive or manipulative activity.", category: "Enterprise tactics" },
        ],
      },
    ],
  },
];

export function findFramework(id: string) {
  return COMPLIANCE_FRAMEWORKS.find((framework) => framework.id === id);
}

export function allFrameworkControls() {
  return COMPLIANCE_FRAMEWORKS.flatMap((framework) =>
    framework.categories.flatMap((category) =>
      category.controls.map((control) => ({ framework, category, control })),
    ),
  );
}

export function totalFrameworkControls() {
  return allFrameworkControls().length;
}

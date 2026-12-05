import type { Lab } from "./types";

/**
 * Safe simulated exercises. These are checklists for reasoning over supplied
 * examples; no shell commands, live targets, scans, exploitation, or cloud
 * changes are executed by this hub.
 */
export const LABS: Lab[] = [
  {
    id: "linux-navigation",
    title: "Linux filesystem navigation (simulated)",
    domain: "Linux",
    summary: "Reason about a provided directory listing and locate evidence without changing files.",
    level: "Beginner",
    estimatedMinutes: 25,
    objectives: [
      "Interpret file type, owner, group, size, and permission strings.",
      "Choose a read-only command for a stated goal.",
    ],
    steps: [
      "Read the sample listing and identify the regular files and directories.",
      "For each file, state who can read and write it based on the mode string.",
      "Select a read-only command to inspect the final ten lines of the auth log.",
      "Write one limitation: what the listing alone does not tell you.",
    ],
    expectedObservations: [
      "Permission strings are interpreted left to right as owner, group, others.",
      "tail-style reading is preferred over opening a log in an editor.",
      "A listing does not prove file contents or recent access.",
    ],
    safety: "No commands are executed. Do not run these exercises against systems you do not own or administer.",
    tools: ["Sample listing", "Notes app"],
    resourceIds: ["linux-kernel-docs", "hackthebox-academy"],
    pathId: "linux-fundamentals",
  },
  {
    id: "network-flows",
    title: "Network flow reasoning (simulated)",
    domain: "Networking",
    summary: "Classify flows from metadata only and avoid unsupported attribution.",
    level: "Beginner",
    estimatedMinutes: 30,
    objectives: [
      "Identify source, destination, ports, protocol, and direction in a flow record.",
      "Distinguish observation from inference.",
    ],
    steps: [
      "Read each flow row and record the five-tuple.",
      "Mark which flows are inbound to the simulated asset.",
      "Identify management-port exposure without running a scan.",
      "Write one corroborating data source you would request next.",
    ],
    expectedObservations: [
      "Repeated connections can be described as repeated, not necessarily malicious.",
      "Public source plus management port warrants further evidence.",
      "Flow metadata does not identify a person.",
    ],
    safety: "No live scans, packet captures, or network connections are performed.",
    tools: ["Sample flow table", "Notes app"],
    resourceIds: ["wireshark-docs", "nmap-book"],
    pathId: "networking-essentials",
  },
  {
    id: "log-triage",
    title: "Log triage and correlation (simulated)",
    domain: "Logs / SOC",
    summary: "Correlate four supplied events into a short, evidence-based timeline.",
    level: "Intermediate",
    estimatedMinutes: 35,
    objectives: [
      "Normalise timestamps and identify a common time zone.",
      "Correlate events by user, host, and source IP.",
      "State confidence and missing data.",
    ],
    steps: [
      "Convert all sample timestamps to UTC and note the original zones.",
      "Group events by host and user.",
      "Build a four-line timeline using only observed fields.",
      "Label one inference and one missing data source.",
    ],
    expectedObservations: [
      "Time-zone errors can reorder events.",
      "A single failed login is weaker evidence than a sequence.",
      "Absence of a log is not proof an event did not occur.",
    ],
    safety: "Uses supplied example events only; no log sources are queried.",
    tools: ["SIEM Analyzer", "Spreadsheet"],
    resourceIds: ["microsoft-learn", "sigma-hq"],
    pathId: "soc-blue-team",
  },
  {
    id: "ioc-cve",
    title: "IOC and CVE prioritisation (simulated)",
    domain: "Threat intelligence",
    summary: "Prioritise two fictional findings using scope, KEV context, and asset exposure.",
    level: "Intermediate",
    estimatedMinutes: 30,
    objectives: [
      "Separate an indicator from an attribution claim.",
      "Explain why known exploitation affects urgency.",
    ],
    steps: [
      "List the indicators supplied in the scenario and their source.",
      "Look up the conceptual meaning of KEV using the official source link.",
      "Rank the two issues by local exposure and known exploitation.",
      "Write a caveat about what the scenario does not prove.",
    ],
    expectedObservations: [
      "Indicators are evidence objects, not verdicts.",
      "KEV indicates observed exploitation, not proof of local compromise.",
      "Exposure and asset criticality still matter.",
    ],
    safety: "No reputation lookups are required and no third-party systems are contacted by this lab.",
    tools: ["CVE Program", "CISA KEV", "Notes app"],
    resourceIds: ["cve-site", "nvd", "cisa-kev"],
    pathId: "security-foundations",
  },
  {
    id: "detection-rule",
    title: "Detection rule reasoning (simulated)",
    domain: "Detection engineering",
    summary: "Read a fictional rule and design safe positive and negative test cases.",
    level: "Advanced",
    estimatedMinutes: 40,
    objectives: [
      "Identify selection fields and condition logic.",
      "Design validation cases without generating malicious activity.",
    ],
    steps: [
      "Underline the fields used by the sample rule.",
      "Describe in plain language when the rule would match.",
      "Write one synthetic event that should match and one that should not.",
      "Document one tuning risk and one validation metric.",
    ],
    expectedObservations: [
      "Field names must match the telemetry source.",
      "A rule is not validated until both positive and negative cases are considered.",
      "Tuning can suppress real signals if applied too broadly.",
    ],
    safety: "All events are hand-written. The lab does not execute rules or alter SIEM configurations.",
    tools: ["SigmaHQ", "SIEM Analyzer"],
    resourceIds: ["sigma-hq", "microsoft-learn"],
    pathId: "detection-engineering",
  },
  {
    id: "incident-timeline",
    title: "Incident timeline and handoff (simulated)",
    domain: "Incident response",
    summary: "Turn scattered notes into a defensible timeline and short handoff.",
    level: "Intermediate",
    estimatedMinutes: 35,
    objectives: [
      "Order events and mark evidence provenance.",
      "Separate facts, inferences, and open questions.",
    ],
    steps: [
      "Place the supplied notes in chronological order.",
      "Tag each line as fact, inference, or question.",
      "Write a ten-line handoff with current status and next action.",
      "List two evidence sources needed to raise confidence.",
    ],
    expectedObservations: [
      "Facts should be traceable to a source.",
      "A handoff is most useful when uncertainty is explicit.",
      "Next steps should be actionable and scoped.",
    ],
    safety: "No real incident data is used and no external notifications are sent.",
    tools: ["Incident Response Center", "Notes app"],
    resourceIds: ["nist-csf", "microsoft-sc200"],
    pathId: "incident-response",
  },
  {
    id: "mitre-mapping",
    title: "MITRE technique mapping (simulated)",
    domain: "MITRE ATT&CK",
    summary: "Map behaviours to techniques without claiming complete coverage.",
    level: "Intermediate",
    estimatedMinutes: 30,
    objectives: [
      "Select a plausible technique for a described behaviour.",
      "State why mapping is not proof of detection effectiveness.",
    ],
    steps: [
      "Read the two behaviour descriptions.",
      "Choose one candidate technique for each using ATT&CK.",
      "Write what telemetry would be required to detect each behaviour.",
      "Add a caveat about alternatives and coverage gaps.",
    ],
    expectedObservations: [
      "Several techniques may fit one behaviour.",
      "Technique mapping is an annotation, not validation.",
      "Telemetry requirements expose coverage gaps.",
    ],
    safety: "Browser-based reference work only; no adversary emulation is run.",
    tools: ["ATT&CK Navigator", "Notes app"],
    resourceIds: ["mitre-attack", "mitre-navigator"],
    pathId: "detection-engineering",
  },
  {
    id: "pcap-basics",
    title: "PCAP interpretation (simulated)",
    domain: "Network forensics",
    summary: "Describe a small packet summary without overclaiming payload content.",
    level: "Beginner",
    estimatedMinutes: 30,
    objectives: [
      "Read protocol, addresses, ports, and flags from a packet summary.",
      "Explain what encrypted payloads prevent you from concluding.",
    ],
    steps: [
      "Identify the three-way handshake in the supplied summary.",
      "Record the client and server endpoints.",
      "Note any DNS and TLS flows and their metadata.",
      "Write one supported conclusion and one unsupported conclusion.",
    ],
    expectedObservations: [
      "Handshake flags help identify TCP session establishment.",
      "TLS metadata can show endpoints and certificates without revealing content.",
      "Unsupported conclusions should be explicitly rejected.",
    ],
    safety: "Uses a supplied packet summary. No live capture or traffic generation is performed.",
    tools: ["PCAP Analyzer", "Wireshark docs"],
    resourceIds: ["wireshark-docs", "mitre-attack"],
    pathId: "digital-forensics",
  },
];

export function findLab(id: string): Lab | null {
  return LABS.find((lab) => lab.id === id) ?? null;
}

export function labStepId(labId: string, index: number): string {
  return `${labId}-step-${index + 1}`;
}

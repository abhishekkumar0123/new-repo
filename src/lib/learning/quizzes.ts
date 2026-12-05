import type { Difficulty, LearningPathId, QuizAnswer, QuizQuestion } from "./types";

export const QUIZ_TOPICS = [
  { id: "foundations", label: "Security foundations" },
  { id: "linux", label: "Linux fundamentals" },
  { id: "networking", label: "Networking essentials" },
  { id: "web", label: "Web application security" },
  { id: "cloud", label: "Cloud security" },
  { id: "soc", label: "SOC operations" },
  { id: "forensics", label: "Digital forensics" },
  { id: "ir", label: "Incident response" },
  { id: "offensive", label: "Offensive security basics" },
  { id: "detection", label: "Detection engineering" },
  { id: "grc", label: "GRC and risk" },
  { id: "mitre", label: "MITRE ATT&CK" },
  { id: "logs", label: "Log analysis" },
  { id: "pcap", label: "Packet analysis" },
] as const;
export type QuizTopicId = (typeof QUIZ_TOPICS)[number]["id"];

function answer(id: string, text: string, explanation: string): QuizAnswer {
  return { id, text, explanation };
}

function q(
  id: string,
  topicId: QuizTopicId,
  pathId: LearningPathId,
  difficulty: Difficulty,
  prompt: string,
  answers: QuizAnswer[],
  correctAnswerId: string,
  explanation: string,
): QuizQuestion {
  return {
    id,
    topicId,
    pathId,
    difficulty,
    prompt,
    answers,
    correctAnswerId,
    explanation,
  };
}

/** Original multiple-choice questions authored for this portfolio. */
export const QUIZ_QUESTIONS: QuizQuestion[] = [
  q("f-1", "foundations", "security-foundations", "Beginner",
    "Which statement best expresses defence-in-depth?",
    [
      answer("a", "Rely on one strong firewall at the network edge.", "A single control creates a single point of failure."),
      answer("b", "Layer complementary controls so one failure does not expose the asset.", "Correct: layered controls reduce reliance on any one safeguard."),
      answer("c", "Hide the asset and skip access control.", "Obscurity alone is not a dependable control."),
      answer("d", "Grant every user full access to simplify auditing.", "That violates least privilege."),
    ], "b", "Defence-in-depth uses several complementary preventive and detective controls."),
  q("f-2", "foundations", "security-foundations", "Beginner",
    "Which item is most clearly a detective control?",
    [
      answer("a", "An encryption-at-rest setting", "That is primarily preventive."),
      answer("b", "A firewall deny rule", "That is primarily preventive."),
      answer("c", "An alert rule reviewing failed logons", "Correct: it identifies activity after events occur."),
      answer("d", "A password complexity policy", "That is preventive."),
    ], "c", "Detective controls discover events; preventive controls try to stop them."),
  q("f-3", "foundations", "security-foundations", "Intermediate",
    "Before active testing of a system, what is the most important prerequisite?",
    [
      answer("a", "A belief that the system is public.", "Public reachability does not grant permission."),
      answer("b", "Written authorisation defining scope and limits.", "Correct: authorisation and scope protect both tester and owner."),
      answer("c", "A list of tools downloaded from the Internet.", "Tools are not permission."),
      answer("d", "A promise to report only critical issues.", "Reporting choices do not replace authorisation."),
    ], "b", "Ethical work requires explicit written permission and a defined scope."),

  q("l-1", "linux", "linux-fundamentals", "Beginner",
    "A file shows mode -rw-r--r--. Who can write it?",
    [
      answer("a", "Everyone", "The group and others have read only."),
      answer("b", "Only the owner", "Correct: the owner write bit is set; group and others have read only."),
      answer("c", "Only root", "Root can usually override permissions, but the owner bit belongs to the file owner."),
      answer("d", "Nobody", "The owner has write permission."),
    ], "b", "rw- for owner, r-- for group, r-- for others."),
  q("l-2", "linux", "linux-fundamentals", "Beginner",
    "Which command is appropriate for reading the end of a growing log without editing it?",
    [
      answer("a", "tail -f", "Correct: it follows appended lines read-only."),
      answer("b", "vim", "An editor can accidentally modify the file."),
      answer("c", "rm", "That deletes the file."),
      answer("d", "chmod", "That changes permissions."),
    ], "a", "tail -f streams appended log lines without changing the source."),
  q("l-3", "linux", "linux-fundamentals", "Intermediate",
    "Why can timestamps in host artifacts be misleading?",
    [
      answer("a", "They are always stored in local time.", "Time zones vary, but that is not the only issue."),
      answer("b", "They can be altered, copied, or reflect different artefact semantics.", "Correct: interpretation requires source context."),
      answer("c", "They are never recorded.", "Many artifacts do record time."),
      answer("d", "They only exist in images.", "That is incorrect."),
    ], "b", "Timestamps need source context and may be changed or copied."),

  q("n-1", "networking", "networking-essentials", "Beginner",
    "Which protocol is connection-oriented and provides ordered delivery?",
    [
      answer("a", "UDP", "UDP is connectionless."),
      answer("b", "ICMP", "ICMP is for control messages, not ordered streams."),
      answer("c", "TCP", "Correct: TCP establishes a connection and orders data."),
      answer("d", "ARP", "ARP maps IPv4 addresses to link-layer addresses."),
    ], "c", "TCP provides a reliable ordered byte stream."),
  q("n-2", "networking", "networking-essentials", "Beginner",
    "What does DNS primarily provide?",
    [
      answer("a", "Encryption of web traffic", "That is TLS."),
      answer("b", "Name-to-address resolution", "Correct: DNS maps names to records such as addresses."),
      answer("c", "Session authentication", "That belongs to application protocols."),
      answer("d", "Packet forwarding between networks", "That is routing."),
    ], "b", "DNS resolves names into records such as A, AAAA, and CNAME."),
  q("n-3", "networking", "networking-essentials", "Intermediate",
    "In a /26 IPv4 network, how many usable host addresses are usually available?",
    [
      answer("a", "30", "That is a /27."),
      answer("b", "62", "Correct: 64 total addresses minus network and broadcast addresses."),
      answer("c", "126", "That is a /25."),
      answer("d", "254", "That is a /24."),
    ], "b", "A /26 has 64 addresses; typically 62 are usable for hosts."),
  q("n-4", "networking", "networking-essentials", "Intermediate",
    "How many total IPv4 addresses are in a /26 subnet?",
    [
      answer("a", "32", "That is a /27."),
      answer("b", "64", "Correct: 2 raised to the power of (32 minus 26)."),
      answer("c", "128", "That is a /25."),
      answer("d", "256", "That is a /24."),
    ], "b", "A /26 contains 64 addresses; typically 62 are usable for hosts."),

  q("w-1", "web", "web-application-security", "Beginner",
    "Which cookie attribute helps prevent JavaScript from reading a session cookie?",
    [
      answer("a", "HttpOnly", "Correct: HttpOnly blocks client-side script access."),
      answer("b", "SameSite", "SameSite limits cross-site sending, not script access."),
      answer("c", "Secure", "Secure requires HTTPS transport."),
      answer("d", "Max-Age", "Max-Age controls lifetime."),
    ], "a", "HttpOnly reduces the impact of cross-site scripting on session cookies."),
  q("w-2", "web", "web-application-security", "Intermediate",
    "Broken access control most often means what?",
    [
      answer("a", "The server uses HTTPS.", "That is transport security."),
      answer("b", "A user can act outside their granted permissions.", "Correct: authorisation checks are missing or ineffective."),
      answer("c", "The page loads slowly.", "Performance is not access control."),
      answer("d", "The domain has expired.", "That is unrelated."),
    ], "b", "Access control failures allow actions beyond the caller's authorisation."),
  q("w-3", "web", "web-application-security", "Intermediate",
    "Why is input validation alone insufficient for web security?",
    [
      answer("a", "It is never useful.", "Validation is useful but incomplete."),
      answer("b", "Output encoding, authorisation, and safe APIs are also required.", "Correct: context matters at each trust boundary."),
      answer("c", "Browsers ignore validation.", "That is incorrect."),
      answer("d", "It only applies to forms.", "Input can arrive through many channels."),
    ], "b", "Secure handling requires validation, contextual encoding, and correct authorisation."),

  q("c-1", "cloud", "cloud-security-fundamentals", "Beginner",
    "In the shared responsibility model, the customer is generally responsible for what?",
    [
      answer("a", "Physical security of data centres", "That is typically the provider's responsibility."),
      answer("b", "Configuration of identities, storage access, and data", "Correct: customers configure and protect their workloads and data."),
      answer("c", "All hardware maintenance", "That is typically the provider's responsibility."),
      answer("d", "Global network backbone", "That is provider infrastructure."),
    ], "b", "Providers secure the cloud; customers secure what they put in it."),
  q("c-2", "cloud", "cloud-security-fundamentals", "Intermediate",
    "A bucket policy allows s3:* to a public principal. What is the best immediate study conclusion?",
    [
      answer("a", "The bucket is definitely breached.", "Configuration alone does not prove exploitation."),
      answer("b", "The policy is overly permissive and needs verification in the live account.", "Correct: treat it as a high-risk configuration observation."),
      answer("c", "No action is needed because defaults apply.", "Explicit broad allow statements are significant."),
      answer("d", "Encryption is disabled.", "That is a separate control."),
    ], "b", "Offline analysis identifies risky configuration; live verification is still required."),
  q("c-3", "cloud", "cloud-security-fundamentals", "Intermediate",
    "Why does this portfolio omit exact CIS control numbers from cloud mappings?",
    [
      answer("a", "CIS has no benchmarks.", "Incorrect."),
      answer("b", "Numbers vary by benchmark and version, and exact claims would be misleading.", "Correct."),
      answer("c", "Cloud providers do not publish security docs.", "Incorrect."),
      answer("d", "Control numbers are secret.", "Incorrect."),
    ], "b", "Indicative mappings avoid unsupported precision."),

  q("s-1", "soc", "soc-blue-team", "Beginner",
    "What distinguishes an alert from an incident?",
    [
      answer("a", "Alerts are always false.", "Incorrect."),
      answer("b", "An alert is a signal requiring review; an incident is a confirmed or likely event needing response.", "Correct."),
      answer("c", "They are identical terms.", "Incorrect."),
      answer("d", "Incidents are created only by customers.", "Incorrect."),
    ], "b", "Triage determines whether an alert becomes an incident."),
  q("s-2", "soc", "soc-blue-team", "Intermediate",
    "Which evidence should be recorded first when triaging an alert?",
    [
      answer("a", "The analyst's instinct about the attacker.", "Inference should be labelled and secondary."),
      answer("b", "Timestamp, source, affected asset, and observed event details.", "Correct: facts establish a defensible baseline."),
      answer("c", "A public attribution claim.", "Attribution is often unsupported at triage."),
      answer("d", "The desired final verdict.", "Do not anchor on a conclusion."),
    ], "b", "Start with observable facts and provenance."),
  q("s-3", "soc", "soc-blue-team", "Intermediate",
    "A useful shift handoff should include what?",
    [
      answer("a", "Only open incidents.", "Context and decisions matter too."),
      answer("b", "Facts, actions taken, confidence, and open questions.", "Correct."),
      answer("c", "Every raw log line collected.", "Raw data alone is not a summary."),
      answer("d", "Unverified attacker identities.", "Avoid unsupported attribution."),
    ], "b", "Handoffs preserve continuity with explicit uncertainty."),

  q("fo-1", "forensics", "digital-forensics", "Beginner",
    "Why is a hash recorded during acquisition?",
    [
      answer("a", "To compress the evidence.", "Hashing does not compress data."),
      answer("b", "To later check whether the acquired data changed.", "Correct: hashes support integrity checks."),
      answer("c", "To decrypt the evidence.", "Hashing is not encryption."),
      answer("d", "To hide file names.", "Incorrect."),
    ], "b", "Cryptographic hashes help demonstrate integrity over time."),
  q("fo-2", "forensics", "digital-forensics", "Intermediate",
    "What is the purpose of chain-of-custody records?",
    [
      answer("a", "To make analysis faster.", "Not the primary purpose."),
      answer("b", "To document who handled evidence, when, and why.", "Correct."),
      answer("c", "To replace hashing.", "It complements hashing."),
      answer("d", "To guarantee a conviction.", "Forensics does not guarantee legal outcomes."),
    ], "b", "Custody records preserve accountability and provenance."),
  q("fo-3", "forensics", "digital-forensics", "Advanced",
    "Which statement shows appropriate forensic caution?",
    [
      answer("a", "The timestamp proves who performed the action.", "Timestamps alone do not identify people."),
      answer("b", "This artifact suggests activity, but I will corroborate it with other sources.", "Correct."),
      answer("c", "The file name confirms malware.", "Names are weak evidence."),
      answer("d", "One log line is enough for attribution.", "Attribution needs corroboration."),
    ], "b", "Corroboration and limitations are central to defensible reporting."),

  q("ir-1", "ir", "incident-response", "Beginner",
    "What is the primary goal of short-term containment?",
    [
      answer("a", "Immediately rebuild everything.", "That is later recovery work."),
      answer("b", "Limit further harm while preserving evidence.", "Correct."),
      answer("c", "Publicly name the attacker.", "Attribution is not the immediate goal."),
      answer("d", "Delete all logs.", "That destroys evidence."),
    ], "b", "Containment balances harm reduction with evidence preservation."),
  q("ir-2", "ir", "incident-response", "Intermediate",
    "During scoping, what does 'known versus suspected' help prevent?",
    [
      answer("a", "Documentation.", "It supports documentation."),
      answer("b", "Overstating facts and anchoring on assumptions.", "Correct."),
      answer("c", "Escalation.", "It informs escalation."),
      answer("d", "Recovery.", "It supports recovery planning."),
    ], "b", "Separating facts from inference keeps decisions defensible."),
  q("ir-3", "ir", "incident-response", "Intermediate",
    "Which item belongs in a lessons-learned action plan?",
    [
      answer("a", "Blame the operator who reported the alert.", "Blame discourages reporting."),
      answer("b", "A measurable improvement with an owner and target date.", "Correct."),
      answer("c", "Deleting the incident record.", "Records should be retained per policy."),
      answer("d", "A guarantee that the event cannot recur.", "Absolute guarantees are unrealistic."),
    ], "b", "Improvements should be specific, owned, and trackable."),

  q("o-1", "offensive", "offensive-security-basics", "Beginner",
    "What makes a lab activity authorised?",
    [
      answer("a", "The target is reachable from the Internet.", "Reachability is not permission."),
      answer("b", "Written scope and permission from the owner.", "Correct."),
      answer("c", "The tool is open source.", "Tool licensing is unrelated to permission."),
      answer("d", "The analyst uses a VPN.", "A VPN does not grant authorisation."),
    ], "b", "Authorisation and scope are mandatory before active work."),
  q("o-2", "offensive", "offensive-security-basics", "Intermediate",
    "Why is KEV context useful when prioritising a CVE?",
    [
      answer("a", "It proves a vulnerability exists in your environment.", "Inventory evidence is still required."),
      answer("b", "It indicates observed exploitation in the wild, raising urgency.", "Correct."),
      answer("c", "It replaces patch testing.", "Testing is still needed."),
      answer("d", "It lowers all CVSS scores.", "Incorrect."),
    ], "b", "Known exploitation is a strong prioritisation input, not proof of local exposure."),
  q("o-3", "offensive", "offensive-security-basics", "Intermediate",
    "A good remediation-focused finding includes what?",
    [
      answer("a", "Only a screenshot.", "Evidence alone is not enough."),
      answer("b", "Impact, evidence, scope, and a practical fix.", "Correct."),
      answer("c", "A claim that the system is unhackable after one fix.", "Overclaiming is harmful."),
      answer("d", "Attacker nicknames.", "Irrelevant."),
    ], "b", "Reports should help the owner understand and reduce risk."),

  q("d-1", "detection", "detection-engineering", "Intermediate",
    "What is a detection hypothesis?",
    [
      answer("a", "A random alert name.", "Incorrect."),
      answer("b", "A testable statement about observable behaviour and required telemetry.", "Correct."),
      answer("c", "A certification claim.", "Incorrect."),
      answer("d", "A guaranteed attribution.", "Incorrect."),
    ], "b", "Hypotheses connect behaviour to data and expected signals."),
  q("d-2", "detection", "detection-engineering", "Advanced",
    "In a Sigma-style rule, what does a condition typically do?",
    [
      answer("a", "Encrypts the log file.", "Incorrect."),
      answer("b", "Combines selections into logic that decides when a match occurs.", "Correct."),
      answer("c", "Deletes false positives.", "It cannot delete events."),
      answer("d", "Creates a cloud resource.", "Incorrect."),
    ], "b", "Conditions express the logical relationship between selections."),
  q("d-3", "detection", "detection-engineering", "Advanced",
    "How should a detection tuning change be validated safely?",
    [
      answer("a", "Deploy it broadly and ignore feedback.", "That risks missed detections."),
      answer("b", "Test controlled positive and negative cases, then measure impact.", "Correct."),
      answer("c", "Disable all logging.", "That removes visibility."),
      answer("d", "Assume the vendor rule is perfect.", "Rules need local validation."),
    ], "b", "Validation needs both expected matches and expected non-matches."),

  q("g-1", "grc", "grc-and-risk", "Beginner",
    "Which expression is a simple risk view?",
    [
      answer("a", "Risk is always zero after buying a tool.", "Incorrect."),
      answer("b", "Risk depends on threat, vulnerability, likelihood, and impact.", "Correct."),
      answer("c", "Risk equals the number of logs collected.", "Incorrect."),
      answer("d", "Risk is identical for every asset.", "Incorrect."),
    ], "b", "Risk assessment considers both the chance and consequence of harm."),
  q("g-2", "grc", "grc-and-risk", "Intermediate",
    "What is the difference between a self-assessment and an audit attestation?",
    [
      answer("a", "There is no difference.", "Incorrect."),
      answer("b", "A self-assessment is internal; an attestation comes from an independent qualified party under defined criteria.", "Correct."),
      answer("c", "A self-assessment is always legally valid certification.", "Incorrect."),
      answer("d", "An attestation is written by the tool vendor.", "Incorrect."),
    ], "b", "This hub supports self-study only and issues no assurance."),
  q("g-3", "grc", "grc-and-risk", "Intermediate",
    "Why should framework mappings in this hub be labelled indicative?",
    [
      answer("a", "Because all frameworks are identical.", "Incorrect."),
      answer("b", "Because they are study aids, not licensed-standard conformance conclusions.", "Correct."),
      answer("c", "Because controls do not exist.", "Incorrect."),
      answer("d", "Because the mappings are secret.", "Incorrect."),
    ], "b", "Precision requires the current licensed standard and a qualified assessor."),

  q("m-1", "mitre", "detection-engineering", "Beginner",
    "What is MITRE ATT&CK primarily?",
    [
      answer("a", "A certification exam.", "Incorrect."),
      answer("b", "A knowledge base of adversary behaviours and techniques.", "Correct."),
      answer("c", "A vulnerability scanner.", "Incorrect."),
      answer("d", "A cloud provider.", "Incorrect."),
    ], "b", "ATT&CK describes behaviour; it is not a compliance certification."),
  q("m-2", "mitre", "detection-engineering", "Intermediate",
    "Mapping a detection to a technique should be treated as what?",
    [
      answer("a", "Proof of complete coverage.", "Incorrect."),
      answer("b", "A coverage annotation that still needs validation.", "Correct."),
      answer("c", "A substitute for logging.", "Incorrect."),
      answer("d", "An attacker attribution.", "Incorrect."),
    ], "b", "Technique mapping does not prove the detection works in your environment."),
  q("m-3", "mitre", "detection-engineering", "Intermediate",
    "Which statement about ATT&CK Navigator is accurate?",
    [
      answer("a", "It automatically investigates incidents.", "Incorrect."),
      answer("b", "It helps visualise and annotate technique coverage.", "Correct."),
      answer("c", "It issues GIAC certifications.", "Incorrect."),
      answer("d", "It replaces SIEM tooling.", "Incorrect."),
    ], "b", "Navigator is a visualisation and annotation tool."),

  q("log-1", "logs", "soc-blue-team", "Beginner",
    "Which field is most useful for ordering events from multiple sources?",
    [
      answer("a", "Font colour", "Irrelevant."),
      answer("b", "Normalised timestamp", "Correct: a common time basis supports correlation."),
      answer("c", "File name length", "Irrelevant."),
      answer("d", "Random event ID", "Not useful for ordering."),
    ], "b", "Normalise timestamps and note time zones before correlation."),
  q("log-2", "logs", "soc-blue-team", "Intermediate",
    "What is a false positive in alerting?",
    [
      answer("a", "A detection that fires on benign activity.", "Correct."),
      answer("b", "A log that is stored in JSON.", "Incorrect."),
      answer("c", "A confirmed incident.", "Incorrect."),
      answer("d", "An encrypted disk.", "Incorrect."),
    ], "a", "False positives consume analyst time and should be tuned carefully."),
  q("log-3", "logs", "soc-blue-team", "Intermediate",
    "Which practice improves log analysis reproducibility?",
    [
      answer("a", "Record the query, source, and time range used.", "Correct."),
      answer("b", "Rely on memory.", "Incorrect."),
      answer("c", "Delete raw events after reading them.", "Incorrect."),
      answer("d", "Change time zones without noting it.", "Incorrect."),
    ], "a", "Documented queries and provenance allow another analyst to reproduce results."),

  q("p-1", "pcap", "networking-essentials", "Beginner",
    "What does a five-tuple usually describe?",
    [
      answer("a", "Five file extensions.", "Incorrect."),
      answer("b", "Source/destination IP, source/destination port, and protocol.", "Correct."),
      answer("c", "Five firewall vendors.", "Incorrect."),
      answer("d", "Five certificate fields.", "Incorrect."),
    ], "b", "Flow keys commonly use the five-tuple."),
  q("p-2", "pcap", "networking-essentials", "Intermediate",
    "Why can payload inspection be limited in modern captures?",
    [
      answer("a", "Encryption and privacy controls may hide application data.", "Correct."),
      answer("b", "Packets have no headers.", "Incorrect."),
      answer("c", "Wireshark cannot read TCP.", "Incorrect."),
      answer("d", "All traffic is UDP.", "Incorrect."),
    ], "a", "Metadata often remains useful even when payloads are encrypted."),
  q("p-3", "pcap", "networking-essentials", "Intermediate",
    "Which statement is appropriately cautious?",
    [
      answer("a", "This IP is definitely the attacker.", "Attribution requires more evidence."),
      answer("b", "This flow shows repeated connections to an external address; I will corroborate it.", "Correct."),
      answer("c", "The capture proves a breach.", "A capture alone may not."),
      answer("d", "DNS is never useful in investigations.", "Incorrect."),
    ], "b", "Describe observed flows, then corroborate with other sources."),
];

export function questionsForTopic(topicId: string, difficulty: Difficulty | "Mixed") {
  return QUIZ_QUESTIONS.filter(
    (question) =>
      question.topicId === topicId &&
      (difficulty === "Mixed" || question.difficulty === difficulty),
  );
}

export function scoreAnswers(
  questions: QuizQuestion[],
  answers: Record<string, string>,
) {
  let correct = 0;
  const details = questions.map((question) => {
    const selected = answers[question.id] ?? "";
    const isCorrect = selected === question.correctAnswerId;
    if (isCorrect) correct += 1;
    return { question, selected, isCorrect };
  });
  const total = questions.length;
  return {
    correct,
    total,
    score: total === 0 ? 0 : Math.round((correct / total) * 100),
    details,
  };
}

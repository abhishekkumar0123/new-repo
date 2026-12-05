import type { MitreTechniqueRef } from "./types";

/**
 * Technique names and tactics below were transcribed from the official MITRE
 * ATT&CK Enterprise STIX dataset (`attack-stix-data`, collection modified
 * 2026-11-05) and checked against the ATT&CK website. They are reference
 * metadata only, never a claim that a technique was observed in an incident.
 */
export const MITRE_VERSION = "v20.1";
export const MITRE_SOURCE_LABEL = "MITRE ATT&CK Enterprise v20.1";
export const MITRE_SOURCE_URL = "https://attack.mitre.org/versions/v20/";
export const MITRE_STIX_SOURCE_URL =
  "https://github.com/mitre-attack/attack-stix-data/tree/master/enterprise-attack";

function ref(
  id: string,
  name: string,
  tactics: string[],
): MitreTechniqueRef {
  return {
    id,
    name,
    tactics,
    url: `https://attack.mitre.org/techniques/${id.replace(/\./g, "/")}/`,
    isSubtechnique: id.includes("."),
  };
}

export const MITRE_TECHNIQUES: Record<string, MitreTechniqueRef> = {
  "T1566": ref("T1566", "Phishing", ["Initial Access"]),
  "T1566.001": ref("T1566.001", "Spearphishing Attachment", ["Initial Access"]),
  "T1566.002": ref("T1566.002", "Spearphishing Link", ["Initial Access"]),
  "T1589.002": ref("T1589.002", "Email Addresses", ["Reconnaissance"]),
  "T1592.002": ref("T1592.002", "Software", ["Reconnaissance"]),
  "T1595.001": ref("T1595.001", "Scanning IP Blocks", ["Reconnaissance"]),
  "T1190": ref("T1190", "Exploit Public-Facing Application", ["Initial Access"]),
  "T1078": ref("T1078", "Valid Accounts", [
    "Initial Access",
    "Persistence",
    "Privilege Escalation",
    "Defense Evasion",
  ]),
  "T1204.002": ref("T1204.002", "Malicious File", ["Execution"]),
  "T1059": ref("T1059", "Command and Scripting Interpreter", ["Execution"]),
  "T1059.001": ref("T1059.001", "PowerShell", ["Execution"]),
  "T1059.003": ref("T1059.003", "Windows Command Shell", ["Execution"]),
  "T1203": ref("T1203", "Exploitation for Client Execution", ["Execution"]),
  "T1547.001": ref("T1547.001", "Registry Run Keys / Startup Folder", [
    "Persistence",
    "Privilege Escalation",
  ]),
  "T1505.003": ref("T1505.003", "Web Shell", ["Persistence"]),
  "T1098": ref("T1098", "Account Manipulation", [
    "Persistence",
    "Privilege Escalation",
  ]),
  "T1110": ref("T1110", "Brute Force", ["Credential Access"]),
  "T1110.001": ref("T1110.001", "Password Guessing", ["Credential Access"]),
  "T1110.003": ref("T1110.003", "Password Spraying", ["Credential Access"]),
  "T1057": ref("T1057", "Process Discovery", ["Discovery"]),
  "T1087": ref("T1087", "Account Discovery", ["Discovery"]),
  "T1082": ref("T1082", "System Information Discovery", ["Discovery"]),
  "T1046": ref("T1046", "Network Service Discovery", ["Discovery"]),
  "T1021": ref("T1021", "Remote Services", ["Lateral Movement"]),
  "T1021.002": ref("T1021.002", "SMB/Windows Admin Shares", ["Lateral Movement"]),
  "T1027": ref("T1027", "Obfuscated Files or Information", ["Defense Evasion"]),
  "T1070.004": ref("T1070.004", "File Deletion", ["Defense Evasion"]),
  "T1218": ref("T1218", "System Binary Proxy Execution", ["Defense Evasion"]),
  "T1055": ref("T1055", "Process Injection", [
    "Defense Evasion",
    "Privilege Escalation",
  ]),
  "T1071.001": ref("T1071.001", "Web Protocols", ["Command and Control"]),
  "T1071.004": ref("T1071.004", "DNS", ["Command and Control"]),
  "T1105": ref("T1105", "Ingress Tool Transfer", ["Command and Control"]),
  "T1219": ref("T1219", "Remote Access Tools", ["Command and Control"]),
  "T1572": ref("T1572", "Protocol Tunneling", ["Command and Control"]),
  "T1005": ref("T1005", "Data from Local System", ["Collection"]),
  "T1213": ref("T1213", "Data from Information Repositories", ["Collection"]),
  "T1041": ref("T1041", "Exfiltration Over C2 Channel", ["Exfiltration"]),
  "T1048.003": ref("T1048.003", "Exfiltration Over Unencrypted Non-C2 Protocol", [
    "Exfiltration",
  ]),
  "T1567": ref("T1567", "Exfiltration Over Web Service", ["Exfiltration"]),
  "T1486": ref("T1486", "Data Encrypted for Impact", ["Impact"]),
  "T1490": ref("T1490", "Inhibit System Recovery", ["Impact"]),
};

export function getMitreRefs(ids: string[]): MitreTechniqueRef[] {
  const seen = new Set<string>();
  return ids.flatMap((id) => {
    if (seen.has(id)) return [];
    seen.add(id);
    const technique = MITRE_TECHNIQUES[id];
    return technique ? [technique] : [];
  });
}

export const MITRE_CAVEAT =
  "Official ATT&CK technique references are descriptive, not evidence that a technique occurred in your environment. Associate a technique with an incident only after your own investigation supports it.";

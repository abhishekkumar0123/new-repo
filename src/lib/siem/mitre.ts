import { MITRE_TECHNIQUES } from "@/lib/incident/mitre";
import type { MitreTechniqueRef } from "@/lib/incident/types";

/**
 * Additional technique metadata verified against the same official Enterprise
 * ATT&CK 20.1 STIX collection used by Part 15 (`enterprise-attack.json`).
 * Tactic labels follow the phase names in that collection: v20 uses "Stealth"
 * where older ATT&CK releases used "Defense Evasion".
 */
function ref(id: string, name: string, tactics: string[]): MitreTechniqueRef {
  return {
    id,
    name,
    tactics,
    url: `https://attack.mitre.org/techniques/${id.replace(/\./g, "/")}/`,
    isSubtechnique: id.includes("."),
  };
}

const SIEM_EXTRA_TECHNIQUES: Record<string, MitreTechniqueRef> = {
  T1562: ref("T1562", "Impair Defenses", ["Stealth"]),
  "T1562.001": ref("T1562.001", "Disable or Modify Tools", ["Stealth"]),
  "T1562.002": ref("T1562.002", "Disable Windows Event Logging", ["Stealth"]),
  T1070: ref("T1070", "Indicator Removal", ["Stealth"]),
  "T1070.004": ref("T1070.004", "File Deletion", ["Stealth"]),
  T1548: ref("T1548", "Abuse Elevation Control Mechanism", ["Privilege Escalation"]),
  T1003: ref("T1003", "OS Credential Dumping", ["Credential Access"]),
  T1071: ref("T1071", "Application Layer Protocol", ["Command and Control"]),
  "T1071.001": ref("T1071.001", "Web Protocols", ["Command and Control"]),
  T1048: ref("T1048", "Exfiltration Over Alternative Protocol", ["Exfiltration"]),
  "T1048.003": ref("T1048.003", "Exfiltration Over Unencrypted Non-C2 Protocol", [
    "Exfiltration",
  ]),
};

export const SIEM_MITRE_TECHNIQUES: Record<string, MitreTechniqueRef> = {
  ...MITRE_TECHNIQUES,
  ...SIEM_EXTRA_TECHNIQUES,
};

export function getSiemMitreRefs(ids: string[]): MitreTechniqueRef[] {
  const seen = new Set<string>();
  return ids.flatMap((id) => {
    if (seen.has(id)) return [];
    seen.add(id);
    const technique = SIEM_MITRE_TECHNIQUES[id];
    return technique ? [technique] : [];
  });
}

export const SIEM_MITRE_SOURCE_LABEL = "MITRE ATT&CK Enterprise v20.1";
export const SIEM_MITRE_SOURCE_URL = "https://attack.mitre.org/versions/v20/";
export const SIEM_MITRE_CAVEAT =
  "ATT&CK references are descriptive context, not proof that a technique occurred. Confirm each mapping against your own event evidence before using it in an incident record.";

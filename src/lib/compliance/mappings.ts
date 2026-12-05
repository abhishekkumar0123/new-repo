import type { CrossMappingRow } from "./types";

/**
 * A deliberately small set of crosswalks transcribed from the NIST CSF 2.0
 * Informative References download (CSF 2.0 Reference Tool, all references),
 * retrieved 2026-11-26 from:
 * https://csrc.nist.gov/extensions/nudp/services/json/csf/download?olirids=all
 *
 * Only NIST catalog rows for CIS Controls v8.1, ISO/IEC 27001:2022 and
 * PCI DSS 4.0.1 are included. Identifiers are reproduced as published; no
 * mapping is inferred or invented. SOC 2 is not present as a row because no
 * AICPA SOC 2 mapping was available in the consulted NIST catalog at the time
 * of review.
 */
export const MAPPING_SOURCES = [
  {
    label: "NIST CSF 2.0 Informative References (catalog page)",
    url: "https://www.nist.gov/cyberframework/informative-references",
  },
  {
    label: "CIS Controls v8.1 to CSF 2.0 (OLIR reference 185)",
    url: "https://csrc.nist.gov/projects/olir/informative-reference-catalog/details?referenceId=185",
  },
  {
    label: "ISO/IEC 27001:2022 to CSF 2.0 (OLIR reference 218)",
    url: "https://csrc.nist.gov/projects/olir/informative-reference-catalog/details?referenceId=218",
  },
  {
    label: "PCI DSS 4.0.1 to CSF 2.0 (OLIR reference 183)",
    url: "https://csrc.nist.gov/projects/olir/informative-reference-catalog/details?referenceId=183",
  },
] as const;

export const MAPPING_CAVEAT =
  "Indicative crosswalk only. NIST states that it does not conduct correctness testing on non-NIST submitted mappings, and catalog listing does not imply NIST endorsement. A related reference is not evidence of compliance, equivalence, or certification. Verify against the official documents before making decisions.";

export const CROSS_MAPPINGS: CrossMappingRow[] = [
  {
    id: "nist-gv-rr-01",
    nistSubcategory: "GV.RR-01",
    outcome:
      "Organizational leadership is responsible and accountable for cybersecurity risk and fosters a risk-aware, ethical, continually improving culture.",
    cisControls: ["14.1"],
    iso27001: ["Mandatory Clause: 7.2", "Annex A Controls: 5.4", "Control 5.4"],
    pciDss: ["12.1.4", "12.6.1", "6.2.2", "12.10.6", "12.1.3"],
    sourceLabel: "NIST CSF 2.0 Informative References download",
    sourceUrl: "https://www.nist.gov/cyberframework/informative-references",
  },
  {
    id: "nist-gv-sc-04",
    nistSubcategory: "GV.SC-04",
    outcome: "Suppliers are known and prioritized by criticality.",
    cisControls: ["15.1", "15.3"],
    iso27001: [
      "Mandatory Clause: 6.1.1",
      "Mandatory Clause: 6.1.2",
      "Mandatory Clause: 6.1.3",
      "Annex A Controls: 5.19",
      "Annex A Controls: 5.22",
    ],
    pciDss: ["12.8.1", "12.8.3", "12.8.4", "12.8.5", "12.8.2", "12.5.2", "1.2.4", "6.3.2"],
    sourceLabel: "NIST CSF 2.0 Informative References download",
    sourceUrl: "https://www.nist.gov/cyberframework/informative-references",
  },
  {
    id: "nist-id-am-01",
    nistSubcategory: "ID.AM-01",
    outcome: "Inventories of hardware managed by the organization are maintained.",
    cisControls: ["1.1"],
    iso27001: ["Annex A Controls: 5.9", "Control 5.9"],
    pciDss: ["12.5.1", "9.5.1.1", "1.2.3", "9.5.1.2"],
    sourceLabel: "NIST CSF 2.0 Informative References download",
    sourceUrl: "https://www.nist.gov/cyberframework/informative-references",
  },
  {
    id: "nist-id-am-05",
    nistSubcategory: "ID.AM-05",
    outcome:
      "Assets are prioritized based on classification, criticality, resources, and impact on the mission.",
    cisControls: ["3.7"],
    iso27001: ["Annex A Controls: 5.9", "Annex A Controls: 5.12", "Annex A Controls: 5.13"],
    pciDss: ["12.3.1", "6.3.1", "9.5.1.2.1", "10.4.2.1", "11.6.1"],
    sourceLabel: "NIST CSF 2.0 Informative References download",
    sourceUrl: "https://www.nist.gov/cyberframework/informative-references",
  },
  {
    id: "nist-pr-aa-01",
    nistSubcategory: "PR.AA-01",
    outcome:
      "Identities and credentials for authorized users, services, and hardware are managed by the organization.",
    cisControls: ["5.1", "5.6", "6.7"],
    iso27001: [
      "Annex A Controls: 5.15",
      "Annex A Controls: 5.18",
      "Annex A Controls: 8.2",
      "Annex A Controls: 8.5",
      "Control 5.16",
    ],
    pciDss: [
      "8.2.1",
      "8.6.2",
      "8.6.3",
      "3.6.1",
      "3.6.1.1",
      "3.6.1.2",
      "3.6.1.3",
      "3.6.1.4",
      "9.5.1.1",
      "12.5.1",
    ],
    sourceLabel: "NIST CSF 2.0 Informative References download",
    sourceUrl: "https://www.nist.gov/cyberframework/informative-references",
  },
  {
    id: "nist-de-cm-01",
    nistSubcategory: "DE.CM-01",
    outcome:
      "Networks and network services are monitored to find potentially adverse events.",
    cisControls: ["13.1"],
    iso27001: ["Annex A Controls: 8.16", "Control 8.15"],
    pciDss: ["10.2.1", "10.4.1", "11.2.1", "1.2.4"],
    sourceLabel: "NIST CSF 2.0 Informative References download",
    sourceUrl: "https://www.nist.gov/cyberframework/informative-references",
  },
  {
    id: "nist-de-ae-03",
    nistSubcategory: "DE.AE-03",
    outcome: "Information is correlated from multiple sources.",
    cisControls: [],
    iso27001: ["Annex A Controls: 8.15", "Annex A Controls: 8.16"],
    pciDss: ["10.2.1", "10.3.3", "10.4.1", "12.5.1", "1.2.4"],
    sourceLabel: "NIST CSF 2.0 Informative References download",
    sourceUrl: "https://www.nist.gov/cyberframework/informative-references",
  },
  {
    id: "nist-rs-ma-01",
    nistSubcategory: "RS.MA-01",
    outcome:
      "The incident response plan is executed in coordination with relevant third parties once an incident is declared.",
    cisControls: ["17.4"],
    iso27001: [
      "Annex A Controls: 5.26",
      "Annex A Controls: 5.27",
      "Annex A Controls: 5.28",
      "Control 5.26",
    ],
    pciDss: ["12.10.1", "12.10.3", "12.10.2", "12.8.2"],
    sourceLabel: "NIST CSF 2.0 Informative References download",
    sourceUrl: "https://www.nist.gov/cyberframework/informative-references",
  },
];

export const SOC2_MAPPING_NOTE =
  "No SOC 2 row is shown: the consulted NIST informative-reference catalog did not provide an AICPA TSC-to-CSF mapping at review time. Creating one here would risk a fabricated crosswalk.";

import type { Certification } from "./types";

/**
 * Certification study library. Every listed exam is paid; linked objectives and
 * preparation material may be free. Passing scores, versions, prices, and
 * renewal rules must be confirmed on the official page before planning.
 */
export const CERTIFICATIONS: Certification[] = [
  {
    id: "comptia-security-plus",
    vendor: "CompTIA",
    name: "Security+",
    level: "Beginner",
    officialUrl: "https://www.comptia.org/certifications/security",
    examCost: "Paid exam",
    examNote:
      "Paid exam. Check the current exam version on the official page; older versions have scheduled retirements. Certification is not free and is not awarded by this portfolio.",
    freePrepIds: ["comptia-security", "comptia-blog", "nist-csf"],
    relatedPathIds: ["security-foundations", "linux-fundamentals", "soc-blue-team", "grc-and-risk"],
  },
  {
    id: "comptia-network-plus",
    vendor: "CompTIA",
    name: "Network+",
    level: "Beginner",
    officialUrl: "https://www.comptia.org/certifications/network",
    examCost: "Paid exam",
    examNote: "Paid exam. The official exam objectives are a free study outline.",
    freePrepIds: ["comptia-network", "comptia-blog", "wireshark-docs"],
    relatedPathIds: ["networking-essentials"],
  },
  {
    id: "cisco-ccna",
    vendor: "Cisco",
    name: "CCNA",
    level: "Beginner",
    officialUrl:
      "https://www.cisco.com/c/en/us/training-events/training-certifications/certifications/associate/ccna.html",
    examCost: "Paid exam",
    examNote: "Paid exam. Verify current exam topics and certification validity on Cisco's site.",
    freePrepIds: ["cisco-ccna", "cisco-certifications", "wireshark-docs"],
    relatedPathIds: ["networking-essentials"],
  },
  {
    id: "microsoft-sc200",
    vendor: "Microsoft",
    name: "Security Operations Analyst (SC-200)",
    level: "Intermediate",
    officialUrl:
      "https://learn.microsoft.com/en-us/credentials/certifications/security-operations-analyst",
    examCost: "Paid exam",
    examNote:
      "Paid exam. Microsoft Learn preparation is free. Confirm passing score, renewal, and current exam details on the official page.",
    freePrepIds: ["microsoft-sc200", "microsoft-learn", "sigma-hq", "mitre-attack"],
    relatedPathIds: ["soc-blue-team", "incident-response", "detection-engineering"],
  },
  {
    id: "microsoft-sc500",
    vendor: "Microsoft",
    name: "Cloud and AI Security Engineer Associate (SC-500)",
    level: "Intermediate",
    officialUrl:
      "https://learn.microsoft.com/en-us/credentials/certifications/cloud-and-ai-security-engineer-associate",
    examCost: "Paid exam",
    examNote:
      "Paid exam. SC-500 is the current successor to the retired AZ-500; verify all exam details on the official page.",
    freePrepIds: ["microsoft-sc500", "microsoft-learn", "azure-security-benchmark", "nist-csf"],
    relatedPathIds: ["cloud-security-fundamentals", "grc-and-risk"],
  },
  {
    id: "aws-cloud-practitioner",
    vendor: "AWS",
    name: "Certified Cloud Practitioner",
    level: "Beginner",
    officialUrl: "https://aws.amazon.com/certification/certified-cloud-practitioner/",
    examCost: "Paid exam",
    examNote: "Paid exam. Useful for cloud vocabulary before security-specialised study.",
    freePrepIds: ["aws-ccp", "aws-skill-builder", "aws-security-docs"],
    relatedPathIds: ["cloud-security-fundamentals", "security-foundations"],
  },
  {
    id: "aws-security-specialty",
    vendor: "AWS",
    name: "Certified Security – Specialty",
    level: "Advanced",
    officialUrl: "https://aws.amazon.com/certification/certified-security-specialty/",
    examCost: "Paid exam",
    examNote: "Paid exam. Official sample questions and exam guide are free.",
    freePrepIds: ["aws-security-specialty", "aws-skill-builder", "aws-security-docs"],
    relatedPathIds: ["cloud-security-fundamentals", "detection-engineering"],
  },
  {
    id: "gcp-pcse",
    vendor: "Google Cloud",
    name: "Professional Cloud Security Engineer",
    level: "Advanced",
    officialUrl: "https://cloud.google.com/certifications/pcse",
    examCost: "Paid exam",
    examNote: "Paid exam. Verify current guide and sample questions on the official page.",
    freePrepIds: ["gcp-pcse", "gcp-skills", "gcp-security"],
    relatedPathIds: ["cloud-security-fundamentals", "grc-and-risk"],
  },
  {
    id: "ec-council-ceh",
    vendor: "EC-Council",
    name: "Certified Ethical Hacker (CEH)",
    level: "Intermediate",
    officialUrl: "https://www.eccouncil.org/certifications/certified-ethical-hacker/",
    examCost: "Paid exam",
    examNote:
      "Paid certification and training. Practice only in authorised labs; the official site may block automated clients but opens normally in a browser.",
    freePrepIds: ["ec-council-ceh", "owasp-wstg", "hackthebox-academy"],
    relatedPathIds: ["offensive-security-basics", "web-application-security"],
  },
  {
    id: "giac-gsec",
    vendor: "GIAC",
    name: "GSEC",
    level: "Intermediate",
    officialUrl: "https://www.giac.org/certification/gsec/",
    examCost: "Paid exam",
    examNote: "Paid exam. Free objectives are available on the official certification page.",
    freePrepIds: ["giac-gsec", "nist-csf", "linux-kernel-docs"],
    relatedPathIds: ["security-foundations", "linux-fundamentals", "grc-and-risk"],
  },
  {
    id: "giac-gcih",
    vendor: "GIAC",
    name: "GCIH",
    level: "Intermediate",
    officialUrl: "https://www.giac.org/certification/gcih/",
    examCost: "Paid exam",
    examNote: "Paid exam. Free objectives are available on the official certification page.",
    freePrepIds: ["giac-gcih", "mitre-attack", "sigma-hq"],
    relatedPathIds: ["incident-response", "soc-blue-team", "detection-engineering"],
  },
  {
    id: "giac-gcfa",
    vendor: "GIAC",
    name: "GCFA",
    level: "Advanced",
    officialUrl: "https://www.giac.org/certification/gcfa/",
    examCost: "Paid exam",
    examNote: "Paid exam. Free objectives are available on the official certification page.",
    freePrepIds: ["giac-gcfa", "mitre-attack", "linux-kernel-docs"],
    relatedPathIds: ["digital-forensics", "incident-response"],
  },
];

export const CERTIFICATION_COST_NOTE =
  "Free learning resources and published objectives do not include exam fees. Every certification listed here has a paid exam. This hub does not award, renew, or verify certifications.";

export function findCertification(id: string): Certification | null {
  return CERTIFICATIONS.find((certification) => certification.id === id) ?? null;
}

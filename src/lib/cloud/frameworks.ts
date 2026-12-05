import type {
  CloudProvider,
  CloudReference,
  ComplianceFrameworkLabel,
  ComplianceMapping,
} from "./types";

export const CLOUD_SOURCES: CloudReference[] = [
  { label: "AWS Security Documentation", url: "https://docs.aws.amazon.com/security/" },
  { label: "Azure Security Documentation", url: "https://learn.microsoft.com/en-us/azure/security/" },
  { label: "Google Cloud Security", url: "https://cloud.google.com/security" },
  { label: "CIS Benchmarks", url: "https://www.cisecurity.org/cis-benchmarks" },
  { label: "NIST Cybersecurity Framework", url: "https://www.nist.gov/cyberframework" },
  { label: "ISO/IEC 27001", url: "https://www.iso.org/standard/27001" },
  { label: "AICPA (SOC 2)", url: "https://www.aicpa-cima.com/" },
];

export const PROVIDER_SOURCES: Record<CloudProvider, CloudReference[]> = {
  AWS: [
    { label: "AWS Security Documentation", url: "https://docs.aws.amazon.com/security/" },
    { label: "IAM security best practices", url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/security.html" },
    { label: "Amazon S3 security", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/security.html" },
    { label: "Blocking public access to S3", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html" },
    { label: "AWS CloudTrail concepts", url: "https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-concepts.html" },
    { label: "AWS Well-Architected Security Pillar", url: "https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html" },
  ],
  Azure: [
    { label: "Azure security documentation", url: "https://learn.microsoft.com/en-us/azure/security/" },
    { label: "Azure Storage security guide", url: "https://learn.microsoft.com/en-us/azure/storage/common/storage-security-guide" },
    { label: "Network security groups", url: "https://learn.microsoft.com/en-us/azure/virtual-network/network-security-groups-overview" },
    { label: "Microsoft Cloud Security Benchmark", url: "https://learn.microsoft.com/en-us/security/benchmark/azure/introduction" },
  ],
  GCP: [
    { label: "Google Cloud Security", url: "https://cloud.google.com/security" },
    { label: "Cloud Storage access control", url: "https://cloud.google.com/storage/docs/access-control" },
    { label: "Cloud Storage access control best practices", url: "https://cloud.google.com/storage/docs/access-control/best-practices-access-control" },
    { label: "Default encryption at rest", url: "https://cloud.google.com/storage/docs/encryption/default-keys" },
    { label: "IAM roles", url: "https://cloud.google.com/iam/docs/understanding-roles" },
    { label: "VPC firewall rules", url: "https://cloud.google.com/vpc/docs/firewalls" },
  ],
};

export const CIS_URL = "https://www.cisecurity.org/cis-benchmarks";
export const NIST_URL = "https://www.nist.gov/cyberframework";

/**
 * Framework references below are deliberately broad. CIS publishes multiple
 * provider-specific benchmarks and versions, and exact control numbers change
 * between versions, so this app does not claim a specific control number.
 * NIST function-level labels are orientation aids, not formal mappings.
 */
export function indicativeMappings(
  topic: "access" | "data" | "network" | "logging" | "monitoring" | "configuration",
  provider: CloudProvider,
): ComplianceMapping[] {
  const cisTarget: Record<CloudProvider, string> = {
    AWS: "CIS Amazon Web Services Foundations Benchmark",
    Azure: "CIS Microsoft Azure Foundations Benchmark",
    GCP: "CIS Google Cloud Platform Foundation Benchmark",
  };

  const nist: Record<typeof topic, string> = {
    access: "NIST CSF 2.0 — Protect (PR), Identity and Access Management",
    data: "NIST CSF 2.0 — Protect (PR), Data Security",
    network: "NIST CSF 2.0 — Protect (PR), technology infrastructure",
    logging: "NIST CSF 2.0 — Detect (DE), Continuous Monitoring",
    monitoring: "NIST CSF 2.0 — Detect (DE), Continuous Monitoring",
    configuration: "NIST CSF 2.0 — Identify (ID) and Protect (PR)",
  };

  const iso: Record<typeof topic, string> = {
    access: "ISO/IEC 27001:2022 Annex A 5.15, 8.2 (indicative)",
    data: "ISO/IEC 27001:2022 Annex A 5.23, 8.24 (indicative)",
    network: "ISO/IEC 27001:2022 Annex A 5.15, 8.20 (indicative)",
    logging: "ISO/IEC 27001:2022 Annex A 8.15 (indicative)",
    monitoring: "ISO/IEC 27001:2022 Annex A 8.16 (indicative)",
    configuration: "ISO/IEC 27001:2022 Annex A 5.23, 8.9 (indicative)",
  };

  const soc2: Record<typeof topic, string> = {
    access: "SOC 2 Common Criteria CC6.1, CC6.3 (indicative)",
    data: "SOC 2 Common Criteria CC6.1 (indicative)",
    network: "SOC 2 Common Criteria CC6.6 (indicative)",
    logging: "SOC 2 Common Criteria CC7.2 (indicative)",
    monitoring: "SOC 2 Common Criteria CC7.2 (indicative)",
    configuration: "SOC 2 Common Criteria CC6.1, CC7.2 (indicative)",
  };

  const generalNote =
    "Indicative alignment for study only. Verify against the current licensed standard text. This is not an audit finding, certification, or attestation.";

  return [
    {
      framework: "CIS Benchmarks",
      reference: `${cisTarget[provider]} — check the current version for exact control numbering`,
      note: generalNote,
      url: CIS_URL,
    },
    {
      framework: "NIST CSF 2.0",
      reference: nist[topic],
      note: "Function/category-level orientation. Not a formal NIST mapping or conformance claim.",
      url: NIST_URL,
    },
    {
      framework: "ISO/IEC 27001:2022",
      reference: iso[topic],
      note: generalNote,
      url: "https://www.iso.org/standard/27001",
    },
    {
      framework: "SOC 2",
      reference: soc2[topic],
      note: generalNote,
      url: "https://www.aicpa-cima.com/",
    },
    {
      framework: "Provider guidance",
      reference: `${provider} security documentation`,
      note: "Official provider guidance. Follow the current documentation for your service and region.",
      url: PROVIDER_SOURCES[provider][0].url,
    },
  ];
}

export const MAPPING_CAVEAT =
  "Framework references are indicative study aids assembled from public sources. This tool does not perform audits, issue certifications, or evaluate conformance to a licensed standard. CIS control numbers are intentionally omitted because they vary by benchmark and version.";

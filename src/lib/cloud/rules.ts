import { indicativeMappings, PROVIDER_SOURCES } from "./frameworks";
import type {
  CandidateResource,
  CloudProvider,
  DetectionRule,
  CloudReference,
} from "./types";
import {
  asArray,
  containsCredentialMaterial,
  evidenceLines,
  hasFullWildcard,
  hasServiceWildcard,
  isAllowEffect,
  isAdminPort,
  isPublicCidr,
  isPublicPrincipal,
  isRecord,
  normalizedStrings,
  readBool,
} from "./utils";

const ALL_KINDS = [
  "aws-s3-bucket",
  "aws-iam-policy",
  "aws-security-group",
  "aws-cloudtrail",
  "azure-storage",
  "azure-role",
  "azure-nsg",
  "gcp-bucket",
  "gcp-iam",
  "gcp-firewall",
] as const;

function ref(label: string, url: string): CloudReference {
  return { label, url };
}

function statements(resource: CandidateResource): Record<string, unknown>[] {
  const direct = asArray(resource.data.Statement);
  if (direct.length > 0) return direct.filter(isRecord);

  const bucketPolicy = resource.data.BucketPolicy;
  if (isRecord(bucketPolicy)) {
    return asArray(bucketPolicy.Statement).filter(isRecord);
  }
  const policyDocument = resource.data.policyDocument;
  if (isRecord(policyDocument)) {
    return asArray(policyDocument.Statement).filter(isRecord);
  }
  return [];
}

function statementEvidence(statement: Record<string, unknown>): string {
  return [
    `Effect = ${String(statement.Effect ?? "unspecified")}`,
    `Principal = ${JSON.stringify(statement.Principal ?? "unspecified").slice(0, 160)}`,
    `Action = ${JSON.stringify(statement.Action ?? "unspecified").slice(0, 160)}`,
    `Resource = ${JSON.stringify(statement.Resource ?? "unspecified").slice(0, 160)}`,
  ]
    .join("\n")
    .replace(/(secret|token|password|credential|key)"?\s*[:=]\s*"[^"]+"/gi, "$1 = [redacted]")
    .slice(0, 900);
}

function actionsOf(statement: Record<string, unknown>): string[] {
  return normalizedStrings(statement.Action);
}

function resourcesOf(statement: Record<string, unknown>): string[] {
  return normalizedStrings(statement.Resource);
}

function gcpBindings(resource: CandidateResource): Record<string, unknown>[] {
  return asArray(resource.data.bindings).filter(isRecord);
}

function azureActions(resource: CandidateResource): string[] {
  const permissions = asArray(resource.data.permissions);
  return permissions.flatMap((permission) =>
    isRecord(permission) ? normalizedStrings(permission.actions) : [],
  );
}

function azureScope(resource: CandidateResource): string[] {
  return normalizedStrings(resource.data.assignableScopes);
}

function firstPublicIngress(data: Record<string, unknown>, prefix: string): string | null {
  for (const entry of asArray(data[prefix])) {
    if (!isRecord(entry)) continue;
    const source = entry.sourceAddressPrefix ?? entry.sourceAddressPrefixes ?? entry.cidr;
    const sources = Array.isArray(source) ? normalizedStrings(source) : normalizedStrings([source]);
    if (!sources.some(isPublicCidr)) continue;
    const ports = String(
      entry.destinationPortRange ?? entry.DestinationPortRange ?? entry.fromPort ?? "*",
    );
    if (isAdminPort(ports)) return ports;
  }
  return null;
}

export const DETECTION_RULES: DetectionRule[] = [
  {
    id: "CLOUD-PUB-001",
    title: "Storage lacks complete public access blocking",
    category: "Public Access",
    severity: "High",
    kinds: ["aws-s3-bucket"],
    explanation:
      "The supplied S3 bucket configuration does not show all four S3 Block Public Access settings as enabled. Without them, a future ACL or bucket policy change can make objects publicly reachable. This is a configuration review of the supplied document, not a live account check.",
    remediation:
      "Enable BlockPublicAcls, IgnorePublicAcls, BlockPublicPolicy, and RestrictPublicBuckets at the bucket and account level unless a documented exception requires otherwise. Verify the effective settings in the AWS console or AWS Config.",
    references: [ref("Blocking public access to S3", PROVIDER_SOURCES.AWS[3].url), ref("AWS Security Documentation", PROVIDER_SOURCES.AWS[0].url)],
    mappings: indicativeMappings("access", "AWS"),
    detect: (resource) => {
      const block = resource.data.PublicAccessBlockConfiguration;
      const flags = [
        "BlockPublicAcls",
        "IgnorePublicAcls",
        "BlockPublicPolicy",
        "RestrictPublicBuckets",
      ];
      if (!isRecord(block)) {
        return { evidence: "PublicAccessBlockConfiguration = not present in supplied configuration" };
      }
      const missing = flags.filter((flag) => readBool(block, [flag]) !== true);
      if (missing.length === 0) return null;
      return {
        evidence: evidenceLines(resource, ["BucketName", "PublicAccessBlockConfiguration"], 4) +
          `\nNot enabled: ${missing.join(", ")}`,
        severity: readBool(block, ["BlockPublicPolicy"]) === false ? "Critical" : "High",
      };
    },
  },
  {
    id: "CLOUD-PUB-002",
    title: "Storage policy grants a public principal",
    category: "Public Access",
    severity: "Critical",
    kinds: ["aws-s3-bucket", "aws-iam-policy"],
    explanation:
      "An allow statement uses a public principal (*, AllUsers, or AllAuthenticatedUsers). If the attached resource contains data, this can permit anonymous or broadly authenticated read/write access.",
    remediation:
      "Replace the public principal with specific AWS accounts, roles, or users. Where public distribution is intentional, scope it to read-only on a dedicated bucket and keep Block Public Access and explicit deny conditions in place.",
    references: [ref("Amazon S3 security", PROVIDER_SOURCES.AWS[2].url), ref("IAM security", PROVIDER_SOURCES.AWS[1].url)],
    mappings: indicativeMappings("access", "AWS"),
    detect: (resource) => {
      const found = statements(resource).find(
        (statement) => isAllowEffect(statement.Effect) && isPublicPrincipal(statement.Principal),
      );
      if (!found) return null;
      return { evidence: statementEvidence(found) };
    },
  },
  {
    id: "CLOUD-PUB-003",
    title: "Azure blob public access is allowed",
    category: "Public Access",
    severity: "High",
    kinds: ["azure-storage"],
    explanation:
      "The storage account explicitly allows public blob access. Containers with anonymous access can then be read by unauthenticated callers if their individual access level permits it.",
    remediation:
      "Set allowBlobPublicAccess to false, review each container's anonymous access level, and use scoped shared access signatures or Azure AD authorization for intentional sharing.",
    references: [ref("Azure Storage security guide", PROVIDER_SOURCES.Azure[1].url), ref("Azure security documentation", PROVIDER_SOURCES.Azure[0].url)],
    mappings: indicativeMappings("access", "Azure"),
    detect: (resource) => {
      const allowed = readBool(resource.data, ["allowBlobPublicAccess"]);
      if (allowed !== true) return null;
      return { evidence: evidenceLines(resource, ["name", "allowBlobPublicAccess"]) };
    },
  },
  {
    id: "CLOUD-PUB-004",
    title: "GCP bucket public access prevention is not enforced",
    category: "Public Access",
    severity: "High",
    kinds: ["gcp-bucket"],
    explanation:
      "Public access prevention is not shown as enforced in the supplied bucket configuration. Without it, allUsers or allAuthenticatedUsers bindings and legacy ACLs can expose bucket contents.",
    remediation:
      "Set iamConfiguration.publicAccessPrevention to enforced, enable uniform bucket-level access, and remove public bindings or ACLs. Confirm the effective setting in Cloud Storage.",
    references: [ref("Cloud Storage access control", PROVIDER_SOURCES.GCP[1].url), ref("Access control best practices", PROVIDER_SOURCES.GCP[2].url)],
    mappings: indicativeMappings("access", "GCP"),
    detect: (resource) => {
      const iam = resource.data.iamConfiguration;
      const value = isRecord(iam) ? String(iam.publicAccessPrevention ?? "") : "";
      const normalized = value.toLowerCase();
      if (normalized === "enforced") return null;
      if (!normalized) {
        return {
          evidence: evidenceLines(resource, ["bucket", "name", "iamConfiguration"]) +
            "\npublicAccessPrevention = not shown as enforced",
          severity: "Medium",
        };
      }
      return { evidence: `publicAccessPrevention = ${value}` };
    },
  },
  {
    id: "CLOUD-PUB-005",
    title: "IAM binding includes a public member",
    category: "IAM & Permissions",
    severity: "High",
    kinds: ["gcp-iam", "gcp-bucket"],
    explanation:
      "A binding grants a role to allUsers or allAuthenticatedUsers. Anonymous or any authenticated Google account may receive the bound permissions on the resource.",
    remediation:
      "Remove public members and grant access to specific principals. If public read access is required, use a narrowly scoped role on a dedicated bucket and enforce public access prevention where appropriate.",
    references: [ref("IAM roles", PROVIDER_SOURCES.GCP[4].url), ref("Google Cloud Security", PROVIDER_SOURCES.GCP[0].url)],
    mappings: indicativeMappings("access", "GCP"),
    detect: (resource) => {
      const binding = gcpBindings(resource).find((item) =>
        asArray(item.members).some(
          (member) =>
            typeof member === "string" &&
            ["allusers", "allauthenticatedusers"].includes(member.trim().toLowerCase()),
        ),
      );
      if (!binding) return null;
      const role = String(binding.role ?? "");
      const privileged = /owner|editor|admin/i.test(role);
      return {
        evidence: `role = ${role}\nmembers = ${JSON.stringify(binding.members).slice(0, 400)}`,
        severity: privileged ? "Critical" : "High",
      };
    },
  },
  {
    id: "CLOUD-IAM-001",
    title: "Allow statement uses a full wildcard action",
    category: "IAM & Permissions",
    severity: "High",
    kinds: ["aws-iam-policy", "azure-role"],
    explanation:
      "An allow statement uses '*' or '*:*' as the action, which grants every operation the policy service supports. This violates least privilege and can permit privilege escalation or destructive actions.",
    remediation:
      "Replace the wildcard with the specific actions required for the workload. Separate administrative and day-to-day permissions, and apply explicit denies for sensitive operations.",
    references: [ref("IAM security best practices", PROVIDER_SOURCES.AWS[1].url), ref("Azure security documentation", PROVIDER_SOURCES.Azure[0].url)],
    mappings: indicativeMappings("access", "AWS"),
    detect: (resource) => {
      if (resource.kind === "azure-role") {
        const actions = azureActions(resource);
        if (!hasFullWildcard(actions)) return null;
        const scope = azureScope(resource);
        return {
          evidence:
            `actions = ${actions.join(", ").slice(0, 400)}\nassignableScopes = ${scope.join(", ").slice(0, 300)}`,
          severity: scope.some((item) => item === "*" || item.split("/").length <= 3) ? "Critical" : "High",
        };
      }
      const statement = statements(resource).find(
        (item) => isAllowEffect(item.Effect) && hasFullWildcard(actionsOf(item)),
      );
      if (!statement) return null;
      const scope = resourcesOf(statement);
      return {
        evidence: statementEvidence(statement),
        severity: scope.includes("*") ? "Critical" : "High",
      };
    },
  },
  {
    id: "CLOUD-IAM-002",
    title: "Service-wide wildcard permissions",
    category: "Excessive Permissions",
    severity: "High",
    kinds: ["aws-iam-policy", "azure-role"],
    explanation:
      "An allow statement grants every action within a service (for example s3:* or iam:*). This is broader than a task-oriented permission set and often enables unintended changes.",
    remediation:
      "Enumerate the exact API actions needed, then test the policy in a non-production environment. Use Managed Policies or permission boundaries where they reduce blast radius.",
    references: [ref("IAM security best practices", PROVIDER_SOURCES.AWS[1].url), ref("Microsoft Cloud Security Benchmark", PROVIDER_SOURCES.Azure[3].url)],
    mappings: indicativeMappings("access", "Azure"),
    detect: (resource) => {
      const actions =
        resource.kind === "azure-role"
          ? azureActions(resource)
          : statements(resource)
              .filter((item) => isAllowEffect(item.Effect))
              .flatMap(actionsOf);
      if (!hasServiceWildcard(actions)) return null;
      return { evidence: `actions = ${actions.join(", ").slice(0, 500)}` };
    },
  },
  {
    id: "CLOUD-IAM-003",
    title: "Allow statement applies to every resource",
    category: "IAM & Permissions",
    severity: "Medium",
    kinds: ["aws-iam-policy"],
    explanation:
      "An allow statement names Resource '*' without using a full wildcard action. Resource-scoped wildcard permissions still apply across the account and can be too broad for a workload role.",
    remediation:
      "Narrow Resource to the specific ARNs required. If the statement is part of an administrative role, document the scope and add conditions such as account, region, or tag restrictions.",
    references: [ref("IAM security best practices", PROVIDER_SOURCES.AWS[1].url)],
    mappings: indicativeMappings("access", "AWS"),
    detect: (resource) => {
      const statement = statements(resource).find(
        (item) => isAllowEffect(item.Effect) && resourcesOf(item).includes("*"),
      );
      if (!statement) return null;
      return { evidence: statementEvidence(statement) };
    },
  },
  {
    id: "CLOUD-IAM-004",
    title: "GCP primitive owner or editor role binding",
    category: "IAM & Permissions",
    severity: "High",
    kinds: ["gcp-iam"],
    explanation:
      "Primitive roles such as roles/owner and roles/editor grant very broad project or organization permissions. They are difficult to constrain and commonly exceed what a workload needs.",
    remediation:
      "Replace primitive roles with predefined or custom roles limited to the required permissions, and assign them at the narrowest resource scope.",
    references: [ref("IAM roles", PROVIDER_SOURCES.GCP[4].url)],
    mappings: indicativeMappings("access", "GCP"),
    detect: (resource) => {
      const binding = gcpBindings(resource).find((item) =>
        /^roles\/(owner|editor)$/i.test(String(item.role ?? "")),
      );
      if (!binding) return null;
      return {
        evidence: `role = ${String(binding.role)}\nmembers = ${JSON.stringify(binding.members).slice(0, 400)}`,
      };
    },
  },
  {
    id: "CLOUD-IAM-005",
    title: "Azure broad-scope role assignment",
    category: "Excessive Permissions",
    severity: "Medium",
    kinds: ["azure-role"],
    explanation:
      "A broad built-in role is assignable at a subscription or higher scope. Even without a full wildcard action, this can expose many resources to change.",
    remediation:
      "Use a narrower built-in or custom role and assign it at resource-group or resource scope unless subscription-wide access is required and documented.",
    references: [ref("Azure security documentation", PROVIDER_SOURCES.Azure[0].url)],
    mappings: indicativeMappings("access", "Azure"),
    detect: (resource) => {
      const name = String(resource.data.roleName ?? resource.data.name ?? "");
      const scope = azureScope(resource);
      if (!/contributor|owner/i.test(name)) return null;
      if (!scope.some((item) => item === "*" || item.split("/").length <= 3)) return null;
      return { evidence: `roleName = ${name}\nassignableScopes = ${scope.join(", ").slice(0, 300)}` };
    },
  },
  {
    id: "CLOUD-IAM-006",
    title: "Credential-shaped material in configuration",
    category: "Weak Configuration",
    severity: "Critical",
    kinds: [...ALL_KINDS],
    explanation:
      "The supplied document contains a string shaped like an access key or private key. If it is real, it is already exposed to anyone who received the document. This rule reports no key material.",
    remediation:
      "Remove the secret from the document and any repository, revoke or rotate the credential immediately, and replace it with a managed identity, role assumption, or secret manager reference.",
    references: [ref("AWS Security Documentation", PROVIDER_SOURCES.AWS[0].url), ref("Azure secrets management", "https://learn.microsoft.com/en-us/azure/security/fundamentals/secrets-best-practices")],
    mappings: indicativeMappings("access", "AWS"),
    detect: (resource) => {
      if (!containsCredentialMaterial(JSON.stringify(resource.data))) return null;
      return { evidence: "credential-shaped value detected (value withheld and redacted)" };
    },
  },
  {
    id: "CLOUD-ENC-001",
    title: "Explicit storage encryption setting is absent",
    category: "Encryption",
    severity: "Medium",
    kinds: ["aws-s3-bucket"],
    explanation:
      "No server-side encryption configuration was supplied for this bucket. AWS applies default encryption to new objects in many cases, but the effective bucket setting must be verified because it can be overridden.",
    remediation:
      "Confirm the bucket's default encryption setting and set SSE-S3 or SSE-KMS explicitly. Use a customer-managed KMS key where policy or data-classification requirements call for it.",
    references: [ref("Amazon S3 security", PROVIDER_SOURCES.AWS[2].url)],
    mappings: indicativeMappings("data", "AWS"),
    detect: (resource) => {
      if (resource.data.ServerSideEncryptionConfiguration !== undefined) return null;
      return {
        evidence: evidenceLines(resource, ["BucketName"]) +
          "\nServerSideEncryptionConfiguration = not present in supplied configuration",
      };
    },
  },
  {
    id: "CLOUD-ENC-002",
    title: "Insecure transport may be permitted",
    category: "Encryption",
    severity: "High",
    kinds: ["aws-s3-bucket"],
    explanation:
      "A bucket policy condition appears to reference SecureTransport with a false value. That can permit requests over plain HTTP unless the condition is correctly written and attached.",
    remediation:
      "Require aws:SecureTransport = true with an explicit Deny on s3:* for requests that do not use TLS. Test the policy in a non-production bucket.",
    references: [ref("Amazon S3 security", PROVIDER_SOURCES.AWS[2].url)],
    mappings: indicativeMappings("data", "AWS"),
    detect: (resource) => {
      const serialized = JSON.stringify(statements(resource)).toLowerCase();
      if (!serialized.includes("securetransport") || !serialized.includes("false")) return null;
      return { evidence: "bucket policy contains a SecureTransport condition with a false value" };
    },
  },
  {
    id: "CLOUD-ENC-003",
    title: "Azure infrastructure encryption not required",
    category: "Encryption",
    severity: "Medium",
    kinds: ["azure-storage"],
    explanation:
      "The storage account explicitly disables infrastructure-level encryption. Platform encryption at rest still applies, but the additional layer is not enabled where the configuration calls for it.",
    remediation:
      "Enable infrastructure encryption for new accounts when required by your data-protection standard, and review key management with Azure Key Vault. This setting often cannot be changed after account creation.",
    references: [ref("Azure Storage security guide", PROVIDER_SOURCES.Azure[1].url)],
    mappings: indicativeMappings("data", "Azure"),
    detect: (resource) => {
      const encryption = resource.data.encryption;
      if (!isRecord(encryption) || readBool(encryption, ["requireInfrastructureEncryption"]) !== false) {
        return null;
      }
      return { evidence: evidenceLines(resource, ["name", "encryption"], 5) };
    },
  },
  {
    id: "CLOUD-ENC-004",
    title: "Customer-managed key not configured for bucket",
    category: "Encryption",
    severity: "Low",
    kinds: ["gcp-bucket"],
    explanation:
      "No customer-managed encryption key is shown. Google Cloud Storage encrypts data at rest by default, so this is a key-control observation rather than a missing-encryption finding.",
    remediation:
      "If your policy requires control over key rotation or access, configure a CMEK with Cloud KMS. Otherwise document that Google-managed default encryption is accepted.",
    references: [ref("Default encryption at rest", PROVIDER_SOURCES.GCP[3].url)],
    mappings: indicativeMappings("data", "GCP"),
    detect: (resource) => {
      const encryption = resource.data.encryption;
      if (isRecord(encryption) && (encryption.defaultKMSKeyName || encryption.defaultKmsKeyName)) {
        return null;
      }
      return {
        evidence: evidenceLines(resource, ["bucket", "name", "encryption"]) +
          "\nencryption.defaultKMSKeyName = not present",
      };
    },
  },
  {
    id: "CLOUD-LOG-001",
    title: "S3 access logging is not configured",
    category: "Logging & Monitoring",
    severity: "Medium",
    kinds: ["aws-s3-bucket"],
    explanation:
      "No access logging configuration was supplied for this bucket. Without server access logs or CloudTrail data events, object-level access is harder to investigate. Absence in a document does not prove logging is disabled in the account.",
    remediation:
      "Enable server access logging or CloudTrail data events for the bucket, send logs to a separate secured bucket, and define a retention period.",
    references: [ref("AWS CloudTrail concepts", PROVIDER_SOURCES.AWS[4].url)],
    mappings: indicativeMappings("logging", "AWS"),
    detect: (resource) => {
      if (resource.data.LoggingConfiguration !== undefined) return null;
      return {
        evidence: evidenceLines(resource, ["BucketName"]) +
          "\nLoggingConfiguration = not present in supplied configuration",
      };
    },
  },
  {
    id: "CLOUD-LOG-002",
    title: "CloudTrail logging coverage is incomplete",
    category: "Logging & Monitoring",
    severity: "High",
    kinds: ["aws-cloudtrail"],
    explanation:
      "The supplied trail configuration has logging disabled, covers only one region, or has log file validation disabled. Reduced coverage can leave management or data events unrecorded.",
    remediation:
      "Enable an organization-wide multi-region trail, enable log file validation, and deliver logs to a dedicated bucket with restricted access and lifecycle retention.",
    references: [ref("AWS CloudTrail concepts", PROVIDER_SOURCES.AWS[4].url)],
    mappings: indicativeMappings("logging", "AWS"),
    detect: (resource) => {
      const logging = readBool(resource.data, ["isLogging", "IsLogging"]);
      const multiRegion = readBool(resource.data, ["isMultiRegionTrail", "IsMultiRegionTrail"]);
      const validation = readBool(resource.data, ["logValidationEnabled", "LogFileValidationEnabled"]);
      const problems: string[] = [];
      let severity: "Critical" | "High" | "Medium" = "Medium";
      if (logging === false) {
        problems.push("isLogging = false");
        severity = "Critical";
      }
      if (multiRegion === false) {
        problems.push("isMultiRegionTrail = false");
        severity = "High";
      }
      if (validation === false) problems.push("logValidationEnabled = false");
      if (problems.length === 0) return null;
      return {
        evidence: `${evidenceLines(resource, ["Name", "TrailARN"], 3)}\n${problems.join("\n")}`,
        severity,
      };
    },
  },
  {
    id: "CLOUD-LOG-003",
    title: "Azure diagnostic settings are absent",
    category: "Logging & Monitoring",
    severity: "Medium",
    kinds: ["azure-storage"],
    explanation:
      "No diagnostic settings were supplied for the storage account. Platform and audit logs are needed to investigate access and configuration changes.",
    remediation:
      "Configure diagnostic settings to send logs and metrics to a Log Analytics workspace, storage account, or event hub, and enable the categories relevant to your environment.",
    references: [ref("Azure security documentation", PROVIDER_SOURCES.Azure[0].url)],
    mappings: indicativeMappings("logging", "Azure"),
    detect: (resource) => {
      const settings = asArray(resource.data.diagnosticSettings);
      if (settings.length > 0) return null;
      return {
        evidence: evidenceLines(resource, ["name"]) + "\ndiagnosticSettings = not present",
      };
    },
  },
  {
    id: "CLOUD-LOG-004",
    title: "GCP bucket access logging is not configured",
    category: "Logging & Monitoring",
    severity: "Low",
    kinds: ["gcp-bucket"],
    explanation:
      "No bucket logging configuration was supplied. Cloud Storage can write access logs to a destination bucket, and audit logs remain the primary control plane source.",
    remediation:
      "Enable Cloud Storage access logs to a secured destination bucket and confirm that admin activity and data access audit logs are enabled for the project.",
    references: [ref("Cloud Storage access control", PROVIDER_SOURCES.GCP[1].url)],
    mappings: indicativeMappings("logging", "GCP"),
    detect: (resource) => {
      if (resource.data.logging !== undefined) return null;
      return { evidence: evidenceLines(resource, ["bucket", "name"]) + "\nlogging = not present" };
    },
  },
  {
    id: "CLOUD-MON-001",
    title: "Monitoring is explicitly disabled or empty",
    category: "Logging & Monitoring",
    severity: "Medium",
    kinds: [...ALL_KINDS],
    explanation:
      "The supplied configuration explicitly disables monitoring or supplies an empty alarm/monitoring set. Logging alone does not alert an analyst to suspicious activity.",
    remediation:
      "Create alerts for relevant security events, route them to a monitored channel, and test that the alert fires with a controlled event.",
    references: [ref("NIST Cybersecurity Framework", "https://www.nist.gov/cyberframework")],
    mappings: indicativeMappings("monitoring", "AWS"),
    detect: (resource) => {
      const monitoring = resource.data.monitoring;
      const alarms = resource.data.alarms;
      const enabled = isRecord(monitoring) ? readBool(monitoring, ["enabled"]) : null;
      const emptyAlarms = Array.isArray(alarms) && alarms.length === 0;
      if (enabled !== false && !emptyAlarms) return null;
      return {
        evidence:
          (enabled === false ? "monitoring.enabled = false\n" : "") +
          (emptyAlarms ? "alarms = []" : "") +
          (resource.data.name ? `\nresource = ${String(resource.data.name).slice(0, 120)}` : ""),
      };
    },
  },
  {
    id: "CLOUD-NET-001",
    title: "Security group allows inbound Internet access",
    category: "Network Security",
    severity: "High",
    kinds: ["aws-security-group"],
    explanation:
      "An inbound rule allows a public CIDR on management or all ports. Internet-exposed management services are a common initial-access path.",
    remediation:
      "Restrict the source to trusted CIDRs or a bastion/VPN, remove 0.0.0.0/0 management rules, and add network ACLs or AWS Security Hub rules to detect regressions.",
    references: [ref("AWS VPC security", "https://docs.aws.amazon.com/vpc/latest/userguide/security.html")],
    mappings: indicativeMappings("network", "AWS"),
    detect: (resource) => {
      const port = firstPublicIngress(resource.data, "IpPermissions");
      if (!port) return null;
      return {
        evidence: evidenceLines(resource, ["GroupId", "GroupName"], 3) + `\npublic source with ports = ${port}`,
        severity: isAdminPort(port) ? "Critical" : "High",
      };
    },
  },
  {
    id: "CLOUD-NET-002",
    title: "Azure NSG allows inbound Internet access",
    category: "Network Security",
    severity: "High",
    kinds: ["azure-nsg"],
    explanation:
      "An inbound network security group rule allows a public source prefix on management or all ports. This creates direct Internet exposure for the targeted port.",
    remediation:
      "Restrict the source address prefix, remove broad allow rules, and use just-in-time VM access or a bastion host for management ports.",
    references: [ref("Network security groups", PROVIDER_SOURCES.Azure[2].url)],
    mappings: indicativeMappings("network", "Azure"),
    detect: (resource) => {
      const port = firstPublicIngress(resource.data, "securityRules");
      if (!port) return null;
      return {
        evidence: evidenceLines(resource, ["name", "networkSecurityGroupName"], 3) +
          `\npublic source with ports = ${port}`,
        severity: isAdminPort(port) ? "Critical" : "High",
      };
    },
  },
  {
    id: "CLOUD-NET-003",
    title: "GCP firewall allows inbound Internet access",
    category: "Network Security",
    severity: "High",
    kinds: ["gcp-firewall"],
    explanation:
      "An ingress firewall rule allows 0.0.0.0/0 or ::/0 on management or all ports. Restricting management traffic is a baseline network control.",
    remediation:
      "Limit source ranges to trusted networks, use Identity-Aware Proxy or a bastion for SSH/RDP, and review firewall priority so deny rules are not overridden.",
    references: [ref("VPC firewall rules", PROVIDER_SOURCES.GCP[5].url)],
    mappings: indicativeMappings("network", "GCP"),
    detect: (resource) => {
      const ingress = asArray(resource.data.allowed).filter(isRecord);
      const ranges = normalizedStrings(resource.data.sourceRanges);
      if (!ranges.some(isPublicCidr)) return null;
      const ports = ingress
        .flatMap((item) => normalizedStrings(item.ports))
        .join(", ");
      const effective = ports || "all ports";
      return {
        evidence:
          evidenceLines(resource, ["name", "direction", "sourceRanges"], 4) +
          `\nallowed ports = ${effective.slice(0, 200)}`,
        severity: isAdminPort(effective) ? "Critical" : "High",
      };
    },
  },
  {
    id: "CLOUD-NET-004",
    title: "Unrestricted outbound network rule",
    category: "Network Security",
    severity: "Low",
    kinds: ["aws-security-group", "azure-nsg", "gcp-firewall"],
    explanation:
      "An egress rule allows all destinations and ports. Broad egress can complicate data-exfiltration detection and incident containment.",
    remediation:
      "Define required destinations through a NAT gateway, proxy, or firewall, and log denied egress attempts. Document any intentional allow-all rule.",
    references: [ref("AWS VPC security", "https://docs.aws.amazon.com/vpc/latest/userguide/security.html"), ref("VPC firewall rules", PROVIDER_SOURCES.GCP[5].url)],
    mappings: indicativeMappings("network", "GCP"),
    detect: (resource) => {
      if (resource.kind === "gcp-firewall") {
        if (String(resource.data.direction ?? "").toUpperCase() !== "EGRESS") return null;
        const destination = normalizedStrings(resource.data.destinationRanges);
        if (!destination.some(isPublicCidr)) return null;
        const ports = asArray(resource.data.allowed)
          .filter(isRecord)
          .flatMap((item) => normalizedStrings(item.ports))
          .join(", ");
        if (ports && !isAdminPort(ports)) return null;
      } else if (resource.kind === "aws-security-group") {
        const egress = asArray(resource.data.IpPermissionsEgress).filter(isRecord);
        const open = egress.some((item) =>
          normalizedStrings([item.IpRanges, item.Ipv6Ranges]).some(
            (range) => range.includes("0.0.0.0/0") || range.includes("::/0"),
          ),
        );
        if (!open) return null;
      } else {
        const egress = asArray(resource.data.securityRules).filter(
          (item) =>
            isRecord(item) &&
            String(item.access ?? "").toLowerCase() === "allow" &&
            String(item.direction ?? "").toLowerCase() === "outbound",
        );
        if (egress.length === 0) return null;
      }
      return { evidence: evidenceLines(resource, ["GroupId", "name", "direction", "destinationRanges"], 5) };
    },
  },
  {
    id: "CLOUD-CFG-001",
    title: "Bucket versioning is not enabled",
    category: "Weak Configuration",
    severity: "Medium",
    kinds: ["aws-s3-bucket"],
    explanation:
      "Versioning is not shown as enabled. Without it, accidental overwrites or deletes can be harder to recover, and detection of unauthorized changes is weaker.",
    remediation:
      "Enable bucket versioning, apply lifecycle rules to control storage cost, and protect versions with MFA delete where operationally appropriate.",
    references: [ref("Amazon S3 security", PROVIDER_SOURCES.AWS[2].url)],
    mappings: indicativeMappings("configuration", "AWS"),
    detect: (resource) => {
      const versioning = resource.data.VersioningConfiguration;
      const status = isRecord(versioning) ? String(versioning.Status ?? "") : "";
      if (status.toLowerCase() === "enabled") return null;
      return {
        evidence: evidenceLines(resource, ["BucketName", "VersioningConfiguration"], 4),
      };
    },
  },
  {
    id: "CLOUD-CFG-002",
    title: "Uniform bucket-level access is not enabled",
    category: "Weak Configuration",
    severity: "Medium",
    kinds: ["gcp-bucket"],
    explanation:
      "Uniform bucket-level access is not shown as enabled. Mixed IAM and ACL permissions make effective access harder to audit and can leave object ACLs publicly readable.",
    remediation:
      "Enable uniform bucket-level access, migrate required access to IAM, and review legacy object ACLs before enforcement.",
    references: [ref("Cloud Storage access control", PROVIDER_SOURCES.GCP[1].url)],
    mappings: indicativeMappings("configuration", "GCP"),
    detect: (resource) => {
      const uniform = resource.data.uniformBucketLevelAccess;
      const enabled = isRecord(uniform) ? readBool(uniform, ["enabled"]) : null;
      if (enabled === true) return null;
      return {
        evidence: evidenceLines(resource, ["bucket", "name", "uniformBucketLevelAccess"], 4),
      };
    },
  },
  {
    id: "CLOUD-CFG-003",
    title: "Azure minimum TLS version is below 1.2",
    category: "Weak Configuration",
    severity: "High",
    kinds: ["azure-storage"],
    explanation:
      "The storage account permits a TLS version below 1.2. Older protocol versions are deprecated and weaken transport protection.",
    remediation:
      "Set minimumTlsVersion to TLS1_2 for all storage accounts and verify that clients support it before enforcing the change.",
    references: [ref("Azure Storage security guide", PROVIDER_SOURCES.Azure[1].url)],
    mappings: indicativeMappings("configuration", "Azure"),
    detect: (resource) => {
      const value = String(resource.data.minimumTlsVersion ?? "");
      if (!value || /tls1_2|tlsv1\.2|1\.2/i.test(value)) return null;
      return { evidence: `minimumTlsVersion = ${value}` };
    },
  },
];

export const CLOUD_SEVERITY_RANK: Record<string, number> = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
  Info: 4,
};

/**
 * Infers the rule's primary provider from the resource kinds it targets.
 * Rules that span providers return "All" because a provider-specific label
 * would be misleading in the rule catalog.
 */
export function providerOfRule(rule: DetectionRule): CloudProvider | "All" {
  const prefixes = new Set(
    rule.kinds.map((kind) => kind.split("-", 1)[0]),
  );
  if (prefixes.size === 1) {
    const prefix = Array.from(prefixes)[0];
    if (prefix === "aws") return "AWS";
    if (prefix === "azure") return "Azure";
    if (prefix === "gcp") return "GCP";
  }
  return "All";
}

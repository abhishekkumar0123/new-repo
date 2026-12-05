/**
 * ILLUSTRATIVE SAMPLE ONLY.
 *
 * This document is hand-written to demonstrate the offline analyzer. It does
 * not come from a cloud account, is not a benchmark result, and must never be
 * presented as evidence of a live environment or a real finding.
 */
const ILLUSTRATIVE_CONFIG = {
  documentType: "IllustrativeCloudConfiguration",
  notice: "Synthetic example for analyzer demonstration. Not live cloud data.",
  resources: [
    {
      kind: "aws-s3-bucket",
      BucketName: "example-public-reports",
      Tags: { Environment: "sample" },
    },
    {
      kind: "aws-iam-policy",
      PolicyName: "SampleBroadAccess",
      Statement: [
        {
          Effect: "Allow",
          Principal: "*",
          Action: "s3:*",
          Resource: "*",
        },
      ],
    },
    {
      kind: "aws-security-group",
      GroupId: "sg-example",
      GroupName: "sample-admin-access",
      IpPermissions: [
        {
          IpProtocol: "tcp",
          FromPort: 22,
          ToPort: 22,
          IpRanges: [{ CidrIp: "0.0.0.0/0" }],
        },
      ],
      IpPermissionsEgress: [
        {
          IpProtocol: "-1",
          IpRanges: [{ CidrIp: "0.0.0.0/0" }],
        },
      ],
    },
    {
      kind: "aws-cloudtrail",
      Name: "sample-trail",
      isLogging: false,
      isMultiRegionTrail: false,
      logValidationEnabled: false,
    },
    {
      kind: "azure-storage",
      name: "samplestorageaccount",
      allowBlobPublicAccess: true,
      minimumTlsVersion: "TLS1_0",
      encryption: { requireInfrastructureEncryption: false },
    },
    {
      kind: "azure-role",
      roleName: "Sample Broad Contributor",
      assignableScopes: ["/"],
      permissions: [{ actions: ["*"] }],
    },
    {
      kind: "azure-nsg",
      name: "sample-nsg",
      securityRules: [
        {
          name: "AllowRdp",
          access: "Allow",
          direction: "Inbound",
          sourceAddressPrefix: "*",
          destinationPortRange: "3389",
        },
      ],
    },
    {
      kind: "gcp-bucket",
      bucket: "example-sample-bucket",
      iamConfiguration: {
        publicAccessPrevention: "unspecified",
        uniformBucketLevelAccess: { enabled: false },
      },
      bindings: [
        {
          role: "roles/storage.objectViewer",
          members: ["allUsers"],
        },
      ],
    },
    {
      kind: "gcp-iam",
      role: "roles/owner",
      members: ["user:sample@example.invalid"],
      bindings: [
        {
          role: "roles/owner",
          members: ["user:sample@example.invalid"],
        },
      ],
    },
    {
      kind: "gcp-firewall",
      name: "sample-allow-admin",
      direction: "INGRESS",
      sourceRanges: ["0.0.0.0/0"],
      allowed: [{ IPProtocol: "tcp", ports: ["22"] }],
    },
    {
      kind: "gcp-firewall",
      name: "sample-allow-egress",
      direction: "EGRESS",
      destinationRanges: ["0.0.0.0/0"],
      allowed: [{ IPProtocol: "-1" }],
    },
  ],
};

export const EXAMPLE_CONFIG_LABEL = "Illustrative multi-provider sample";
export const EXAMPLE_CONFIG_NOTE =
  "The example below is synthetic and hand-written. It is not live cloud data and does not describe any real account or resource.";
export const EXAMPLE_CONFIG_TEXT = `${JSON.stringify(ILLUSTRATIVE_CONFIG, null, 2)}`;

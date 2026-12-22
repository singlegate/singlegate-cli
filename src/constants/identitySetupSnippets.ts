// The steps a customer runs in their own cloud so it trusts a workload's identity, as `workloads identity setup`
// prints them and the console shows them, filled in with the issuer and subject the API returns.
import type { WorkloadIdentityProvider } from "./apiValues";

/** the package formats a build reads from CodeArtifact */
type CodeArtifactFormat = "npm" | "pypi";

/** a CodeArtifact repository a build installs packages from */
interface CodeArtifactRepository {
  domain: string;
  /** the account that owns the domain */
  domainOwner: string;
  region: string;
  repository: string;
  format: CodeArtifactFormat;
}

/**
 * what a workload's builds reach in AWS, and as which role. The platform exchanges the build's token for
 * short-lived registry credentials, so only those reach BuildKit, and it always narrows the session to reading
 * these registries (a session policy on AssumeRoleWithWebIdentity), whatever else the role may do.
 */
interface AwsBuildAccess {
  /** a role for builds alone, trusting only the build subject (recommended); the identity's own role when omitted */
  roleArn?: string;
  /** ECR registries, or single repositories in one: <account>.dkr.ecr.<region>.amazonaws.com[/<repository>] */
  ecr?: string[];
  codeArtifact?: CodeArtifactRepository[];
}

/** an AWS role the workload assumes with its token (AssumeRoleWithWebIdentity) */
interface AwsWorkloadIdentityConfig {
  roleArn: string;
  /** what its builds reach, when the identity is available at build */
  build?: AwsBuildAccess;
}

/** an ECR source's repository ARN: one repository when it names one, every repository in the registry otherwise */
function ecrRepositoryArn(source: string): string {
  const [registry, ...repository] = source.split("/");
  const [accountId, , , region] = registry.split(".");
  const name = repository.length ? repository.join("/") : "*";
  return `arn:aws:ecr:${region}:${accountId}:repository/${name}`;
}

/**
 * the read access a role needs for the registries its builds use: pulling images from each ECR source, and
 * reading packages from each CodeArtifact repository. Null when the identity names none yet, since IAM refuses
 * a policy without statements. The platform passes the same actions as a session policy when a build assumes the
 * role, so a build can do no more than this, whatever else the role allows.
 */
function buildAwsBuildRegistryPolicy(access: AwsBuildAccess) {
  const ecrRepositories = (access.ecr ?? []).map(ecrRepositoryArn);
  const codeArtifact = access.codeArtifact ?? [];
  const codeArtifactDomains = [
    ...new Set(
      codeArtifact.map(
        (repo) =>
          `arn:aws:codeartifact:${repo.region}:${repo.domainOwner}:domain/${repo.domain}`,
      ),
    ),
  ];
  const codeArtifactRepositories = codeArtifact.map(
    (repo) =>
      `arn:aws:codeartifact:${repo.region}:${repo.domainOwner}:repository/${repo.domain}/${repo.repository}`,
  );
  const statements: object[] = [];
  if (ecrRepositories.length) {
    statements.push(
      { Effect: "Allow", Action: "ecr:GetAuthorizationToken", Resource: "*" },
      {
        Effect: "Allow",
        Action: [
          "ecr:BatchCheckLayerAvailability",
          "ecr:BatchGetImage",
          "ecr:GetDownloadUrlForLayer",
        ],
        Resource: ecrRepositories,
      },
    );
  }
  if (codeArtifactRepositories.length) {
    statements.push(
      {
        Effect: "Allow",
        Action: "codeartifact:GetAuthorizationToken",
        Resource: codeArtifactDomains,
      },
      {
        Effect: "Allow",
        Action: [
          "codeartifact:GetRepositoryEndpoint",
          "codeartifact:ReadFromRepository",
        ],
        Resource: codeArtifactRepositories,
      },
      {
        Effect: "Allow",
        Action: "sts:GetServiceBearerToken",
        Resource: "*",
        Condition: {
          StringEquals: { "sts:AWSServiceName": "codeartifact.amazonaws.com" },
        },
      },
    );
  }
  return statements.length
    ? { Version: "2012-10-17", Statement: statements }
    : null;
}

/**
 * a GCP Workload Identity Federation provider the workload exchanges its token at, and optionally a service
 * account it then impersonates (without one, the federated principal is granted access directly)
 */
interface GcpWorkloadIdentityConfig {
  /** projects/<number>/locations/global/workloadIdentityPools/<pool>/providers/<provider> */
  workloadIdentityProvider: string;
  serviceAccountEmail: string | null;
}

/** a Microsoft Entra app registration or user-assigned managed identity with a federated credential */
interface AzureWorkloadIdentityConfig {
  tenantId: string;
  clientId: string;
}

/** a token for any OIDC relying party; the variable names the token file's path */
interface CustomWorkloadIdentityConfig {
  tokenPathVariable: string;
}

/** the audience each fixed-audience preset's tokens carry; GCP's follows its provider, a custom identity names its own */
const WORKLOAD_IDENTITY_AUDIENCES = {
  aws: "sts.amazonaws.com",
  azure: "api://AzureADTokenExchange",
} as const;

/**
 * a GCP Workload Identity Federation provider's full name, capturing its project number, pool and provider
 */
const GCP_WORKLOAD_IDENTITY_PROVIDER_PATTERN =
  /^projects\/(\d+)\/locations\/global\/workloadIdentityPools\/([a-z0-9-]{4,32})\/providers\/([a-z0-9-]{4,32})$/;

/**
 * what a customer runs in their AWS account to trust a workload's identity: an IAM OIDC provider for the
 * workload's cluster issuer, and a role whose trust policy names the workload's subject. The console and the
 * CLI show these beside the issuer and subject the API returns.
 */

/** where a workload's builds get their tokens: the hosting cluster's issuer, under the build subject */
interface BuildTrust {
  issuerUrl: string;
  subject: string;
}

interface AwsTrustInput {
  issuerUrl: string;
  subject: string;
  audience: string;
  /** also trust the workload's builds, which have their own issuer and subject */
  build?: BuildTrust;
  /** the customer's AWS account; a placeholder until they enter one */
  accountId?: string;
  roleName?: string;
}

const ACCOUNT_PLACEHOLDER = "<your-account-id>";
const ROLE_PLACEHOLDER = "<role-name>";

/** the issuer as IAM names it: the URL without its scheme */
function issuerHost(issuerUrl: string): string {
  return issuerUrl.replace(/^https:\/\//, "");
}

/** the issuers and subjects a role trusts: the workload's, and its builds' when they use the role */
function awsTrustedSubjects(input: AwsTrustInput): BuildTrust[] {
  return [
    { issuerUrl: input.issuerUrl, subject: input.subject },
    ...(input.build ? [input.build] : []),
  ];
}

/** the issuers a role trusts, each once: the OIDC providers its account needs */
function awsTrustedIssuers(input: AwsTrustInput): string[] {
  return [
    ...new Set(awsTrustedSubjects(input).map((trust) => trust.issuerUrl)),
  ];
}

/**
 * the role's trust policy. It pins both the subject and the audience: without the subject condition, every
 * workload on the same cluster could assume the role.
 */
function buildAwsTrustPolicy(input: AwsTrustInput) {
  const accountId = input.accountId ?? ACCOUNT_PLACEHOLDER;
  return {
    Version: "2012-10-17",
    Statement: awsTrustedSubjects(input).map((trust) => {
      const host = issuerHost(trust.issuerUrl);
      return {
        Effect: "Allow",
        Principal: {
          Federated: `arn:aws:iam::${accountId}:oidc-provider/${host}`,
        },
        Action: "sts:AssumeRoleWithWebIdentity",
        Condition: {
          StringEquals: {
            [`${host}:sub`]: trust.subject,
            [`${host}:aud`]: input.audience,
          },
        },
      };
    }),
  };
}

/** the AWS CLI commands that create the provider (once per cluster issuer) and the role */
function buildAwsSetupCommands(input: AwsTrustInput): string {
  const roleName = input.roleName ?? ROLE_PLACEHOLDER;
  const policy = JSON.stringify(buildAwsTrustPolicy(input), null, 2);
  const providers = awsTrustedIssuers(input).flatMap((issuerUrl) => [
    `aws iam create-open-id-connect-provider \\`,
    `  --url ${issuerUrl} \\`,
    `  --client-id-list ${input.audience}`,
  ]);
  return [
    "# once per identity issuer, in the account the role is in",
    ...providers,
    "",
    "cat > trust-policy.json <<'POLICY'",
    policy,
    "POLICY",
    "",
    `aws iam create-role --role-name ${roleName} \\`,
    "  --assume-role-policy-document file://trust-policy.json",
    "",
    "# then attach the permissions the workload needs, for example:",
    `# aws iam attach-role-policy --role-name ${roleName} --policy-arn arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess`,
  ].join("\n");
}

/** the same as Terraform */
function buildAwsTerraform(input: AwsTrustInput): string {
  const roleName = input.roleName ?? ROLE_PLACEHOLDER;
  const issuers = awsTrustedIssuers(input);
  const providerResource = (issuerUrl: string) =>
    issuers.length === 1 || issuerUrl === input.issuerUrl
      ? "workload_issuer"
      : "build_issuer";
  const providers = issuers.flatMap((issuerUrl) => [
    `resource "aws_iam_openid_connect_provider" "${providerResource(issuerUrl)}" {`,
    `  url            = "${issuerUrl}"`,
    `  client_id_list = ["${input.audience}"]`,
    "}",
    "",
  ]);
  const statements = awsTrustedSubjects(input).flatMap((trust) => {
    const host = issuerHost(trust.issuerUrl);
    return [
      "  statement {",
      '    actions = ["sts:AssumeRoleWithWebIdentity"]',
      "    principals {",
      '      type        = "Federated"',
      `      identifiers = [aws_iam_openid_connect_provider.${providerResource(trust.issuerUrl)}.arn]`,
      "    }",
      "    condition {",
      '      test     = "StringEquals"',
      `      variable = "${host}:sub"`,
      `      values   = ["${trust.subject}"]`,
      "    }",
      "    condition {",
      '      test     = "StringEquals"',
      `      variable = "${host}:aud"`,
      `      values   = ["${input.audience}"]`,
      "    }",
      "  }",
    ];
  });
  return [
    "# once per identity issuer",
    ...providers,
    'data "aws_iam_policy_document" "workload_trust" {',
    ...statements,
    "}",
    "",
    'resource "aws_iam_role" "workload" {',
    `  name               = "${roleName}"`,
    "  assume_role_policy = data.aws_iam_policy_document.workload_trust.json",
    "}",
  ].join("\n");
}

/** the namespace a service account subject names: system:serviceaccount:<namespace>:<name> */
function subjectNamespace(subject: string): string {
  return subject.split(":")[2] ?? "<namespace>";
}

/**
 * a federated credential's name, unique per cluster issuer and workload (Azure requires unique names per identity):
 * the cluster's slug and the workload's service account
 */
function federatedCredentialName(issuerUrl: string, subject: string): string {
  const cluster = (issuerUrl.split("/").pop() ?? "cluster").split(".")[0];
  const serviceAccount = subject.split(":")[3] ?? "workload";
  return `singlegate-${cluster}-${serviceAccount}`
    .replace(/[^A-Za-z0-9_-]/g, "-")
    .slice(0, 120);
}

interface GcpTrustInput {
  issuerUrl: string;
  subject: string;
  /** the project's number, which names the pool; a placeholder until entered */
  projectNumber?: string;
  projectId?: string;
  poolId?: string;
  providerId?: string;
  /** a service account the workload impersonates; without one, grant the federated principal access directly */
  serviceAccountEmail?: string | null;
}

/**
 * the gcloud commands that create a Workload Identity Federation pool and an OIDC provider trusting the
 * cluster's issuer, and let the workload act: the provider maps the token's subject to google.subject, so the
 * principal is exactly this workload. Other workloads on the same issuer, other organizations' included on a shared
 * cluster, can also get federated tokens in the pool, so the provider only admits the workload's project namespace
 * and access is granted to exact subjects, never to the whole pool.
 */
function buildGcpSetupCommands(input: GcpTrustInput): string {
  const projectNumber = input.projectNumber ?? "<project-number>";
  // gcloud takes a project's number wherever it takes its id
  const projectId = input.projectId ?? input.projectNumber ?? "<project-id>";
  const namespace = subjectNamespace(input.subject);
  const poolId = input.poolId ?? "singlegate";
  const providerId = input.providerId ?? "<cloud-slug>";
  const principal = `principal://iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/${poolId}/subject/${input.subject}`;
  const grant = input.serviceAccountEmail
    ? [
        "# let the workload impersonate the service account",
        `gcloud iam service-accounts add-iam-policy-binding ${input.serviceAccountEmail} \\`,
        `  --project ${projectId} \\`,
        "  --role roles/iam.workloadIdentityUser \\",
        `  --member "${principal}"`,
      ]
    : [
        "# grant the workload itself access to a resource, for example a bucket:",
        `# gcloud storage buckets add-iam-policy-binding gs://<bucket> --role roles/storage.objectViewer --member "${principal}"`,
      ];
  return [
    "# once per project",
    `gcloud iam workload-identity-pools create ${poolId} \\`,
    `  --project ${projectId} --location global`,
    "",
    "# once per identity issuer",
    `gcloud iam workload-identity-pools providers create-oidc ${providerId} \\`,
    `  --project ${projectId} --location global \\`,
    `  --workload-identity-pool ${poolId} \\`,
    `  --issuer-uri ${input.issuerUrl} \\`,
    '  --attribute-mapping "google.subject=assertion.sub" \\',
    `  --attribute-condition "assertion.sub.startsWith('system:serviceaccount:${namespace}:')"`,
    "",
    "# grant exact subjects only: never principalSet://.../* (the whole pool), which other workloads can reach",
    ...grant,
    "",
    "# the identity's provider name:",
    `# projects/${projectNumber}/locations/global/workloadIdentityPools/${poolId}/providers/${providerId}`,
  ].join("\n");
}

interface AzureTrustInput {
  issuerUrl: string;
  subject: string;
  /** a user-assigned managed identity's name and resource group; otherwise an app registration's id */
  identityName?: string;
  resourceGroup?: string;
  applicationId?: string;
}

/**
 * the az command that adds a federated credential trusting the cluster's issuer for exactly this workload's
 * subject, to a user-assigned managed identity or an app registration
 */
function buildAzureSetupCommands(input: AzureTrustInput): string {
  const audience = "api://AzureADTokenExchange";
  const name = federatedCredentialName(input.issuerUrl, input.subject);
  if (input.applicationId) {
    const parameters = JSON.stringify({
      name,
      issuer: input.issuerUrl,
      subject: input.subject,
      audiences: [audience],
    });
    return [
      "# on the app registration",
      `az ad app federated-credential create --id ${input.applicationId} \\`,
      `  --parameters '${parameters}'`,
    ].join("\n");
  }
  return [
    "# on a user-assigned managed identity",
    `az identity federated-credential create --name ${name} \\`,
    `  --identity-name ${input.identityName ?? "<identity-name>"} \\`,
    `  --resource-group ${input.resourceGroup ?? "<resource-group>"} \\`,
    `  --issuer ${input.issuerUrl} \\`,
    `  --subject ${input.subject} \\`,
    `  --audiences ${audience}`,
  ].join("\n");
}

/** an IAM role ARN's account and name, to fill the setup steps in */
function parseRoleArn(roleArn: string | undefined): {
  accountId?: string;
  roleName?: string;
} {
  const match = /^arn:aws[a-z-]*:iam::(\d{12}):role\/(?:.*\/)?([^/]+)$/.exec(
    roleArn ?? "",
  );
  return match ? { accountId: match[1], roleName: match[2] } : {};
}

/** a GCP provider name's project number, pool and provider, to fill the setup steps in */
function parseGcpProvider(name: string | undefined) {
  const match = GCP_WORKLOAD_IDENTITY_PROVIDER_PATTERN.exec(name ?? "");
  return match
    ? { projectNumber: match[1], poolId: match[2], providerId: match[3] }
    : {};
}

interface SetupSnippet {
  key: string;
  title: string;
  code: string;
}

/**
 * the registry access a build's role needs, attached to the role builds assume; a comment until the identity names
 * a registry. Registries in another account also need that account's resource policy to allow the role.
 */
function buildRegistryAccessSnippet(
  access: AwsBuildAccess,
  roleName: string,
  sharedWithWorkload: boolean,
): SetupSnippet {
  const policy = buildAwsBuildRegistryPolicy(access);
  const advice = sharedWithWorkload
    ? [
        "# builds assume the workload's own role here; a separate build role (the identity's build role) is",
        "# recommended, so a build never holds the workload's other permissions",
        "",
      ]
    : [];
  const code = policy
    ? [
        ...advice,
        "# lets builds read the registries the identity names, and nothing else",
        "cat > build-registries.json <<'POLICY'",
        JSON.stringify(policy, null, 2),
        "POLICY",
        "",
        `aws iam put-role-policy --role-name ${roleName} \\`,
        "  --policy-name build-registries \\",
        "  --policy-document file://build-registries.json",
        "",
        "# a registry in another account also needs its own policy to allow this role: the ECR repository policy,",
        "# or the CodeArtifact domain and repository policies",
      ]
    : [
        "# name the ECR registries or CodeArtifact repositories builds read, and their read access appears here",
      ];
  return {
    key: "build-registries",
    title: "Build registry access",
    code: code.join("\n"),
  };
}

/**
 * the AWS steps: the workload's role, and when builds use the identity, their trust and registry access. A
 * separate build role trusts only the build subject, so a build never holds the workload's runtime permissions;
 * without one, the workload's role also trusts builds, and only the session policy the platform passes narrows
 * them to the registries.
 */
function buildAwsSnippets(opts: {
  issuerUrl: string;
  subject: string;
  build: BuildTrust | undefined;
  config: Partial<AwsWorkloadIdentityConfig>;
}): SetupSnippet[] {
  const { issuerUrl, subject, build, config } = opts;
  const audience = WORKLOAD_IDENTITY_AUDIENCES.aws;
  const access = config.build ?? {};
  const workloadRole = parseRoleArn(config.roleArn);
  const separateBuildRole =
    build !== undefined &&
    access.roleArn !== undefined &&
    access.roleArn !== config.roleArn;
  const workloadInput = {
    issuerUrl,
    subject,
    audience,
    build: separateBuildRole ? undefined : build,
    ...workloadRole,
  };
  const snippets: SetupSnippet[] = [
    {
      key: "cli",
      title: "AWS CLI",
      code: buildAwsSetupCommands(workloadInput),
    },
    {
      key: "terraform",
      title: "Terraform",
      code: buildAwsTerraform(workloadInput),
    },
  ];
  if (!build) {
    return snippets;
  }
  if (separateBuildRole) {
    const buildRole = parseRoleArn(access.roleArn);
    snippets.push({
      key: "build-role",
      title: "Build role (AWS CLI)",
      code: buildAwsSetupCommands({
        issuerUrl: build.issuerUrl,
        subject: build.subject,
        audience,
        ...buildRole,
      }),
    });
    snippets.push(
      buildRegistryAccessSnippet(
        access,
        buildRole.roleName ?? ROLE_PLACEHOLDER,
        false,
      ),
    );
    return snippets;
  }
  snippets.push(
    buildRegistryAccessSnippet(
      access,
      workloadRole.roleName ?? ROLE_PLACEHOLDER,
      true,
    ),
  );
  return snippets;
}

/**
 * the steps a customer runs in their own cloud to trust the workload, filled in with what they have entered so
 * far; placeholders stand in for the rest
 */
export function buildWorkloadIdentitySetupSnippets(opts: {
  provider: WorkloadIdentityProvider;
  issuer: { issuerUrl: string; subject: string; build?: BuildTrust | null };
  /** whether the workload's builds use the identity too */
  availableAtBuild?: boolean;
  /** the identity's settings as entered so far */
  config?: Partial<
    AwsWorkloadIdentityConfig &
      GcpWorkloadIdentityConfig &
      AzureWorkloadIdentityConfig &
      CustomWorkloadIdentityConfig
  >;
  audience?: string;
}): SetupSnippet[] {
  const { issuerUrl, subject } = opts.issuer;
  const config = opts.config ?? {};
  const build = (opts.availableAtBuild && opts.issuer.build) || undefined;
  switch (opts.provider) {
    case "aws":
      return buildAwsSnippets({ issuerUrl, subject, build, config });
    case "gcp":
      return [
        {
          key: "gcloud",
          title: "gcloud",
          code: buildGcpSetupCommands({
            issuerUrl,
            subject,
            serviceAccountEmail: config.serviceAccountEmail ?? null,
            ...parseGcpProvider(config.workloadIdentityProvider),
          }),
        },
      ];
    case "azure":
      return [
        {
          key: "managed-identity",
          title: "Managed identity (az)",
          code: buildAzureSetupCommands({ issuerUrl, subject }),
        },
        {
          key: "app-registration",
          title: "App registration (az)",
          code: buildAzureSetupCommands({
            issuerUrl,
            subject,
            applicationId: config.clientId || "<application-id>",
          }),
        },
      ];
    case "custom":
      return [
        {
          key: "claims",
          title: "What the relying party should trust",
          code: [
            `issuer:    ${issuerUrl}`,
            `discovery: ${issuerUrl}/.well-known/openid-configuration`,
            `subject:   ${subject}`,
            `audience:  ${opts.audience || "<the audience you choose>"}`,
            ...(build
              ? [
                  "",
                  "# builds carry their own issuer and subject",
                  `build issuer:  ${build.issuerUrl}`,
                  `build subject: ${build.subject}`,
                ]
              : []),
          ].join("\n"),
        },
      ];
  }
}

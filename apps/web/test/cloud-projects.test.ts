import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: {
    user: {
      id: "admin",
      admin: true,
      permissions: [] as string[],
      groups: [],
      servers: [],
      projects: [] as { id: string; role: string }[],
    },
  },
  project: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  audit: vi.fn(),
  verifyCredentials: vi.fn(),
  verifyEc2: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({
  doServerActionWithAuth: async (
    _roles: string[],
    action: (session: unknown) => Promise<unknown>,
  ) => {
    try {
      return { data: await action(mocks.session) };
    } catch (error) {
      return { error: (error as Error).message, code: (error as Error).name };
    }
  },
}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({ cloudProjects: mocks.project }),
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  withAudit: async (
    write: (tx: unknown) => Promise<unknown>,
    audit: (result: unknown) => unknown[],
  ) => {
    const result = await write({ cloudProjects: mocks.project });
    mocks.audit(...audit(result));
    return result;
  },
}));
vi.mock("@/lib/hetzner", () => ({
  encryptHetznerToken: (value: string) => `enc:${value}`,
  decryptHetznerToken: (value: string) => {
    if (!value.startsWith("enc:")) throw new Error("bad ciphertext");
    return value.slice(4);
  },
}));
vi.mock("@/lib/cloud/lightsail", () => ({
  createLightsailProvider: vi.fn(() => ({
    verifyCredentials: mocks.verifyCredentials,
  })),
}));

vi.mock("@/lib/cloud/ec2", () => ({
  createEc2Provider: vi.fn(() => ({ verifyCredentials: mocks.verifyEc2 })),
}));

import {
  createCloudProject,
  duplicateCloudProject,
  updateCloudProject,
} from "@/actions/database/cloud-projects";
import {
  awsCredentialsInput,
  createProjectInput,
  updateProjectInput,
} from "@/lib/admin-inputs";
import {
  apiTokensForClient,
  awsAccessKeyIdForClient,
} from "@/lib/cloud/project-secrets";

const accessKeyId = "AKIAABCDEFGHIJKLMNOP";
const secretAccessKey = "a".repeat(40);
const credentials = { accessKeyId, secretAccessKey };
const region = "us-east-1";

function returnedProject(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1",
    name: "Project",
    provider: "lightsail",
    region,
    apiTokens: [`enc:${JSON.stringify(credentials)}`],
    cloudProjectUsers: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyCredentials.mockResolvedValue(undefined);
  mocks.verifyEc2.mockResolvedValue(undefined);
  Object.assign(mocks.session.user, {
    admin: true,
    permissions: [],
    projects: [],
  });
  mocks.project.create.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) =>
      returnedProject(data),
  );
  mocks.project.findUnique.mockResolvedValue({ provider: "lightsail", region });
  mocks.project.update.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) =>
      returnedProject(data.apiTokens ? { apiTokens: data.apiTokens } : {}),
  );
});

describe("provider-aware project inputs", () => {
  it("defaults provider to Hetzner", () => {
    expect(createProjectInput.parse({ name: "Project" }).provider).toBe(
      "hetzner",
    );
  });

  it("requires Lightsail region and AWS credentials and rejects API tokens", () => {
    expect(
      createProjectInput.safeParse({ name: "P", provider: "lightsail" })
        .success,
    ).toBe(false);
    expect(
      createProjectInput.safeParse({
        name: "P",
        provider: "lightsail",
        region,
        awsCredentials: credentials,
        apiTokens: ["token"],
      }).success,
    ).toBe(false);
    expect(
      createProjectInput.safeParse({
        name: "P",
        provider: "lightsail",
        region,
        awsCredentials: credentials,
      }).success,
    ).toBe(true);
  });

  it("rejects region and AWS credentials for Hetzner and unknown regions", () => {
    expect(
      createProjectInput.safeParse({ name: "P", provider: "hetzner", region })
        .success,
    ).toBe(false);
    expect(
      createProjectInput.safeParse({
        name: "P",
        provider: "hetzner",
        awsCredentials: credentials,
      }).success,
    ).toBe(false);
    expect(
      createProjectInput.safeParse({
        name: "P",
        provider: "lightsail",
        region: "moon-1",
        awsCredentials: credentials,
      }).success,
    ).toBe(false);
  });

  it("accepts long-term IAM credentials and rejects ASIA or malformed keys", () => {
    expect(awsCredentialsInput.safeParse(credentials).success).toBe(true);
    expect(
      awsCredentialsInput.safeParse({
        ...credentials,
        accessKeyId: "ASIAABCDEFGHIJKLMNOP",
      }).success,
    ).toBe(false);
    expect(
      awsCredentialsInput.safeParse({ ...credentials, accessKeyId: "AKIA123" })
        .success,
    ).toBe(false);
    expect(
      awsCredentialsInput.safeParse({
        ...credentials,
        secretAccessKey: "x".repeat(39),
      }).success,
    ).toBe(false);
    expect(
      awsCredentialsInput.safeParse({
        ...credentials,
        secretAccessKey: "x".repeat(41),
      }).success,
    ).toBe(false);
  });

  it("rejects provider and region on updates", () => {
    expect(
      updateProjectInput.safeParse({ provider: "lightsail" }).success,
    ).toBe(false);
    expect(updateProjectInput.safeParse({ region }).success).toBe(false);
  });
});

describe("Lightsail project actions", () => {
  it("verifies credentials before creation, stores one encrypted entry, masks secrets, and audits safely", async () => {
    const result = await createCloudProject({
      name: "Project",
      provider: "lightsail",
      region,
      awsCredentials: credentials,
    });
    expect(mocks.verifyCredentials).toHaveBeenCalledOnce();
    expect(mocks.project.create).toHaveBeenCalledOnce();
    const data = mocks.project.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ provider: "lightsail", region });
    expect(data.apiTokens).toEqual([`enc:${JSON.stringify(credentials)}`]);
    expect(result.data.apiTokens).toEqual(["********"]);
    expect(result.data.awsAccessKeyId).toBe(accessKeyId);
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain(
      secretAccessKey,
    );
  });

  it("does not write when AWS verification fails", async () => {
    mocks.verifyCredentials.mockRejectedValue({
      name: "UnrecognizedClientException",
    });
    const result = await createCloudProject({
      name: "Project",
      provider: "lightsail",
      region,
      awsCredentials: credentials,
    });
    expect(result.error).toMatch(/AWS rejected/);
    expect(mocks.project.create).not.toHaveBeenCalled();
  });

  it("verifies Lightsail updates in the stored region and replaces credentials", async () => {
    const replacement = {
      accessKeyId: "AKIABCDEFGHIJKLMNOPQ",
      secretAccessKey: "b".repeat(40),
    };
    await updateCloudProject("p1", { awsCredentials: replacement });
    expect(mocks.verifyCredentials).toHaveBeenCalledWith();
    expect(mocks.project.update.mock.calls[0][0].data.apiTokens).toEqual([
      `enc:${JSON.stringify(replacement)}`,
    ]);
    // The provider factory receives the persisted region used for verification.
    const { createLightsailProvider } = await import("@/lib/cloud/lightsail");
    expect(createLightsailProvider).toHaveBeenCalledWith(replacement, region);
  });

  it("rejects API tokens for Lightsail and AWS credentials for Hetzner", async () => {
    expect(
      (await updateCloudProject("p1", { apiTokens: ["token"] })).error,
    ).toMatch(/AWS credentials/);
    mocks.project.findUnique.mockResolvedValue({
      provider: "hetzner",
      region: null,
    });
    expect(
      (await updateCloudProject("p1", { awsCredentials: credentials })).error,
    ).toMatch(/AWS projects/);
    expect(mocks.project.update).not.toHaveBeenCalled();
  });

  it("leaves tokens untouched when credentials are omitted", async () => {
    await updateCloudProject("p1", { name: "Renamed" });
    expect(mocks.project.update.mock.calls[0][0].data).not.toHaveProperty(
      "apiTokens",
    );
  });
});

describe("duplicating a project", () => {
  const members = [{ userId: "u1", role: "Admin" }];
  const storedKey = [`enc:${JSON.stringify(credentials)}`];

  beforeEach(() => {
    mocks.project.findUnique.mockResolvedValue(
      returnedProject({ cloudProjectUsers: members }),
    );
  });

  it("switches Lightsail to EC2 with the stored key and never exposes the secret", async () => {
    const result = await duplicateCloudProject("p1", {
      name: "Copy",
      provider: "ec2",
      region: "sa-east-1",
    });
    expect(result.error).toBeUndefined();
    const { createEc2Provider } = await import("@/lib/cloud/ec2");
    expect(createEc2Provider).toHaveBeenCalledWith(credentials, "sa-east-1");
    expect(mocks.verifyEc2).toHaveBeenCalledOnce();
    expect(mocks.project.create.mock.calls[0][0].data).toEqual({
      name: "Copy",
      provider: "ec2",
      region: "sa-east-1",
      apiTokens: storedKey,
      cloudProjectUsers: { create: members },
    });
    expect(JSON.stringify([result, mocks.audit.mock.calls])).not.toContain(
      secretAccessKey,
    );
  });

  it("writes nothing when the key may not use the new service", async () => {
    mocks.verifyEc2.mockRejectedValue({ name: "UnauthorizedOperation" });
    const result = await duplicateCloudProject("p1", {
      name: "Copy",
      provider: "ec2",
      region,
    });
    expect(result.error).toMatch(/attach the EC2 policy/);
    expect(mocks.project.create).not.toHaveBeenCalled();
  });

  it("rejects a region the new provider does not offer", async () => {
    const result = await duplicateCloudProject("p1", {
      name: "Copy",
      provider: "lightsail",
      region: "sa-east-1",
    });
    expect(result.error).toMatch(/region/);
    expect(mocks.project.create).not.toHaveBeenCalled();
  });

  it("copies Hetzner tokens but does not turn the project into an AWS one", async () => {
    mocks.project.findUnique.mockResolvedValue(
      returnedProject({
        provider: "hetzner",
        region: null,
        apiTokens: ["enc:a", "enc:b"],
      }),
    );
    await duplicateCloudProject("p1", { name: "Copy" });
    expect(mocks.project.create.mock.calls[0][0].data).toMatchObject({
      provider: "hetzner",
      region: null,
      apiTokens: ["enc:a", "enc:b"],
    });

    mocks.project.create.mockClear();
    const switched = await duplicateCloudProject("p1", {
      name: "Copy",
      provider: "ec2",
      region,
    });
    expect(switched.error).toMatch(/Only AWS projects/);
    expect(mocks.project.create).not.toHaveBeenCalled();
  });

  it("needs admin rights on the source project", async () => {
    const copy = { name: "Copy" };
    Object.assign(mocks.session.user, {
      admin: false,
      permissions: ["hetzner:create"],
      projects: [
        { id: "p1", role: "Moderator" },
        { id: "p2", role: "Admin" },
      ],
    });
    expect((await duplicateCloudProject("p1", copy)).error).toBe(
      "Unauthorized",
    );
    expect(mocks.project.findUnique).not.toHaveBeenCalled();

    mocks.session.user.projects = [{ id: "p1", role: "Admin" }];
    expect((await duplicateCloudProject("p1", copy)).error).toBeUndefined();
  });
});

describe("client project secrets", () => {
  it("decrypts Hetzner tokens and masks Lightsail tokens", () => {
    expect(apiTokensForClient("hetzner", ["enc:token"])).toEqual(["token"]);
    expect(apiTokensForClient("lightsail", ["enc:private"])).toEqual([
      "********",
    ]);
  });

  it("returns no AWS key ID for Hetzner or an unparsable Lightsail payload", () => {
    expect(awsAccessKeyIdForClient("hetzner", ["enc:token"])).toBeNull();
    expect(awsAccessKeyIdForClient("lightsail", ["enc:not-json"])).toBeNull();
  });
});

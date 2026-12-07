import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: { user: { id: "admin" } },
  project: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  audit: vi.fn(),
  verifyCredentials: vi.fn(),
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
  getClient: () => ({ hetznerProjects: mocks.project }),
}));
vi.mock("@/actions/database/server-only/audit-logs", () => ({
  withAudit: async (
    write: (tx: unknown) => Promise<unknown>,
    audit: (result: unknown) => unknown[],
  ) => {
    const result = await write({ hetznerProjects: mocks.project });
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

import {
  createHetznerProject,
  updateHetznerProject,
} from "@/actions/database/hetzner-projects";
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
    hetznerProjectUsers: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyCredentials.mockResolvedValue(undefined);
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
    const result = await createHetznerProject({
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
    const result = await createHetznerProject({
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
    await updateHetznerProject("p1", { awsCredentials: replacement });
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
      (await updateHetznerProject("p1", { apiTokens: ["token"] })).error,
    ).toMatch(/AWS credentials/);
    mocks.project.findUnique.mockResolvedValue({
      provider: "hetzner",
      region: null,
    });
    expect(
      (await updateHetznerProject("p1", { awsCredentials: credentials })).error,
    ).toMatch(/Lightsail/);
    expect(mocks.project.update).not.toHaveBeenCalled();
  });

  it("leaves tokens untouched when credentials are omitted", async () => {
    await updateHetznerProject("p1", { name: "Renamed" });
    expect(mocks.project.update.mock.calls[0][0].data).not.toHaveProperty(
      "apiTokens",
    );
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

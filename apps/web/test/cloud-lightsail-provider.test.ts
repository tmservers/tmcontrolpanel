import type { Instance, LightsailClient } from "@aws-sdk/client-lightsail";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { warn: mocks.warn } }));

import {
  assertInstanceName,
  createLightsailProvider,
  lightsailStatus,
  metricPeriod,
  toCloudServer,
  withRootKey,
} from "@/lib/cloud/lightsail";

const credentials = { accessKeyId: "key", secretAccessKey: "secret" };
const region = "us-east-1";
const instance = (
  state: string,
  extra: Record<string, unknown> = {},
): Instance =>
  ({
    name: "trackmania-1",
    state: { name: state },
    publicIpAddress: "198.51.100.10",
    privateIpAddress: "10.0.0.2",
    bundleId: "medium_2_0",
    location: { regionName: region },
    createdAt: new Date("2026-01-02T03:04:05.000Z"),
    tags: [{ key: "env", value: "test" }],
    ...extra,
  }) as Instance;

function makeClient(
  dispatch: (
    name: string,
    input: Record<string, unknown>,
  ) => unknown = () => ({}),
) {
  const calls: { name: string; input: Record<string, unknown> }[] = [];
  const send = vi.fn(
    async (command: {
      constructor: { name: string };
      input: Record<string, unknown>;
    }) => {
      calls.push({ name: command.constructor.name, input: command.input });
      return dispatch(command.constructor.name, command.input);
    },
  );
  return { client: { send } as unknown as LightsailClient, calls, send };
}

const createInput = {
  name: "trackmania-1",
  serverType: "medium_2_0",
  location: region,
  userData: vi.fn((ip: string | null) => `#!/bin/bash\necho ${ip}`),
  sshPublicKey: "ssh-ed25519 public-key",
  tags: { env: "test", owner: "panel" },
  ports: [
    { protocol: "tcp" as const, from: 22, to: 22 },
    { protocol: "udp" as const, from: 2350, to: 2359 },
  ],
};

beforeEach(() => vi.clearAllMocks());

describe("Lightsail cloud provider", () => {
  it("inserts the root key snippet after a shebang and adds one when absent", () => {
    const script = withRootKey("#!/bin/bash\necho ready\n");
    expect(script).toMatch(
      /^#!\/bin\/bash\ninstall -d -m 700 \/root\/\.ssh\ninstall -m 600 \/home\/ubuntu\/\.ssh\/authorized_keys \/root\/\.ssh\/authorized_keys\necho ready/,
    );
    expect(withRootKey("echo ready")).toMatch(
      /^#!\/bin\/bash\ninstall -d -m 700 \/root\/\.ssh\ninstall -m 600 \/home\/ubuntu\/\.ssh\/authorized_keys \/root\/\.ssh\/authorized_keys\necho ready$/,
    );
  });

  it("maps Lightsail states and instance fields, including missing values", () => {
    expect(lightsailStatus("pending")).toBe("creating");
    expect(lightsailStatus("running")).toBe("running");
    expect(lightsailStatus("stopping")).toBe("stopping");
    expect(lightsailStatus("shutting-down")).toBe("stopping");
    expect(lightsailStatus("stopped")).toBe("off");
    expect(lightsailStatus("rebooting")).toBe("starting");
    expect(lightsailStatus("terminated")).toBe("deleting");
    expect(lightsailStatus(undefined)).toBe("unknown");
    expect(toCloudServer(instance("running"))).toMatchObject({
      id: "trackmania-1",
      name: "trackmania-1",
      status: "running",
      ipv4: "198.51.100.10",
      privateIpv4: "10.0.0.2",
      serverType: "medium_2_0",
      location: region,
      createdAt: "2026-01-02T03:04:05.000Z",
      tags: { env: "test" },
    });
    expect(toCloudServer({})).toMatchObject({
      id: "",
      name: "",
      status: "unknown",
      ipv4: null,
      privateIpv4: null,
      serverType: "",
      location: "",
      createdAt: "1970-01-01T00:00:00.000Z",
      tags: {},
    });
    expect(
      toCloudServer(
        instance("running", { tags: [{ key: "empty" }, { value: "ignored" }] }),
      ).tags,
    ).toEqual({ empty: "" });
  });

  it("validates instance names", () => {
    for (const name of ["../x", "a b", ""])
      expect(() => assertInstanceName(name)).toThrow(
        "Invalid Lightsail instance name",
      );
    expect(() => assertInstanceName("trackmania-1")).not.toThrow();
  });

  it("creates a server in order with the static IP baked into user data", async () => {
    let gets = 0;
    const { client, calls } = makeClient((name) => {
      if (name === "GetStaticIpCommand")
        return { staticIp: { ipAddress: "203.0.113.8" } };
      if (name === "GetInstanceCommand")
        return { instance: instance(++gets === 1 ? "pending" : "running") };
      return {};
    });
    vi.useFakeTimers();
    const pending = createLightsailProvider(
      credentials,
      region,
      client,
    ).createServer(createInput);
    // Skips the poll interval while the instance is pending
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await pending;
    vi.useRealTimers();
    expect(calls.map((call) => call.name)).toEqual([
      "ImportKeyPairCommand",
      "AllocateStaticIpCommand",
      "GetStaticIpCommand",
      "CreateInstancesCommand",
      "GetInstanceCommand",
      "GetInstanceCommand",
      "AttachStaticIpCommand",
      "PutInstancePublicPortsCommand",
      "GetInstanceCommand",
    ]);
    const create = calls.find(
      (call) => call.name === "CreateInstancesCommand",
    )!.input;
    expect(create).toMatchObject({
      availabilityZone: `${region}a`,
      blueprintId: "ubuntu_22_04",
      bundleId: "medium_2_0",
      keyPairName: result.keyPairName,
      instanceNames: ["trackmania-1"],
      ipAddressType: "ipv4",
      userData: expect.stringMatching(
        /^#!\/bin\/bash\ninstall -d -m 700 \/root\/\.ssh/,
      ),
      tags: [
        { key: "env", value: "test" },
        { key: "owner", value: "panel" },
      ],
    });
    expect(create.userData).toContain("echo 203.0.113.8");
    expect(createInput.userData).toHaveBeenCalledWith("203.0.113.8");
    expect(
      calls.find((call) => call.name === "PutInstancePublicPortsCommand")!.input
        .portInfos,
    ).toEqual([
      { protocol: "tcp", fromPort: 22, toPort: 22 },
      { protocol: "udp", fromPort: 2350, toPort: 2359 },
    ]);
    expect(result).toMatchObject({
      server: { ipv4: "203.0.113.8" },
      keyPairName: expect.any(String),
      staticIpName: expect.any(String),
    });
  });

  it("cleans up a failed create and preserves the original error", async () => {
    const failure = new Error("create failed");
    const { client, calls } = makeClient((name) => {
      if (name === "CreateInstancesCommand") throw failure;
      if (name === "ReleaseStaticIpCommand" || name === "DeleteKeyPairCommand")
        throw new Error("cleanup failed");
      return { staticIp: { ipAddress: "203.0.113.8" } };
    });
    await expect(
      createLightsailProvider(credentials, region, client).createServer(
        createInput,
      ),
    ).rejects.toBe(failure);
    expect(calls.map((call) => call.name).slice(-2)).toEqual([
      "ReleaseStaticIpCommand",
      "DeleteKeyPairCommand",
    ]);
    expect(mocks.warn).toHaveBeenCalledTimes(2);
  });

  it("tears down the instance when setup fails after it exists", async () => {
    const failure = new Error("attach failed");
    const { client, calls } = makeClient((name) => {
      if (name === "GetStaticIpCommand")
        return { staticIp: { ipAddress: "203.0.113.8" } };
      if (name === "GetInstanceCommand")
        return { instance: instance("running") };
      if (name === "AttachStaticIpCommand") throw failure;
      return {};
    });
    await expect(
      createLightsailProvider(credentials, region, client).createServer(
        createInput,
      ),
    ).rejects.toBe(failure);
    expect(calls.map((call) => call.name).slice(-3)).toEqual([
      "DeleteInstanceCommand",
      "ReleaseStaticIpCommand",
      "DeleteKeyPairCommand",
    ]);
  });

  it("returns null for missing servers and propagates other get errors", async () => {
    const missing = Object.assign(new Error("missing"), {
      name: "NotFoundException",
    });
    const { client, send } = makeClient();
    send.mockRejectedValueOnce(missing);
    const provider = createLightsailProvider(credentials, region, client);
    await expect(provider.getServer("trackmania-1")).resolves.toBeNull();
    const failure = new Error("denied");
    send.mockRejectedValueOnce(failure);
    await expect(provider.getServer("trackmania-1")).rejects.toBe(failure);
  });

  it("deletes despite a missing instance and failed resource cleanups", async () => {
    const missing = Object.assign(new Error("missing"), {
      name: "NotFoundException",
    });
    const { client, send } = makeClient();
    send
      .mockRejectedValueOnce(missing)
      .mockRejectedValueOnce(new Error("release failed"))
      .mockRejectedValueOnce(new Error("key failed"));
    await expect(
      createLightsailProvider(credentials, region, client).deleteServer(
        "trackmania-1",
        { staticIpName: "ip", keyPairName: "keypair" },
      ),
    ).resolves.toBeUndefined();
    // Rejected mocks bypass the recorder, so read the raw send calls
    expect(
      send.mock.calls.map(([command]) => command.constructor.name),
    ).toEqual([
      "DeleteInstanceCommand",
      "ReleaseStaticIpCommand",
      "DeleteKeyPairCommand",
    ]);
  });

  it("untags removed keys and tags the requested set", async () => {
    const { client, calls } = makeClient((name) =>
      name === "GetInstanceCommand"
        ? {
            instance: instance("running", {
              tags: [
                { key: "old", value: "x" },
                { key: "keep", value: "y" },
              ],
            }),
          }
        : {},
    );
    await createLightsailProvider(credentials, region, client).setTags(
      "trackmania-1",
      { keep: "updated", fresh: "z" },
    );
    expect(calls.map((call) => call.name)).toEqual([
      "GetInstanceCommand",
      "UntagResourceCommand",
      "TagResourceCommand",
    ]);
    expect(calls[1].input).toEqual({
      resourceName: "trackmania-1",
      tagKeys: ["old"],
    });
    expect(calls[2].input).toEqual({
      resourceName: "trackmania-1",
      tags: [
        { key: "keep", value: "updated" },
        { key: "fresh", value: "z" },
      ],
    });
  });

  it("filters, sorts, and prices Linux server types", async () => {
    const { client } = makeClient(() => ({
      bundles: [
        {
          bundleId: "larger",
          name: "Large",
          price: 14.6,
          cpuCount: 4,
          ramSizeInGb: 8,
          diskSizeInGb: 80,
          supportedPlatforms: ["LINUX_UNIX"],
          isActive: true,
        },
        {
          bundleId: "small",
          price: 7.3,
          ramSizeInGb: 2,
          supportedPlatforms: ["LINUX_UNIX"],
        },
        {
          bundleId: "nano",
          price: 5,
          ramSizeInGb: 0.5,
          supportedPlatforms: ["LINUX_UNIX"],
        },
        {
          bundleId: "ipv6_bundle",
          ramSizeInGb: 2,
          price: 1,
          supportedPlatforms: ["LINUX_UNIX"],
        },
        {
          bundleId: "inactive",
          price: 2,
          ramSizeInGb: 2,
          isActive: false,
          supportedPlatforms: ["LINUX_UNIX"],
        },
        {
          bundleId: "windows",
          price: 3,
          ramSizeInGb: 2,
          supportedPlatforms: ["WINDOWS"],
        },
      ],
    }));
    const types = await createLightsailProvider(
      credentials,
      region,
      client,
    ).listServerTypes();
    expect(types.map((type) => type.id)).toEqual(["small", "larger"]);
    expect(types[0].prices[0]).toEqual({
      location: region,
      monthly: 7.3,
      hourly: 0.01,
      currency: "USD",
    });
    expect(types[1]).toMatchObject({
      cores: 4,
      memoryGb: 8,
      diskGb: 80,
      prices: [
        { location: region, monthly: 14.6, hourly: 0.02, currency: "USD" },
      ],
    });
  });

  it("uses average CPU and summed network metrics sorted by timestamp", async () => {
    const { client, calls } = makeClient((name) =>
      name === "GetInstanceMetricDataCommand"
        ? {
            metricData: [
              {
                timestamp: new Date("2026-01-02T00:10:00Z"),
                average: 20,
                sum: 200,
              },
              {
                timestamp: new Date("2026-01-02T00:05:00Z"),
                average: 10,
                sum: 100,
              },
            ],
          }
        : {},
    );
    const result = await createLightsailProvider(
      credentials,
      region,
      client,
    ).getMetrics(
      "trackmania-1",
      new Date("2026-01-01"),
      new Date("2026-01-03"),
    );
    expect(
      calls.map((call) => [call.input.metricName, call.input.statistics]),
    ).toEqual([
      ["CPUUtilization", ["Average"]],
      ["NetworkIn", ["Sum"]],
      ["NetworkOut", ["Sum"]],
    ]);
    expect(result.cpuPercent).toEqual([
      { timestamp: "2026-01-02T00:05:00.000Z", value: 10 },
      { timestamp: "2026-01-02T00:10:00.000Z", value: 20 },
    ]);
    expect(result.networkInBytes.map((point) => point.value)).toEqual([
      100, 200,
    ]);
    expect(result.networkOutBytes.map((point) => point.value)).toEqual([
      100, 200,
    ]);
  });
});

describe("Lightsail releaseLeftovers", () => {
  const ips = [
    { name: "tm-ip-abcd1234", isAttached: false },
    { name: "tm2-ip-abcd1234", isAttached: false },
    { name: "tm-ip-abcd1234x", isAttached: false },
    { name: "tm-extra-ip-abcd1234", isAttached: false },
  ];
  const keys = [
    { name: "tm-abcd1234" },
    { name: "tm2-abcd1234" },
    { name: "tm-ip-abcd1234" },
  ];

  it("releases only exact-name IPs and matching key pairs", async () => {
    const { client, calls } = makeClient((name) =>
      name === "GetStaticIpsCommand"
        ? { staticIps: ips }
        : name === "GetKeyPairsCommand"
          ? { keyPairs: keys }
          : {},
    );
    await createLightsailProvider(credentials, region, client)
      .releaseLeftovers!("tm");
    expect(
      calls
        .filter((c) => c.name === "ReleaseStaticIpCommand")
        .map((c) => c.input.staticIpName),
    ).toEqual(["tm-ip-abcd1234"]);
    expect(
      calls
        .filter((c) => c.name === "DeleteKeyPairCommand")
        .map((c) => c.input.keyPairName),
    ).toEqual(["tm-abcd1234"]);
  });

  it("throws when listing or releasing an IP fails", async () => {
    const release = makeClient((name) => {
      if (name === "GetStaticIpsCommand") return { staticIps: ips };
      if (name === "ReleaseStaticIpCommand") throw new Error("boom");
      return {};
    });
    await expect(
      createLightsailProvider(credentials, region, release.client)
        .releaseLeftovers!("tm"),
    ).rejects.toThrow("boom");
    const list = makeClient(() => {
      throw new Error("denied");
    });
    await expect(
      createLightsailProvider(credentials, region, list.client)
        .releaseLeftovers!("tm"),
    ).rejects.toThrow("denied");
  });

  it("treats a missing IP as released", async () => {
    const { client } = makeClient((name) => {
      if (name === "GetStaticIpsCommand") return { staticIps: ips };
      if (name === "ReleaseStaticIpCommand")
        throw Object.assign(new Error("gone"), { name: "NotFoundException" });
      return {};
    });
    await expect(
      createLightsailProvider(credentials, region, client).releaseLeftovers!(
        "tm",
      ),
    ).resolves.toBeUndefined();
  });

  it("fails while an IP is still attached, so the caller tries again", async () => {
    const { client, calls } = makeClient((name) =>
      name === "GetStaticIpsCommand"
        ? { staticIps: [{ name: "tm-ip-abcd1234", isAttached: true }] }
        : {},
    );
    await expect(
      createLightsailProvider(credentials, region, client).releaseLeftovers!(
        "tm",
      ),
    ).rejects.toThrow("still attached");
    expect(calls.some((c) => c.name === "ReleaseStaticIpCommand")).toBe(false);
  });

  it("rejects an invalid name", async () => {
    const { client } = makeClient();
    await expect(
      createLightsailProvider(credentials, region, client).releaseLeftovers!(
        "bad name",
      ),
    ).rejects.toThrow("Invalid");
  });
});

describe("metricPeriod", () => {
  it("keeps 5 minutes for short ranges and stays under 1440 points", () => {
    const end = new Date("2026-01-08T00:00:00Z");
    const day = new Date(end.getTime() - 86_400_000);
    const week = new Date(end.getTime() - 7 * 86_400_000);
    expect(metricPeriod(day, end)).toBe(300);
    const period = metricPeriod(week, end);
    expect(period % 60).toBe(0);
    expect((7 * 86_400) / period).toBeLessThanOrEqual(1440);
  });
});

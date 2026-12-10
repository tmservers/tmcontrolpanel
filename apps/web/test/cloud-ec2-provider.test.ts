import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { warn: mocks.warn } }));

import { createEc2Provider, ec2Status } from "@/lib/cloud/ec2";
import type { CloudProvider } from "@/lib/cloud/types";

const credentials = { accessKeyId: "key", secretAccessKey: "secret" };
const region = "us-east-1";
function makeClients(dispatch: (name: string, input: any) => any = () => ({})) {
  const calls: { name: string; input: any }[] = [];
  const client = {
    send: vi.fn(async (command: any) => {
      calls.push({ name: command.constructor.name, input: command.input });
      return dispatch(command.constructor.name, command.input);
    }),
  };
  return {
    clients: { ec2: client, cloudwatch: client, pricing: client } as any,
    calls,
    send: client.send,
  };
}
const inst = (
  state = "running",
  tags = [
    { Key: "Name", Value: "tm" },
    { Key: "tmcp:managed", Value: "1" },
    { Key: "env", Value: "test" },
  ],
) => ({
  InstanceId: "i-123",
  State: { Name: state },
  Tags: tags,
  InstanceType: "t3.small",
  PublicIpAddress: "203.0.113.4",
  PrivateIpAddress: "10.0.0.2",
  Placement: { AvailabilityZone: "us-east-1a" },
  LaunchTime: new Date("2026-01-02T03:04:05Z"),
  SecurityGroups: [{ GroupName: "tmcp-test", GroupId: "sg-1" }],
});
const input = {
  name: "tm",
  serverType: "t3.small",
  location: "us-east-1a",
  userData: (ip: string | null) => `#!/bin/bash\necho ${ip}`,
  sshPublicKey: "ssh-ed25519 test",
  tags: { env: "test" },
  ports: [{ protocol: "tcp" as const, from: 22, to: 22 }],
};

beforeEach(() => vi.clearAllMocks());

describe("EC2 cloud provider", () => {
  it("maps managed instances and paginates filtered listings", async () => {
    let page = 0;
    const { clients, calls } = makeClients((name) =>
      name === "DescribeInstancesCommand"
        ? ++page === 1
          ? { Reservations: [{ Instances: [inst()] }], NextToken: "next" }
          : { Reservations: [{ Instances: [inst()] }] }
        : {},
    );
    const provider = createEc2Provider(
      credentials,
      region,
      clients,
    ) as CloudProvider;
    expect(await provider.listServers()).toHaveLength(2);
    expect(calls[0].input.Filters).toEqual([
      { Name: "tag:tmcp:managed", Values: ["1"] },
      {
        Name: "instance-state-name",
        Values: ["pending", "running", "stopping", "stopped", "shutting-down"],
      },
    ]);
    expect(calls[1].input.NextToken).toBe("next");
    expect(await provider.getServer("i-123")).toMatchObject({
      id: "i-123",
      name: "tm",
      status: "running",
      ipv4: "203.0.113.4",
      privateIpv4: "10.0.0.2",
      tags: { env: "test" },
    });
  });

  it("returns null for invalid instance IDs", async () => {
    const { clients, send } = makeClients();
    send.mockRejectedValueOnce(
      Object.assign(new Error("missing"), {
        name: "InvalidInstanceID.NotFound",
      }),
    );
    await expect(
      (
        createEc2Provider(credentials, region, clients) as CloudProvider
      ).getServer("bad"),
    ).resolves.toBeNull();
  });

  it("updates only visible tags", async () => {
    const { clients, calls } = makeClients((name) =>
      name === "DescribeInstancesCommand"
        ? { Reservations: [{ Instances: [inst()] }] }
        : {},
    );
    await (
      createEc2Provider(credentials, region, clients) as CloudProvider
    ).setTags("i-123", { next: "yes", "tmcp:keep": "no", Name: "bad" });
    expect(calls.map((x) => x.name)).toEqual([
      "DescribeInstancesCommand",
      "DeleteTagsCommand",
      "CreateTagsCommand",
    ]);
    expect(calls[1].input.Tags).toEqual([{ Key: "env" }]);
    expect(calls[2].input.Tags).toEqual([{ Key: "next", Value: "yes" }]);
  });

  it("creates, associates an elastic IP, and adds credit configuration for burstable types", async () => {
    let getCount = 0;
    const { clients, calls } = makeClients((name) => {
      if (name === "DescribeImagesCommand")
        return {
          Images: [
            {
              ImageId: "ami-1",
              RootDeviceName: "/dev/sda1",
              CreationDate: "2026-01-01",
            },
          ],
        };
      if (name === "DescribeVpcsCommand") return { Vpcs: [{ VpcId: "vpc-1" }] };
      if (name === "DescribeSubnetsCommand")
        return { Subnets: [{ SubnetId: "subnet-1" }] };
      if (name === "CreateSecurityGroupCommand") return { GroupId: "sg-1" };
      if (name === "AllocateAddressCommand")
        return { AllocationId: "eipalloc-1", PublicIp: "203.0.113.4" };
      if (name === "RunInstancesCommand")
        return { Instances: [{ InstanceId: "i-123" }] };
      if (name === "DescribeInstancesCommand")
        return {
          Reservations: [
            { Instances: [inst(++getCount === 1 ? "pending" : "running")] },
          ],
        };
      return {};
    });
    vi.useFakeTimers();
    const pending = (
      createEc2Provider(credentials, region, clients) as CloudProvider
    ).createServer(input);
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await pending;
    vi.useRealTimers();
    const names = calls.map((x) => x.name);
    expect(names).toEqual([
      "DescribeImagesCommand",
      "DescribeVpcsCommand",
      "DescribeSubnetsCommand",
      "ImportKeyPairCommand",
      "CreateSecurityGroupCommand",
      "AuthorizeSecurityGroupIngressCommand",
      "AllocateAddressCommand",
      "RunInstancesCommand",
      "DescribeInstancesCommand",
      "DescribeInstancesCommand",
      "AssociateAddressCommand",
      "DescribeInstancesCommand",
    ]);
    const run = calls.find((x) => x.name === "RunInstancesCommand")!.input;
    expect(run.CreditSpecification).toEqual({ CpuCredits: "standard" });
    expect(atob(run.UserData)).toContain("echo 203.0.113.4");
    expect(result).toMatchObject({
      server: { ipv4: "203.0.113.4" },
      staticIpName: "eipalloc-1",
    });
  });

  it("cleans address, security group, and key when RunInstances fails", async () => {
    const failure = new Error("run failed");
    const { clients, calls } = makeClients((name) => {
      if (name === "DescribeImagesCommand")
        return { Images: [{ ImageId: "ami-1" }] };
      if (name === "DescribeVpcsCommand") return { Vpcs: [{ VpcId: "vpc-1" }] };
      if (name === "DescribeSubnetsCommand")
        return { Subnets: [{ SubnetId: "subnet-1" }] };
      if (name === "CreateSecurityGroupCommand") return { GroupId: "sg-1" };
      if (name === "AllocateAddressCommand")
        return { AllocationId: "eipalloc-1", PublicIp: "203.0.113.4" };
      if (name === "RunInstancesCommand") throw failure;
      return {};
    });
    await expect(
      (
        createEc2Provider(credentials, region, clients) as CloudProvider
      ).createServer(input),
    ).rejects.toBe(failure);
    expect(calls.slice(-4).map((x) => x.name)).toEqual([
      "RunInstancesCommand",
      "ReleaseAddressCommand",
      "DeleteSecurityGroupCommand",
      "DeleteKeyPairCommand",
    ]);
  });

  it("explains free plan instance type rejections", async () => {
    const { clients } = makeClients((name) => {
      if (name === "DescribeImagesCommand")
        return { Images: [{ ImageId: "ami-1" }] };
      if (name === "DescribeVpcsCommand") return { Vpcs: [{ VpcId: "vpc-1" }] };
      if (name === "DescribeSubnetsCommand")
        return { Subnets: [{ SubnetId: "subnet-1" }] };
      if (name === "CreateSecurityGroupCommand") return { GroupId: "sg-1" };
      if (name === "AllocateAddressCommand")
        return { AllocationId: "eipalloc-1", PublicIp: "203.0.113.4" };
      if (name === "RunInstancesCommand")
        throw new Error(
          "The specified instance type is not eligible for Free Tier.",
        );
      return {};
    });
    await expect(
      (
        createEc2Provider(credentials, region, clients) as CloudProvider
      ).createServer(input),
    ).rejects.toThrow(/free plan.*t3\.small/);
  });

  it("terminates before releasing and deleting attached resources", async () => {
    const { clients, calls } = makeClients((name) =>
      name === "DescribeInstancesCommand"
        ? { Reservations: [{ Instances: [inst("terminated")] }] }
        : {},
    );
    await (
      createEc2Provider(credentials, region, clients) as CloudProvider
    ).deleteServer("i-123", {
      staticIpName: "eipalloc-1",
      keyPairName: "tm-key",
    });
    expect(calls.map((x) => x.name)).toEqual([
      "DescribeInstancesCommand",
      "ReleaseAddressCommand",
      "DeleteSecurityGroupCommand",
      "DeleteKeyPairCommand",
    ]);
  });

  it("keeps offered types when a price lookup fails", async () => {
    const { clients, send } = makeClients((name) =>
      name === "DescribeInstanceTypesCommand"
        ? {
            InstanceTypes: [
              {
                InstanceType: "t3.small",
                VCpuInfo: { DefaultVCpus: 2 },
                MemoryInfo: { SizeInMiB: 2048 },
              },
            ],
          }
        : name === "DescribeInstanceTypeOfferingsCommand"
          ? {
              InstanceTypeOfferings: [
                { InstanceType: "t3.small", Location: `${region}a` },
              ],
            }
          : {},
    );
    send.mockImplementation(async (command: any) => {
      if (command.constructor.name === "GetProductsCommand")
        throw new Error("pricing unavailable");
      return {
        InstanceTypes: [
          {
            InstanceType: "t3.small",
            VCpuInfo: { DefaultVCpus: 2 },
            MemoryInfo: { SizeInMiB: 2048 },
          },
        ],
        InstanceTypeOfferings: [
          { InstanceType: "t3.small", Location: `${region}a` },
        ],
      };
    });
    const types = await (
      createEc2Provider(credentials, region, clients) as CloudProvider
    ).listServerTypes();
    expect(types).toHaveLength(1);
    expect(types[0].prices).toEqual([]);
    expect(mocks.warn).toHaveBeenCalled();
  });

  it("sorts types by monthly price with unpriced types last", async () => {
    const memory = { MemoryInfo: { SizeInMiB: 4096 } };
    const priced: Record<string, string> = {
      "c6a.large": "0.09",
      "t3.medium": "0.04",
    };
    const { clients } = makeClients((name, input) => {
      if (name === "DescribeInstanceTypesCommand")
        return {
          InstanceTypes: ["c6a.large", "t3.small", "t3.medium"].map((t) => ({
            InstanceType: t,
            ...memory,
          })),
        };
      if (name === "DescribeInstanceTypeOfferingsCommand")
        return {
          InstanceTypeOfferings: ["c6a.large", "t3.small", "t3.medium"].map(
            (t) => ({ InstanceType: t, Location: `${region}a` }),
          ),
        };
      if (name === "GetProductsCommand") {
        // Two pages, one price each
        const types = input.Filters[0].Value.split(",").filter(
          (type: string) => priced[type],
        );
        const page = Number(input.NextToken ?? 0);
        return {
          PriceList: [
            JSON.stringify({
              product: { attributes: { instanceType: types[page] } },
              terms: {
                OnDemand: {
                  a: {
                    priceDimensions: {
                      b: { pricePerUnit: { USD: priced[types[page]] } },
                    },
                  },
                },
              },
            }),
          ],
          NextToken: page === 0 ? "1" : undefined,
        };
      }
      return {};
    });
    const types = await (
      createEc2Provider(credentials, region, clients) as CloudProvider
    ).listServerTypes();
    expect(types.map((t) => t.id)).toEqual([
      "t3.medium",
      "c6a.large",
      "t3.small",
    ]);
  });

  it("uses the root volume attach time as the creation time", async () => {
    const attached = new Date("2025-12-01T10:00:00Z");
    const { clients } = makeClients((name) =>
      name === "DescribeInstancesCommand"
        ? {
            Reservations: [
              {
                Instances: [
                  {
                    ...inst(),
                    RootDeviceName: "/dev/sda1",
                    BlockDeviceMappings: [
                      {
                        DeviceName: "/dev/sdf",
                        Ebs: { AttachTime: new Date() },
                      },
                      {
                        DeviceName: "/dev/sda1",
                        Ebs: { AttachTime: attached },
                      },
                    ],
                  },
                ],
              },
            ],
          }
        : {},
    );
    const provider = createEc2Provider(
      credentials,
      region,
      clients,
    ) as CloudProvider;
    expect((await provider.getServer("i-123"))?.createdAt).toBe(
      attached.toISOString(),
    );
  });

  it("maps EC2 states", () => {
    expect(
      [
        "pending",
        "running",
        "stopping",
        "stopped",
        "shutting-down",
        "terminated",
        "odd",
      ].map(ec2Status),
    ).toEqual([
      "starting",
      "running",
      "stopping",
      "off",
      "deleting",
      "deleting",
      "unknown",
    ]);
  });
});

describe("EC2 releaseLeftovers", () => {
  const tags = (name: string) => [
    { Key: "Name", Value: name },
    { Key: "tmcp:managed", Value: "1" },
  ];
  const addresses = [
    { AllocationId: "eipalloc-1", Tags: tags("tm") },
    { AllocationId: "eipalloc-3", Tags: tags("tm2") },
    { AllocationId: "eipalloc-4", Tags: tags("tm-extra") },
  ];
  const run = (dispatch: (name: string, input: any) => any) => {
    const { clients, calls } = makeClients(dispatch);
    return {
      calls,
      promise: createEc2Provider(credentials, region, clients)
        .releaseLeftovers!("tm"),
    };
  };

  it("releases only exact-name IPs and matching groups and keys", async () => {
    const { calls, promise } = run((name) =>
      name === "DescribeAddressesCommand"
        ? { Addresses: addresses }
        : name === "DescribeSecurityGroupsCommand"
          ? {
              SecurityGroups: [
                { GroupId: "sg-1", GroupName: "tmcp-tm-abcd1234" },
                { GroupId: "sg-2", GroupName: "tmcp-tm-extra-abcd1234" },
              ],
            }
          : name === "DescribeKeyPairsCommand"
            ? {
                KeyPairs: [
                  { KeyName: "tmcp-tm-abcd1234" },
                  { KeyName: "tmcp-tm2-abcd1234" },
                ],
              }
            : {},
    );
    await promise;
    const of = (n: string) => calls.filter((c) => c.name === n);
    expect(
      of("ReleaseAddressCommand").map((c) => c.input.AllocationId),
    ).toEqual(["eipalloc-1"]);
    expect(
      of("DeleteSecurityGroupCommand").map((c) => c.input.GroupId),
    ).toEqual(["sg-1"]);
    expect(of("DeleteKeyPairCommand").map((c) => c.input.KeyName)).toEqual([
      "tmcp-tm-abcd1234",
    ]);
  });

  it("throws when listing or releasing an IP fails", async () => {
    const release = run((name) => {
      if (name === "DescribeAddressesCommand") return { Addresses: addresses };
      if (name === "ReleaseAddressCommand") throw new Error("boom");
      return {};
    });
    await expect(release.promise).rejects.toThrow("boom");
    const list = run(() => {
      throw new Error("denied");
    });
    await expect(list.promise).rejects.toThrow("denied");
  });

  it("fails while an IP is still attached, so the caller tries again", async () => {
    const { calls, promise } = run((name) =>
      name === "DescribeAddressesCommand"
        ? {
            Addresses: [
              {
                AllocationId: "eipalloc-2",
                AssociationId: "assoc-1",
                Tags: tags("tm"),
              },
            ],
          }
        : {},
    );
    await expect(promise).rejects.toThrow("still attached");
    expect(calls.some((c) => c.name === "ReleaseAddressCommand")).toBe(false);
  });

  it("treats a missing IP as released and logs groups still in use", async () => {
    const { promise } = run((name) => {
      if (name === "DescribeAddressesCommand") return { Addresses: addresses };
      if (name === "ReleaseAddressCommand")
        throw Object.assign(new Error("gone"), {
          name: "InvalidAllocationID.NotFound",
        });
      if (name === "DescribeSecurityGroupsCommand")
        return {
          SecurityGroups: [{ GroupId: "sg-1", GroupName: "tmcp-tm-abcd1234" }],
        };
      if (name === "DeleteSecurityGroupCommand")
        throw Object.assign(new Error("in use"), {
          name: "DependencyViolation",
        });
      return {};
    });
    await expect(promise).resolves.toBeUndefined();
    expect(mocks.warn).toHaveBeenCalled();
  });
});

import { logger } from "@/lib/logger";
import { generateRandomString } from "@/lib/utils";
import {
  CloudWatchClient,
  GetMetricStatisticsCommand,
} from "@aws-sdk/client-cloudwatch";
import {
  AllocateAddressCommand,
  AssociateAddressCommand,
  AuthorizeSecurityGroupIngressCommand,
  CreateSecurityGroupCommand,
  CreateTagsCommand,
  DeleteKeyPairCommand,
  DeleteSecurityGroupCommand,
  DeleteTagsCommand,
  DescribeAddressesCommand,
  DescribeAvailabilityZonesCommand,
  DescribeImagesCommand,
  DescribeInstanceTypeOfferingsCommand,
  DescribeInstanceTypesCommand,
  DescribeInstancesCommand,
  DescribeKeyPairsCommand,
  DescribeSecurityGroupsCommand,
  DescribeSubnetsCommand,
  DescribeVpcsCommand,
  EC2Client,
  ImportKeyPairCommand,
  RebootInstancesCommand,
  ReleaseAddressCommand,
  RunInstancesCommand,
  StartInstancesCommand,
  StopInstancesCommand,
  TerminateInstancesCommand,
} from "@aws-sdk/client-ec2";
import { GetProductsCommand, PricingClient } from "@aws-sdk/client-pricing";
import { withRootKey, type LightsailCredentials } from "./lightsail";
import { MIN_SERVER_MEMORY_GB } from "./stacks";
import type {
  CloudLocation,
  CloudMetricPoint,
  CloudProvider,
  CloudServer,
  CloudServerStatus,
  CloudServerType,
  CreateCloudServerInput,
} from "./types";

export const EC2_INSTANCE_TYPES = [
  "t3a.small",
  "t3a.medium",
  "t3a.large",
  "t3a.xlarge",
  "t3.small",
  "t3.medium",
  "t3.large",
  "t3.xlarge",
  "c7i-flex.large",
  "m7i-flex.large",
  "c6a.large",
  "c6a.xlarge",
  "c7a.large",
  "c7a.xlarge",
  "m6a.large",
  "m6a.xlarge",
] as const;
const ROOT_VOLUME_GB = 20;
const POLL_INTERVAL_MS = 5_000;
const ROOT_KEY = "tmcp:managed";
const namePattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
// Accounts on the AWS free plan can only launch free-tier eligible types
function freePlanError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (!/not eligible for Free Tier/i.test(message)) return null;
  return new Error(
    "This AWS account is on the free plan and can only launch free-tier types such as t3.small, c7i-flex.large or m7i-flex.large. Pick one of those or upgrade the account.",
  );
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function ec2Status(state?: string): CloudServerStatus {
  switch (state) {
    case "pending":
      return "starting";
    case "running":
      return "running";
    case "stopping":
      return "stopping";
    case "stopped":
      return "off";
    case "shutting-down":
    case "terminated":
      return "deleting";
    default:
      return "unknown";
  }
}

type Clients = {
  ec2: EC2Client;
  cloudwatch: CloudWatchClient;
  pricing: PricingClient;
};
type Tag = { Key?: string; Value?: string };
function visibleTags(tags: Tag[] = []): Record<string, string> {
  return Object.fromEntries(
    tags
      .filter(
        (t) =>
          t.Key &&
          t.Key !== "Name" &&
          !t.Key.startsWith("tmcp:") &&
          !t.Key.startsWith("aws:"),
      )
      .map((t) => [t.Key!, t.Value ?? ""]),
  );
}
function mapInstance(i: any): CloudServer {
  const tags: Tag[] = i.Tags ?? [];
  return {
    id: i.InstanceId ?? "",
    name: tags.find((t) => t.Key === "Name")?.Value ?? "",
    status: ec2Status(i.State?.Name),
    ipv4: i.PublicIpAddress ?? null,
    privateIpv4: i.PrivateIpAddress ?? null,
    serverType: i.InstanceType ?? "",
    location: i.Placement?.AvailabilityZone ?? "",
    createdAt: createdAt(i).toISOString(),
    tags: visibleTags(tags),
  };
}
// LaunchTime resets on every start; the root volume keeps its first attach time
function createdAt(i: any): Date {
  const root = (i.BlockDeviceMappings ?? []).find(
    (m: any) => m.DeviceName === i.RootDeviceName,
  );
  return root?.Ebs?.AttachTime ?? i.LaunchTime ?? new Date(0);
}
function managed(i: any): boolean {
  return (i.Tags ?? []).some((t: Tag) => t.Key === ROOT_KEY && t.Value === "1");
}
function isMissing(error: unknown): boolean {
  return ["InvalidInstanceID.NotFound", "InvalidInstanceID.Malformed"].includes(
    (error as { name?: string })?.name ?? "",
  );
}
function parsePrice(item: string): [type: string, hourly: number] | undefined {
  const data = JSON.parse(item);
  const type = data.product?.attributes?.instanceType;
  if (!type) return undefined;
  for (const term of Object.values(data.terms?.OnDemand ?? {}) as any[])
    for (const dim of Object.values(term.priceDimensions ?? {}) as any[]) {
      const price = Number(dim.pricePerUnit?.USD);
      if (Number.isFinite(price)) return [type, price];
    }
  return undefined;
}

export function createEc2Provider(
  credentials: LightsailCredentials,
  region: string,
  clients: Clients = {
    ec2: new EC2Client({ region, credentials }),
    cloudwatch: new CloudWatchClient({ region, credentials }),
    pricing: new PricingClient({ region: "us-east-1", credentials }),
  },
): CloudProvider {
  const { ec2, cloudwatch, pricing } = clients;
  // One request for all types: the Pricing API throttles a request per type for many seconds
  async function hourlyPrices(types: string[]): Promise<Map<string, number>> {
    const prices = new Map<string, number>();
    if (types.length === 0) return prices;
    try {
      let NextToken: string | undefined;
      do {
        const res = await pricing.send(
          new GetProductsCommand({
            ServiceCode: "AmazonEC2",
            Filters: [
              {
                Type: "ANY_OF",
                Field: "instanceType",
                Value: types.join(","),
              },
              ...[
                ["regionCode", region],
                ["operatingSystem", "Linux"],
                ["tenancy", "Shared"],
                ["preInstalledSw", "NA"],
                ["capacitystatus", "Used"],
                ["licenseModel", "No License required"],
              ].map(([Field, Value]) => ({
                Type: "TERM_MATCH" as const,
                Field,
                Value,
              })),
            ],
            NextToken,
          }),
        );
        for (const item of (res.PriceList ?? []) as string[]) {
          const price = parsePrice(item);
          if (price && !prices.has(price[0])) prices.set(...price);
        }
        NextToken = res.NextToken;
      } while (NextToken);
    } catch (error) {
      warn("prices", error);
    }
    return prices;
  }
  async function instance(id: string) {
    try {
      return (
        (
          await ec2.send(new DescribeInstancesCommand({ InstanceIds: [id] }))
        ).Reservations?.flatMap((r) => r.Instances ?? [])[0] ?? null
      );
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }
  const warn = (label: string, error: unknown) =>
    logger.warn(
      { meta: { module: "cloud.ec2", function: label }, error },
      `EC2 ${label} failed`,
    );
  async function bestEffort(label: string, fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e) {
      warn(label, e);
    }
  }
  async function waitFor(id: string, state: string, timeout: number) {
    const deadline = Date.now() + timeout;
    for (;;) {
      const current = await instance(id);
      if (current?.State?.Name === state) return current;
      if (Date.now() >= deadline)
        throw new Error(`EC2 instance ${id} did not reach ${state}`);
      await sleep(POLL_INTERVAL_MS);
    }
  }
  async function metric(
    id: string,
    name: string,
    statistic: "Average" | "Sum",
    start: Date,
    end: Date,
  ): Promise<CloudMetricPoint[]> {
    const res = await cloudwatch.send(
      new GetMetricStatisticsCommand({
        Namespace: "AWS/EC2",
        MetricName: name,
        Dimensions: [{ Name: "InstanceId", Value: id }],
        StartTime: start,
        EndTime: end,
        Period: 300,
        Statistics: [statistic],
        Unit: name === "CPUUtilization" ? "Percent" : "Bytes",
      }),
    );
    return (res.Datapoints ?? [])
      .filter((p) => p.Timestamp && p[statistic] !== undefined)
      .sort((a, b) => a.Timestamp!.getTime() - b.Timestamp!.getTime())
      .map((p) => ({
        timestamp: p.Timestamp!.toISOString(),
        value: p[statistic]!,
      }));
  }

  return {
    kind: "ec2" as const,
    capabilities: {
      networks: false,
      volumes: false,
      databaseServers: false,
      stableIp: true,
      create: true,
      power: true,
      metrics: true,
      provisioning: "user-data",
      schedules: true,
    },
    async listServers() {
      const output: CloudServer[] = [];
      let NextToken: string | undefined;
      do {
        const res = await ec2.send(
          new DescribeInstancesCommand({
            NextToken,
            Filters: [
              { Name: "tag:tmcp:managed", Values: ["1"] },
              {
                Name: "instance-state-name",
                Values: [
                  "pending",
                  "running",
                  "stopping",
                  "stopped",
                  "shutting-down",
                ],
              },
            ],
          }),
        );
        output.push(
          ...(res.Reservations ?? [])
            .flatMap((r) => r.Instances ?? [])
            .map(mapInstance),
        );
        NextToken = res.NextToken;
      } while (NextToken);
      return output;
    },
    async getServer(id) {
      const i = await instance(id);
      return i && managed(i) && i.State?.Name !== "terminated"
        ? mapInstance(i)
        : null;
    },
    async createServer(input: CreateCloudServerInput) {
      if (!namePattern.test(input.name))
        throw new Error(`Invalid EC2 instance name: ${input.name}`);
      const suffix = generateRandomString(8),
        keyPairName = `tmcp-${input.name}-${suffix}`,
        groupName = keyPairName;
      let keyCreated = false,
        groupId: string | undefined,
        allocationId: string | undefined,
        instanceId: string | undefined,
        publicIp: string | undefined;
      try {
        const images = await ec2.send(
          new DescribeImagesCommand({
            Owners: ["099720109477"],
            Filters: [
              {
                Name: "name",
                Values: [
                  "ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*",
                ],
              },
              { Name: "state", Values: ["available"] },
              { Name: "architecture", Values: ["x86_64"] },
            ],
          }),
        );
        const image = (images.Images ?? []).sort((a, b) =>
          (b.CreationDate ?? "").localeCompare(a.CreationDate ?? ""),
        )[0];
        if (!image?.ImageId)
          throw new Error("No available Ubuntu 22.04 amd64 image was found");
        const vpcs = await ec2.send(
          new DescribeVpcsCommand({
            Filters: [{ Name: "is-default", Values: ["true"] }],
          }),
        );
        const vpcId = vpcs.Vpcs?.[0]?.VpcId;
        if (!vpcId)
          throw new Error("No default VPC is available in this region");
        const subnets = await ec2.send(
          new DescribeSubnetsCommand({
            Filters: [
              { Name: "vpc-id", Values: [vpcId] },
              { Name: "availability-zone", Values: [input.location] },
              { Name: "default-for-az", Values: ["true"] },
            ],
          }),
        );
        const subnetId = subnets.Subnets?.[0]?.SubnetId;
        if (!subnetId)
          throw new Error(
            `No default subnet is available in ${input.location}`,
          );
        await ec2.send(
          new ImportKeyPairCommand({
            KeyName: keyPairName,
            PublicKeyMaterial: new TextEncoder().encode(input.sshPublicKey),
          }),
        );
        keyCreated = true;
        const group = await ec2.send(
          new CreateSecurityGroupCommand({
            GroupName: groupName,
            Description: `TMCP ${input.name}`,
            VpcId: vpcId,
          }),
        );
        groupId = group.GroupId;
        if (!groupId) throw new Error("EC2 did not return a security group id");
        const permissions = input.ports.flatMap((p) =>
          ["0.0.0.0/0", "::/0"].map((cidr) => ({
            IpProtocol: p.protocol,
            FromPort: p.from,
            ToPort: p.to,
            IpRanges: cidr.includes(":") ? undefined : [{ CidrIp: cidr }],
            Ipv6Ranges: cidr.includes(":") ? [{ CidrIpv6: cidr }] : undefined,
          })),
        );
        if (permissions.length)
          await ec2.send(
            new AuthorizeSecurityGroupIngressCommand({
              GroupId: groupId,
              IpPermissions: permissions,
            }),
          );
        const address = await ec2.send(
          new AllocateAddressCommand({
            Domain: "vpc",
            TagSpecifications: [
              {
                ResourceType: "elastic-ip",
                Tags: [
                  { Key: "Name", Value: input.name },
                  { Key: ROOT_KEY, Value: "1" },
                ],
              },
            ],
          }),
        );
        allocationId = address.AllocationId;
        publicIp = address.PublicIp;
        if (!allocationId || !publicIp)
          throw new Error("EC2 did not return an Elastic IP");
        const tags = [
          { Key: "Name", Value: input.name },
          { Key: ROOT_KEY, Value: "1" },
          ...Object.entries(input.tags)
            .filter(
              ([k]) =>
                k !== "Name" && !k.startsWith("tmcp:") && !k.startsWith("aws:"),
            )
            .map(([Key, Value]) => ({ Key, Value })),
        ];
        const run = await ec2.send(
          new RunInstancesCommand({
            ImageId: image.ImageId,
            InstanceType: input.serverType as any,
            MinCount: 1,
            MaxCount: 1,
            KeyName: keyPairName,
            SubnetId: subnetId,
            SecurityGroupIds: [groupId],
            UserData: Buffer.from(
              withRootKey(input.userData(publicIp)),
            ).toString("base64"),
            BlockDeviceMappings: [
              {
                DeviceName: image.RootDeviceName ?? "/dev/sda1",
                Ebs: {
                  VolumeSize: ROOT_VOLUME_GB,
                  VolumeType: "gp3",
                  DeleteOnTermination: true,
                },
              },
            ],
            MetadataOptions: { HttpTokens: "required" },
            CreditSpecification: /^(t3|t3a)\./.test(input.serverType)
              ? { CpuCredits: "standard" }
              : undefined,
            TagSpecifications: [{ ResourceType: "instance", Tags: tags }],
          }),
        );
        instanceId = run.Instances?.[0]?.InstanceId;
        if (!instanceId) throw new Error("EC2 did not return an instance id");
        await waitFor(instanceId, "running", 180_000);
        await ec2.send(
          new AssociateAddressCommand({
            AllocationId: allocationId,
            InstanceId: instanceId,
          }),
        );
        const server = await this.getServer(instanceId);
        if (!server) throw new Error(`EC2 instance ${instanceId} disappeared`);
        return {
          server: { ...server, ipv4: publicIp },
          keyPairName,
          staticIpName: allocationId,
        };
      } catch (error) {
        if (instanceId)
          await bestEffort("terminateAfterCreateFailure", async () => {
            await ec2.send(
              new TerminateInstancesCommand({ InstanceIds: [instanceId!] }),
            );
            await waitFor(instanceId!, "terminated", 300_000);
          });
        if (allocationId)
          await bestEffort("releaseAfterCreateFailure", () =>
            ec2.send(new ReleaseAddressCommand({ AllocationId: allocationId })),
          );
        if (groupId)
          await bestEffort("deleteGroupAfterCreateFailure", () =>
            ec2.send(new DeleteSecurityGroupCommand({ GroupId: groupId })),
          );
        if (keyCreated)
          await bestEffort("deleteKeyAfterCreateFailure", () =>
            ec2.send(new DeleteKeyPairCommand({ KeyName: keyPairName })),
          );
        throw freePlanError(error) ?? error;
      }
    },
    async deleteServer(id, resources) {
      const current = await instance(id);
      if (current && current.State?.Name !== "terminated") {
        await ec2.send(new TerminateInstancesCommand({ InstanceIds: [id] }));
        await waitFor(id, "terminated", 300_000);
      }
      if (resources.staticIpName)
        await bestEffort("releaseAddress", () =>
          ec2.send(
            new ReleaseAddressCommand({
              AllocationId: resources.staticIpName!,
            }),
          ),
        );
      for (const group of (current?.SecurityGroups ?? []).filter(
        (g) => g.GroupName?.startsWith("tmcp-") && g.GroupId,
      ))
        await bestEffort("deleteSecurityGroup", () =>
          ec2.send(new DeleteSecurityGroupCommand({ GroupId: group.GroupId! })),
        );
      if (resources.keyPairName)
        await bestEffort("deleteKeyPair", () =>
          ec2.send(
            new DeleteKeyPairCommand({ KeyName: resources.keyPairName! }),
          ),
        );
    },
    async releaseLeftovers(name) {
      if (!namePattern.test(name))
        throw new Error(`Invalid EC2 instance name: ${name}`);
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const resourcePattern = new RegExp(`^tmcp-${escaped}-[a-zA-Z0-9]{8}$`);

      // Listing or releasing an IP must fail loudly so the caller retries; an idle IP bills
      const addresses = await ec2.send(
        new DescribeAddressesCommand({
          Filters: [
            { Name: "tag:Name", Values: [name] },
            { Name: `tag:${ROOT_KEY}`, Values: ["1"] },
          ],
        }),
      );
      for (const address of addresses.Addresses ?? []) {
        const tagged = (address.Tags ?? []).some(
          (t) => t.Key === "Name" && t.Value === name,
        );
        if (!address.AllocationId || !tagged) continue;
        if (address.AssociationId)
          throw new Error(`${address.PublicIp} is still attached`);
        try {
          await ec2.send(
            new ReleaseAddressCommand({ AllocationId: address.AllocationId }),
          );
        } catch (error) {
          if (
            (error as { name?: string })?.name !==
            "InvalidAllocationID.NotFound"
          )
            throw error;
        }
      }

      await bestEffort("releaseLeftoverGroups", async () => {
        let NextToken: string | undefined;
        do {
          const res = await ec2.send(
            new DescribeSecurityGroupsCommand({
              NextToken,
              Filters: [{ Name: "group-name", Values: [`tmcp-${name}-*`] }],
            }),
          );
          for (const group of res.SecurityGroups ?? []) {
            const GroupId = group.GroupId;
            if (!GroupId || !resourcePattern.test(group.GroupName ?? ""))
              continue;
            // DependencyViolation means a machine still uses it; bestEffort logs it
            await bestEffort("deleteLeftoverSecurityGroup", () =>
              ec2.send(new DeleteSecurityGroupCommand({ GroupId })),
            );
          }
          NextToken = res.NextToken;
        } while (NextToken);
      });
      await bestEffort("releaseLeftoverKeyPairs", async () => {
        const res = await ec2.send(
          new DescribeKeyPairsCommand({
            Filters: [{ Name: "key-name", Values: [`tmcp-${name}-*`] }],
          }),
        );
        for (const pair of res.KeyPairs ?? []) {
          const KeyName = pair.KeyName;
          if (!KeyName || !resourcePattern.test(KeyName)) continue;
          await bestEffort("deleteLeftoverKeyPair", () =>
            ec2.send(new DeleteKeyPairCommand({ KeyName })),
          );
        }
      });
    },
    async powerOn(id) {
      await ec2.send(new StartInstancesCommand({ InstanceIds: [id] }));
    },
    async powerOff(id) {
      await ec2.send(new StopInstancesCommand({ InstanceIds: [id] }));
    },
    async reboot(id) {
      await ec2.send(new RebootInstancesCommand({ InstanceIds: [id] }));
    },
    async reset(id) {
      await ec2.send(
        new StopInstancesCommand({ InstanceIds: [id], Force: true }),
      );
      await waitFor(id, "stopped", 180_000);
      await ec2.send(new StartInstancesCommand({ InstanceIds: [id] }));
    },
    async setTags(id, tags) {
      const i = await instance(id);
      if (!i || !managed(i)) throw new Error(`EC2 instance ${id} not found`);
      const current = visibleTags(i.Tags);
      const entries = Object.entries(tags).filter(
        ([k]) =>
          k !== "Name" && !k.startsWith("tmcp:") && !k.startsWith("aws:"),
      );
      const remove = Object.keys(current).filter(
        (k) => !Object.hasOwn(Object.fromEntries(entries), k),
      );
      if (remove.length)
        await ec2.send(
          new DeleteTagsCommand({
            Resources: [id],
            Tags: remove.map((Key) => ({ Key })),
          }),
        );
      if (entries.length)
        await ec2.send(
          new CreateTagsCommand({
            Resources: [id],
            Tags: entries.map(([Key, Value]) => ({ Key, Value })),
          }),
        );
    },
    async listServerTypes() {
      const [typesRes, offeringsRes] = await Promise.all([
        ec2.send(
          new DescribeInstanceTypesCommand({
            InstanceTypes: [...EC2_INSTANCE_TYPES],
          }),
        ),
        ec2.send(
          // Per zone, since locations are zones and not every zone sells every type
          new DescribeInstanceTypeOfferingsCommand({
            LocationType: "availability-zone",
            Filters: [
              { Name: "instance-type", Values: [...EC2_INSTANCE_TYPES] },
            ],
          }),
        ),
      ]);
      const offered = new Map<string, string[]>();
      for (const o of offeringsRes.InstanceTypeOfferings ?? []) {
        if (!o.InstanceType || !o.Location) continue;
        offered.set(o.InstanceType, [
          ...(offered.get(o.InstanceType) ?? []),
          o.Location,
        ]);
      }
      const filtered = (typesRes.InstanceTypes ?? []).filter(
        (t) =>
          t.InstanceType &&
          offered.has(t.InstanceType) &&
          (t.MemoryInfo?.SizeInMiB ?? 0) / 1024 >= MIN_SERVER_MEMORY_GB,
      );
      const hourly = await hourlyPrices(filtered.map((t) => t.InstanceType!));
      const types = filtered.map((t): CloudServerType => {
        const id = t.InstanceType!;
        const price = hourly.get(id);
        return {
          id,
          name: id,
          description: id,
          cores: t.VCpuInfo?.DefaultVCpus ?? 0,
          memoryGb: (t.MemoryInfo?.SizeInMiB ?? 0) / 1024,
          diskGb: ROOT_VOLUME_GB,
          architecture: "x86",
          includedTrafficGb: null,
          prices:
            price === undefined
              ? []
              : (offered.get(id) ?? []).map((zone) => ({
                  location: zone,
                  hourly: price,
                  monthly: price * 730,
                  currency: "USD" as const,
                })),
        };
      });
      // Unpriced types go last
      const monthly = (t: CloudServerType) =>
        t.prices[0]?.monthly ?? Number.POSITIVE_INFINITY;
      return types.sort((a, b) => monthly(a) - monthly(b));
    },
    async listLocations() {
      const res = await ec2.send(
        new DescribeAvailabilityZonesCommand({
          Filters: [
            { Name: "state", Values: ["available"] },
            { Name: "zone-type", Values: ["availability-zone"] },
          ],
        }),
      );
      return (res.AvailabilityZones ?? [])
        .filter((z) => z.ZoneName)
        .map((z): CloudLocation => ({
          id: z.ZoneName!,
          name: z.ZoneName!,
          description: `${region} zone ${z.ZoneName!.slice(-1)}`,
          country: null,
          city: null,
        }));
    },
    async getMetrics(id, start, end) {
      const [cpuPercent, networkInBytes, networkOutBytes] = await Promise.all([
        metric(id, "CPUUtilization", "Average", start, end),
        metric(id, "NetworkIn", "Sum", start, end),
        metric(id, "NetworkOut", "Sum", start, end),
      ]);
      return { cpuPercent, networkInBytes, networkOutBytes };
    },
    async verifyCredentials() {
      await ec2.send(new DescribeAvailabilityZonesCommand({}));
    },
  };
}

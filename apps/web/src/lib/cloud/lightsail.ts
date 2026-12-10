import { logger } from "@/lib/logger";
import { generateRandomString } from "@/lib/utils";
import {
  AllocateStaticIpCommand,
  AttachStaticIpCommand,
  CreateInstancesCommand,
  DeleteInstanceCommand,
  DeleteKeyPairCommand,
  GetBundlesCommand,
  GetInstanceCommand,
  GetInstanceMetricDataCommand,
  GetInstancesCommand,
  GetKeyPairsCommand,
  GetRegionsCommand,
  GetStaticIpCommand,
  GetStaticIpsCommand,
  ImportKeyPairCommand,
  type Instance,
  InstanceMetricName,
  LightsailClient,
  MetricStatistic,
  MetricUnit,
  PutInstancePublicPortsCommand,
  RebootInstanceCommand,
  ReleaseStaticIpCommand,
  StartInstanceCommand,
  StopInstanceCommand,
  TagResourceCommand,
  UntagResourceCommand,
} from "@aws-sdk/client-lightsail";
import "server-only";
import { MIN_SERVER_MEMORY_GB } from "./stacks";
import type {
  CloudMetricPoint,
  CloudProvider,
  CloudServer,
  CloudServerStatus,
  CloudServerType,
  CreateCloudServerInput,
} from "./types";

export interface LightsailCredentials {
  accessKeyId: string;
  secretAccessKey: string;
}

// Matches the Hetzner image so the provisioning scripts behave the same
const BLUEPRINT_ID = "ubuntu_22_04";
const HOURS_PER_MONTH = 730;
const RUNNING_TIMEOUT_MS = 180_000;
const POLL_INTERVAL_MS = 5_000;

// Lightsail Ubuntu logs in as "ubuntu"; the panel's SSH flows expect root
const ROOT_KEY_SNIPPET = `install -d -m 700 /root/.ssh
install -m 600 /home/ubuntu/.ssh/authorized_keys /root/.ssh/authorized_keys
`;

// Instance names: letters, numbers, dashes, underscores and dots, starting with a letter or number
const INSTANCE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,254}$/;

export function assertInstanceName(name: string): void {
  if (!INSTANCE_NAME.test(name)) {
    throw new Error(`Invalid Lightsail instance name: ${name}`);
  }
}

export function withRootKey(script: string): string {
  const newline = script.indexOf("\n");
  if (script.startsWith("#!") && newline !== -1) {
    return (
      script.slice(0, newline + 1) +
      ROOT_KEY_SNIPPET +
      script.slice(newline + 1)
    );
  }
  return `#!/bin/bash\n${ROOT_KEY_SNIPPET}${script}`;
}

export function lightsailStatus(state: string | undefined): CloudServerStatus {
  switch (state) {
    case "pending":
      return "creating";
    case "running":
      return "running";
    case "stopping":
    case "shutting-down":
      return "stopping";
    case "stopped":
      return "off";
    case "rebooting":
      return "starting";
    case "terminated":
      return "deleting";
    default:
      return "unknown";
  }
}

export function toCloudServer(instance: Instance): CloudServer {
  return {
    id: instance.name ?? "",
    name: instance.name ?? "",
    status: lightsailStatus(instance.state?.name),
    ipv4: instance.publicIpAddress ?? null,
    privateIpv4: instance.privateIpAddress ?? null,
    serverType: instance.bundleId ?? "",
    location: instance.location?.regionName ?? "",
    createdAt: (instance.createdAt ?? new Date(0)).toISOString(),
    tags: Object.fromEntries(
      (instance.tags ?? [])
        .filter((tag) => tag.key)
        .map((tag) => [tag.key as string, tag.value ?? ""]),
    ),
  };
}

function isNotFound(error: unknown): boolean {
  return (error as { name?: string })?.name === "NotFoundException";
}

// CloudWatch caps a query at 1440 points; widen the period (whole minutes, at least 5) to fit
export function metricPeriod(start: Date, end: Date): number {
  const seconds = Math.max(0, (end.getTime() - start.getTime()) / 1000);
  return Math.max(300, Math.ceil(seconds / 1440 / 60) * 60);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createLightsailProvider(
  credentials: LightsailCredentials,
  region: string,
  client: LightsailClient = new LightsailClient({ region, credentials }),
): CloudProvider {
  async function getInstance(name: string): Promise<Instance | null> {
    assertInstanceName(name);
    try {
      const res = await client.send(
        new GetInstanceCommand({ instanceName: name }),
      );
      return res.instance ?? null;
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async function waitUntilCreated(name: string): Promise<Instance> {
    const deadline = Date.now() + RUNNING_TIMEOUT_MS;
    for (;;) {
      const instance = await getInstance(name);
      if (instance && instance.state?.name !== "pending") return instance;
      if (Date.now() > deadline) {
        throw new Error(`Lightsail instance ${name} is still pending`);
      }
      await sleep(POLL_INTERVAL_MS);
    }
  }

  // Cleanup after a failed create; failures are logged, the original error wins
  async function bestEffort(label: string, fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (error) {
      logger.warn(
        { meta: { module: "cloud.lightsail", function: label }, error },
        `Lightsail cleanup step ${label} failed`,
      );
    }
  }

  async function metric(
    name: string,
    metricName: InstanceMetricName,
    unit: MetricUnit,
    statistic: MetricStatistic,
    start: Date,
    end: Date,
  ): Promise<CloudMetricPoint[]> {
    const res = await client.send(
      new GetInstanceMetricDataCommand({
        instanceName: name,
        metricName,
        period: metricPeriod(start, end),
        startTime: start,
        endTime: end,
        unit,
        statistics: [statistic],
      }),
    );
    const key = statistic === MetricStatistic.Sum ? "sum" : "average";
    return (res.metricData ?? [])
      .filter((point) => point.timestamp && point[key] !== undefined)
      .sort((a, b) => a.timestamp!.getTime() - b.timestamp!.getTime())
      .map((point) => ({
        timestamp: point.timestamp!.toISOString(),
        value: point[key] as number,
      }));
  }

  return {
    kind: "lightsail",
    capabilities: {
      networks: false,
      volumes: false,
      databaseServers: false,
      stableIp: false,
      create: true,
      power: true,
      metrics: true,
      provisioning: "user-data",
      schedules: false,
    },

    async listServers() {
      const servers: CloudServer[] = [];
      let pageToken: string | undefined;
      do {
        const res = await client.send(new GetInstancesCommand({ pageToken }));
        servers.push(...(res.instances ?? []).map(toCloudServer));
        pageToken = res.nextPageToken;
      } while (pageToken);
      return servers;
    },

    async getServer(id) {
      const instance = await getInstance(id);
      return instance ? toCloudServer(instance) : null;
    },

    async createServer(input: CreateCloudServerInput) {
      assertInstanceName(input.name);
      const suffix = generateRandomString(8);
      const keyPairName = `${input.name}-${suffix}`;
      const staticIpName = `${input.name}-ip-${suffix}`;

      await client.send(
        new ImportKeyPairCommand({
          keyPairName,
          publicKeyBase64: input.sshPublicKey,
        }),
      );

      // Allocated first so the launch script can pin the final public IP
      let publicIp: string | null = null;
      try {
        await client.send(new AllocateStaticIpCommand({ staticIpName }));
        const ip = await client.send(new GetStaticIpCommand({ staticIpName }));
        publicIp = ip.staticIp?.ipAddress ?? null;

        await client.send(
          new CreateInstancesCommand({
            instanceNames: [input.name],
            availabilityZone: `${input.location}a`,
            blueprintId: BLUEPRINT_ID,
            bundleId: input.serverType,
            keyPairName,
            userData: withRootKey(input.userData(publicIp)),
            ipAddressType: "ipv4",
            tags: Object.entries(input.tags).map(([key, value]) => ({
              key,
              value,
            })),
          }),
        );
      } catch (error) {
        await bestEffort("releaseStaticIp", () =>
          client.send(new ReleaseStaticIpCommand({ staticIpName })),
        );
        await bestEffort("deleteKeyPair", () =>
          client.send(new DeleteKeyPairCommand({ keyPairName })),
        );
        throw error;
      }

      // The instance exists from here on; a half-set-up machine is torn down rather than left billing
      let instance: Instance | null = null;
      try {
        await waitUntilCreated(input.name);
        await client.send(
          new AttachStaticIpCommand({ staticIpName, instanceName: input.name }),
        );
        await client.send(
          new PutInstancePublicPortsCommand({
            instanceName: input.name,
            portInfos: input.ports.map((port) => ({
              protocol: port.protocol,
              fromPort: port.from,
              toPort: port.to,
            })),
          }),
        );
        instance = await getInstance(input.name);
        if (!instance) {
          throw new Error(`Lightsail instance ${input.name} disappeared`);
        }
      } catch (error) {
        await bestEffort("deleteInstance", () =>
          client.send(new DeleteInstanceCommand({ instanceName: input.name })),
        );
        await bestEffort("releaseStaticIp", () =>
          client.send(new ReleaseStaticIpCommand({ staticIpName })),
        );
        await bestEffort("deleteKeyPair", () =>
          client.send(new DeleteKeyPairCommand({ keyPairName })),
        );
        throw error;
      }
      return {
        server: {
          ...toCloudServer(instance),
          ipv4: publicIp ?? instance.publicIpAddress ?? null,
        },
        keyPairName,
        staticIpName,
      };
    },

    async deleteServer(id, resources) {
      assertInstanceName(id);
      try {
        await client.send(new DeleteInstanceCommand({ instanceName: id }));
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
      const { staticIpName, keyPairName } = resources;
      if (staticIpName) {
        await bestEffort("releaseStaticIp", () =>
          client.send(new ReleaseStaticIpCommand({ staticIpName })),
        );
      }
      if (keyPairName) {
        await bestEffort("deleteKeyPair", () =>
          client.send(new DeleteKeyPairCommand({ keyPairName })),
        );
      }
    },

    async releaseLeftovers(name) {
      assertInstanceName(name);
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const ipPattern = new RegExp(`^${escaped}-ip-[a-zA-Z0-9]{8}$`);
      const keyPattern = new RegExp(`^${escaped}-[a-zA-Z0-9]{8}$`);

      // Listing or releasing an IP must fail loudly so the caller retries; an idle IP bills
      let pageToken: string | undefined;
      do {
        const res = await client.send(new GetStaticIpsCommand({ pageToken }));
        for (const ip of res.staticIps ?? []) {
          if (!ip.name || !ipPattern.test(ip.name)) continue;
          if (ip.isAttached) throw new Error(`${ip.name} is still attached`);
          try {
            await client.send(
              new ReleaseStaticIpCommand({ staticIpName: ip.name }),
            );
          } catch (error) {
            if (!isNotFound(error)) throw error;
          }
        }
        pageToken = res.nextPageToken;
      } while (pageToken);

      await bestEffort("releaseLeftoverKeyPairs", async () => {
        let token: string | undefined;
        do {
          const res = await client.send(
            new GetKeyPairsCommand({ pageToken: token }),
          );
          for (const pair of res.keyPairs ?? []) {
            const keyPairName = pair.name;
            if (!keyPairName || !keyPattern.test(keyPairName)) continue;
            await bestEffort("deleteKeyPair", () =>
              client.send(new DeleteKeyPairCommand({ keyPairName })),
            );
          }
          token = res.nextPageToken;
        } while (token);
      });
    },

    async powerOn(id) {
      assertInstanceName(id);
      await client.send(new StartInstanceCommand({ instanceName: id }));
    },

    async powerOff(id) {
      assertInstanceName(id);
      await client.send(new StopInstanceCommand({ instanceName: id }));
    },

    async reboot(id) {
      assertInstanceName(id);
      await client.send(new RebootInstanceCommand({ instanceName: id }));
    },

    // Lightsail has no reset action; a forced stop and start comes closest
    async reset(id) {
      assertInstanceName(id);
      await client.send(
        new StopInstanceCommand({ instanceName: id, force: true }),
      );
      const deadline = Date.now() + RUNNING_TIMEOUT_MS;
      while ((await getInstance(id))?.state?.name !== "stopped") {
        if (Date.now() > deadline) {
          throw new Error(`Lightsail instance ${id} did not stop`);
        }
        await sleep(POLL_INTERVAL_MS);
      }
      await client.send(new StartInstanceCommand({ instanceName: id }));
    },

    async setTags(id, tags) {
      const instance = await getInstance(id);
      if (!instance) throw new Error(`Lightsail instance ${id} not found`);
      const current = toCloudServer(instance).tags;
      const removed = Object.keys(current).filter((key) => !(key in tags));
      if (removed.length > 0) {
        await client.send(
          new UntagResourceCommand({ resourceName: id, tagKeys: removed }),
        );
      }
      const entries = Object.entries(tags);
      if (entries.length > 0) {
        await client.send(
          new TagResourceCommand({
            resourceName: id,
            tags: entries.map(([key, value]) => ({ key, value })),
          }),
        );
      }
    },

    async listServerTypes() {
      const res = await client.send(
        new GetBundlesCommand({ includeInactive: false }),
      );
      return (res.bundles ?? [])
        .filter(
          (bundle) =>
            bundle.bundleId &&
            bundle.isActive !== false &&
            (bundle.supportedPlatforms ?? []).includes("LINUX_UNIX") &&
            // IPv6-only bundles have no public IPv4 for players or the panel
            !bundle.bundleId.includes("ipv6") &&
            (bundle.ramSizeInGb ?? 0) >= MIN_SERVER_MEMORY_GB,
        )
        .map(
          (bundle): CloudServerType => ({
            id: bundle.bundleId!,
            name: bundle.name ?? bundle.bundleId!,
            description: bundle.name ?? bundle.bundleId!,
            cores: bundle.cpuCount ?? 0,
            memoryGb: bundle.ramSizeInGb ?? 0,
            diskGb: bundle.diskSizeInGb ?? 0,
            architecture: "x86",
            includedTrafficGb: bundle.transferPerMonthInGb ?? null,
            prices: [
              {
                location: region,
                monthly: bundle.price ?? 0,
                hourly: (bundle.price ?? 0) / HOURS_PER_MONTH,
                currency: "USD",
              },
            ],
          }),
        )
        .sort((a, b) => a.prices[0].monthly - b.prices[0].monthly);
    },

    // A Lightsail project is bound to one region, so only that one is offered
    async listLocations() {
      const res = await client.send(new GetRegionsCommand({}));
      const match = (res.regions ?? []).find((r) => r.name === region);
      return [
        {
          id: region,
          name: region,
          description: match?.displayName ?? match?.description ?? region,
          country: null,
          city: match?.displayName ?? null,
        },
      ];
    },

    async getMetrics(id, start, end) {
      assertInstanceName(id);
      const [cpuPercent, networkInBytes, networkOutBytes] = await Promise.all([
        metric(
          id,
          InstanceMetricName.CPUUtilization,
          MetricUnit.Percent,
          MetricStatistic.Average,
          start,
          end,
        ),
        metric(
          id,
          InstanceMetricName.NetworkIn,
          MetricUnit.Bytes,
          MetricStatistic.Sum,
          start,
          end,
        ),
        metric(
          id,
          InstanceMetricName.NetworkOut,
          MetricUnit.Bytes,
          MetricStatistic.Sum,
          start,
          end,
        ),
      ]);
      return { cpuPercent, networkInBytes, networkOutBytes };
    },

    async verifyCredentials() {
      await client.send(new GetRegionsCommand({}));
    },
  };
}

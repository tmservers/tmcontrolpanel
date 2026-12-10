import { axiosHetzner } from "@/lib/axios/hetzner";
import { logger } from "@/lib/logger";
import { assertNumericId } from "@/lib/resource-id";
import { generateRandomString } from "@/lib/utils";
import type {
  HetznerLocation,
  HetznerLocationsResponse,
} from "@/types/api/hetzner/locations";
import type {
  HetznerServer,
  HetznerServerMetricsResponse,
  HetznerServerType,
  HetznerServerTypesResponse,
  HetznerServersResponse,
} from "@/types/api/hetzner/servers";
import type { HetznerSSHKeyResponse } from "@/types/api/hetzner/ssh-keys";
import "server-only";
import type { CloudProvider, CloudServer, CloudServerStatus } from "./types";

export function createHetznerProvider(token: string): CloudProvider {
  const headers = { Authorization: `Bearer ${token}` };
  const numericId = (id: string) => {
    const parsed = Number(id);
    assertNumericId(parsed);
    return parsed;
  };
  const mapServer = (server: HetznerServer): CloudServer => ({
    id: String(server.id),
    name: server.name,
    status: mapStatus(server.status),
    ipv4: server.public_net.ipv4?.ip ?? null,
    privateIpv4: server.private_net[0]?.ip ?? null,
    serverType: server.server_type.name,
    location: server.location.name,
    createdAt: server.created,
    tags: server.labels ?? {},
  });

  return {
    kind: "hetzner",
    capabilities: {
      networks: true,
      volumes: true,
      databaseServers: true,
      stableIp: true,
      create: true,
      power: true,
      metrics: true,
      provisioning: "user-data",
      schedules: false,
    },
    async listServers() {
      const servers: HetznerServer[] = [];
      let page: number | null = 1;
      while (page) {
        const res: { data: HetznerServersResponse } =
          await axiosHetzner.get<HetznerServersResponse>("/servers", {
            headers,
            params: { page, per_page: 50 },
          });
        servers.push(...res.data.servers);
        page = res.data.meta.pagination.next_page;
      }
      return servers.map(mapServer);
    },
    async getServer(id) {
      try {
        const res = await axiosHetzner.get<{ server: HetznerServer }>(
          `/servers/${numericId(id)}`,
          { headers },
        );
        return mapServer(res.data.server);
      } catch (error) {
        if ((error as { code?: string })?.code === "not_found") return null;
        throw error;
      }
    },
    async createServer(input) {
      const keyRes = await axiosHetzner.post<HetznerSSHKeyResponse>(
        "/ssh_keys",
        {
          name: `${input.name}-${generateRandomString(8)}`,
          public_key: input.sshPublicKey,
        },
        { headers },
      );
      const keyId = keyRes.data.ssh_key.id;
      try {
        const res = await axiosHetzner.post<{ server: HetznerServer }>(
          "/servers",
          {
            name: input.name,
            server_type: input.serverType,
            image: "ubuntu-22.04",
            location: input.location,
            ssh_keys: [keyId, ...(input.extraSshKeyIds ?? []).map(Number)],
            user_data: input.userData(null),
            labels: input.tags,
            public_net: { enable_ipv4: true, enable_ipv6: false },
          },
          { headers },
        );
        return {
          server: mapServer(res.data.server),
          keyPairName: String(keyId),
          staticIpName: null,
        };
      } catch (error) {
        try {
          await axiosHetzner.delete(`/ssh_keys/${keyId}`, { headers });
        } catch {
          /* Best effort cleanup. */
        }
        throw error;
      }
    },
    async deleteServer(id, resources) {
      await axiosHetzner.delete(`/servers/${numericId(id)}`, { headers });
      if (resources.keyPairName && /^\d+$/.test(resources.keyPairName)) {
        try {
          await axiosHetzner.delete(
            `/ssh_keys/${numericId(resources.keyPairName)}`,
            { headers },
          );
        } catch (error) {
          logger.warn(
            { meta: { module: "hetzner", function: "deleteServer" }, error },
            "Could not delete the server's Hetzner SSH key",
          );
        }
      }
    },
    async powerOn(id) {
      await action(id, "poweron");
    },
    async powerOff(id) {
      await action(id, "poweroff");
    },
    async reboot(id) {
      await action(id, "reboot");
    },
    async reset(id) {
      await action(id, "reset");
    },
    async setTags(id, tags) {
      await axiosHetzner.put(
        `/servers/${numericId(id)}`,
        { labels: tags },
        { headers },
      );
    },
    async listServerTypes() {
      const res = await axiosHetzner.get<HetznerServerTypesResponse>(
        "/server_types",
        { headers },
      );
      return res.data.server_types
        .filter((type) => !type.deprecated)
        .map(mapServerType);
    },
    async listLocations() {
      const res = await axiosHetzner.get<HetznerLocationsResponse>(
        "/locations",
        { headers },
      );
      return res.data.locations.map(mapLocation);
    },
    async getMetrics(id, start, end) {
      const res = await axiosHetzner.get<HetznerServerMetricsResponse>(
        `/servers/${numericId(id)}/metrics`,
        {
          headers,
          params: {
            type: "cpu,network",
            start: start.toISOString(),
            end: end.toISOString(),
          },
        },
      );
      const series = res.data.metrics.time_series;
      const points = (key: string) =>
        (series[key]?.values ?? []).map(([seconds, value]) => ({
          timestamp: new Date(seconds * 1000).toISOString(),
          value: Number(value),
        }));
      return {
        cpuPercent: points("cpu"),
        networkInBytes: points("network.0.bandwidth.in"),
        networkOutBytes: points("network.0.bandwidth.out"),
      };
    },
    async verifyCredentials() {
      await axiosHetzner.get<HetznerLocationsResponse>("/locations", {
        headers,
      });
    },
  };

  async function action(id: string, name: string) {
    await axiosHetzner.post(
      `/servers/${numericId(id)}/actions/${name}`,
      {},
      { headers },
    );
  }
}

function mapStatus(status: HetznerServer["status"]): CloudServerStatus {
  switch (status) {
    case "initializing":
      return "creating";
    case "starting":
      return "starting";
    case "running":
      return "running";
    case "stopping":
      return "stopping";
    case "off":
      return "off";
    case "rebuilding":
    case "migrating":
      return "rebuilding";
    case "deleting":
      return "deleting";
    default:
      return "unknown";
  }
}

function mapServerType(type: HetznerServerType) {
  return {
    id: type.name,
    name: type.name,
    description: type.description,
    cores: type.cores,
    memoryGb: type.memory,
    diskGb: type.disk,
    architecture:
      type.architecture === "arm" ? ("arm" as const) : ("x86" as const),
    includedTrafficGb: type.prices[0]
      ? Math.round(type.prices[0].included_traffic / 1e9)
      : null,
    prices: type.prices.map((price) => ({
      location: price.location,
      hourly: Number(price.price_hourly.gross),
      monthly: Number(price.price_monthly.gross),
      currency: "EUR" as const,
    })),
  };
}

function mapLocation(location: HetznerLocation) {
  return {
    id: location.name,
    name: location.name,
    description: location.description,
    country: location.country,
    city: location.city,
  };
}

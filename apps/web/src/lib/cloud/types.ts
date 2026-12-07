// Provider-agnostic cloud machine contracts. Adapters do no authorization; callers check permissions first.

export const CLOUD_PROVIDERS = ["hetzner", "lightsail"] as const;
export type CloudProviderKind = (typeof CLOUD_PROVIDERS)[number];

export function isCloudProviderKind(
  value: unknown,
): value is CloudProviderKind {
  return (
    typeof value === "string" &&
    (CLOUD_PROVIDERS as readonly string[]).includes(value)
  );
}

export type CloudServerStatus =
  | "creating"
  | "starting"
  | "running"
  | "stopping"
  | "off"
  | "rebuilding"
  | "deleting"
  | "unknown";

export interface CloudServer {
  // Hetzner numeric id as text, Lightsail instance name
  id: string;
  name: string;
  status: CloudServerStatus;
  ipv4: string | null;
  privateIpv4: string | null;
  serverType: string;
  location: string;
  createdAt: string;
  tags: Record<string, string>;
}

export interface CloudPrice {
  location: string;
  hourly: number;
  monthly: number;
  currency: "EUR" | "USD";
}

export interface CloudServerType {
  id: string;
  name: string;
  description: string;
  cores: number;
  memoryGb: number;
  diskGb: number;
  architecture: "x86" | "arm";
  // Null when the provider doesn't say
  includedTrafficGb: number | null;
  prices: CloudPrice[];
}

export interface CloudLocation {
  id: string;
  name: string;
  description: string;
  country: string | null;
  city: string | null;
}

export interface CloudPortRange {
  protocol: "tcp" | "udp";
  from: number;
  to: number;
}

export interface CreateCloudServerInput {
  name: string;
  serverType: string;
  location: string;
  // Renders the launch script once the public IP is known, so it can be baked in
  userData: (publicIp: string | null) => string;
  sshPublicKey: string;
  // Extra provider key ids to install next to the panel's key (Hetzner only)
  extraSshKeyIds?: string[];
  tags: Record<string, string>;
  ports: CloudPortRange[];
}

// Provider resources to store on the CloudServers row so delete can clean them up
export interface CreatedCloudServer {
  server: CloudServer;
  keyPairName: string | null;
  staticIpName: string | null;
}

export interface CloudMetricPoint {
  timestamp: string;
  value: number;
}

export interface CloudMetrics {
  cpuPercent: CloudMetricPoint[];
  networkInBytes: CloudMetricPoint[];
  networkOutBytes: CloudMetricPoint[];
}

export interface CloudCapabilities {
  networks: boolean;
  volumes: boolean;
  // Separate database machines on a private network
  databaseServers: boolean;
  // Hetzner keeps its IP across power off; Lightsail needs a static IP
  stableIp: boolean;
}

export interface CloudProvider {
  readonly kind: CloudProviderKind;
  readonly capabilities: CloudCapabilities;

  listServers(): Promise<CloudServer[]>;
  getServer(id: string): Promise<CloudServer | null>;
  createServer(input: CreateCloudServerInput): Promise<CreatedCloudServer>;
  deleteServer(
    id: string,
    resources: { keyPairName: string | null; staticIpName: string | null },
  ): Promise<void>;

  powerOn(id: string): Promise<void>;
  powerOff(id: string): Promise<void>;
  reboot(id: string): Promise<void>;
  // Hard reset, like pressing the reset button
  reset(id: string): Promise<void>;

  setTags(id: string, tags: Record<string, string>): Promise<void>;

  listServerTypes(): Promise<CloudServerType[]>;
  listLocations(): Promise<CloudLocation[]>;
  getMetrics(id: string, start: Date, end: Date): Promise<CloudMetrics>;

  // Throws when the stored credentials are rejected
  verifyCredentials(): Promise<void>;
}

// Ports every Trackmania machine needs; ranges cover stacks 0-9
export const TRACKMANIA_PORTS: CloudPortRange[] = [
  { protocol: "tcp", from: 22, to: 22 },
  { protocol: "tcp", from: 2350, to: 2359 },
  { protocol: "udp", from: 2350, to: 2359 },
  { protocol: "tcp", from: 5000, to: 5009 },
  { protocol: "tcp", from: 3300, to: 3309 },
];

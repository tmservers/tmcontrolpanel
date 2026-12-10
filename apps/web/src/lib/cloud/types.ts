// Provider-agnostic cloud machine contracts. Adapters do no authorization; callers check permissions first.

export const CLOUD_PROVIDERS = [
  "hetzner",
  "lightsail",
  "ec2",
  "custom",
] as const;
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
  // Hetzner numeric id as text, Lightsail instance name, own-VPS machine name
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
  // The panel can create machines (false for own VPS: they are registered by hand)
  create: boolean;
  // Power on/off and hard reset through the provider; reboot works everywhere
  power: boolean;
  metrics: boolean;
  // How the setup script reaches a new machine
  provisioning: "user-data" | "ssh";
  // Start/stop schedules and idle auto-stop; only where a stopped machine stops costing compute
  schedules: boolean;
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

  // Removes the IP, key pair and firewall group of a machine that was never finished; never touches anything attached to a running machine
  releaseLeftovers?(name: string): Promise<void>;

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

// Providers a project can be created with
export const PROJECT_PROVIDERS = [
  "hetzner",
  "lightsail",
  "ec2",
  "custom",
] as const;
export type ProjectProvider = (typeof PROJECT_PROVIDERS)[number];

export const PROVIDER_LABELS: Record<CloudProviderKind, string> = {
  hetzner: "Hetzner Cloud",
  lightsail: "Amazon Lightsail",
  ec2: "Amazon EC2",
  custom: "Own VPS",
};

// Providers whose projects hold one AWS access key and a region
export const AWS_PROVIDERS = ["lightsail", "ec2"] as const;
export type AwsProvider = (typeof AWS_PROVIDERS)[number];
export const isAwsProvider = (provider: unknown): provider is AwsProvider =>
  provider === "lightsail" || provider === "ec2";

// Lightsail regions a project can use; one project is bound to one region
export const LIGHTSAIL_REGIONS = [
  { id: "us-east-1", label: "US East (N. Virginia)" },
  { id: "us-east-2", label: "US East (Ohio)" },
  { id: "us-west-2", label: "US West (Oregon)" },
  { id: "ca-central-1", label: "Canada (Central)" },
  { id: "eu-west-1", label: "Europe (Ireland)" },
  { id: "eu-west-2", label: "Europe (London)" },
  { id: "eu-west-3", label: "Europe (Paris)" },
  { id: "eu-central-1", label: "Europe (Frankfurt)" },
  { id: "eu-north-1", label: "Europe (Stockholm)" },
  { id: "ap-south-1", label: "Asia Pacific (Mumbai)" },
  { id: "ap-northeast-1", label: "Asia Pacific (Tokyo)" },
  { id: "ap-northeast-2", label: "Asia Pacific (Seoul)" },
  { id: "ap-southeast-1", label: "Asia Pacific (Singapore)" },
  { id: "ap-southeast-2", label: "Asia Pacific (Sydney)" },
] as const;
export const LIGHTSAIL_REGION_IDS = LIGHTSAIL_REGIONS.map((r) => r.id) as [
  (typeof LIGHTSAIL_REGIONS)[number]["id"],
  ...(typeof LIGHTSAIL_REGIONS)[number]["id"][],
];

// EC2 regions a project can use; every Lightsail region plus the EC2-only ones
export const EC2_REGIONS = [
  ...LIGHTSAIL_REGIONS,
  { id: "us-west-1", label: "US West (N. California)" },
  { id: "sa-east-1", label: "South America (São Paulo)" },
  { id: "eu-south-1", label: "Europe (Milan)" },
  { id: "ap-northeast-3", label: "Asia Pacific (Osaka)" },
] as const;
export const AWS_REGION_IDS = EC2_REGIONS.map((r) => r.id) as [
  (typeof EC2_REGIONS)[number]["id"],
  ...(typeof EC2_REGIONS)[number]["id"][],
];

export const regionsFor = (provider: AwsProvider) =>
  provider === "ec2" ? EC2_REGIONS : LIGHTSAIL_REGIONS;

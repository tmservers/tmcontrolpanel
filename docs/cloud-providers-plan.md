# Cloud provider layer and Amazon Lightsail

Goal: provision and manage Trackmania machines on more than one cloud. Hetzner Cloud stays the default; Amazon Lightsail is the second provider. Branch: `feat/cloud-providers`.

## Why Lightsail instead of EC2

Lightsail is the closest match to the Hetzner model: fixed monthly bundles with prices in the API, included transfer, static IPs, a per-instance firewall and free metrics. EC2 needs VPCs, security groups, Elastic IPs, the Pricing API and CloudWatch for the same result. EC2 can be added later as another provider behind the same layer.

## What stays provider-agnostic

- Provisioning scripts in `apps/web/hetzner/` (cloud-init bash, Docker Compose stacks, `restart.sh`/`down.sh`). The folder keeps its name: `server-init.sh.hbs` downloads `master` and existing machines rely on the path (`HETZNER_DIR_SHELL`).
- SSH key generation, encrypted key storage (`HETZNER_KEY`), host-key pinning, stack add/delete/logs/restart over SSH.
- Project membership and roles (`HetznerProjects`, `HetznerProjectUser`, `hetzner:*` permission strings). A project gains a `provider` and an optional `region`; one Lightsail project is one AWS account + region.

## Design

### Data model

- `HetznerProjects` gets `provider` (`"hetzner"` default, or `"lightsail"`) and `region` (null for Hetzner). The model and table keep their names for now; renaming them touches every caller and is a later cleanup.
- Credentials stay in `apiTokens` as encrypted strings. Hetzner: API tokens. Lightsail: one encrypted JSON `{ accessKeyId, secretAccessKey }` of an IAM user restricted to Lightsail.
- New `CloudServers` model: `projectId`, `provider`, `externalId` (string: Hetzner numeric id as text, Lightsail instance name), SSH key pair, `hostKeyFingerprint`, plus provider resources to clean up (`keyPairName`, `staticIpName`). Unique on `(projectId, externalId)`.
- `ServerWatchdogs` gets `cloudServerId` (string) next to `hetznerServerId` until Hetzner moves over.
- Both MySQL and PostgreSQL migrations.

### Provider interface (`apps/web/src/lib/cloud`)

- `types.ts`: `CloudProvider` interface and normalized `CloudServer`, `CloudServerType` (with monthly price and currency), `CloudLocation`, `CloudMetrics`, `CreateCloudServerInput`.
- `registry.ts`: `getCloudProvider(projectId)` loads the project, decrypts credentials and returns the adapter.
- `hetzner/`: adapter over the existing Hetzner REST calls.
- `lightsail/`: adapter over `@aws-sdk/client-lightsail`.
- Capabilities flag provider-only features (networks, volumes, separate database machines) so the UI can hide them.

### Lightsail specifics

- Blueprint `ubuntu_22_04` to match the Hetzner image; x86 bundles only (the Trackmania image is amd64-only); IPv6-only bundles are excluded.
- A static IP is allocated before the instance and passed into the template as `public_ip`, so `TM_SYSTEM_FORCE_IP_ADDRESS` is right from the first boot and survives stop/start.
- Lightsail Ubuntu logs in as `ubuntu`; the launch script copies the imported key to root so all existing SSH flows (`root`, `/root/...`) keep working.
- Firewall via `PutInstancePublicPorts`: 22, 2350-2359 TCP/UDP, 5000-5009 TCP (XML-RPC, panel connects), 3300-3309 TCP (file manager). Ranges cover stacks 0-9.
- Tags replace labels (max 50 per resource, value up to 256 chars), so roughly 8 stacks per machine.
- Delete releases the static IP and deletes the key pair.
- Power: start, stop, reboot. Hard reset maps to force stop + start.
- Metrics: `GetInstanceMetricData` (CPU, network in/out), 5-minute periods.

### Minimal IAM policy (Lightsail project)

`lightsail:CreateInstances`, `DeleteInstance`, `GetInstance`, `GetInstances`, `StartInstance`, `StopInstance`, `RebootInstance`, `GetBundles`, `GetBlueprints`, `GetRegions`, `ImportKeyPair`, `DeleteKeyPair`, `AllocateStaticIp`, `AttachStaticIp`, `ReleaseStaticIp`, `GetStaticIp`, `PutInstancePublicPorts`, `TagResource`, `UntagResource`, `GetInstanceMetricData`.

## Phases

1. **Foundation (this branch, first):** plan, schema + migrations, provider interface, Hetzner and Lightsail adapters, template `public_ip` support, unit tests.
2. **Projects:** provider choice and Lightsail credentials/region in the add/edit project forms; validate credentials on save.
3. **Servers through the layer:** project page server list, details, power actions, metrics and provisioning status read through `CloudProvider`; Hetzner-only tabs (networks, volumes) hidden by capability.
4. **Provisioning:** simple setup and quick setup create machines through the layer; add/delete Trackmania stacks via `CloudServers`. Advanced setup (networks, separate database) stays Hetzner-only.
5. **Watchdog and dashboard:** recovery through the layer, dashboard lists all providers.
6. **Hetzner migration:** copy `HetznerServers` into `CloudServers`, switch Hetzner callers, then drop the old table and columns. Optionally rename the project model.
7. **Docs:** README/user docs for Lightsail setup, the IAM policy and cost notes (transfer allowance, static IP).

## Risks and open points

- Bandwidth: Lightsail bundles include a transfer allowance, overage costs about $0.09/GB. Per-player Trackmania bandwidth is not published; measure on an existing server.
- `@aws-sdk/client-lightsail` under Bun is not officially documented; verify the client works in the panel runtime.
- Creating a Lightsail machine is asynchronous; the static IP is attached once the instance exists, and provisioning status polls the instance state.

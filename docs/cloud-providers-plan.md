# Cloud provider layer and Amazon Lightsail

Goal: provision and manage Trackmania machines on more than one cloud. Hetzner Cloud stays the default; Amazon Lightsail is the second provider, and users can bring their own VPS. Branch: `feat/cloud-providers`.

## Requirements

- Hetzner Cloud keeps working as it does today.
- Amazon Lightsail: create, manage and delete machines from the panel with the user's own AWS credentials.
- **Own VPS:** users can deploy Trackmania servers to a machine they already have (any host, dedicated box or home server) by giving its address and SSH access. The panel installs and manages the stacks over SSH but never creates, powers off or deletes the machine itself.
- All three share one provider layer, one project/membership model and the same provisioning scripts.

## Why Lightsail instead of EC2

Lightsail is the closest match to the Hetzner model: fixed monthly bundles with prices in the API, included transfer, static IPs, a per-instance firewall and free metrics. EC2 needs VPCs, security groups, Elastic IPs, the Pricing API and CloudWatch for the same result. EC2 can be added later as another provider behind the same layer.

## What stays provider-agnostic

- Provisioning scripts in `apps/web/hetzner/` (cloud-init bash, Docker Compose stacks, `restart.sh`/`down.sh`). The folder keeps its name: `server-init.sh.hbs` downloads `master` and existing machines rely on the path (`HETZNER_DIR_SHELL`).
- SSH key generation, encrypted key storage (`HETZNER_KEY`), host-key pinning, stack add/delete/logs/restart over SSH.
- Project membership and roles (`CloudProjects`, `CloudProjectUser`, `hetzner:*` permission strings). The admin pages live at `/admin/cloud`; `/admin/hetzner` redirects there. A project gains a `provider` and an optional `region`; one Lightsail project is one AWS account + region.

## Design

### Data model

- The project model is `CloudProjects` (members: `CloudProjectUser`, role enum `CloudProjectRole`), mapped onto the existing `hetzner_projects` tables so the rename needed no migration. It has `provider` (`"hetzner"` default, or `"lightsail"`) and `region` (null for Hetzner). Permission strings stay `hetzner:*` because they are stored on users and roles.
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

### Own VPS (`custom` provider)

- A project with provider `custom` holds no cloud credentials; its machines are registered by hand: name, host (IP or DNS), SSH port, SSH user.
- Access: the panel generates the key pair and shows the public key to add to `authorized_keys`. Optionally a one-time root password installs the key; the password is never stored. The SSH user must be root or have passwordless sudo.
- Host key: the user may paste the expected fingerprint; otherwise trust on first use, like the cloud providers.
- Preflight check over SSH before provisioning: x86_64, Ubuntu/Debian with apt, systemd, outbound internet, free ports (2350+, 5000+, 3300+), enough disk. Failures are shown per check.
- Provisioning runs `server-init.sh.hbs` over SSH instead of user data, with `public_ip` set to the host's resolved address, and streams the output into the provisioning status.
- Firewall is the user's job: the panel lists the ports to open, and if `ufw` is active it offers to add the rules.
- Capabilities: no create, power on/off, metrics, networks or volumes. Reboot runs `reboot` over SSH; reset is unavailable to the watchdog (it falls back to restarting the stack).
- Removing a machine unlinks it and optionally runs each stack's `down.sh`; it never wipes the host.
- `CloudServers` gains `host`, `sshPort` and `sshUser` (nullable; filled for custom machines, optional elsewhere).
- The interface grows a `provisioning: "user-data" | "ssh"` capability and `power`/`create` flags so the UI and watchdog adapt.

### Minimal IAM policy (Lightsail project)

`lightsail:CreateInstances`, `DeleteInstance`, `GetInstance`, `GetInstances`, `StartInstance`, `StopInstance`, `RebootInstance`, `GetBundles`, `GetBlueprints`, `GetRegions`, `ImportKeyPair`, `DeleteKeyPair`, `AllocateStaticIp`, `AttachStaticIp`, `ReleaseStaticIp`, `GetStaticIp`, `PutInstancePublicPorts`, `TagResource`, `UntagResource`, `GetInstanceMetricData`.

## Phases

1. **Foundation (this branch, first):** plan, schema + migrations, provider interface, Hetzner and Lightsail adapters, template `public_ip` support, unit tests.
2. **Projects:** provider choice and Lightsail credentials/region in the add/edit project forms; validate credentials on save.
3. **Servers through the layer:** project page server list, details, power actions, metrics and provisioning status read through `CloudProvider`; Hetzner-only tabs (networks, volumes) hidden by capability.
4. **Provisioning:** non-Hetzner projects create machines through the layer (one machine, stack 0, optional controller with a local database) and add, delete, restart and stop Trackmania stacks via `CloudServers`; logs and provisioning status read through the layer. Host-key pinning works for both `hetzner_servers` and `cloud_servers`. Hetzner keeps its own simple, advanced and quick setup until phase 7, and quick setup lists Hetzner projects only; moving quick setup onto the layer follows with the Hetzner migration. Limits: stacks 0-9 (firewall ports) and, on Lightsail, the 50-tag limit (about 8 stacks).
5. **Own VPS:** `custom` provider, manual machine registration, preflight check, SSH provisioning, unlink.
6. **Watchdog and dashboard:** recovery through the layer, dashboard lists all providers.
7. **Hetzner migration:** copy `HetznerServers` into `CloudServers`, switch Hetzner callers, then drop the old table and columns. Optionally rename the `hetzner_projects` tables and `hetzner:*` permissions.
8. **Docs:** README/user docs for Lightsail setup, the IAM policy, cost notes (transfer allowance, static IP) and own-VPS requirements.

## Risks and open points

- Bandwidth: Lightsail bundles include a transfer allowance, overage costs about $0.09/GB. Per-player Trackmania bandwidth is not published; measure on an existing server.
- `@aws-sdk/client-lightsail` under Bun is not officially documented; verify the client works in the panel runtime.
- Own VPS: hosts vary widely (other OSes, existing Docker installs, port clashes); the preflight check must catch these before anything is installed.
- Creating a Lightsail machine is asynchronous; the static IP is attached once the instance exists, and provisioning status polls the instance state.

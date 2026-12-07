# Cloud provider layer and Amazon Lightsail

Goal: provision and manage Trackmania machines on more than one cloud. Hetzner Cloud stays the default; Amazon Lightsail is the second provider, and users can bring their own VPS. Branch: `feat/cloud-providers`.

## Status (2026-12-07)

Phases 1-4 are done on `feat/cloud-providers`; phase 5 (own VPS) is next. Not merged yet.

| Phase                        | State | Commit     |
| ---------------------------- | ----- | ---------- |
| 1. Foundation                | Done  | `0f9a4d7a` |
| 2. Projects                  | Done  | `d41eb2e1` |
| 3. Servers through the layer | Done  | `db69700d` |
| Rename to cloud projects     | Done  | `70ed3ab3` |
| 4. Provisioning              | Done  | `4d4d3d6c` |
| 5. Own VPS                   | Next  |            |
| 6. Watchdog and dashboard    | Open  |            |
| 7. Hetzner migration         | Open  |            |
| 8. Docs                      | Open  |            |

What works today:

- Projects pick Hetzner or Lightsail; Lightsail stores an encrypted IAM access key and a region, checked against AWS on save. The secret never reaches the browser.
- The admin section is `/admin/cloud` (`/admin/hetzner` redirects). Models are `CloudProjects`, `CloudProjectUser` and `CloudProjectRole`, mapped onto the existing `hetzner_projects` tables; permission strings and audit action names keep the `hetzner` prefix.
- Lightsail project page: server list, power on/off/reboot, delete (releases the static IP and key pair), CPU and network metrics, pricing.
- Lightsail provisioning: create a machine (stack 0, optional controller with a local database) with live status, then add, delete, restart and stop Trackmania servers and read their logs over SSH. Keys are stored in `cloud_servers` before the machine is created; a machine whose setup fails after launch is torn down.
- Hetzner works as before through its own code; host-key pinning covers both `hetzner_servers` and `cloud_servers`.

Not verified yet:

- Nothing has run against a real AWS account: static IP attach, the root key copy in the launch script, the IAM policy and Lightsail quotas are untested live.
- No browser check of the new pages (create dialog, Trackmania servers dialog, project forms).
- The migration was applied to a local MariaDB only, never to PostgreSQL or production.

Known gaps:

- Quick setup lists Hetzner projects only; Lightsail uses the create dialog on its project page until quick setup moves onto the layer (phase 7).
- The dashboard cloud card shows an error for Lightsail projects and the watchdog only recovers Hetzner machines (phase 6).
- Deleting a Trackmania server keeps its panel server, and stack numbers aren't reused, so a machine stops accepting new servers once slot 9 was used. Lightsail's 50-tag limit allows about 8 stacks.
- Existing Hetzner bug: restart and watchdog recovery refuse stack 0 (`tmServerNumber < 1` in `actions/hetzner/server-only/recovery.ts`), although every machine's first server is stack 0.

Next (phase 5, own VPS):

1. `custom` provider kind and project type without credentials; `CloudServers` gains `host`, `sshPort`, `sshUser`.
2. Capabilities `provisioning: "user-data" | "ssh"`, `power` and `create`, so the UI and actions hide what a custom machine can't do.
3. Register a machine: the panel generates the key pair and shows the public key; optional one-time root password to install it (never stored); optional expected host-key fingerprint.
4. Preflight over SSH (x86_64, Debian/Ubuntu with apt, systemd, outbound internet, free ports, disk) with per-check results.
5. Provision by running `server-init.sh.hbs` over SSH with `public_ip` set, streaming output into the status view; reuse the phase 4 stack actions, connection helper and UI.
6. Unlink: remove the record, optionally run each stack's `down.sh`; never wipe the host.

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
- `hetzner.ts`: adapter over the existing Hetzner REST calls.
- `lightsail.ts`: adapter over `@aws-sdk/client-lightsail`.
- `stacks.ts`: stack numbering, ports and tags shared by every provider.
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

1. **Foundation (done):** plan, schema + migrations, provider interface, Hetzner and Lightsail adapters, template `public_ip` support, unit tests.
2. **Projects (done):** provider choice and Lightsail credentials/region in the add/edit project forms; validate credentials on save.
3. **Servers through the layer (done):** project page server list, details, power actions, metrics and provisioning status read through `CloudProvider`; Hetzner-only tabs (networks, volumes) hidden by capability.
4. **Provisioning (done):** non-Hetzner projects create machines through the layer (one machine, stack 0, optional controller with a local database) and add, delete, restart and stop Trackmania stacks via `CloudServers`; logs and provisioning status read through the layer. Host-key pinning works for both `hetzner_servers` and `cloud_servers`. Hetzner keeps its own simple, advanced and quick setup until phase 7, and quick setup lists Hetzner projects only; moving quick setup onto the layer follows with the Hetzner migration. Limits: stacks 0-9 (firewall ports) and, on Lightsail, the 50-tag limit (about 8 stacks).
5. **Own VPS (next):** `custom` provider, manual machine registration, preflight check, SSH provisioning, unlink.
6. **Watchdog and dashboard:** recovery through the layer, dashboard lists all providers.
7. **Hetzner migration:** copy `HetznerServers` into `CloudServers`, switch Hetzner callers, then drop the old table and columns. Optionally rename the `hetzner_projects` tables and `hetzner:*` permissions.
8. **Docs:** README/user docs for Lightsail setup, the IAM policy, cost notes (transfer allowance, static IP) and own-VPS requirements.

## Risks and open points

- Bandwidth: Lightsail bundles include a transfer allowance, overage costs about $0.09/GB. Per-player Trackmania bandwidth is not published; measure on an existing server.
- `@aws-sdk/client-lightsail` under Bun is not officially documented; a signed request with fake credentials reached AWS (UnrecognizedClientException), so signing and transport work. Real calls are still unverified.
- Own VPS: hosts vary widely (other OSes, existing Docker installs, port clashes); the preflight check must catch these before anything is installed.
- Creating a Lightsail machine is asynchronous: the create action waits up to 3 minutes for the instance, then attaches the static IP and opens ports; failures after launch delete the instance.

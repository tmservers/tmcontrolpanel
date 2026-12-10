# Cloud provider layer and Amazon Lightsail

Goal: provision and manage Trackmania machines on more than one cloud. Hetzner Cloud stays the default; Amazon Lightsail is the second provider, EC2 On-Demand the third (pay per second, cheap while stopped), and users can bring their own VPS. Branch: `feat/cloud-providers`.

## Status (2026-12-09)

Phases 1-6, the first three steps of phase 7 (Hetzner key records, watchdog target, quick setup) phase 8 (EC2 provider, schedules and idle auto-stop) and phase 9 (docs) are done on `feat/cloud-providers`. Not merged yet.

| Phase                        | State | Commit     |
| ---------------------------- | ----- | ---------- |
| 1. Foundation                | Done  | `0f9a4d7a` |
| 2. Projects                  | Done  | `d41eb2e1` |
| 3. Servers through the layer | Done  | `db69700d` |
| Rename to cloud projects     | Done  | `70ed3ab3` |
| 4. Provisioning              | Done  | `4d4d3d6c` |
| 5. Own VPS                   | Done  | `899639ef` |
| 6. Watchdog and dashboard    | Done  | `00af01f4` |
| 7. Hetzner migration         | Part  |            |
| 8. EC2 On-Demand             | Done  | `946c8c42` |
| 9. Docs                      | Done  | `b460b967` |

What works today:

- Projects pick Hetzner, Lightsail, EC2 or Own VPS; AWS projects store an encrypted IAM access key and a region, checked against AWS on save. The secret never reaches the browser.
- The admin section is `/admin/cloud` (`/admin/hetzner` redirects). Models are `CloudProjects`, `CloudProjectUser` and `CloudProjectRole`, mapped onto the existing `hetzner_projects` tables; permission strings and audit action names keep the `hetzner` prefix.
- Lightsail project page: server list, power on/off/reboot, delete (releases the static IP and key pair), CPU and network metrics, pricing.
- Lightsail provisioning: create a machine (stack 0, optional controller with a local database) with live status, then add, delete, restart and stop Trackmania servers and read their logs over SSH. Keys are stored in `cloud_servers` before the machine is created; a machine whose setup fails after launch is torn down.
- Hetzner machines go through the layer for quick setup, stacks, power, metrics and the watchdog; the Hetzner project page keeps its own simple and advanced setup (see below).
- Own VPS (`custom` provider): register a machine (host, SSH port; the panel generates the key, an optional root password installs it once and is never stored, optional expected host-key fingerprint), SSH preflight with per-check results, setup by running `server-init.sh.hbs` over SSH in the background (log, pid and exit code stay on the host and feed the status view; retry only after a failed run), extra stacks, reboot over SSH, and unlink with an optional `down.sh` per stack. Machines live only in `cloud_servers` (`host`, `sshPort`, `tags`); status is "running" when the SSH port answers. Capabilities `create`, `power`, `metrics` and `provisioning` hide what a custom machine can't do.
- Own VPS works when the panel runs on the same machine: register it as `host.docker.internal`, choose the lowest free server slot, and private addresses are never advertised to players. Setup warns when available memory is low.
- Cloud machines need at least 2 GB RAM (`MIN_SERVER_MEMORY_GB`): a 512 MB Lightsail bundle was OOM-killed while pulling images.

## What's next

The branch is based on `dev` (21 commits ahead), so the pull request targets `dev`, not `master`. User-facing docs are in `docs/cloud-providers.md`.

### Before merging

Items 1 to 3 of the earlier list (Postgres migrations, full live setup, schedule and idle stop) passed on 2026-12-09; see "Live tests before merging" below.

1. ~~Browser pass over the new pages~~ Done on 2026-12-10, light theme on desktop and dark theme at phone width for dialogs, both themes for pages. AWS machines, match events and own VPS states were mocked and no form was submitted, so the own VPS preflight results and the launch views still need the real run below.
2. **Own VPS against a real machine.** Registration with and without a root password, preflight failures, setup, a second stack, unlink with `down.sh`.
3. **Changelog and upgrade note.** Write the release notes and `CHANGELOG.md` entry (the `changelog` skill). The upgrade note must say: run migrations before starting the new GBX service, because a Hetzner watchdog target without `20261209120000_watchdog_cloud_target` fails validation and turns that watchdog off.
4. **Pull request** from `feat/cloud-providers` into `dev`.

### One release after shipping

1. **Finish phase 7.** Add a backfill script that lists each Hetzner project's servers and copies matching `hetzner_servers` rows into `cloud_servers`, then stop writing `hetzner_servers` and drop it and `server_watchdogs.hetznerServerId` (both providers).
2. **Optional renames.** `hetzner_projects` tables, `hetzner:*` permission strings, `hetzner` audit action names and the `HETZNER_KEY` variable (read the old name as a fallback for a release). Each one needs a migration or a compatibility path, so only do it if the naming starts causing real confusion.

### Known gaps, roughly by value

1. **Persist the stop-on-purpose disconnect.** The schedule's disconnect is in-memory in the GBX service, so a GBX restart while a machine is stopped makes the watchdog report its servers offline and send alerts (recovery is still refused). Store it, or have the watchdog check `stoppedOnPurposeAt` before alerting.
2. **Reuse stack slots.** Deleting a Trackmania server doesn't free its slot, so a machine stops taking new servers once slot 9 was used (about 8 on AWS because of the tag limit). Pick the lowest free slot instead, and offer to delete the panel server too.
3. **Watchdog machine picker.** The target is typed by hand (Hetzner ID, EC2 instance ID or machine name); pick it from the project's machines instead.
4. **Quick setup permission.** The quick setup buttons still need the global `hetzner:create` permission, so a project admin without it only gets the create dialog on the project page. Check project roles instead.
5. **Stuck "installing".** On user-data providers, failure detection relies on `cloud-init status` reporting `error`; a script killed without cloud-init noticing shows "installing" forever. Add a timeout after which the status shows "failed" with the log.
6. **Admin-disconnected servers count as empty** for idle stop, even with players on the dedicated server. Treat a manual disconnect as "unknown" (busy) unless the machine itself was stopped on purpose.
7. **EC2 free plan in the create dialog.** Mark free-tier types (`DescribeInstanceTypes` with the `free-tier-eligible` filter) so free plan users pick one up front instead of hitting the launch error.
8. **EC2 disk size.** The root disk is fixed at 20 GB; the design wanted a size choice at create. Add it if replays, logs or many maps fill disks.
9. **Scope the EC2 IAM policy.** `TerminateInstances`, `StopInstances` and friends could require the `tmcp:managed` tag with an `aws:ResourceTag` condition, so the key can't touch other instances in the account. Needs a live test, because `RunInstances` and `CreateTags` need a matching `aws:RequestTag` condition.
10. **Own VPS polish.** A failed setup keeps stack 0 in the tags until a retry succeeds; a machine with every stack deleted still offers "Set up", which the backend refuses. Sudo users and the `ufw` rule offer were left out.
11. **Hetzner project page onto the layer.** Its simple and advanced setup (separate database servers, networks, volumes) and old Trackmania server actions still use their own code, and old Hetzner stacks aren't capped at 0-9. Large; only worth it if that code needs real changes.

### Open questions

- **Bandwidth per player** is still unmeasured. Measure it on a busy server before recommending EC2 for always-on use, since EC2 bills every gigabyte past 100 GB a month.
- **Own VPS admins can make the panel connect to any host and port**, and the status probe shows whether a port is open. That's documented as "trusted people only"; decide whether it needs an allowlist.

Phase 6 added:

- The dashboard cloud card lists every project through the provider layer, with the provider shown per project.
- Watchdog recovery for every provider: restart runs the stack's `restart.sh` over SSH; reboot is a Hetzner reset, a Lightsail reboot, or an SSH reboot on an own VPS. The target is `hetznerServerId` for Hetzner projects and `cloudServerId` otherwise; stack 0 is accepted, also by the Hetzner restart.
- A Lightsail machine whose setup script failed shows "failed" with the end of the cloud-init log instead of "installing" forever. The log is only shown to users who may read stack credentials.

Phase 7, step 1 (key records):

- Hetzner SSH keys and host-key pins live in `cloud_servers` (`provider` "hetzner", `externalId` the numeric id). `hetzner_servers` has no project, so no SQL migration can fill `projectId`: a row is copied on first use instead, after the project's token confirms it can see the machine.
- New Hetzner machines are written to both tables, so rolling back to an older panel still reaches them. Pins are only saved in `cloud_servers`; after a rollback the old table pins again on first use.

Phase 7, step 2 (watchdog target):

- Every watchdog target is `cloudServerId`; for Hetzner it is the numeric id as text, matching the provider layer. Migration `20261209120000_watchdog_cloud_target` copies existing `hetznerServerId` values. The old column is still written for Hetzner targets so a rollback keeps them.
- Saving a changed target now checks through the provider that the machine is in the project, Hetzner included.
- The GBX service validates stored rows against the shared schema, so a Hetzner target without the migration would switch its watchdog off: run migrations before starting the new GBX service.

Phase 7, step 3 (quick setup):

- The generic create and stack actions accept Hetzner projects. An old Hetzner machine's key row is copied the first time the generic path opens SSH to it, and new Hetzner machines are also written to `hetzner_servers` for rollbacks. Hetzner project SSH keys can be added at create time.
- Quick setup lists Hetzner and Lightsail projects and runs on the layer: generic plans and locations, `createCloudServerSetup`, `addCloudStack` and the generic launch view. Creating a project from a token stays Hetzner-only.
- The Hetzner dedi-server and provisioning endpoints that only quick setup used are unused now.

Phase 8a (EC2 provider):

- `ec2` projects: one AWS access key and region (Lightsail regions plus us-west-1, sa-east-1, eu-south-1, ap-northeast-3), checked against EC2 on save. The adapter (`lib/cloud/ec2.ts`) creates a key pair, a `tmcp-*` security group with the Trackmania ports, an Elastic IP passed as `public_ip`, and a gp3 20 GB instance from the latest Ubuntu 22.04 amd64 image in the zone's default subnet; failures after launch clean up in reverse. Burstable types launch with standard CPU credits.
- Panel instances carry `Name` and `tmcp:managed` tags, which are hidden from stack tags; the stack limit is 48 tags. Deleting terminates the instance, waits, then releases the Elastic IP (`staticIpName` holds the allocation id) and deletes the security group and key pair.
- Locations are availability zones; prices come from the Pricing API per type and are listed only for zones that sell the type. Metrics are CloudWatch basic monitoring.

Phase 8b (schedules and idle auto-stop, EC2 only via the `schedules` capability):

- Per machine (`cloud_power_schedules`): weekly windows in a time zone (a stop at or before the start ends the next day) and an optional idle stop after 15-1440 minutes. The schedule acts only when the window state changes, so a manual start or stop holds until the next boundary; saving records the current state, so it acts from the next boundary on.
- Idle means every panel server pointing at the machine's IP reports no players (spectators count as players). A server the panel can't reach counts as empty; if the GBX service can't be asked, the machine counts as busy. A fresh start gets the full idle period as grace.
- The GBX service calls `POST /api/internal/cloud-power/tick` once a minute from one process (a `SingletonJob` on the fronts); the panel holds a 55-second Redis lock so runs stay a minute apart.
- Stopping (schedule, idle or the power menu) disconnects the linked panel servers first, so the watchdog stands down, and sets `cloud_servers.stoppedOnPurposeAt`; the watchdog recovery route refuses such machines. Starting clears the mark and reconnects the panel servers, whose supervisor keeps retrying while the machine boots.
- Limits: the disconnect is in-memory in the GBX service, so a GBX restart while the machine is stopped lets the watchdog report it offline (recovery is still refused). A panel server disconnected by an admin counts as empty even if players are on the dedicated server.

Live AWS tests (2026-12-09, eu-central-1, one IAM user with both policies from `docs/cloud-providers.md`):

- Lightsail: create with the static IP attached (13 s), root SSH with the panel key about 30 s after boot, user data saw the static IP, tags added and removed, delete left no instance or static IP.
- EC2: every read and dry-run call allowed; create in a zone with the Elastic IP attached, root SSH and user data as on Lightsail, security group ports as documented, tags added and removed with the hidden tags kept, stop and start kept the Elastic IP, delete terminated the instance and removed the Elastic IP and security group. A failed create also cleaned up.
- Found: AWS free plan accounts can only launch free-tier types, and dry-run does not catch it. The type list now includes `c7i-flex.large` and `m7i-flex.large`, and the launch error names the allowed types (`ecb064b5`).

Live tests before merging (2026-12-09, eu-central-1, through the panel UI with the real setup script):

- Postgres: every migration applies to a fresh database, `migrate diff` finds no drift against the schema, and the web and GBX typechecks pass against the Postgres client.
- EC2 (t3.small) and Lightsail (Small): create from the dialog, install in about 4 minutes, the panel connects over XML-RPC and reads settings, maps and players. The file manager serves files through the panel and answers 401 without its password. A second stack (2351/5001/3301) connects; deleting it closes its ports and leaves stack 0 running. Deleting the machine left no instance, Elastic or static IP, security group or key pair.
- EC2 schedule: the stop fired 23 s after the window ended and the start 44 s after the next one began; the panel reconnected within a minute on the same Elastic IP and the watchdog stayed quiet. Idle stop at 15 minutes fired 15 min 4 s after the start. The dedicated server's own login is not counted as a player.
- Not covered: a player joining (no game client), and a GBX restart while the machine is stopped (known gap 1).
- Fixed after the run: EC2 plans are sorted by price, EC2 "created at" uses the root volume's attach time because `LaunchTime` resets on start, and a schedule that was never saved opens with "Enabled" on.

The remaining phase 7 step is under "One release after shipping" in "What's next".

## Requirements

- Hetzner Cloud keeps working as it does today.
- Amazon Lightsail: create, manage and delete machines from the panel with the user's own AWS credentials.
- Amazon EC2 On-Demand: the same, plus scheduled and idle auto-stop, so a machine only costs its disk and IP while nobody plays.
- **Own VPS:** users can deploy Trackmania servers to a machine they already have (any host, dedicated box or home server) by giving its address and SSH access. The panel installs and manages the stacks over SSH but never creates, powers off or deletes the machine itself.
- All of them share one provider layer, one project/membership model and the same provisioning scripts.

## Why Lightsail instead of EC2

Lightsail is the closest match to the Hetzner model: fixed monthly bundles with prices in the API, included transfer, static IPs, a per-instance firewall and free metrics. EC2 needs VPCs, security groups, Elastic IPs, the Pricing API and CloudWatch for the same result. EC2 is added later as its own provider (phase 8) for the case Lightsail can't cover: Lightsail bills stopped instances at the full bundle price, EC2 doesn't.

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

### EC2 On-Demand (`ec2` provider)

Why: Lightsail bills a stopped instance at the full bundle price. EC2 bills per second while running; a stopped instance only costs its EBS volume and Elastic IP. That suits event and match servers that run a few hours a week. Lightsail stays the better pick for always-on servers because its bundles include 1-3 TB transfer.

- A project with provider `ec2` is one AWS account + region, with the same encrypted `{ accessKeyId, secretAccessKey }` credentials as Lightsail, via `@aws-sdk/client-ec2` (metrics via `@aws-sdk/client-cloudwatch`).
- Networking: the region's default VPC and a default subnet in the chosen availability zone; no VPC management in the panel. One security group per machine with the Lightsail port set (22, 2350-2359 TCP/UDP, 5000-5009 TCP, 3300-3309 TCP), deleted with the machine.
- Image: latest Canonical Ubuntu 22.04 amd64 found with `DescribeImages` (owner `099720109477`), matching the other providers.
- Instance types: a curated x86 list (`t3a`, `t3`, `c6a`, `c7a`, `m6a`), filtered by `DescribeInstanceTypeOfferings` for the zone. Graviton is excluded (amd64-only Trackmania image), and so are Spot (2-minute reclaim drops players) and Savings Plans (commitment).
- Burstable types launch with `CreditSpecification: standard` so a busy server throttles instead of running up "unlimited" charges; the create dialog warns about CPU credits and suggests `c6a`/`c7a` for busy servers.
- Prices: EC2 has no prices on the instance APIs. Read hourly Linux on-demand prices from the Pricing API (`pricing:GetProducts`, us-east-1 endpoint), cache them for a day, and show "price unknown" if that fails. Show the monthly IPv4 and EBS cost next to the instance price.
- Public IP: an Elastic IP is allocated before launch and passed as `public_ip`, like Lightsail's static IP, so `TM_SYSTEM_FORCE_IP_ADDRESS` stays right across stop/start. It costs $0.005/h, including while the machine is stopped.
- Disk: gp3 root volume, size chosen at create (default 20 GB), `DeleteOnTermination`.
- Access: key pair imported as on Lightsail; Ubuntu logs in as `ubuntu`, and the same launch-script step copies the key to root. User data is the same `server-init.sh.hbs` output (well under the 16 KB limit).
- Power: start, stop, reboot; hard reset maps to force stop + start. Metrics: CloudWatch `CPUUtilization`, `NetworkIn`, `NetworkOut` at 5-minute periods (basic monitoring, free).
- Delete: terminate the instance, wait until it's gone, then release the Elastic IP and delete the key pair and security group. `CloudServers` stores `securityGroupId` and `allocationId` for this cleanup, next to `keyPairName`.
- Tags: 50 per resource, same stack-tag scheme and limit as Lightsail.
- **Schedules and auto-stop** (the reason to use EC2): per machine, an optional weekly start/stop schedule and an optional "stop after N minutes with no players" (player counts the GBX service already reports). This runs next to the watchdog. A machine stopped on purpose is marked so the watchdog doesn't try to recover it, and stacks come back with the machine on start (Docker restart policies). Stopping only applies to providers with the capability; Lightsail could use the schedule too, but it saves nothing there.
- Costs to document: IPv4 $0.005/h, egress about $0.09/GB after the account-wide free 100 GB/month, EBS while stopped.

### Minimal IAM policy (EC2 project)

`ec2:RunInstances`, `TerminateInstances`, `DescribeInstances`, `StartInstances`, `StopInstances`, `RebootInstances`, `DescribeImages`, `DescribeInstanceTypes`, `DescribeInstanceTypeOfferings`, `DescribeAvailabilityZones`, `DescribeVpcs`, `DescribeSubnets`, `CreateSecurityGroup`, `DeleteSecurityGroup`, `AuthorizeSecurityGroupIngress`, `DescribeSecurityGroups`, `ImportKeyPair`, `DeleteKeyPair`, `AllocateAddress`, `AssociateAddress`, `ReleaseAddress`, `DescribeAddresses`, `CreateTags`, `DeleteTags`, plus `cloudwatch:GetMetricStatistics` and `pricing:GetProducts`. Scope `TerminateInstances`/`StopInstances` to instances tagged by the panel where possible.

### Minimal IAM policy (Lightsail project)

`lightsail:CreateInstances`, `DeleteInstance`, `GetInstance`, `GetInstances`, `StartInstance`, `StopInstance`, `RebootInstance`, `GetBundles`, `GetBlueprints`, `GetRegions`, `ImportKeyPair`, `DeleteKeyPair`, `AllocateStaticIp`, `AttachStaticIp`, `ReleaseStaticIp`, `GetStaticIp`, `PutInstancePublicPorts`, `TagResource`, `UntagResource`, `GetInstanceMetricData`.

## Phases

1. **Foundation (done):** plan, schema + migrations, provider interface, Hetzner and Lightsail adapters, template `public_ip` support, unit tests.
2. **Projects (done):** provider choice and Lightsail credentials/region in the add/edit project forms; validate credentials on save.
3. **Servers through the layer (done):** project page server list, details, power actions, metrics and provisioning status read through `CloudProvider`; Hetzner-only tabs (networks, volumes) hidden by capability.
4. **Provisioning (done):** non-Hetzner projects create machines through the layer (one machine, stack 0, optional controller with a local database) and add, delete, restart and stop Trackmania stacks via `CloudServers`; logs and provisioning status read through the layer. Host-key pinning works for both `hetzner_servers` and `cloud_servers`. Hetzner keeps its own simple and advanced setup on its project page; quick setup moved onto the layer in phase 7. Limits: stacks 0-9 (firewall ports) and, on Lightsail, the 50-tag limit (about 8 stacks).
5. **Own VPS (done):** `custom` provider, manual machine registration, preflight check, SSH provisioning, unlink. Root login only; a sudo user and the `ufw` rule offer are left out.
6. **Watchdog and dashboard (done):** recovery through the layer, dashboard lists all providers, stack 0 accepted by Hetzner restart, failed Lightsail setup detected.
7. **Hetzner migration (in progress):** key records moved to `CloudServers` with a copy on first use, watchdog target and quick setup through the layer (done); then drop the old table and columns. Optionally rename the `hetzner_projects` tables and `hetzner:*` permissions.
8. **EC2 On-Demand (done):** `ec2` provider and project type, adapter over `@aws-sdk/client-ec2` (default VPC, per-machine security group, Elastic IP, gp3 disk), Pricing API prices, CloudWatch metrics, then schedules and idle auto-stop with watchdog awareness. Comes after phase 6 so the watchdog already works through the layer.
9. **Docs (done):** README/user docs for Lightsail and EC2 setup, both IAM policies, cost notes (Lightsail transfer allowance and static IP; EC2 IPv4, egress, EBS while stopped, CPU credits) and own-VPS requirements.

## Risks and open points

- Bandwidth: Lightsail bundles include a transfer allowance, overage costs about $0.09/GB. Per-player Trackmania bandwidth is not published; measure on an existing server.
- `@aws-sdk/client-lightsail` under Bun is not officially documented; a signed request with fake credentials reached AWS (UnrecognizedClientException), so signing and transport work. Real calls are still unverified.
- Own VPS: hosts vary widely (other OSes, existing Docker installs, port clashes); the preflight check must catch these before anything is installed.
- EC2 egress: without Lightsail's bundled transfer, a busy always-on server can cost more on EC2 than on Lightsail; the create dialog should say so.
- EC2 auto-stop relies on accurate player counts; a stuck count keeps a machine running (costly), a false zero stops a live server (worse). Require a grace period and never stop with players connected.
- The Pricing API only lives in a few regions and returns large documents; cache aggressively and degrade to no price.
- Creating a Lightsail machine is asynchronous: the create action waits up to 3 minutes for the instance, then attaches the static IP and opens ports; failures after launch delete the instance.

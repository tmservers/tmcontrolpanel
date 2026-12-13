# Cloud providers

The panel creates and manages the machines that run your Trackmania servers. A **cloud project** is one account at one provider. Create projects in **Admin > Cloud**. Each project has its own members and roles, and the project page lists its machines.

| Provider             | Create machines | Power and metrics | Schedules and idle stop | Best for                                       |
| -------------------- | --------------- | ----------------- | ----------------------- | ---------------------------------------------- |
| **Hetzner Cloud**    | Yes             | Yes               | No                      | Cheap always-on servers in Europe and the US   |
| **Amazon Lightsail** | Yes             | Yes               | No                      | Always-on servers with bundled traffic         |
| **Amazon EC2**       | Yes             | Yes               | Yes                     | Servers that only run for events or match days |
| **Own VPS**          | No (register)   | Reboot over SSH   | No                      | A machine you already rent elsewhere           |

Every machine runs Ubuntu 22.04 on x86_64 and needs at least 2 GB of RAM. Smaller plans are hidden, because a 512 MB machine was killed for running out of memory while it pulled the server images. ARM plans are hidden too, because the Trackmania server image is amd64 only.

## Servers on a machine

A machine holds up to ten Trackmania servers, in slots 0 to 9. Each slot uses one port from each range:

| Ports     | Protocol | Purpose                                                |
| --------- | -------- | ------------------------------------------------------ |
| 2350–2359 | TCP, UDP | Game traffic. Must be open to players.                 |
| 5000–5009 | TCP      | XML-RPC. Only the panel and GBX service connect to it. |
| 3300–3309 | TCP      | File manager. Only the panel connects to it.           |
| 22        | TCP      | SSH from the panel.                                    |

On Hetzner, Lightsail and EC2 the panel opens these ports itself. On an own VPS, opening them is up to you.

On Lightsail and EC2 the panel stores each server's details in resource tags, so the 50-tag limit allows about 8 servers per machine. Deleting a server does not free its slot for reuse.

The panel logs in as root over SSH, with a key it generates and stores encrypted with `HETZNER_KEY`. On Lightsail and EC2, Ubuntu's default user is `ubuntu`, so the launch script copies the panel's key to root. Root login works about 30 seconds after the machine boots.

## Hetzner Cloud

Create an API token with read and write access in the Hetzner Cloud console under **Security > API tokens**. In **Admin > Cloud**, add a project with provider **Hetzner Cloud** and paste the token. Quick setup can also create the project from a token.

Hetzner projects also manage separate database servers, networks and volumes from the project page.

## Amazon Lightsail and EC2

Both use an AWS access key for an IAM user, checked against AWS when you save the project. The secret is stored encrypted and never reaches the browser.

### Which one to pick

- **Lightsail** bills a fixed monthly price per plan, from the moment the machine is created, whether it runs or not. Each plan includes 1–3 TB of traffic and a public IPv4 address. Pick it for servers that run all the time.
- **EC2** bills per second while the machine runs. A stopped machine only costs its disk and Elastic IP. Pick it for servers that run a few hours a week, and use a schedule or idle stop to turn them off.

A busy server that runs all the time can cost more on EC2 than on Lightsail, because EC2 bills every gigabyte of traffic beyond the free allowance.

### Create the access key

1. In the AWS console, open **IAM > Policies > Create policy**, switch to **JSON** and paste the policy for your provider (below). Name it, for example `tmcontrolpanel-ec2`.
2. Open **IAM > Users > Create user**. Leave console access off. Choose **Attach policies directly** and select the policy.
3. Open the user, then **Security credentials > Create access key**, and choose **Application running outside AWS**. Copy the access key ID and the secret.
4. In **Admin > Cloud**, add a project with provider **Amazon Lightsail** or **Amazon EC2**, paste both values and pick a region.

If the check fails with an authorization error, the policy is missing an action or is not attached to the user yet. Use one project per region.

### Reuse the key for another region or service

In **Admin > Cloud**, open a project's menu and choose **Duplicate project**. The copy gets the same key and members, so you don't have to enter the secret again. For an AWS project you can also pick another region, or switch between Lightsail and EC2. The key is checked against the chosen service first, so its IAM user needs the policy of every service you use it for.

Duplicating needs permission to create projects and admin rights on the original. It works for every provider, but it doesn't copy machines or the panel's SSH keys for them. A copy with the same key, service and region lists the same machines, but manage and delete them from the original project: only that one has their SSH keys and knows which extra resources to clean up.

### Lightsail IAM policy

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "lightsail:GetRegions",
        "lightsail:GetBundles",
        "lightsail:GetInstance",
        "lightsail:GetInstances",
        "lightsail:CreateInstances",
        "lightsail:DeleteInstance",
        "lightsail:StartInstance",
        "lightsail:StopInstance",
        "lightsail:RebootInstance",
        "lightsail:ImportKeyPair",
        "lightsail:DeleteKeyPair",
        "lightsail:AllocateStaticIp",
        "lightsail:AttachStaticIp",
        "lightsail:GetStaticIp",
        "lightsail:GetStaticIps",
        "lightsail:GetKeyPairs",
        "lightsail:ReleaseStaticIp",
        "lightsail:PutInstancePublicPorts",
        "lightsail:TagResource",
        "lightsail:UntagResource",
        "lightsail:GetInstanceMetricData"
      ],
      "Resource": "*"
    }
  ]
}
```

### EC2 IAM policy

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "ec2:DescribeInstances",
        "ec2:RunInstances",
        "ec2:TerminateInstances",
        "ec2:StartInstances",
        "ec2:StopInstances",
        "ec2:RebootInstances",
        "ec2:DescribeImages",
        "ec2:DescribeInstanceTypes",
        "ec2:DescribeInstanceTypeOfferings",
        "ec2:DescribeAvailabilityZones",
        "ec2:DescribeVpcs",
        "ec2:DescribeSubnets",
        "ec2:CreateSecurityGroup",
        "ec2:DeleteSecurityGroup",
        "ec2:AuthorizeSecurityGroupIngress",
        "ec2:DescribeSecurityGroups",
        "ec2:ImportKeyPair",
        "ec2:DescribeKeyPairs",
        "ec2:DeleteKeyPair",
        "ec2:AllocateAddress",
        "ec2:AssociateAddress",
        "ec2:ReleaseAddress",
        "ec2:DescribeAddresses",
        "ec2:CreateTags",
        "ec2:DeleteTags",
        "cloudwatch:GetMetricStatistics",
        "pricing:GetProducts"
      ],
      "Resource": "*"
    }
  ]
}
```

The panel only lists and acts on EC2 instances it tagged `tmcp:managed`, but the key itself can stop or terminate any instance in the region. If the AWS account runs other workloads, use a separate account for the panel.

### What the panel creates

- **Lightsail:** an instance, a key pair and a static IP. The static IP is allocated before the instance, so the server advertises the right address from the first boot and keeps it across stop and start.
- **EC2:** an instance in the region's default VPC, a key pair, a `tmcp-*` security group with the ports above, an Elastic IP and a 20 GB gp3 disk. The account needs a default VPC with a subnet in the chosen zone.

If setup fails after launch, the panel removes what it created. Deleting a machine removes everything above. On EC2, deleting takes about a minute, because the instance must terminate before the Elastic IP and security group can be removed.

### Costs

Prices are for us-east-1 and eu-central-1 and change over time. The create dialog shows the plan price per month.

**Lightsail**

- The plan price covers the machine, its disk, a public IPv4 address and a traffic allowance of 1–3 TB a month, depending on the plan.
- A stopped instance costs the full plan price. Delete machines you no longer need.
- The static IP is free while it is attached to a machine.
- Traffic beyond the allowance costs about $0.09 per GB.

**EC2**

- The instance is billed per second while it runs, at the on-demand price shown in the create dialog.
- The Elastic IP costs about $3.65 a month ($0.005 an hour), also while the machine is stopped.
- The 20 GB disk costs about $1.60 a month, also while the machine is stopped.
- Traffic out to the internet beyond 100 GB a month (shared across the whole AWS account) costs about $0.09 per GB.
- `t3` and `t3a` plans are burstable. The panel launches them with **standard** CPU credits, so a server that stays busy is slowed down instead of charged extra. Pick `c6a`, `c7a` or a `flex` plan for servers that are busy all the time.

### EC2 free plan accounts

New AWS accounts on the free plan can only launch free-tier types. Of the panel's plans, those are `t3.small`, `c7i-flex.large` (2 vCPU, 4 GB) and `m7i-flex.large` (2 vCPU, 8 GB). Other plans fail with a message saying the account is on the free plan. Upgrade the account to a paid plan to use them.

### Schedules and idle stop (EC2)

Open the machine's menu on the project page and choose **Schedule**.

- **Windows:** the days and times the machine should run, in a time zone you pick. A stop time at or before the start time ends the next day. The panel starts the machine when a window opens and stops it when the window closes.
- **Idle auto-stop:** stops the machine after 15 to 1440 minutes without players. Spectators count as players. 0 turns it off.

A schedule acts only when a window opens or closes. If you start or stop the machine by hand in between, that holds until the next window boundary. A newly saved schedule also acts from the next boundary on.

Idle stop looks at every panel server that points at the machine's IP. It never stops a machine while the player count is unknown. A server the panel can't reach counts as empty. A machine that was just started gets the full idle period before idle stop applies.

Before stopping, the panel disconnects the machine's servers, so the [health watchdog](health-watchdog.md) does not try to recover them. Starting the machine reconnects them. The servers come back by themselves while the machine boots.

The GBX service checks schedules once a minute, so starts and stops can be up to a minute late. A server an admin disconnected in the panel counts as empty, even if players are on it.

## Match events

A match event is a Trackmania server that exists only for a match. The panel creates its machine shortly before the start, loads your maps and mode, and deletes the machine after the end, so you pay only for those hours. Match events work in Hetzner, Lightsail and EC2 projects, but not with your own VPS. Open a cloud project and choose **Match events**. Planning needs permission to create servers in the project.

### Prepare once

1. Under **Server logins**, add your dedicated server logins. A login can be online only once, so you need one for every match server that runs at the same time. Don't add a login that another server uses: the panel only knows about match events. The panel asks Nadeo whether a login works before it saves it. Passwords are stored encrypted.
2. Configure a normal server the way you want it, then choose **Save setup** under **Setups**. The panel copies its map files, custom scripts, server settings, mode settings, plugin settings, plugin theme and guest list. Passwords are not copied. The server must be online and have a file manager. Afterwards you don't need it any more. A setup holds up to 500 files, 12 MB per file and 300 MB in total.

### Plan an event

Choose a setup, plan, location, start and end. Optionally choose a group whose members get access, a join password, and whether to install the setup's plugins. By default the panel may use another machine when the planned one can't be created, for example because it is sold out: a plan at least as strong, at the same or a nearby location, for at most twice the price per hour. Under **Timing** you can change:

- **Lead time** (20 minutes): how long before the start the machine is created.
- **Empty time** (15 minutes): after the end, the machine is deleted once nobody has played or spectated for this long. An empty server is deleted right at the end.
- **Overtime limit** (180 minutes): the machine is deleted this long after the end, even with players on it.

The panel picks a free login and refuses the event when every login is in use around that time, including overtime.

Until the panel starts creating the machine, you can change everything with **Edit event** in the event's menu. After that, you can only change the end time.

### During and after the event

After loading the setup, the panel reads back the mode script, the map list and its order. Only when they match the setup is the server ready, on the first map. Otherwise it tries again, up to five times, and then notifies you.

You get a notification when the server is ready, when something needs attention and when the event is over. You can move the end while the event runs, or end it at once. If the setup can't be applied, the server stays online: choose **Load setup again** in the event's menu, or fix it by hand.

### When something goes wrong

- **Before the start:** three hours before the machine is created, the panel checks the login, the plan, the setup and the planner's permissions, and notifies you about a problem.
- **The machine can't be created:** the panel tries again every minute until the event ends, and notifies you after three failures.
- **The machine doesn't come online within 12 minutes:** it is deleted and replaced, at most twice.
- **Nadeo rejects the login:** the panel uses another free login.
- **The panel loses the connection to a ready server:** you get a notification after 5 minutes. The machine is kept until the overtime limit, because a match may still be running on it.
- **The game server restarts:** it comes back with the maps, mode and mode settings of the setup, because the panel saves them as the file the server starts with (`MatchSettings/default.txt`). The panel then puts the name, other server options and the setup's guests back and notifies you. Changes you made by hand after the setup was loaded are lost.
- **The overtime limit comes close while players are on:** you and the players are warned 15 minutes ahead. Change the end time to keep the server longer.
- **The panel restarts:** another pass continues within a few minutes and first removes whatever the interrupted step left behind.

When the event ends, the panel deletes the machine, its SSH key and its IP address, and removes the server from the panel. **Everything on the machine is lost**, including replays. Recorded matches stay in the panel: choose **Download results** in the event's menu for a CSV file.

If a deletion fails, the panel tries again every minute, and after three failures it notifies you and all panel admins. Until it succeeds the machine still costs money, so check your provider's console.

The panel and the GBX service must run during the event. The GBX service starts each step once a minute and needs `GBX_SERVICE_TOKEN`; the match events page shows a warning when it stops doing so. An event that could not start before its end time is marked as failed. The permissions of the person who planned the event are checked again when the machine is created.

## Own VPS

Use an existing Debian or Ubuntu VPS with apt, x86_64, systemd, root SSH key login, outbound internet, at least 2 GB RAM and about 1.5 GB free memory. Keep 10 GB of free disk space. Existing Docker is reused; otherwise the panel installs it.

In **Admin > Cloud**, create a project with provider **Own VPS**. On the project page, choose **Register machine** and enter its name, host and SSH port. A root password is optional and is used once to install the panel's SSH key; it is never stored. Some providers, such as Hetzner, let that password expire at once: log in over SSH and change it first. Without a password, add the displayed key using the shown `authorized_keys` command. You can also provide the expected SSH host-key fingerprint from `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. Without it, the first host key is trusted.

Run the preflight check and review each requirement. Setup installs a Trackmania server in the background and shows its log. You can retry after a failure and add more servers later. The panel chooses the lowest slot with free ports, so the bundled `dedicated` service can keep using port 2350.

Open ports 2350–2359 TCP/UDP to players. Ports 5000–5009 and 3300–3309 only need to be reachable from the panel. **Unlink** removes the machine from the panel and can stop its servers first; it never wipes the host. Reboot is available over SSH. Power on/off and metrics are not available.

Admins of an Own VPS project can make the panel connect to any host and port they enter. Give this role only to trusted people.

### Panel on the same VPS

1. Use the current compose files, which map `host.docker.internal` to the host for `tmcontrolpanel` and `gbx-service`. With an existing compose file, add this to both services and recreate the containers:

   ```yaml
   extra_hosts:
     - "host.docker.internal:host-gateway"
   ```

2. Register the machine with host `host.docker.internal` and port `22`.
3. Ensure sshd accepts connections from the Docker network. It listens on all interfaces by default; if UFW blocks Docker's subnet, allow it, for example: `ufw allow from 172.16.0.0/12 to any port 22`.

The panel reaches SSH, XML-RPC and the file manager through the Docker gateway. Those ports do not need to be public. Setup detects the public IP for players and does not advertise a private host address.

### GBX workers on several hosts

`host.docker.internal` means a different machine on every node, so the panel refuses it when GBX workers run on more than one host. Register the machine by an address that every node reaches and that always points to the same machine: a private network IP shared by the nodes (WireGuard, a Hetzner private network) or its public IP. With a private address, ports 5000–5009 and 3300–3309 only need to be open on that network, and setup still detects the public IP for players.

## Server controllers

The panel can manage the PyPlanet, EvoSC, MiniControl or ManiaControl on a machine, and add or switch one later. See [Server controllers](server-controllers.md). To only manage a controller, a machine [doesn't need a cloud project](server-controllers.md#servers-outside-a-cloud-project).

## Health watchdog

The [health watchdog](health-watchdog.md) can restart a server's stack over SSH or reboot its machine, for every provider. Enter the machine as the watchdog's target: the numeric server ID on Hetzner, the instance ID (`i-…`) on EC2, or the machine name on Lightsail and own VPS projects. On an own VPS, a reboot runs `reboot` over SSH.

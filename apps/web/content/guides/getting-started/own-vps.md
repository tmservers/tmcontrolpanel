---
title: Install a Trackmania server on your own VPS
description: Register a VPS you already rent in TMControlPanel over SSH, check its host key, open the Trackmania ports and install a server.
category: getting-started
order: 7
updated: 2026-12-13
keywords:
  [
    trackmania server vps,
    trackmania server on linux vps,
    install trackmania server,
  ]
related:
  [trackmania-dedicated-server-setup, add-existing-server, troubleshooting]
---

At the end of this guide your own VPS runs a Trackmania server that TMControlPanel installed and manages. No cloud provider account or API token is needed.

## What the machine needs

- Debian or Ubuntu with `apt` and systemd.
- A 64-bit x86 processor (x86_64). ARM does not work.
- At least 2 GB of RAM, with about 1.5 GB free.
- At least 5 GB of free disk space. Keep 10 GB free.
- Root access over SSH and outbound internet.

Docker is used if it is already there, and installed if not. Other containers keep running.

You also need a [dedicated server login](/guides/getting-started/dedicated-server-login), permission to create cloud projects (`hetzner:create`), and admin rights on the project to register machines.

## Create an Own VPS project

1. Go to **Admin > Cloud** and choose **Add Project**.
2. Set **Provider** to **Own VPS**.
3. Enter a **Project Name** and choose **Add Project**. No credentials are needed.

> [!WARNING]
> Admins of an Own VPS project can make the panel connect to any host and port they enter. Give this role only to people you trust.

## Register the machine

Open the project and choose **Register machine**.

1. **Name**: a short name, such as `my-vps`.
2. **Host**: the IP address or host name.
3. **SSH port**: usually 22.
4. **Root password (optional)**: used once to install the panel's SSH key, never stored.
5. **Expected host key fingerprint (optional)**: see below.
6. Choose **Register machine**.

Without a password, the next step shows the panel's public key and a command that adds it. Run that command on the machine as root, then choose **Check access**.

Some providers expire the first root password at once. Log in over SSH yourself and change it before you use it here.

### Check the host key

The host key proves that the panel reaches your machine and not something in between. Run this on the VPS, through a connection you already trust or the provider's web console:

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

Paste the `SHA256:...` value into **Expected host key fingerprint**. If you leave it empty, the panel trusts the first key it sees.

## Run the check

The panel now checks the machine: root access, CPU architecture, operating system, systemd, memory, disk space, internet access, free ports, Docker and firewall.

A failed check blocks the install. Fix it and choose **Run again**. A warning does not block, but read it. **Show SSH key** brings the key back.

## Open the ports

On your own VPS the panel does not open ports. This is your job.

| Ports     | Protocol | Open to                |
| --------- | -------- | ---------------------- |
| 2350–2359 | TCP, UDP | Everyone               |
| 5000–5009 | TCP      | Only the panel         |
| 3300–3309 | TCP      | Only the panel         |
| 22        | TCP      | The panel and yourself |

Check two places: the provider's firewall or security group, and a firewall on the machine itself. With UFW active:

```bash
ufw allow 2350:2359/tcp
ufw allow 2350:2359/udp
```

Ports that Docker publishes bypass UFW, so restrict 5000–5009 and 3300–3309 in your provider's firewall if you want them limited.

## Install the server

1. Choose **Continue**.
2. Enter the **Server login**, **Server password** and optionally a **Room password**.
3. Choose a **Server controller** if you want one.
4. Choose **Install server**.

Installation takes about five minutes and shows its log. It continues on the machine if you close the window. If it fails, read the last lines of the log and choose **Retry**. When it is done, choose **Open server**.

## More servers on the same VPS

A machine holds up to ten servers, in slots 0 to 9. Server number `n` uses game port `2350+n`, XML-RPC port `5000+n` and file manager port `3300+n`. The panel takes the lowest slot with free ports, so an existing server on 2350 is left alone.

To add one, open the machine's **Trackmania servers** menu and choose **Add Trackmania server**. Each needs its own server login.

## What you get and what you do not

You get server installs, restart, stop and logs per server, a reboot over SSH, and server controllers. Power on and off, provider metrics, schedules and match events are not available, because there is no provider API.

**Unlink** removes the machine from the panel. It can stop the Trackmania servers first, but it never wipes the host. Updates, firewall and backups of the VPS stay your responsibility.

## Panel on the same machine

If you self-host the panel on this VPS, register it with host `host.docker.internal` and port `22`. The details, including the Compose setting you may need, are in the [cloud providers documentation](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/cloud-providers.md#panel-on-the-same-vps).

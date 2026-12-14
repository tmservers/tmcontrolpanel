---
title: Add an existing Trackmania server to TMControlPanel
description: "Connect a Trackmania dedicated server you already run: enable XML-RPC, add the file manager and learn what works without a cloud machine."
category: getting-started
order: 8
updated: 2026-12-13
keywords:
  [trackmania server controller, trackmania xmlrpc, trackmania server panel]
related: [trackmania-dedicated-server-setup, own-vps, troubleshooting]
---

At the end of this guide a Trackmania server that already runs somewhere else is managed from TMControlPanel. It stays where it is. Nothing is reinstalled.

You need:

- The server's address, its XML-RPC port and its SuperAdmin password.
- A way to change the server's configuration, if XML-RPC is not open yet.
- The `servers:create` permission in the panel.

## Open XML-RPC

XML-RPC is the remote control interface of the dedicated server. By default it only accepts connections from the machine itself. The panel connects from outside, so remote access has to be on.

With the Docker image `evoesports/trackmania`, set the variable and publish the port:

```yaml
ports:
  - 2350:2350/tcp
  - 2350:2350/udp
  - 5000:5000/tcp
environment:
  TM_SYSTEM_XMLRPC_ALLOWREMOTE: "true"
  TM_AUTHORIZATION_SUPERADMIN_PASSWORD: ${SUPERADMIN_PASSWORD}
```

Then run `docker compose up -d`.

Without Docker, set this in `dedicated_cfg.txt` and restart the server:

```text
<xmlrpc_port>5000</xmlrpc_port>
<xmlrpc_allowremote>True</xmlrpc_allowremote>
```

Then open TCP port 5000 in the firewall.

> [!WARNING]
> Change the default SuperAdmin, Admin and User passwords before you expose port 5000. Whoever has the SuperAdmin password controls the server. If your firewall can limit the port to the panel's address, do that.

If you host the panel yourself on the same private network, you do not need to expose the port to the internet at all.

## Add the file manager (optional)

XML-RPC controls the running game, but it cannot manage files. For that, run the file manager next to the server, with the server's `UserData` folder mounted:

```bash
docker run -d --name trackmania-fm --restart unless-stopped \
  -p 3300:3300 \
  -e FM_PASSWORD='choose-a-long-password' \
  -v /path/to/UserData:/app/UserData \
  marijnregterschot/trackmania-server-fm:latest
```

In a Compose stack, add it as a service and give it the same volume the server uses:

```yaml
filemanager:
  image: marijnregterschot/trackmania-server-fm:latest
  restart: unless-stopped
  ports:
    - 3300:3300
  environment:
    FM_PASSWORD: ${FM_PASSWORD}
  volumes:
    - user-data:/app/UserData
```

## Add the server

1. Go to **Admin > Servers** and choose **Add Server**. On an empty dashboard, the card **Connect an existing server** does the same.
2. Fill in the form:

| Field                    | Value                                            |
| ------------------------ | ------------------------------------------------ |
| **Name**                 | A name for the panel                             |
| **Description**          | Optional                                         |
| **Host**                 | IP address or host name of the server            |
| **Port**                 | The XML-RPC port, usually `5000`                 |
| **User**                 | `SuperAdmin`                                     |
| **Password**             | The SuperAdmin password                          |
| **Users**                | Who has access, as Admin, Moderator or Member    |
| **Filemanager url**      | For example `http://203.0.113.10:3300`, or empty |
| **Filemanager password** | The value of `FM_PASSWORD`                       |

3. Choose **Add Server**.

The server appears in the sidebar as **Online** or **Offline**. The **Password** field is not your dedicated server login: the running server already has that in its own configuration.

## What works without a cloud machine

Over XML-RPC only:

- **Settings**, **Game**, **Players**, the map list and jukebox under **Maps**, and the **Live** page.
- Match history and records.
- Plugins and in-game widgets.
- Webhooks, scheduled tasks and the public API.

With the file manager you also get:

- The **Files** page with its editor.
- Adding maps that are stored on the server.
- Downloading maps from **TMX** and **Nadeo**.

Not available for a server added by address alone:

- Power actions, machine metrics, schedules and idle stop.
- Health watchdog restarts and reboots. The watchdog can still notify you.
- Installing or switching a server controller.

A controller that already runs on the machine can still be managed: open **Server controller** on the server, choose **Other machine**, enter the SSH details and link it. See [Server controllers](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/server-controllers.md#servers-outside-a-cloud-project). If you want the panel to install servers on that machine, register it as an [own VPS](/guides/getting-started/own-vps).

## If it stays offline

1. Check that the server is running.
2. From another network, check that the port answers, for example with `nc -vz your-server 5000`.
3. Check that XML-RPC allows remote connections.
4. Re-enter the password with the edit action under **Admin > Servers**.

A server on a home connection also needs port forwarding on the router. Some rented game hosts do not offer XML-RPC at all; ask them before you try.

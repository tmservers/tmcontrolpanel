---
title: How to set up a Trackmania dedicated server
description: "Set up a Trackmania dedicated server: server login, ports, and two full setup paths, with TMControlPanel in the cloud or with Docker on a VPS."
category: getting-started
order: 1
updated: 2026-12-13
keywords:
  [
    trackmania dedicated server,
    trackmania server setup,
    how to set up a trackmania server,
    trackmania 2020 dedicated server,
  ]
related: [dedicated-server-login, create-a-server, troubleshooting]
---

At the end of this guide you have your own Trackmania dedicated server online. It runs your maps and your game mode, players join it through a club room, and you can manage it from a browser.

You need:

- A Ubisoft account that you play Trackmania with.
- A dedicated server login, which is free to create and covered below.
- A machine that stays online: a cloud server you rent, or a VPS you already have.
- A Trackmania club in which you may create rooms, so players can join.

There are two paths in this guide. [Path A](#path-a-set-it-up-with-tmcontrolpanel) lets TMControlPanel create and install the server for you. [Path B](#path-b-your-own-vps-with-docker) is the manual route with Docker.

## What is a Trackmania dedicated server?

A dedicated server is the Trackmania server program running without the game. It has no graphics. It holds the map list, runs the game mode, keeps the score and accepts players. Because it runs on its own machine, it stays online when your PC is off.

Compared with a room that runs on Nadeo's servers, your own dedicated server gives you:

- **Custom game modes and scripts**, including your own match settings files.
- **XML-RPC access**, the remote control interface that panels and server controllers use.
- **Server controllers** such as PyPlanet, EvoSC, MiniControl or ManiaControl.
- **Full access to the files**: maps, settings, scripts and replays.

The trade-off is that you are responsible for it: the machine, its updates and its costs. Players can also only join a dedicated server from the PC version of Trackmania. If your community plays on consoles, use a normal club room instead.

## What you need before you start

### Accounts and access

The **dedicated server login** is a separate account for the server, not your own Ubisoft login. You create it on trackmania.com. Each server that is online needs its own login.

To bind a server to a club room you need the right role in that club: Creator, Admin or Content Creator. Hosting a room on your own server is generally listed as a Club access feature of the game. Check the current rules on [trackmania.com](https://www.trackmania.com/access) before you rent anything.

### A machine

The server runs on 64-bit x86 Linux (amd64). ARM machines such as a Raspberry Pi or Ampere cloud servers do not work with the common Docker image. There is also an official Windows version, but this guide covers Linux.

TMControlPanel asks for at least 2 GB of RAM on a machine, and roughly 1.5 GB of free memory for each Trackmania server. A plan with 2 vCPU and 4 GB is a comfortable start for one server.

Choose a location close to most of your players. Distance adds latency, and a bigger plan does not fix that.

### Ports

| Port | Protocol | Purpose                               | Who needs to reach it                      |
| ---- | -------- | ------------------------------------- | ------------------------------------------ |
| 2350 | TCP, UDP | Game traffic                          | Every player                               |
| 5000 | TCP      | XML-RPC remote control                | Only your panel or controller              |
| 3300 | TCP      | TMControlPanel file manager, optional | Only your panel                            |
| 22   | TCP      | SSH                                   | You, and the panel if it installs over SSH |

Both TCP and UDP matter on 2350. With only TCP open, players can find the server but fail to connect properly.

> [!WARNING]
> Anyone who reaches port 5000 and knows the SuperAdmin password controls your server. Never leave the default passwords in place on a server that is on the internet.

## Get a dedicated server login

1. Go to the [dedicated servers page](https://www.trackmania.com/player/dedicated-servers) on trackmania.com.
2. Sign in with your Ubisoft account.
3. Enter a name for the server account and create it. This name is the **server login**.
4. Copy the password that appears and store it in a password manager. It is not shown again.

The details, including what to do when you lose the password, are in [Get a dedicated server login](/guides/getting-started/dedicated-server-login).

## Pick a path

|                 | Path A: TMControlPanel                             | Path B: Docker by hand             |
| --------------- | -------------------------------------------------- | ---------------------------------- |
| Linux knowledge | None needed                                        | SSH, Docker, firewalls             |
| Machine         | Created for you on Hetzner or AWS, or your own VPS | Your own                           |
| Ports           | Opened for you on Hetzner and AWS                  | You open them                      |
| Management      | In the browser                                     | Config files, or add it to a panel |
| Cost            | The cloud provider's price                         | The VPS price                      |

TMControlPanel is free and open source. You can use the hosted panel at [tmcontrolpanel.com](https://tmcontrolpanel.com) or run it yourself. It does not host servers: you pay your cloud provider directly.

If you would rather rent a ready-made game server, compare the options in [Rent or self-host?](/guides/getting-started/trackmania-server-hosting).

## Path A: set it up with TMControlPanel

This path uses a Hetzner Cloud account, the simplest and usually the cheapest option. For AWS see [Amazon Lightsail and EC2](/guides/getting-started/aws), and for a machine you already rent see [Use your own VPS](/guides/getting-started/own-vps).

You need permission to create cloud projects in the panel (`hetzner:create`).

1. Create a Hetzner Cloud account and project, then generate an API token with **Read & Write** access. See [Host a Trackmania server on Hetzner](/guides/getting-started/hetzner).
2. Open [tmcontrolpanel.com](https://tmcontrolpanel.com) and choose **Sign in with Ubisoft**.
3. On the dashboard, find **Host a Trackmania server** and choose **Quick setup**.
4. Paste your token in **API token**, give the project a name and choose **Continue**.
5. Enter your **Server login** and **Server password**. Add a **Room password** if the server should be private.
6. Check the plan and price. Open **Customize** to change the server type or location.
7. Choose a **Server controller** if you want one, or leave it on **None**.
8. Choose **Launch server**.

The panel creates the machine, installs Docker and the Trackmania server, generates strong XML-RPC and file manager passwords, opens the ports and connects the server to the panel. The install takes about five minutes. When the timeline shows **Connected to the panel**, choose **Open server**.

The full walkthrough is in [Create your first server](/guides/getting-started/create-a-server).

## Path B: your own VPS with Docker

These steps assume a fresh Ubuntu or Debian VPS on x86_64 and root access over SSH. They use the community image [evoesports/trackmania](https://github.com/EvoEsports/docker-trackmania), which is the image TMControlPanel also installs.

### 1. Install Docker

```bash
apt update
apt install -y docker.io docker-compose-v2
```

If your distribution does not have these packages, follow [Docker's install instructions](https://docs.docker.com/engine/install/).

### 2. Write the Compose file

```bash
mkdir -p /opt/trackmania && cd /opt/trackmania
nano docker-compose.yml
```

```yaml
services:
  dedicated:
    image: evoesports/trackmania:latest
    restart: unless-stopped
    ports:
      - 2350:2350/tcp
      - 2350:2350/udp
      - 5000:5000/tcp # XML-RPC, remove if nothing outside this machine needs it
    environment:
      TM_MASTERSERVER_LOGIN: ${TM_MASTERSERVER_LOGIN}
      TM_MASTERSERVER_PASSWORD: ${TM_MASTERSERVER_PASSWORD}
      TM_SERVER_NAME: My Trackmania server
      TM_SERVER_PASSWORD: ${TM_SERVER_PASSWORD}
      TM_SYSTEM_XMLRPC_ALLOWREMOTE: "true"
      TM_AUTHORIZATION_SUPERADMIN_PASSWORD: ${SUPERADMIN_PASSWORD}
      TM_AUTHORIZATION_ADMIN_PASSWORD: ${ADMIN_PASSWORD}
      TM_AUTHORIZATION_USER_PASSWORD: ${USER_PASSWORD}
    volumes:
      - user-data:/server/UserData

  filemanager:
    image: marijnregterschot/trackmania-server-fm:latest
    restart: unless-stopped
    ports:
      - 3300:3300/tcp
    environment:
      FM_PASSWORD: ${FM_PASSWORD}
    volumes:
      - user-data:/app/UserData

volumes:
  user-data:
```

The `filemanager` service is optional. TMControlPanel uses it to browse files and to download maps to the server. Leave it out if you do not use the panel.

The `user-data` volume holds your maps, match settings and scripts. It survives container updates.

### 3. Set the login and passwords

Create a file called `.env` next to the Compose file:

```env
TM_MASTERSERVER_LOGIN=your_server_login
TM_MASTERSERVER_PASSWORD='your_server_password'
TM_SERVER_PASSWORD=
SUPERADMIN_PASSWORD=
ADMIN_PASSWORD=
USER_PASSWORD=
FM_PASSWORD=
```

Generate a different password for each empty authorization and file manager line, for example with `openssl rand -hex 16`. Leave `TM_SERVER_PASSWORD` empty for a public server. Single quotes stop Docker Compose from reading a `$` in a password as a variable.

```bash
chmod 600 .env
```

### 4. Start the server

```bash
docker compose up -d
docker compose logs -f dedicated
```

Watch the log for errors about the login. A wrong login or password is the most common reason a new server does not show up.

If the server is behind NAT, or it advertises the wrong address, add this line to the `environment` of `dedicated`, with your public IP:

```yaml
TM_SYSTEM_FORCE_IP_ADDRESS: "203.0.113.10:2350"
```

### 5. Open the ports

Open 2350 TCP and UDP in your provider's firewall. Open 5000 and 3300 only if something outside the machine connects to them, and then only for that address if your firewall allows it.

> [!WARNING]
> Ports that Docker publishes bypass UFW rules. Restrict 5000 and 3300 in your provider's network firewall, or do not publish them.

### 6. Keep it up to date

After a Trackmania update, players can only join once your server runs a matching version.

```bash
cd /opt/trackmania
docker compose pull
docker compose up -d
```

A restart loads the default match settings (`default.txt`), so save your setup first. Back up the `user-data` volume before large changes.

### A second server on the same machine

Each server needs its own login, its own Compose project and its own host ports, for example 2351, 5001 and 3301. Change only the host side of each mapping (`2351:2350`), and set `TM_SYSTEM_FORCE_IP_ADDRESS` to your IP with port 2351 so players get the right port.

## Manage the server from the browser

A server built with path B can be added to TMControlPanel. You need the `servers:create` permission.

1. Go to **Admin > Servers** and choose **Add Server**.
2. Enter a **Name**, the **Host** (IP or hostname), **Port** `5000`, **User** `SuperAdmin` and your SuperAdmin password as **Password**.
3. If you run the file manager, fill in **Filemanager url** (for example `http://203.0.113.10:3300`) and **Filemanager password**.
4. Choose **Add Server**.

Read [Add an existing server](/guides/getting-started/add-existing-server) for what works without a cloud machine.

## Add the server to a club room

Players normally join a dedicated server through a club room.

1. In Trackmania, open your club.
2. Choose **+** next to the club activities, then **Room**.
3. Choose **Use Your Dedicated Server (Advanced)** and select your server login.
4. Name the room (20 characters at most), set the privacy and create it.

Details and common problems are in [Add your server to a club room](/guides/getting-started/club-room).

## Configure the server

In TMControlPanel, open your server in the sidebar. Server settings need the Admin role on the server or its group.

- **Settings**: **Server Name**, **Server Comment**, **Server Password**, **Max Players**, **Max Spectators**, **Server Visibility** and **Allow Map Download**.
- **Game**: the game mode, its script settings, the playlist and match settings files.
- **Maps**: the map list and jukebox. Drag to reorder, or jump to a map.
- **TMX** and **Nadeo**: add maps from Trackmania Exchange, seasonal campaigns, Track of the Day and club campaigns. Downloading needs the file manager.
- **Live**: follow rounds, checkpoints and chat, and pause or adjust a match.
- **Plugins**: in-game widgets such as live rankings and match tools.

Without a panel, you configure the same things in `dedicated_cfg.txt` and the match settings files in `UserData`, or through a server controller. The [Trackmania wiki](https://wiki.trackmania.io/en/dedicated-server) documents those files.

## Add a server controller (optional)

A server controller is a separate program that connects over XML-RPC and adds in-game features such as records, map voting, chat commands and admin tools. The common ones for Trackmania are PyPlanet, EvoSC, MiniControl and ManiaControl. You do not need one to run a server.

A controller needs the XML-RPC address and SuperAdmin password, and usually its own database. In TMControlPanel you can pick one in the **Server controller** field while creating a server, or manage it later on the server's **Server controller** page. The panel runs it next to the server with its own database. If you set one up by hand, follow that controller's documentation.

Run only one controller per server. Two of them answer the same chat commands and write the same settings. The panel has its own chat commands as well, which you can turn off per server under **Settings** with **Disabled Chat Commands**.

## Secure and maintain the server

- **Passwords:** use long, different passwords for SuperAdmin, Admin, User and the file manager. The image's defaults are public knowledge.
- **Ports:** publish only what something outside the machine needs. A server nobody manages remotely does not need port 5000 open.
- **SSH:** log in with a key and keep the system packages up to date.
- **Backups:** copy your match settings, maps and `dedicated_cfg.txt` somewhere off the machine. A deleted cloud machine takes everything with it.
- **Game updates:** update the server soon after a Trackmania patch, and test a join before the next event.
- **Secrets:** keep the `.env` file out of Git, screenshots and support chats.

To back up the Docker volume of path B into the current folder, stop the server first:

```bash
cd /opt/trackmania
docker compose stop
docker run --rm -v trackmania_user-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/userdata.tar.gz -C /data .
docker compose start
```

The volume name starts with the folder name, here `trackmania`. Check it with `docker volume ls`.

## Frequently asked questions

### Is a Trackmania dedicated server free?

The server program and the server login cost nothing. You pay for the machine it runs on.

### How many players can a server hold?

You set **Max Players** and **Max Spectators** yourself. The Docker image defaults to 32 of each. What works in practice depends on the machine, its network and the plugins or controller you run.

### Can I run several servers on one machine?

Yes, if it has enough memory. TMControlPanel puts up to ten servers on a machine. Each needs its own login.

### Do I need to leave my PC on?

No, not with a rented server or VPS. Hosting on your own PC works, but you have to forward ports on your router and the server stops when the PC does.

### Players cannot join. What now?

Check in this order: the server log for login errors, ports 2350 TCP and UDP, the server version, and the club room settings. [Troubleshooting](/guides/getting-started/troubleshooting) goes through each step.

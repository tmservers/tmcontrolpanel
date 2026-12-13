---
title: Create your first Trackmania server with TMControlPanel
description: Sign in, connect a cloud account and launch a Trackmania server with TMControlPanel's Quick setup, then add it to a club room and join.
category: getting-started
order: 4
updated: 2026-12-13
keywords:
  [
    create trackmania server,
    trackmania server panel,
    tmcontrolpanel quick setup,
  ]
related: [hetzner, club-room, troubleshooting]
---

At the end of this guide you have a Trackmania server running on your own cloud machine, connected to the panel and joinable in game.

You need:

- A Ubisoft account that you play Trackmania with.
- A [dedicated server login](/guides/getting-started/dedicated-server-login) that no other server is using.
- A cloud account. This guide uses [Hetzner](/guides/getting-started/hetzner) with a **Read & Write** API token.
- Permission to create cloud projects in the panel (`hetzner:create`). To add a server to a project that already exists, you need admin rights on that project or the `hetzner:servers:create` permission.

The cloud provider bills you for the machine from the moment it exists. TMControlPanel itself is free.

## Sign in

1. Go to [tmcontrolpanel.com](https://tmcontrolpanel.com).
2. Choose **Sign in with Ubisoft** and finish the sign in.

The panel creates your account on the first sign in. If you host the panel yourself, use your own address. A self-hosted panel also needs `HETZNER_KEY` set before cloud projects work.

## Launch a server with Quick setup

Quick setup is on the dashboard, on the card **Host a Trackmania server**, when you have no servers yet. You can also find it under **Admin > Servers**. If you do not see it, your account does not have permission to create cloud projects. Ask a panel admin, or ask in the [Discord](https://discord.gg/NjbtRvbCY8).

### 1. Project

A cloud project connects the panel to one account at one provider.

1. Choose **Quick setup**.
2. If you have no project yet, paste your Hetzner token in **API token**. The panel checks it and shows how many locations are available.
3. Enter a **Project name**. It is only used in the panel.
4. Choose **Continue**.

If you already have a project, select it under **Cloud project**. Then choose **New server**, or pick an existing machine to add another Trackmania server to it.

Quick setup can create Hetzner projects. For Amazon Lightsail or EC2, first add the project under **Admin > Cloud** as described in [Amazon Lightsail and EC2](/guides/getting-started/aws).

### 2. Server

1. Enter the **Server login** and **Server password**.
2. Enter a **Room password** for a private server, or leave it empty.
3. Check the plan and monthly price shown below the fields.
4. Leave **Server controller** on **None**, or choose EvoSC, ManiaControl, MiniControl or PyPlanet.
5. Open **Customize** if you want to change the **Server name**, **Server type**, **Location**, **SSH keys** or the group.
6. Keep **Create a new panel server** selected.
7. Choose **Launch server**.

Pick the location closest to your players. If you choose a controller, add your own Trackmania login as an admin in the fields that appear.

> [!TIP]
> To log in to the machine yourself later, select your SSH key under **Customize** before you launch.

### 3. Launch

The panel shows a timeline: **Creating machine**, **Booting**, **Installing dedicated server** and **Connected to the panel**. The install takes about five minutes. You can close the window: the installation continues on the machine.

When the last step is done, choose **Open server**.

If it takes much longer than 15 minutes, or a step fails, the window shows a warning and the setup log. See [Troubleshooting](/guides/getting-started/troubleshooting).

## Without Quick setup

You can also create a machine from the project page:

1. Go to **Admin > Cloud** and open your project.
2. On a Hetzner project, choose **Add Server**. Keep **Simple**, fill in the tabs and choose **Finish Setup**. On a Lightsail or EC2 project, choose **Create server**, fill in **Server name**, **Location**, **Plan** and the server login, and choose **Create server**.

## First settings

Open the server in the sidebar. A new server is called **Match Server** in game.

1. Open **Settings**, change the **Server Name** and save.
2. Set **Max Players**, **Max Spectators** and **Server Visibility**.
3. Open **Game** to choose the game mode and its settings.
4. Add maps from **TMX** or **Nadeo**, and arrange them under **Maps**.

Server settings need the Admin role on the server or its group. Moderators can manage maps, game settings and players.

## Join your server

Players join a dedicated server through a club room.

1. In Trackmania, open your club.
2. Choose **+** next to the club activities, then **Room**.
3. Choose **Use Your Dedicated Server (Advanced)**, select your server login and create the room.
4. Join the room.

The **Live** page in the panel now shows you as a player. Full steps are in [Add your server to a club room](/guides/getting-started/club-room).

## Give others access

Add friends or staff to the server or to its group, with the Admin, Moderator or Member role. They sign in with their own Ubisoft account. You never need to share the server login.

## Stop paying for it

Powering a Hetzner or Lightsail machine off does not stop the bill. To stop paying, delete the machine from the project page. This removes everything on it, including maps and replays. Download what you want to keep first, from the **Files** page.

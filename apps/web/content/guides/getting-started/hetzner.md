---
title: How to host a Trackmania server on Hetzner
description: Create a Hetzner Cloud project and API token, add it to TMControlPanel, pick a plan and location and launch your Trackmania server.
category: getting-started
order: 5
updated: 2026-12-13
keywords:
  [hetzner trackmania server, trackmania server hetzner, hetzner game server]
related: [create-a-server, trackmania-server-hosting, troubleshooting]
---

At the end of this guide your Hetzner account is connected to TMControlPanel and runs a Trackmania server.

You need an email address and a payment method for Hetzner, a [dedicated server login](/guides/getting-started/dedicated-server-login), and permission to create cloud projects in the panel (`hetzner:create`).

Hetzner bills you directly. TMControlPanel does not add a fee.

## Create the Hetzner account and project

1. Register at [hetzner.com/cloud](https://www.hetzner.com/cloud/) and confirm your email address. Hetzner may ask for extra verification before the account is usable.
2. Open the [Hetzner Cloud Console](https://console.hetzner.com/projects).
3. Create a project, for example "Trackmania". A separate project keeps these servers apart from anything else you run.

## Create an API token

1. In the Hetzner project, open **Security** and then **API tokens**.
2. Generate a new token.
3. Give it a name such as "TMControlPanel" and select **Read & Write**. A read-only token cannot create servers.
4. Copy the token. Hetzner shows it once.

> [!WARNING]
> A Read & Write token can create and delete everything in that Hetzner project. Treat it like a password, and revoke it in the Hetzner console if it leaks.

The panel stores the token encrypted.

## Add the token to TMControlPanel

The quickest way is **Quick setup**: paste the token in **API token**, name the project and continue straight to the server. This is described in [Create your first server](/guides/getting-started/create-a-server).

To add the project on its own, for example to share it with others:

1. Sign in and go to **Admin > Cloud**.
2. Choose **Add Project**.
3. Set **Provider** to **Hetzner Cloud**.
4. Enter a **Project Name**.
5. Under **API Tokens**, choose **Add Token** and paste the token.
6. Under **Users**, add the people who may use the project, each with the Admin or Moderator role.
7. Choose **Add Project**.

If you host the panel yourself, set `HETZNER_KEY` first. It encrypts the tokens.

## Pick a plan

The machine needs x86 and at least 2 GB of RAM, so the panel hides ARM and smaller plans. It prefers these, in this order: `cx23`, `cpx22`, `cpx11`. Not every plan is sold in every location.

As listed by Hetzner on 13 December 2026, approximately and excluding VAT:

| Plan    | vCPU / RAM | Price per month               |
| ------- | ---------- | ----------------------------- |
| `cx23`  | 2 / 4 GB   | €5.99                         |
| `cx33`  | 4 / 8 GB   | €8.99                         |
| `cpx22` | 2 / 4 GB   | about €17 to €27, by location |

The panel shows the current price for each plan and location while you choose, and the project's **Pricing** tab lists them all.

For one server, start with a 2 vCPU, 4 GB plan. Each extra Trackmania server on the same machine needs roughly 1.5 GB of free memory.

## Pick a location

Choose the location nearest to most players. Hetzner has locations in Germany, Finland, the United States and Singapore. Quick setup starts on Falkenstein in Germany.

Included traffic is much lower in some locations outside Europe. Check it on Hetzner's site before you choose.

## Launch the server

1. Open the project and choose **Add Server**, or use **Quick setup**.
2. Fill in the server name, plan, location and your server login and password.
3. Select your SSH key if you want to log in yourself. Only keys that are already in the Hetzner project are listed.
4. Optionally add a server controller.
5. Finish the setup.

The panel creates the machine, installs Docker, the Trackmania server and the file manager, opens ports 22, 2350 to 2359, 5000 to 5009 and 3300 to 3309, and connects the server.

## Manage the machine

On the project page, open the actions menu of a machine to:

- **View Details** and **View Metrics** (CPU and network use).
- **Update Trackmania Servers** after a game patch. Each server restarts with its default match settings, so save unsaved settings first.
- **Update File Managers**.
- Delete the machine.

Hetzner projects can also manage **Networks**, **Volumes** and separate database machines.

## Watch the bill

Hetzner bills by the hour, up to a monthly maximum. A machine that is powered off is still billed, because its resources stay reserved. Delete it to stop paying. Deleting removes everything on it, so download maps and replays first.

For servers that only need to exist around a match, use **Match events** on the project page. The panel creates the machine before the start and deletes it after the end.

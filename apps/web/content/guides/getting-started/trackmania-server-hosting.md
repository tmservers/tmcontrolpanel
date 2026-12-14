---
title: "Trackmania server hosting: rent or self-host?"
description: "Compare a rented Trackmania game server with your own VPS managed by TMControlPanel: monthly cost, player limits, control and effort."
category: getting-started
order: 2
updated: 2026-12-13
keywords:
  [
    trackmania server hosting,
    rent trackmania server,
    trackmania server price,
    trackmania vps,
  ]
related: [trackmania-dedicated-server-setup, hetzner, aws]
---

There are two common ways to get a Trackmania server online without running it on your own PC. You rent a game server from a game host, or you rent a plain cloud server and run Trackmania on it yourself. This guide compares both, so you can choose before you pay.

Either way you need a free [dedicated server login](/guides/getting-started/dedicated-server-login), and a club room for players to join. TMControlPanel is our own project, so read the comparison with that in mind.

## The short answer

- **Rent from a game host** if you want one server, you want someone to answer a support ticket, and you do not want to think about machines.
- **Use a cloud server with TMControlPanel** if you want several servers, root access, a server controller of your choice, or servers that only exist on match days.

## Prices

The prices below were checked on 13 December 2026. They are approximate, exclude promotions and change often, so check the provider's page before you buy.

### Game hosts

| Host                                                                                         | Price per month (USD)          | What the listing says                            |
| -------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------ |
| [Physgun](https://physgun.com/games/trackmania-server-hosting/)                              | $4.99 to $9.99 for fixed plans | 2 to 3 GB RAM, no slot limit, one-click PyPlanet |
| [PlayNHost](https://playnhost.com/knowledgebase/trackmania/how-to-host-a-trackmania-server/) | $7.49                          | 2 GB RAM, 17 players                             |

These are two examples, not a ranking. We have not tested either service.

### Cloud servers

| Plan                                                                | Price per month                 | Size                        |
| ------------------------------------------------------------------- | ------------------------------- | --------------------------- |
| [Hetzner CX23](https://www.hetzner.com/cloud/)                      | €5.99 excl. VAT                 | 2 vCPU, 4 GB, 20 TB traffic |
| Hetzner CX33                                                        | €8.99 excl. VAT                 | 4 vCPU, 8 GB, 20 TB traffic |
| [Amazon Lightsail](https://aws.amazon.com/lightsail/pricing/), 2 GB | $12                             | 2 vCPU, 3 TB traffic        |
| Amazon Lightsail, 4 GB                                              | $24                             | 2 vCPU, 4 TB traffic        |
| Amazon EC2                                                          | Billed per second while running | Plus address and disk       |

Traffic allowances and prices differ per region, and not every plan is sold in every location.

For one small server, a game host and a cheap cloud server cost about the same. The difference grows when you add servers: a 4 GB cloud machine can typically run two Trackmania servers for one price, if it has about 1.5 GB of free memory for each.

## Players per server

Some game hosts sell player slots, others sell memory and CPU. On your own server there are no slots: you set **Max Players** and **Max Spectators** yourself, and the Docker image starts at 32 of each.

The real limit is what the machine and its network can carry. We do not publish a benchmark, so we will not promise a number. A 2 vCPU plan is a sensible start for a small community server of 10 to 20 players. Watch the CPU graph during a busy evening and move up a plan if it stays high.

## What you control

| Topic                | Typical game host                    | Cloud server with TMControlPanel                        |
| -------------------- | ------------------------------------ | ------------------------------------------------------- |
| Root access          | Usually not                          | Yes                                                     |
| Server controller    | What the host offers or allows       | PyPlanet, EvoSC, MiniControl, ManiaControl, or your own |
| Servers per payment  | One per plan                         | As many as the machine holds, up to ten                 |
| Files and scripts    | Through the host's file panel or FTP | File manager in the browser, plus SSH                   |
| Public API, webhooks | Depends on the host                  | Built in                                                |
| Location             | The host's locations                 | Any region your provider sells                          |

Check the host's own feature list: some allow custom scripts and controllers, some restrict them.

## Effort

**Game host.** Order, paste your server login, start. The host updates the machine and often the game server. You are limited to what their panel offers.

**Cloud server with TMControlPanel.** The first setup takes some accounts: a cloud provider, an API token and your server login. After that the panel creates the machine, installs the server and opens the ports. About five minutes later it is connected. You still own the machine, so you are responsible for its bill and for what runs on it.

**Cloud server by hand.** You write the Docker setup, open the ports and apply updates yourself. It costs nothing extra and teaches you the most. The [setup guide](/guides/getting-started/trackmania-dedicated-server-setup) has the commands.

## Servers that only run sometimes

If you only play on match days, paying for a full month is waste. With TMControlPanel you have two options:

- **Amazon EC2 schedules and idle stop.** The machine starts in the windows you set and stops when nobody is on it. You pay for the hours it runs, plus about $3.65 a month for the address and $1.60 for the disk.
- **Match events.** The panel creates a machine shortly before a match, loads your maps and mode, and deletes it afterwards. This works with Hetzner, Lightsail and EC2 projects.

> [!WARNING]
> A powered off cloud server is not free everywhere. Hetzner and Lightsail keep billing until you delete the machine.

## Already have a VPS?

If you pay for a VPS that has spare capacity, you can register it in the panel and install a Trackmania server on it at no extra cost. It needs x86_64, Debian or Ubuntu, root SSH access and 2 GB of RAM. See [Use your own VPS](/guides/getting-started/own-vps).

## Questions to ask a game host

1. Can I use my own server login, and can I change it later?
2. Is the game server updated automatically after a Trackmania patch?
3. Which server controllers can I run, and do I get XML-RPC access?
4. Can I upload custom game mode scripts?
5. Where are the servers located?
6. What happens to my files when I cancel?

A host that gives you the XML-RPC address and password can also be managed from TMControlPanel. See [Add an existing server](/guides/getting-started/add-existing-server).

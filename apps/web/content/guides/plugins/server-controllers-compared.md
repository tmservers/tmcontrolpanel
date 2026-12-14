---
title: "Trackmania server controllers compared: PyPlanet, EvoSC, ManiaControl, MiniControl"
description: Compare the Trackmania server controllers PyPlanet, EvoSC, ManiaControl and MiniControl with TMControlPanel plugins, and pick one.
category: plugins
order: 1
updated: 2026-12-13
keywords:
  [
    trackmania server controller,
    pyplanet,
    evosc,
    maniacontrol,
    minicontrol,
    trackmania 2020 server controller,
  ]
related: [install-controller, first-party, chat-commands]
---

After reading this you know what each Trackmania server controller is, how actively it is developed, and which one fits your server. You need nothing to follow along. To run one, you need a [dedicated server](/guides/getting-started/trackmania-dedicated-server-setup) first.

## What is a server controller?

The Trackmania dedicated server runs maps and game modes. It does very little for players on its own. A server controller is a separate program that connects to the server over XML-RPC and adds things such as local records, map queues, admin commands and in-game widgets. Most controllers keep their data in their own database.

TMControlPanel is a web panel, not one of these controllers. It manages your server and has its own plugins. It can also manage a controller that runs next to your server.

## At a glance

Status as of December 2026. Check the project pages before you decide, because this changes.

| Controller   | Language             | License         | Status                                                    |
| ------------ | -------------------- | --------------- | --------------------------------------------------------- |
| PyPlanet     | Python               | GPL-3.0         | Maintained, releases in 2026                              |
| EvoSC        | PHP                  | CC BY-NC-ND 4.0 | Quiet, last image from March 2025                         |
| ManiaControl | PHP                  | GPL-3.0         | Original quiet, a community fork serves Trackmania (2020) |
| MiniControl  | TypeScript (Node.js) | GPL-3.0         | Maintained, last tagged release May 2025                  |

## PyPlanet

[PyPlanet](http://pypla.net/) is written in Python. It supports ManiaPlanet and Trackmania (2020). Features come as apps that you turn on or off, such as local records and rankings. It has its own admin levels: operator, admin and master admin.

Pick it if you want a widely known controller with many features out of the box, or if you want to write your own apps in Python.

## EvoSC

[EvoSC](https://github.com/EvoEsports/EvoSC) is written in PHP and supports TM² and Trackmania (2020). Features come as modules. It needs a MySQL or MariaDB database. Its README lists Time Attack, Rounds, Teams, Cup and Royal Time Attack as supported modes.

The latest changes on its main branch date from early 2025. It is still published as a Docker image, but do not expect quick fixes. Also check the license: it does not allow commercial use or sharing changed versions.

Pick it if you already run it, or like its interface.

## ManiaControl

[ManiaControl](https://github.com/ManiaControl/ManiaControl) is a PHP controller that comes from ManiaPlanet. The original repository sees little work. For Trackmania (2020) there is a community fork called [TrackManiaControl](https://git.virtit.fr/beu/TrackManiaControl), updated for newer PHP versions. TMControlPanel installs that fork, from the Docker image `amzgbeu/trackmaniacontrol`.

Plugins can be managed from an in-game window.

Pick it if you know it from ManiaPlanet and want the same way of working.

## MiniControl

[MiniControl](https://github.com/EvoEsports/minicontrol) is a newer, lightweight controller written in TypeScript. It supports Trackmania United Forever, ManiaPlanet and Trackmania (2020). A database is optional when you run it yourself. Features come as plugins. Its world records plugin needs a [Trackmania OAuth application](/guides/plugins/trackmania-oauth-app).

Pick it if you want something small, or you prefer to write plugins in TypeScript.

## TMControlPanel plugins

The panel has its own [plugins](/guides/plugins/first-party) for common needs: time attack leaderboard, live round timings, live ranking, records info, map info, pick and ban and match control, and more. You install them per server from a [marketplace](/guides/plugins/marketplace). They run in a sandbox with only the permissions you accept. They need no extra container or controller database, because the panel already stores records and maps. You can also [write your own](/guides/plugins/write-a-plugin) in TypeScript.

The panel also handles moderation commands such as `//skip` and `//kick` without any plugin. See [chat commands](/guides/plugins/chat-commands).

A plugin and a controller can do the same job. Plugins do not replace everything a mature controller offers. If you rely on a specific community app or module, keep the controller that has it.

## What TMControlPanel can manage per controller

The panel works on a controller that runs in Docker, over SSH. For all four it can show status, version and logs, and start, stop and restart the container. Settings, plugins and updates depend on the controller and on how it was set up.

| Controller   | Settings in the panel                                      | Turn on and off |
| ------------ | ---------------------------------------------------------- | --------------- |
| PyPlanet     | Admins and their level                                     | Apps            |
| EvoSC        | Admins, map cooldown, AFK timeout, join and leave messages | Modules         |
| MiniControl  | Admins, contact info, Trackmania API identifier and secret | Plugins         |
| ManiaControl | Master admins                                              | Plugins         |

- Settings and updates of PyPlanet, MiniControl and ManiaControl need the Docker Compose files the container was created with. Settings also need the variable names the panel's own setup uses. A controller you set up yourself may only show status, logs and power buttons.
- The panel can turn plugins on and off, but cannot change the settings of a single plugin.
- EvoSC and PyPlanet keep admins in their database, so the list includes admins added in game. MiniControl and ManiaControl only list admins from their configuration.
- Controllers that run directly on the host, outside Docker, are not supported.

See [the server controllers reference](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/server-controllers.md) for all details.

## Common questions

### Do I need a server controller at all?

No. A dedicated server runs fine without one. You miss the things players know from community servers, such as records widgets, map voting or queues. TMControlPanel plugins cover part of that.

### Can I use a controller and TMControlPanel together?

Yes. The panel connects to the dedicated server itself, next to the controller. By default it turns off its own chat commands that a linked controller also has. Panel plugins are not turned off automatically, so turn off the ones that overlap.

### Can I switch controllers later?

Yes, but records and other data do not move from one controller to another. Each controller has its own database. The panel keeps the old one, so you find your data again when you switch back.

### Does the game server restart when I change controller?

No. When the panel installs, switches or removes a controller, the game server keeps running.

## Which should you choose?

- **You want records, a map queue and a large feature set:** PyPlanet.
- **You want something small and new:** MiniControl.
- **You already know EvoSC or ManiaControl:** stay with it, but keep its maintenance status in mind.
- **You mostly need leaderboards, widgets and match tools:** try the panel plugins first, and add a controller only if something is missing.

Run one controller per server. Two controllers next to each other answer the same commands and draw over each other. Switching is possible from the panel, and each controller it installs keeps its own database. See [install a server controller](/guides/plugins/install-controller).

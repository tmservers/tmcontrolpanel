---
title: How to install Trackmania server plugins from the marketplace
description: Browse, install, configure and update plugins for your Trackmania server in TMControlPanel, and understand the permissions they ask for.
category: plugins
order: 4
updated: 2026-12-13
keywords:
  [
    trackmania server plugins,
    trackmania server widgets,
    tmcontrolpanel marketplace,
  ]
related: [first-party, chat-commands, write-a-plugin]
---

At the end you have a plugin running on your server, with the settings you want. You need a server in the panel and the **Admin** role on it, directly or through a group.

Plugins add widgets, windows, chat commands and automation. They run inside the panel's GBX service, not on your game machine, so there is nothing to install on the server itself.

## Browse the marketplace

1. Open **Plugins** in the sidebar.
2. On the **Marketplace** tab, use **Search plugins**, or filter by game mode.
3. Choose a plugin to see its description, screenshots, **Permissions**, **Details** (game modes, chat commands, size) and **Versions**.

Marketplace plugins are reviewed through pull requests on a public registry. Each plugin page can link to its source and to a report form.

## Install a plugin

1. On the plugin page, choose **Install**.
2. Pick the **Server** and the **Version**.
3. Read the list under **This version can**.
4. Tick **I trust … with these permissions** and choose **Install**.

You can also install from the server: open **Server → Plugins**, pick a plugin in the list on the **Plugins** tab and choose **Install**.

A plugin only runs when it is turned on and the current game mode is one it supports. A time attack plugin, for example, stays quiet during Rounds.

## Permissions a plugin asks for

A plugin can only do what you accept at install.

| Permission               | What it allows                                                                       | Risk   |
| ------------------------ | ------------------------------------------------------------------------------------ | ------ |
| In-game interface        | Widgets, windows and buttons. Their scripts run in players' games and can open links | Medium |
| Send chat messages       | Messages to everyone or one player                                                   | Low    |
| Storage                  | Keep its own data for this server                                                    | Low    |
| Read records / Read maps | Read records and maps stored by the panel                                            | Low    |
| Change maps              | Add and remove maps, skip, restart or jump                                           | Medium |
| Moderate players         | Kick, ban, force to spectator, edit black list and guest list                        | High   |
| Control the match        | Pause, change the mode script and settings, set points                               | High   |
| Notify admins            | Send panel notifications to server admins                                            | Low    |
| Nadeo leaderboards       | World records, personal bests and account names through the panel's Nadeo account    | Low    |
| List server files        | See mode script and map names, not their contents                                    | Low    |
| Web requests to a host   | HTTPS requests to that host only                                                     | Medium |

> [!WARNING]
> Plugins with the in-game interface permission run ManiaScript in your players' game clients. Install plugins from authors you trust.

## Configure a plugin

1. Open **Server → Plugins**.
2. On the plugin card, choose **Configure**. The button only shows for plugins that have settings.
3. Change the fields and save. Settings apply right away, without a restart.

You can export the settings as JSON. Fields marked as secret, such as API keys, are masked and left out of exports.

To turn a plugin off without losing its settings, clear the checkbox next to its name. **Reload plugins** restarts the plugins of this server.

## Update or roll back

The panel never updates a plugin on its own.

1. Open **Server → Plugins** and choose **Check for updates**.
2. Choose **Update** on a plugin card, or **Update all**.

An update that asks for new permissions must be accepted again, so update such plugins one by one. New permissions are marked **New**. To go back, choose **Versions** and pick another version.

## Uninstall

Choose the trash icon on the plugin card. This removes the plugin from that server, together with its settings and stored data.

## Withdrawn and misbehaving plugins

- If a version is withdrawn from the marketplace, the panel turns it off on every server within 30 minutes and tells the admins why. Install another version to use it again.
- A plugin that crosses its limits for memory or processing time is turned off and the admins get a notification.

## Private plugins

You can upload your own plugin on **Plugins → Uploaded** with **Upload plugin**. This needs the `plugins:upload` permission. Uploaded plugins are not reviewed, run in the same sandbox, and only you can install them, on servers you are an admin of. See [write your first plugin](/guides/plugins/write-a-plugin).

Operators of a self-hosted panel can read how the marketplace works, or run their own, in the [marketplace reference](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/plugin-marketplace.md).

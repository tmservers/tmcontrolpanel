---
title: How to disable built-in chat commands on a Trackmania server
description: The list of TMControlPanel chat commands, who can use them, and how to turn them off so a server controller does not answer twice.
category: plugins
order: 6
updated: 2026-12-13
keywords:
  [
    trackmania server commands,
    trackmania chat commands,
    trackmania //skip,
    disable chat commands,
  ]
related: [install-controller, first-party, server-controllers-compared]
---

At the end only the chat commands you want are answered by the panel. You need the **Admin** role on the server, and the server must be connected to the panel.

## Commands players can use

| Command        | What it does                                                           |
| -------------- | ---------------------------------------------------------------------- |
| `/help`        | Lists the native commands and plugins, or a plugin's help              |
| `/version`     | Shows the panel version                                                |
| `/commands`    | Opens a window with every command you can use                          |
| `/uptime`      | Service uptime and server connection time                              |
| `/status`      | Connection state, game mode and player count                           |
| `/plugins`     | Installed plugins, versions and state                                  |
| `/ping`        | Response time of the dedicated server                                  |
| `/sysinfo`     | Runtime, memory and CPU load (server admins only)                      |
| `/diagnostics` | Checks database, Redis and the server connection (server admins only)  |
| `/game`        | Opens the window for maps and the mode script (server admins only)     |
| `/co`, `/co+`  | Codriver, the experimental AI assistant. `/ai` and `/ai+` are the same |
| `/feedback`    | Adds a note to your latest Codriver request                            |

The Codriver commands only work when the panel has [Codriver](/guides/integrations/codriver) set up.

## Staff commands

These start with two slashes. They work without any plugin.

| Command                              | What it does                   | Role      |
| ------------------------------------ | ------------------------------ | --------- |
| `//skip`                             | Skips to the next map          | Moderator |
| `//res`                              | Restarts the current map       | Moderator |
| `//pause`, `//unpause`               | Pauses or resumes the match    | Moderator |
| `//endround`                         | Ends the current round         | Moderator |
| `//kick <login> [reason]`            | Kicks a player                 | Moderator |
| `//mute <login>`, `//unmute <login>` | Hides or shows a player's chat | Moderator |
| `//spec <name or login>`             | Moves a player to spectator    | Moderator |
| `//ban <login> [reason]`             | Bans until the server restarts | Admin     |
| `//unban <login>`                    | Lifts a ban                    | Admin     |

Admins can also use every Moderator command. Roles are the panel's roles on the server, see [permissions](/guides/managing/permissions).

## Turn commands off

1. Open **Server → Settings**.
2. Clear **Avoid Duplicate Commands**. This unlocks the list below it.
3. Pick the commands in **Disabled Chat Commands**.
4. Choose **Save**.

The panel now ignores those commands in chat. Buttons and the API of the panel keep working. Plugins and server controllers that have the same command still answer it.

The setting **Enable Help Command** turns the answer to `/help` on or off.

## Avoid double answers with a controller

A server controller sees the same chat messages. A shared command such as `//skip` would run twice. With **Avoid Duplicate Commands** on, which is the default, the panel turns off its own copy of commands that the linked controller has.

| Controller   | Panel commands turned off                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| PyPlanet     | `/help`, `/version`, `//ban`, `//endround`, `//kick`, `//mute`, `//pause`, `//res`, `//skip`, `//unban`, `//unmute`, `//unpause` |
| EvoSC        | `/help`, `/version`, `//ban`, `//endround`, `//kick`, `//mute`, `//res`, `//skip`, `//unmute`                                    |
| MiniControl  | `/help`, `/version`, `//ban`, `//kick`, `//res`, `//skip`, `//unban`                                                             |
| ManiaControl | `/help`, `/version`, `//ban`, `//endround`, `//kick`, `//mute`, `//res`, `//skip`, `//unban`, `//unmute`                         |

Choose the list yourself when:

- the controller is not [linked](/guides/plugins/install-controller) to the panel, so the panel cannot know about it;
- you installed extra apps, modules or plugins with commands the panel also has;
- you stopped the controller, or turned off the part with a command, and want the panel's command back.

> [!NOTE]
> Who may use a command depends on who answers it. A controller checks its own admins, not the panel's roles.

## Plugin commands

Plugins add their own commands, such as `/admin` or `/matchstart`. The list above does not affect them. To remove one, turn the plugin off on **Server → Plugins**. See [first-party plugins](/guides/plugins/first-party).

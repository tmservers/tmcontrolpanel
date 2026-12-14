---
title: Which official TMControlPanel plugins can you add to a Trackmania server?
description: What every official TMControlPanel plugin adds in game, from leaderboards and records widgets to pick and ban and eCircuitMania.
category: plugins
order: 5
updated: 2026-12-13
keywords:
  [
    trackmania leaderboard widget,
    trackmania pick and ban,
    trackmania records widget,
    ecircuitmania,
    trackmania server plugins,
  ]
related: [marketplace, chat-commands, server-controllers-compared]
---

After reading this you know what each official plugin does, so you can pick the ones for your server. To install them you need the **Admin** role on the server. See [install plugins from the marketplace](/guides/plugins/marketplace).

Install a plugin, turn it on, and it appears in game. Most can be configured with **Configure** on **Server → Plugins**.

## Admin Help

Lets players call an admin. It shows a small button, and adds `/admin <message>`. Server admins get a notification in the panel, and the player gets a confirmation in chat.

## eCircuitMania

Sends round results to eCircuitMania while recording is on. Sending every finish is optional and off by default. Open the window with `/ecm` or its button. There you enter the match ID and token as the API key, start recording and correct the round number.

> [!WARNING]
> If the **Editors** setting is empty, every player can open the window, see the API key and change the recording. Add your own login to **Editors**.

## Live Ranking

A widget with the current points standings during a match. Runs in Rounds, Cup, Reverse Cup and Teams.

## Live Round

A widget with live timings of the current round, with the world record and local record for comparison. Runs in Rounds, Cup, Reverse Cup and Teams. It hides the game's own small scores table by default. You can set the number of rows, show points or a finish flag, and change the local record label.

## Map Info

A widget with the name and author of the current map. It slides away while you drive.

## Match

Runs a match from chat: starting and stopping it, pausing, a lobby and a pick and ban phase.

| Command              | What it does                                |
| -------------------- | ------------------------------------------- |
| `/matchstart`        | Starts the match                            |
| `/matchstop`         | Stops the match and returns to the lobby    |
| `/pause`, `/unpause` | Pauses or resumes, in modes that support it |
| `/pickban`           | Starts the pick and ban phase               |
| `/lobby`             | Loads the lobby map and script              |
| `/setseeds`          | Sets the seeds for the pick and ban order   |

Only logins listed in the plugin's **Admins** setting can use these commands. A panel role is not enough. You also set the match script, maps, lobby, teams or players, the pick and ban order and a turn timeout. With Trackmania Events connected, teams, seeding, maps and order can be imported. See [run a tournament](/guides/events/run-a-tournament).

## Player Info

A widget about the player you are spectating: name, personal best, and optionally their device and camera, which you fill in under the plugin's settings.

## Records Info

A widget with the world record and the server's local record of the current map. It slides away while you drive.

## Time Attack Active Runs

A widget with the players who are still driving a run. Time Attack only.

## Time Attack Leaderboard

A widget with the time attack leaderboard of the current map. Time Attack only.

## More from the TMControlPanel team

These are also in the official marketplace.

- **Local Leaderboard:** the server's local records for the current map, fastest first, in every game mode. It hides the game's own records widget by default.
- **Scoreboard:** replaces the game's scoreboard with a themed one that shows ranks, flags, points or times, teams and round progress. Clicking a row spectates that player.
- **Team Score:** a head-to-head scoreboard for Teams mode, with optional team names, colors and logos. It can move listed players to their team.
- **Openplanet Control:** checks players' Openplanet signature mode and version, and can warn, force to spectator or kick. The game client reports this itself, so treat it as a rule check, not as anti-cheat.

The marketplace changes over time. Its **Versions** list and each plugin's page show the current details.

## Avoid doubles

A server controller may show a records widget or answer `/pause` too. Turn off one of the two. See [chat commands](/guides/plugins/chat-commands).

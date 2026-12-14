---
title: How to watch a Trackmania server match live and see results
description: Follow rounds, checkpoints, scores and chat in your browser, control warm-up and pause, and export recorded match results and server records.
category: managing
order: 4
updated: 2026-12-13
keywords:
  [trackmania live ranking, trackmania match results, trackmania server records]
related: [status-pages, players, game-settings]
---

This guide shows you how to follow a match live, step in as a referee, and find results afterwards. Any role on the server, including **Member**, can watch and read records. Controlling the match needs **Moderator** or **Admin**.

## Watch a match live

Open your server and choose **Live**. The page updates on its own and shows:

- the current round, with each player's time and checkpoints passed, plus warm-up and pause state;
- scores for the mode being played: time ranking, round points, team scores or knockout status;
- **Rankings** with team, points and best time;
- the current map, mode and author time;
- the chat.

For points-based modes, the page also shows limits such as the points limit, rounds limit, map limit and number of winners.

> [!NOTE]
> The live view connects from your browser to the panel's game service. If it stays empty on a self-hosted panel, the WebSocket address is usually not reachable from your browser.

## Control the match

Moderators and admins get extra controls:

- **Pause** and **Resume**, when the mode supports pausing.
- **End Warmup Round** and **End Warmup** during warm-up.
- **Set Match Points** in a player's action menu under **Rankings**.
- **Set Team Map Points** and **Set Team Match Points** in the team actions menu for team modes.
- Type in the chat box and press **Send message** to talk to everyone on the server.

To skip or restart a map, use the controls on the **Game** page. See [Add and manage maps](/guides/managing/maps).

## Find match results

The panel records rounds and finishes while it is connected. Open **Records**.

### Matches

The **Matches** tab lists each recorded match with **Map**, **Mode**, **Records** and **Created At**. Use the row's **Actions** menu:

- **View details**: the times and results, per round where the mode has rounds.
- **Export to CSV**: download the match for a spreadsheet or results post.
- **Delete match**: **Moderator** or **Admin** only. This cannot be undone from the panel.

### Map records

The **Maps** tab lists the maps played on the server with the number of records and the **Local Record**. **View details** shows every record set on that map.

**Export Records** on either tab downloads the server's records as a JSON file.

> [!NOTE]
> Results only exist for the time the panel was connected to your server. Anything driven while it was offline is not recorded.

## Send results to eCircuitMania

Server admins can send a match from its details with **Send to eCircuitMania**. The dialog shows the eCircuitMania plugin's API key as an editable default and asks for a round number.

## Keep a raw event archive

If you need every event, for example to check a disputed finish, the panel can archive the raw callbacks your server sends.

1. The panel operator sets up the archive storage on the game service. This is a Cloudflare R2 bucket. See [the event archive documentation](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/event-archive.md).
2. A server **Admin** opens **Settings** and turns on **Record Events**, then presses **Save**.

The archive is off by default. There is no viewer for it in the panel: the operator reads the files from the bucket.

> [!WARNING]
> The archive can contain chat, player logins and account IDs. Turn it on only if you need it, and tell your players.

## Share results publicly

To show the current map, live leaderboard, recent matches and server records to people without an account, enable a [public status page](/guides/managing/status-pages).

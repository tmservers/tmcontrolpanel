---
title: How to change the game mode and settings on a Trackmania server
description: Switch between Time Attack, Rounds, Cup and Knockout, edit mode script settings, and set the server name, password and player limits.
category: managing
order: 2
updated: 2026-12-13
keywords:
  [
    trackmania server settings,
    trackmania game mode,
    trackmania server password,
    trackmania script settings,
  ]
related: [maps, live-matches, snapshots]
---

This guide covers the game mode, the mode's own settings and the general server options such as name, password and player limits. You need a connected server. Game mode and script settings need a **Moderator** or **Admin** role. The **Settings** page needs **Admin**.

## Switch the game mode

1. Open your server and choose **Game**.
2. On the **Map Rotation** tab, pick a script under **Script Name**.
3. Press **Load Script**.

The server switches scripts on the next map. Restart or skip the current map if you do not want to wait.

The common Nadeo scripts are:

| Mode        | Script                                       |
| ----------- | -------------------------------------------- |
| Time Attack | `Trackmania/TM_TimeAttack_Online.Script.txt` |
| Rounds      | `Trackmania/TM_Rounds_Online.Script.txt`     |
| Cup         | `Trackmania/TM_Cup_Online.Script.txt`        |
| Knockout    | `Trackmania/TM_Knockout_Online.Script.txt`   |
| Teams       | `Trackmania/TM_Teams_Online.Script.txt`      |
| Laps        | `Trackmania/TM_Laps_Online.Script.txt`       |

The dropdown shows the scripts available on your server.

## Edit mode settings

1. On **Game**, open the **Script Settings** tab. It shows the settings of the mode that is loaded now.
2. Change the values.
3. Press **Save**.

If you just switched modes, wait until the new script is loaded, then set its values. The tab updates when the mode changes.

Settings names start with `S_`. The ones you will use most:

- `S_TimeLimit`: time limit per map.
- `S_PointsLimit`: points needed to finish a match.
- `S_RoundsPerMap`: rounds played on each map.
- `S_MapsPerMatch`: number of maps in a match.
- `S_WarmUpNb` and `S_WarmUpDuration`: warm-up count and length.
- `S_FinishTimeout`: how long others have after the first player finishes.
- `S_ForceLapsNb`: forced number of laps.

Not every mode has every setting. Read the description shown under each field.

## Show opponents

On **Game**, **Map Rotation**, **Show Opponents** sets how many opponents players see. `0` means no override, `1` shows all, and any higher number shows that many. **Show All** and **Reset** fill in `1` and `0`. Press **Save**.

## Make your own script preset

**Advanced** has a **Script Generator** tab (**Admin** only). Pick an **Original Script Name**, give a **Script Name**, change the settings you want, add custom ones with **Add Custom Setting** and press **Generate Script**. The script is saved under `Scripts/Modes` on the server, so you need a file manager.

The panel recognises the mode from the script name. Keep a type word such as `timeattack`, `cup` or `knockout` in the name, or it is treated as Rounds in the panel.

## Server name, password and limits

Open **Settings** (**Admin**), change the fields and press **Save**.

- **Server Name** and **Server Comment**: what players see in the server list.
- **Server Password**: required to join as a player. Leave empty for a public server.
- **Server Password Spectator**: the password for spectators.
- **Max Players** and **Max Spectators**: `0` means unlimited.
- **Keep Player Slots**: reserves slots used by spectators, so players can still join up to the player limit.
- **Server Visibility**: **Visible**, **Hidden** or **Hidden from nations**. Hidden servers are left out of the public list, but players can join through a direct link.
- **Call Vote Timeout** and **Call Vote Ratio**: how long votes last and how many yes votes they need.

The same page also has **Allow Map Download**, **Auto Save Replays**, **Horns**, **Service Announcements**, **Download Rate**, **Upload Rate** and **Profile Skins**. It also holds the panel options **Chat Log**, **Chat Log Retention** and **Record Events**.

> [!TIP]
> Use the **Join link** on the **Advanced** page to invite players to a hidden server.

## Undo a change

Take a [snapshot](/guides/managing/snapshots) before a big change. It stores the server settings, mode settings and map list, but not passwords. Keep your passwords somewhere safe.

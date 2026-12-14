---
title: How to add and manage maps on a Trackmania server
description: Add maps to your Trackmania server from files, Trackmania Exchange or Nadeo campaigns, then reorder them, save match settings and use the jukebox.
category: managing
order: 1
updated: 2026-12-13
keywords:
  [
    trackmania server maps,
    trackmania exchange server,
    trackmania match settings,
    trackmania jukebox,
  ]
related: [game-settings, files, snapshots]
---

This guide shows you how to fill your server's map list, change the order, save it as a match settings file and queue maps with the jukebox. You need a server that is connected to TMControlPanel and a **Moderator** or **Admin** role on it, either on the server itself or through a group. Uploading your own files needs **Admin**.

## What needs a file manager

Some steps need access to the server's files. TMControlPanel gets that through a file manager running next to the dedicated server, set up per server. Without it, you can still reorder, remove and jump between the maps that are already in the list. You cannot browse local map files or download new ones. See [Files on your server](/guides/managing/files).

## Upload your own maps

1. Open your server and choose **Files** (**Admin** only).
2. Go to the `Maps` folder under `UserData`.
3. Press **Upload**, or drag your `.Map.Gbx` files onto the page.
4. Open **Maps** and stay on the **Server Maps** tab.
5. In the table of local maps below the map list, find your map and use its **Actions** menu to choose **Add map**.

The local maps table shows **Folder**, **File Name**, **Map Name** and **Author**, and you can filter it. **Add All Maps** adds every map that matches the current filter, so filter on a folder name first if you only want one pack.

> [!NOTE]
> Uploading a file does not put it in the rotation. The map list is what the server plays.

## Import maps from Trackmania Exchange

1. Under **Maps**, open **TMX**.
2. Pick the **Maps** tab for single maps or **Mappacks** for packs.
3. Search by map name or author.
4. Press **Add to Server** to download the map and add it to the list, or **Download** to only save the file.

Downloads land in the `Maps/Downloaded` folder. Mappacks get their own subfolder.

## Add campaigns, Track of the Day and club maps

Open **Maps** and then **Nadeo**. The tabs are:

- **Track of the Day**
- **Seasonal Campaigns**
- **Weekly Shorts**
- **Club Campaigns**
- **Clubs**

Open a campaign, room or day and add the whole set or single maps to the server. This needs the panel operator to have Nadeo API access configured and a working file manager.

## Reorder and remove maps

On **Maps**, **Server Maps** tab:

1. Drag maps into the order you want.
2. Press **Save**. Nothing changes on the server until you do.

The other buttons:

- **Refresh** reloads the list from the server.
- **Randomize** shuffles the order. Press **Save** to keep it.
- **Reset** undoes your unsaved changes.
- **Remove All** removes every map except the last one, so the server does not crash on an empty list.

To remove one map, use its **Actions** menu and choose **Remove map**. This takes it out of the list. The file stays on the server.

The panel takes an automatic [snapshot](/guides/managing/snapshots) before bulk changes such as removing several maps or reordering the list, so you can go back.

## Save and load match settings

A match settings file stores the map list together with the game mode settings. Use one per event, for example one for a weekly cup and one for casual Time Attack.

1. Open **Game** and stay on the **Map Rotation** tab.
2. In **Match Settings**, pick a file or type a new name ending in `.txt`.
3. Press **Save** to write the current setup, or **Load** to switch to a saved one.

These files live in `Maps/MatchSettings` on the server.

The **Playlist** field next to it takes the path of a match settings file, relative to the `Maps` folder. **Append** adds its maps to the end of the list and **Insert** adds them into the list. Maps already in the list are skipped.

To load a file at a set time, use a [scheduled task](/guides/managing/scheduled-tasks).

## Skip, restart and jump to a map

On **Game**, **Map Rotation**, the map carousel has **Previous**, **Restart**, **Next** and **Jump to Map**. These act on the live server immediately, so warn your players first.

## Queue maps with the jukebox

The jukebox sets which maps play next without changing your map list.

1. Open **Maps** and the **Jukebox** tab.
2. In the map table, use a map's **Actions** menu and choose **Add map to jukebox**.
3. Drag entries to change their order, then press **Save**.

At the end of each map, the first jukebox entry becomes the next map and leaves the queue. **Clear** empties the queue.

> [!WARNING]
> If another server controller such as PyPlanet or EvoSC runs on the same server, its jukebox can conflict with this one. Pick one.

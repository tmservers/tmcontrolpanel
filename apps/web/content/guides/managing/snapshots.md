---
title: How to back up and restore Trackmania server settings
description: Save your Trackmania server's settings, mode, map list and plugin configuration as a snapshot, then compare, restore or clone it to another server.
category: managing
order: 7
updated: 2026-12-13
keywords:
  [
    trackmania server backup,
    trackmania server settings restore,
    copy trackmania server configuration,
  ]
related: [game-settings, maps, files]
---

At the end of this guide you can return your server to a known good setup, or copy that setup to another server. You need an **Admin** role on the server, directly or through a group.

## What a snapshot holds

- **Server settings**, without passwords.
- **Mode and mode settings**: the mode script and its settings.
- **Map list**, in its current order.
- **Plugin settings**: which plugins are enabled, their configuration and version.

A snapshot is a configuration record, not a full server backup. It does not contain map files, script files, player lists or recorded results. Keep copies of your own maps and scripts, for example by downloading them from [the file manager](/guides/managing/files).

## Take a snapshot

1. Open your server and choose **Snapshots**.
2. Press **Take snapshot**.
3. Enter a **Name** that says why, such as `before cup night`.

Take one before you change modes, edit many settings or try a new plugin.

## Automatic snapshots

The panel takes its own snapshot before changes that are hard to undo:

- adding or removing more than one map;
- reordering the map list;
- uploading a campaign or event pack;
- loading match settings or appending or inserting a playlist;
- restoring or cloning a snapshot.

This happens for changes made in the panel, the public API, Codriver and scheduled tasks. To avoid duplicates, only one automatic snapshot is taken per minute. The panel keeps the newest 25 automatic snapshots per server.

## Compare versions

To see what changed, press **Compare**, pick a **From** and a **To** version and read the differences. You can compare two snapshots, or a snapshot with the current configuration. A row's **Compare with current** action does the second one directly. Secret plugin settings show as `[redacted]`.

**View** in the row menu shows everything a snapshot contains.

## Restore

1. In the snapshot's row menu, choose **Restore**.
2. Pick the sections or changes you want to apply.
3. Confirm.

Your current setup is saved first, so you can undo the restore.

Things to know:

- Plugins that are installed but not in the snapshot are disabled. Nothing is installed or uninstalled.
- If the restore changes the mode script, the server switches scripts on the next map. Restore the mode settings again after the switch.
- Maps whose files are no longer on the server are reported. Add the files and restore again.

## Clone a setup to another server

1. In the row menu, choose **Clone to server**.
2. Select the target. You must be an admin of that server too.
3. Choose what to copy and review the changes.
4. Confirm.

The target keeps its own passwords, and its current setup is snapshotted first. This is a quick way to set up a second server for the same event.

> [!NOTE]
> Map files are not copied between servers. Make sure the target has the same maps, or it will report them as missing.

## Delete

**Delete** in the row menu removes a snapshot. Saved snapshots stay visible while the server is offline.

Creating, restoring, cloning and deleting snapshots are all written to the audit log.

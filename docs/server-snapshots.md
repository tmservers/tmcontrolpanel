# Server configuration snapshots

A snapshot saves a server's configuration so you can compare it with another configuration or restore selected sections. Find snapshots under **Server → Snapshots**.

## What a snapshot contains

- **Server settings**, excluding passwords.
- **Game settings:** the mode script and its settings.
- **Maps:** the map list in its current order.
- **Plugins:** enabled state, configuration, and version. Snapshots do not install or uninstall plugins.

## Create and compare snapshots

Server admins and group server admins can create, compare, restore, and clone snapshots. Choose **Take snapshot** and enter a name to save the current configuration.

Compare two saved snapshots, or compare a saved snapshot with the server's current configuration. Secret plugin settings appear as `[redacted]` in comparisons.

## Restore a snapshot

Choose a snapshot, select the sections to restore, and confirm. The panel first saves the current setup as an automatic snapshot. Plugins installed on the server but absent from the snapshot are disabled; plugins are not installed or uninstalled. If restoring a different mode script, the server switches scripts on the next map, so restore the mode settings again after that switch. Maps whose files are missing on the server are reported.

## Clone to another server

Clone a snapshot onto another server that you administer. The target server's passwords are kept. The target's current configuration is saved as an automatic snapshot before cloning.

## Automatic snapshots

The panel takes a snapshot before bulk changes that can be difficult to undo: adding or removing more than one map, reordering the map list, bulk uploading map files (such as campaigns or TMX events), loading match settings, appending or inserting a playlist, restoring a snapshot, or cloning one onto a server. These snapshots are taken through every entry point, including the public API, Codriver, and scheduled tasks.

An automatic snapshot is skipped if another automatic snapshot was taken less than a minute earlier. The panel keeps up to 25 automatic snapshots per server, removing older ones as needed.

## Audit log

Snapshot actions are recorded as `server.snapshots.create`, `server.snapshots.restore`, `server.snapshots.clone`, and `server.snapshots.delete`. Restoring plugin state is recorded as `server.plugins.restore`.

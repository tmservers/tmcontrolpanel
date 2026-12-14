---
title: How to kick, ban and blacklist players on a Trackmania server
description: Manage players on your Trackmania server with kicks, bans, the blacklist and guest list, shared group bans across servers, and the chat log.
category: managing
order: 3
updated: 2026-12-13
keywords:
  [
    trackmania ban player,
    trackmania server blacklist,
    trackmania guest list,
    trackmania server admin,
  ]
related: [permissions, live-matches, game-settings]
---

This guide shows you how to remove troublemakers, keep a permanent blacklist, invite guests, share bans across several servers and search chat. You need a **Moderator** or **Admin** role on the server. Group bans need a group **Admin** or **Moderator** role, or panel admin.

## Kick, spectate or ban a connected player

1. Open your server and choose **Players**.
2. On the **Players** tab, find the player. The table shows **Nickname**, **Login**, **Team** and **Spectator Status**.
3. Open the row's **Actions** menu and pick an action.

The actions are:

- **View profile**: the player's profile in the panel.
- **View chat**: the player's recent messages, if the chat log is on.
- **Add to guestlist** and **Remove from guestlist**.
- **Force spectator**: moves the player out of the game without removing them.
- **Kick**: removes the player. They can rejoin.
- **Ban**: removes the player and adds them to the ban list.
- **Blacklist**: adds the player to the blacklist.

Each destructive action asks you to confirm.

## Ban list, blacklist and guest list

These are the dedicated server's own lists, and they apply to this server only.

### Banlist

The **Banlist** tab shows banned players. Unban someone from their **Actions** menu, or press **Clear Banlist** to remove everyone. The tab has no option to save the list to a file.

### Blacklist

The **Blacklist** tab shows blacklisted players. You can save the list to a file on the server and load it back:

1. Enter a file name such as `blacklist.txt`.
2. Press **Save** after you change the list.
3. Press **Load** to restore it, for example after the dedicated server restarted.

**Clear Blacklist** empties it.

> [!TIP]
> For bans that must survive restarts, use the blacklist and save it to a file.

### Guestlist

The **Guestlist** tab works the same way, with **Load**, **Save** and **Clear Guestlist**. Add guests from the **Actions** menu of a connected player.

## Ban players across all your servers

If your servers are in a [group](/guides/managing/permissions), you can keep one shared ban list.

1. Open **Admin**, then **Groups**.
2. Open the group's row menu and choose **Bans**.
3. Enter a **Login** or account ID. Add a **Reason** and an **Expires** date if you want. Leave **Expires** empty for a permanent ban.
4. Press **Add ban**.

The panel then:

- kicks the player when they join any server in the group, with a message that names the group, reason and expiry;
- kicks them right away if they are already connected;
- records who added the ban and when.

Adding a ban for someone already listed replaces the reason and expiry. To lift a ban, use **Unban** on its row.

**Export** downloads the active bans as a JSON file. **Import** loads a file in the same format, up to 5,000 entries. Expired entries and players already banned in the group are skipped. Use this to share a ban list with another community.

> [!WARNING]
> Group bans are checked by the panel's game service. If it cannot reach the database, the player is let in. Group bans are also separate from each server's own ban list and blacklist.

## Read and search chat

Chat is only stored after you turn it on.

1. Open **Settings** for the server (**Admin** only).
2. Turn on **Chat Log**.
3. Set **Chat Log Retention** in days, from 1 to 365. The default is 30.
4. Press **Save**.

Then open **Players** and the **Chat** tab. Search by text, **Player login** and a **From** and **To** time.

Messages starting with `/` are not stored, and long messages are cut at 1,000 characters. Old messages are deleted even if you turn the log off again. Tell your players that chat is stored.

## Audit trail

The panel records player actions, such as blacklist and guest list changes and group ban changes, in its audit log. If you run a team of moderators, give each person their own account so you can see who did what.

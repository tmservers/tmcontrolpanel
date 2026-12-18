---
title: How to give others admin access to your Trackmania server
description: Give friends, moderators and league staff access to one Trackmania server or a whole group of servers, without making them a full panel admin.
category: managing
order: 10
updated: 2026-12-18
keywords:
  [
    trackmania server admin rights,
    trackmania server moderator,
    trackmania server permissions,
  ]
related: [players, snapshots, status-pages]
---

At the end of this guide your team can manage the servers they need and nothing more. To edit a group you need to be its group **Admin** or have the `groups:edit` permission. To edit a server's users you need to be that server's **Admin** or have `servers:edit`. A panel admin can do both. Each person must have signed in to the panel once before you can pick them.

## The three server roles

| Role      | Can do                                                                                                                                                                                                               |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Member    | See the server, watch **Live**, read **Records**.                                                                                                                                                                    |
| Moderator | Everything a member can, plus **Players**, **Maps**, **TMX**, **Nadeo**, game and script settings, and live match controls.                                                                                          |
| Admin     | Everything a moderator can, plus **Settings**, **Plugins**, **Advanced**, **Files**, **Snapshots**, **Scheduled tasks**, **Health watchdog**, **Server controller**, **Status page**, **Webhooks** and **API Keys**. |

A role applies only to the servers it was given on. A moderator of one server has no access to your other servers.

Moderators and admins also get staff chat commands in-game. Moderators can use `//skip`, `//res`, `//pause`, `//unpause`, `//endround`, `//kick`, `//mute`, `//unmute` and `//spec`. Admins can also use `//ban` and `//unban`.

Only a direct server **Admin** can change who has access to a server or delete it. An admin through a group cannot.

> [!TIP]
> When you pick a role in the panel, press **What can each role do?** for a quick overview.

## Give access with a group

A group bundles servers with the people who manage them. It is the best way for a team or league, and group servers appear in the server switcher.

1. Open **Admin**, then **Groups**.
2. Add a group (this needs the `groups:create` permission) or edit one.
3. Fill in **Group Name**.
4. Pick the **Servers**.
5. Press **Add Member**, search for the user and choose **Admin**, **Moderator** or **Member**.
6. Save.

The role applies to every server in the group. One person can have different roles in different groups.

Two group options matter:

- **Public Group**: makes the group visible to all users.
- **Share Records**: shares local records across the group's servers.

Group admins and moderators can also manage a [shared ban list](/guides/managing/players) for the group.

## Give access to one server

1. Open **Admin**, then **Servers**.
2. Edit the server.
3. Press **Add User**, pick the person and their role.
4. Save.

This grants the same rights as above, for that server only.

> [!TIP]
> If the person should pick the server from the server switcher, put it in a group with them. A group with a single server works fine.

## Panel-wide permissions

Panel permissions are separate from server roles. They cover tasks such as adding servers, managing users or reading the audit log.

1. Open **Admin**, then **Users**.
2. Edit a user.
3. Pick **Permissions**, for example `servers:create` to let them add servers.
4. Save.

**Roles** under **Admin** are named permission sets. Create one, then use **Role preset** and **Apply** on a user to copy its permissions. You can only grant or remove permissions that you have yourself.

**Admin access** gives every permission on every server. Give it only to people who run the panel.

## Cloud projects

Managing the machines behind your servers is separate again: users get an **Admin** or **Moderator** role on the cloud project itself. A server admin without a project role cannot reboot or delete the machine.

## Good habits

- Give each person their own account. The audit log then shows who did what.
- Use **Moderator** for match referees and chat moderators. They do not need to touch settings or files.
- Remove people from groups when they leave. API keys stop working when their creator is no longer an admin of the server or group, so replace keys used by bots.

> [!NOTE]
> Self-hosted panels set the first admins with `DEFAULT_ADMINS` and default permissions for new users with `DEFAULT_PERMISSIONS`. See [the README](https://github.com/tmservers/tmcontrolpanel#permissions).

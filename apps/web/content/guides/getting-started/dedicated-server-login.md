---
title: How to get a Trackmania dedicated server login
description: Create a Trackmania dedicated server login and password, understand which password goes where, and fix a lost password or a wrong login.
category: getting-started
order: 3
updated: 2026-12-13
keywords:
  [
    trackmania dedicated server login,
    trackmania server password,
    trackmania server account,
  ]
related: [trackmania-dedicated-server-setup, create-a-server, troubleshooting]
---

At the end of this guide you have a server login and password for your Trackmania dedicated server. You need them before you can put any server online, whether you host it yourself, rent it or use a panel.

You need a Ubisoft account that you play Trackmania with. Creating a server login costs nothing.

## What a server login is

A dedicated server signs in to Nadeo with its own account. That account is the **server login**, sometimes called a server account or masterserver account. It is not your own Ubisoft login, and you never give a server your Ubisoft password.

## Create a server login

1. Open [trackmania.com/player/dedicated-servers](https://www.trackmania.com/player/dedicated-servers).
2. Sign in with your Ubisoft account.
3. Enter a name for the new server account and create it. Pick something you can recognize later, such as your club name followed by a number.
4. Copy the password that appears right away.
5. Store the login and the password together in a password manager.

> [!WARNING]
> The password is shown once. If you close the page without copying it, you cannot read it again.

## Where the login goes

| Where                                         | Field or variable                                              |
| --------------------------------------------- | -------------------------------------------------------------- |
| TMControlPanel, Quick setup and cloud servers | **Server login** and **Server password**                       |
| TMControlPanel, Hetzner project forms         | **Trackmania Server Login** and **Trackmania Server Password** |
| Docker image `evoesports/trackmania`          | `TM_MASTERSERVER_LOGIN` and `TM_MASTERSERVER_PASSWORD`         |
| `dedicated_cfg.txt`                           | The masterserver account section                               |

TMControlPanel removes spaces from a pasted login and password, but other tools may not. Check for a space at the end when a copy and paste fails.

## Which password is which?

A Trackmania server uses several passwords. Mixing them up is the most common setup mistake.

| Password              | Who uses it                          | Where it comes from                |
| --------------------- | ------------------------------------ | ---------------------------------- |
| Server password       | The server, to sign in to Nadeo      | The dedicated servers page         |
| Room password         | Players, to join a private server    | You choose it, or leave it empty   |
| SuperAdmin password   | Panels and controllers, over XML-RPC | You choose it (change the default) |
| File manager password | The panel, to read and write files   | You choose it                      |

In the panel, the **User** and **Password** fields of **Add Server** are the XML-RPC ones (usually `SuperAdmin`), not the server login.

When TMControlPanel installs a server for you, it generates the XML-RPC and file manager passwords itself. You only provide the server login and, if you want one, a room password.

## One login per server

A login can only be online once. Each server that runs at the same time needs its own. Two servers with the same login push each other offline or fail to sign in.

This also applies to:

- A test server you start next to your real one.
- A machine you cloned, with the old configuration still in it.
- A server you moved to a new machine while the old one still runs. Stop the old one first.
- Match events in TMControlPanel. Every match that runs at the same time needs a separate login.

Create a new server login for every extra server. It takes a minute.

## Lost the password?

The password cannot be shown again. The reliable fix is to create a new server login and put the new login and password in your server:

1. Create a new server account on the dedicated servers page.
2. Update the login and password in your server's configuration.
3. Restart the server.
4. Edit your club room and select the new server login.

If you run the Docker image, change the values in your `.env` file and run:

```bash
docker compose up -d
```

If the server was installed by TMControlPanel, look in your password manager first. The values are also in the `.env` file of the server's folder on the machine, which you can read over SSH as root.

## Check that the login works

Start the server and read its log. With Docker:

```bash
docker compose logs dedicated
```

A wrong login or password shows up there soon after the start. A server without any login starts in LAN mode and is not reachable as an online server.

In TMControlPanel, the **Match events** page checks each login with Nadeo before it saves it.

## Keep it safe

Anyone with your server login and password can start a server under your account. Do not post them in Discord, screenshots or a public repository. If they leak, switch to a new server login and stop using the old one.

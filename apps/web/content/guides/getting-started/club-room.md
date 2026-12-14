---
title: How to add your dedicated server to a Trackmania club room
description: "Link your Trackmania dedicated server to a club room so players can join it: required club role, steps, privacy settings and common problems."
category: getting-started
order: 9
updated: 2026-12-13
keywords:
  [
    trackmania add server to club,
    trackmania club room dedicated server,
    join trackmania dedicated server,
  ]
related:
  [trackmania-dedicated-server-setup, dedicated-server-login, troubleshooting]
---

At the end of this guide your dedicated server is a room in your club, and players can join it from the game.

You need:

- A running dedicated server that signed in with your [server login](/guides/getting-started/dedicated-server-login).
- A club in which you have the Creator, Admin or Content Creator role.
- The game access required to host such a room. Hosting on your own server is generally listed as a Club access feature; check [trackmania.com/access](https://www.trackmania.com/access) for the current rules.

## Check the server first

Start the server before you create the room, and check that it is online:

- In TMControlPanel, the server shows **Online** in the sidebar.
- Without a panel, check the server log for login errors.

An online panel connection shows that the server runs. A login error would still appear in the server log.

## Create the room

1. Start Trackmania and open your club.
2. Choose the **+** button next to the club activities.
3. Choose **Room**.
4. Choose **Use Your Dedicated Server (Advanced)**. The other two choices run the room on Nadeo's servers.
5. Select your server login.
6. Enter a **Room name**, at most 20 characters.
7. Set the privacy. A private room is only for members of your club.
8. Create the room.

Nadeo describes these options in the [official room documentation](https://doc.trackmania.com/club/activities/room/).

## Join and test

1. Open the club and join the room.
2. Check that the maps and game mode are what you expect.
3. In the panel, open the **Live** page. You should be listed as a player.

Ask one other player to join too. Testing only from your own network can hide a port problem, especially when the server runs at home.

## Who can join

- Only players on the **PC** version of Trackmania can join a dedicated server. Console and cross-platform players cannot.
- For a private room, players must be members of the club.
- If the server has a room password, players need it too.
- What a player can join also depends on their own game access.

## Where settings live

The dedicated server runs the game, so manage it on the server:

| What                          | Where in TMControlPanel |
| ----------------------------- | ----------------------- |
| Name, password, player limits | **Settings**            |
| Game mode and mode settings   | **Game**                |
| Maps and their order          | **Maps**                |
| Kick, ban, guestlist          | **Players**             |

## Use maps from a club

The **Nadeo** page of a server has **Club Campaigns** and **Clubs** tabs. Use them to bring maps from a club campaign or room onto your server. Downloading maps needs a file manager.

## Common problems

### My server login is not in the list

Check that you are signed in to the game with the Ubisoft account that created the server login, and create the room with that account.

### The room is there but joining fails

Check that the server is running and that ports 2350 TCP and UDP are open. See [Troubleshooting](/guides/getting-started/troubleshooting).

### The room points to an old server

After you switch to a new server login, edit the room and select the new one, or create a new room.

### I want to move the server to another machine

Stop the old server, then start the new one with the same server login. The room is tied to the login, not to the IP address, so you keep the room.

---
title: Why can't players join my Trackmania server?
description: "Fix a Trackmania dedicated server that is missing, times out or refuses players: login errors, ports, firewall, versions and passwords."
category: getting-started
order: 10
updated: 2026-12-13
keywords:
  [
    trackmania server not showing,
    trackmania cannot join server,
    trackmania server connection timeout,
  ]
related: [trackmania-dedicated-server-setup, club-room, dedicated-server-login]
---

At the end of this guide you know why players cannot join, and how to fix it. You need access to the server: SSH to the machine, or admin rights on it in TMControlPanel. Work through the sections in order.

## Read the log first

The server log usually names the problem.

- With Docker: `docker compose logs dedicated` in the folder of your Compose file.
- TMControlPanel, Hetzner project: open the machine's actions menu, choose **View Details**, then **View Trackmania Servers** and **View Logs**.
- TMControlPanel, Lightsail, EC2 or own VPS: open the machine's actions menu, choose **Trackmania servers**, then **Logs**.

## The panel shows the server as Offline

**Offline** means the panel cannot reach XML-RPC. Players may or may not be affected.

1. Check that the machine and the server container are running: `docker ps`.
2. Check the **Host**, **Port**, **User** and **Password** under **Admin > Servers**.
3. Check that XML-RPC allows remote connections and that TCP 5000 (or your port) is open to the panel.

A new cloud server needs about five minutes to install. If the setup window warns that it is slow or failed, read the setup log it shows, and check the machine in your provider's console.

If every live page in a self-hosted panel stays empty, the browser probably cannot reach the GBX service. That is a panel setup problem, not a server problem.

## The server is not in the room list

1. Check the log for a login error. See below.
2. Check that you create the room with the Ubisoft account that owns the server login.
3. Check that your club role is Creator, Admin or Content Creator.
4. Check your game access on [trackmania.com/access](https://www.trackmania.com/access).

See [Add your server to a club room](/guides/getting-started/club-room).

## Wrong server login

Signs: login errors in the log, or the server only works on your local network.

- Re-enter the login and password. Look for a space at the start or end.
- Do not use your Ubisoft password, or the SuperAdmin password.
- Check that no other server uses the same login. A login can be online only once.
- If the password is lost, [create a new server login](/guides/getting-started/dedicated-server-login).

In a Compose `.env` file, put a password that contains `$` in single quotes.

## Connection timeout

The player sees the room, but joining hangs and fails. This is almost always a network problem.

1. Open **both** TCP and UDP on the game port, 2350 by default. A second server uses another port, such as 2351.
2. Check the provider's firewall or security group, not only the firewall on the machine.
3. At home, forward the port on your router to the right computer.
4. Check which address the server advertises. Behind NAT, or with a remapped port, set it yourself:

```yaml
environment:
  TM_SYSTEM_FORCE_IP_ADDRESS: "203.0.113.10:2350"
```

To see what is listening on the machine:

```bash
ss -ltnu | grep 2350
docker ps --format '{{.Names}} {{.Ports}}'
```

On Hetzner, Lightsail and EC2, TMControlPanel opens ports 2350 to 2359 itself. On your own VPS you open them.

## Version mismatch

After a game update, players cannot join an outdated server. Update it. Restarting loads the default match settings, so save your setup first.

With Docker:

```bash
docker compose pull
docker compose up -d
```

On a Hetzner project in TMControlPanel, open the machine's actions menu and choose **Update Trackmania Servers**. On other machines, connect over SSH and run the two commands above against that server's stack.

Also ask the player to update their game.

## Some players cannot join, others can

- **Console players** cannot join a dedicated server. Only the PC version can.
- **Private room:** they need to be a member of the club.
- **Room password:** check **Server Password** under **Settings**. Spectators have a separate **Server Password Spectator**.
- **Server full:** raise **Max Players** or **Max Spectators**.
- **Banned:** check the **Banlist** and **Blacklist** tabs under **Players**.
- **Game access:** what a player may join depends on their access level.

## The server is slow or lags

Check the CPU graph in the machine's metrics. Burstable plans such as EC2 `t3` are slowed down when they stay busy. Make sure the location is close to your players, and check whether a plugin or controller started the problem.

## It crashes or stops

Low memory is a common cause. A Trackmania server needs roughly 1.5 GB free. Remove servers from the machine or move to a bigger plan. The **Health watchdog** page can restart a stuck server on a linked cloud machine or VPS.

## Still stuck?

Ask in the [Discord](https://discord.gg/NjbtRvbCY8). Include the setup (cloud, VPS or home), the last lines of the server log and what the player sees. Remove your server login password and other secrets before you post.

---
title: How to host a Trackmania tournament or league
description: Host a Trackmania tournament or league step by step, with servers that run only on match days, Cup or Knockout settings, live results and a status page.
category: events
order: 1
updated: 2026-12-13
keywords:
  [
    how to host a trackmania tournament,
    trackmania tournament server,
    trackmania league,
    trackmania cup server,
  ]
related: [power-schedules, webhooks, status-pages]
---

This guide takes you through a Trackmania tournament or league from an empty cloud account to published results. At the end you have one or more dedicated servers that only run when you play, a Cup or Knockout configuration you can reuse, a live view for your organisers and a public page for your players.

It works for a one-off weekend cup and for a league with a match night every week.

## What you need

- A running TMControlPanel. See [how to create your first server](/guides/getting-started/create-a-server), or [self-host the panel](/guides/self-hosting/install) first.
- One dedicated server login for every server that runs at the same time. See [dedicated server logins](/guides/getting-started/dedicated-server-login).
- An account at a cloud provider: Amazon EC2, Hetzner Cloud or Amazon Lightsail.
- The maps for your competition, or their Trackmania Exchange IDs.
- Permission to create servers in a cloud project, and the admin role on the game servers you configure.

## Plan the event first

Decide these before you touch the panel. They change how you set up the servers.

- **Format.** Cup and Knockout are the usual choices. Rounds works well for a league that awards its own points per match night.
- **Player count.** One server holds one match. If you expect more players than you want in one lobby, plan several servers or several divisions.
- **Maps.** Pick them early and publish the list, so players can practise.
- **Schedule.** Note the date, start time and time zone of every match night.
- **Staff.** Decide who runs each server on the night. Give them access to that server only, see [roles and permissions](/guides/managing/permissions).

## Choose how the machines run

A tournament server is idle most of the week. You do not need to pay for it around the clock. You have two good options.

| Option                           | How it works                                                           | Good for                          |
| -------------------------------- | ---------------------------------------------------------------------- | --------------------------------- |
| Amazon EC2 with a power schedule | The machine stays, and starts and stops on your match days             | A weekly league with fixed nights |
| Match events                     | The panel creates a machine before the match and deletes it afterwards | A one-off cup, or irregular dates |

Match events work in Hetzner, Lightsail and EC2 projects. Power schedules work on EC2 only.

A stopped EC2 machine still costs its disk and its Elastic IP. In us-east-1 and eu-central-1 that is about $3.65 a month for the IP and about $1.60 a month for the 20 GB disk. The running machine is billed per second. Check the current prices with AWS.

## Set up a server on EC2

1. In AWS, create an IAM policy and user for the panel. The exact policy is in the [cloud providers reference](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/cloud-providers.md). See also the [AWS guide](/guides/getting-started/aws).
2. In the panel, open **Admin > Cloud** and add a project with provider **Amazon EC2**. Paste the access key and secret and pick the region closest to your players.
3. Open the project and choose **Create server**. Pick a plan. The dialog shows the price per month.
4. Open the machine's menu, choose **Trackmania servers**, then **Add Trackmania server**, and enter your dedicated server login. One machine holds up to ten servers.

> [!WARNING]
> `t3` and `t3a` plans are burstable. A server that stays busy is slowed down instead of charged extra. For a long, full tournament pick `c6a`, `c7a` or a `flex` plan.

> [!NOTE]
> New AWS accounts on the free plan can only launch free-tier types. Upgrade the account if the plan you want is refused.

## Load your maps

Open the server and go to **Maps**, or use **TMX** to add maps from Trackmania Exchange. Put them in the order you want to play them. See [managing maps](/guides/managing/maps).

When the map list is right, save it as a match settings file. Open **Game**, enter a file name such as `cup-night.txt` under **Match Settings**, and choose **Save**. **Load** brings the same setup back later.

## Configure the match settings

Open **Game** on your server. On the **Map Rotation** tab, set **Script Name** to the mode you want and choose **Load Script**. Then open the **Script Settings** tab, change the values and choose **Save**.

### Cup

In Cup mode, players score points in every round. A player who reaches the points limit becomes a finalist. A finalist has to win a round to win. The mode ends once three players have done that.

The settings you will usually change:

| Setting                        | Default | What it does                             |
| ------------------------------ | ------- | ---------------------------------------- |
| **Points limit**               | 100     | Points needed to become a finalist       |
| **Number of winners**          | 3       | How many winners end the cup             |
| **Number of rounds per track** | 5       | Rounds before the next map               |
| **Number of warm up**          | 0       | Warm-up rounds before a map              |
| **Duration of one warm up**    | 0       | Length of a warm-up                      |
| **Finish timeout**             | -1      | Time others get after the first finisher |
| **Custom points distribution** | empty   | Points per finishing position            |

A warm-up is worth turning on if players have not practised the maps.

### Knockout

In Knockout mode, the last players of each round are eliminated until one remains. Useful settings are **Nb of players above which one extra elim. /round** (default `4,16,16`), **Rounds without elimination** (default 1), **Finish timeout** (default 5) and **Number of rounds per track**.

### Rounds

Rounds gives points for each finish. The first player to reach the **Points limit** wins. You can also set **Number of rounds per track** and **Number of tracks per match**. Use it when your league adds up points over several match nights.

See [game modes and settings](/guides/managing/game-settings) for more.

### Name, password and slots

Open **Settings** on the server and set:

- **Server Name**, so players can find it.
- **Server Password**, if only invited players may join.
- **Max Players** and **Max Spectators**.
- **Record Events**, if you want to keep the raw event archive (see below).

For a closed competition you can also manage the guest list under **Players**. See [players, admins and bans](/guides/managing/players).

## Add in-game tools

The plugin marketplace has first-party plugins that help on match night:

- `match`: pick and ban, match start and stop, pause and a lobby.
- `live-ranking`: points standings in Rounds, Cup and Teams.
- `live-round`: live timings of the current round.
- `admin`: an `/admin` command and button for players who need a referee.
- `ecm`: sends finishes and rounds to eCircuitMania.

See [first-party plugins](/guides/plugins/first-party). Install them well before the event and test them.

## Turn on the schedule

For a weekly league on EC2, set the machine to run only on match nights.

1. Open the cloud project.
2. Open the machine's menu and choose **Schedule**.
3. Turn on **Enabled**, pick your **Time zone**, choose **Add window** and set the **Day**, **Start** and **Stop**.
4. Set **Idle auto-stop (minutes)** as a safety net, then choose **Save**.

Start the window at least 30 minutes early, so you have time to check the server. Details are in [power schedules](/guides/events/power-schedules).

## Or use a match event instead

For a one-off cup, a match event creates a fresh server and removes it afterwards.

1. Configure one server the way you want it.
2. In the cloud project, choose **Match events**.
3. Under **Server logins**, add the logins for the match servers. Don't use a login that another server uses.
4. Under **Setups**, choose **Save setup** and pick your configured server. The server must be online and have a file manager.
5. Choose **Plan event** and pick the setup, plan, location, start and end. You can add a **Join password** and give a group access with **Add to group**.

By default the machine is created 20 minutes before the start. After the end it is deleted once it has been empty for 15 minutes, and at the latest 180 minutes after the end.

> [!WARNING]
> Deleting a match server removes everything on the machine, including replays. Recorded matches stay in the panel. Use **Download results** in the event's menu to get them as CSV.

## Run match night

Check these before players arrive:

1. The server is online in the panel.
2. The right map list and mode are loaded. If you saved a match settings file, load it.
3. The password is set, and players have it.
4. Your referees can sign in and see the server.

During the match, open **Live**. You follow the standings, the players and the chat there. You can **Pause** and **Resume** the match, and use **End Warmup Round** or **End Warmup** during a warm-up. Referees can correct scores with the point actions on the page.

The [live matches guide](/guides/managing/live-matches) goes through the screen.

## Publish results

### Recorded matches

Open **Records** on the server. The **Matches** tab lists recorded matches. Open a match's menu to choose **View details** or **Export to CSV**. The **Maps** tab holds map records, and **Export Records** downloads them as JSON.

For a league table, export each match night and add the points in a spreadsheet. If you want to automate it, read the results with the [public API](/guides/integrations/public-api).

### Discord

Create a webhook for `match.finished` to post the final standings to your Discord as soon as a match ends. See [Discord notifications with webhooks](/guides/integrations/webhooks).

### A status page for players

A public status page shows who is playing without a login.

1. Open **Status page** on the server.
2. Turn on **Enabled**.
3. Choose the sections: **Players**, **Live leaderboard**, **Recent matches** and **Server records**.
4. Choose **Save**, then copy the **Page URL** or the **Embed** code.

Anyone with the link can see the page, so share it only where you want it seen. More in [status pages](/guides/managing/status-pages).

## Keep an archive of raw events

The event archive stores the raw game callbacks in Cloudflare R2, so you can check a disputed finish later or build your own statistics. It is off by default. The person who runs the panel has to configure storage, and you have to turn on **Record Events** for each server. The archive can contain chat and logins, so tell your players and set a retention period. See the [event archive reference](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/event-archive.md).

## Test before you invite anyone

Run a short test with a few friends on the real server, at a time the schedule covers:

- Can they join with the password?
- Do the mode and map order behave as you expect?
- Does the match appear under **Records**?
- Does the webhook post to Discord?
- Does the machine stop when the window closes?

Check your cloud provider's console after the first event. Make sure nothing is still running that should not be.

## Several divisions or a whole league

For parallel matches, use one server per match, each with its own login. Put the servers in a group under **Admin > Groups**. You can then give staff access to the group, add one webhook for all servers, and use a single group API key.

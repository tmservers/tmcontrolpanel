---
title: How to manage a Trackmania server with an AI assistant
description: Set up Codriver, the experimental AI assistant in TMControlPanel, and control your Trackmania server in plain language from the panel or in game.
category: integrations
order: 3
updated: 2026-12-13
keywords:
  [trackmania ai assistant, trackmania server commands, codriver trackmania]
related: [chat-commands, permissions, webhooks]
experimental: true
---

Codriver is an AI assistant for your dedicated server. You write what you want in plain language, and it runs the matching panel actions. At the end of this guide it works in the panel and with the `/co` chat command in game.

> [!WARNING]
> Codriver is experimental and can make mistakes. Read what it proposes before you confirm, and check the result.

## What you need

- A panel admin to enable Codriver for the panel.
- An Anthropic API key: the panel's shared key, or your own if the panel allows it. Model calls cost money on the key that is used.
- The admin role on the server to change its Codriver settings.
- For `/co` in game, the panel's operator must set `PANEL_INTERNAL_TOKEN`, see below.

## Turn it on for the panel

These steps are for panel admins.

1. Open **Admin > Codriver**.
2. Turn on **Codriver on for this panel**.
3. Add a shared API key, or turn on **Let server admins use their own API key**.
4. Set **Who may use Codriver** to **Everyone with server access** or **Only users I allow**.
5. Choose **Save settings**.
6. Under **Access rules**, allow the servers or groups that may use it.

A server is only available when an access rule allows it, either for the server itself or for one of its groups. A deny rule blocks it.

You can set a global monthly budget for the shared key and a budget per server.

For the in-game command, set `PANEL_INTERNAL_URL` on the GBX service and the same `PANEL_INTERNAL_TOKEN` (at least 32 characters) on both the panel and the GBX service. Without it, `/co` is off.

## Turn it on for a server

1. Open your server and choose **Codriver** in the sidebar.
2. Open the **Settings** tab.
3. Check **Enable Codriver on this server**.
4. Choose a **Model**: **Haiku (fast, cheap)** or **Sonnet (smarter)**.
5. Choose **Save settings**.
6. Add your own key under **API key** if the panel allows it.

Other settings:

- **Escalation** retries with Sonnet when Haiku's answer cannot be used.
- **Guest access** lets players without a panel account ask read-only questions. It can be **Off**.
- **Member access** lets members use read-only questions.
- **Cooldown (seconds)** is the minimum time between requests per player.
- **Remembered messages** is how many earlier exchanges are sent along, so follow-ups like "skip it" work. They are forgotten after 15 minutes. 0 turns memory off.
- **Monthly budget for this server's own key ($)** limits spending.

Use **Test a request** to see what Codriver would do without running it. The model call still counts toward the budget.

## Use it in the panel

Open the **Chat** tab, type your request and choose **Send request**. Changes that disrupt the server show a confirmation. Choose **Confirm** within 60 seconds, or **Cancel**.

Try:

- `status`
- `list plugins`
- `skip this map`

**Cancel request** stops a request that is still running. **Clear conversation** forgets the history.

## Use it in game

Type in the server chat:

```bash
/co play a random snow map
```

`/ai` works the same way.

- `/co` on its own opens the Codriver window.
- `/co cancel` stops a running request.
- `/co+` adds a part to a long request. The next `/co` sends everything, for example `/co+ create a cup script` followed by `/co then load the BNL campaign`.
- `/feedback that was the wrong map` adds a note to your latest request.

When Codriver asks for confirmation, answer with `/co yes` or `/co no`.

A request can be up to 1200 characters. One request per player runs at a time.

## What it can do

What you can ask depends on your role on the server.

| Role                         | Examples                                                                                                                                                                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guest or member (if allowed) | Server status, current mode settings, what a setting means, map records                                                                                                                                                      |
| Moderator                    | Skip or restart the map, queue a map, clear the jukebox, pause, change mode settings, kick, force spectator, send an announcement, list plugins                                                                              |
| Admin                        | Load campaigns, Track of the Day, Weekly Shorts or TMX maps, switch game mode, generate mode scripts, ban, blacklist and guest list, set points, server settings, and enable, disable, configure or reload installed plugins |

Examples to try:

- `play the track of the day`
- `set the points limit to 80`
- `switch to knockout`
- `queue` followed by the name of a map on the server
- `announce we start in five minutes`

Codriver only works with the actions it has. It cannot install a plugin, for instance. If it cannot do a part of your request, it says so. If a request is unclear, it asks a short question.

> [!TIP]
> Say names as you know them. Codriver matches map, player, setting and plugin names for you, and asks when several could be meant.

## History, costs and privacy

The **Usage** tab shows the spend this month, and **History** lists past requests. Both are for server admins.

Your request text and some server state, such as the mode, map name and player count, are sent to the model provider. History is kept for a number of days set by the panel admin. If the panel admin turns on TypeSafe Jev routing, request text is also sent to TypeSafe. Tell your players if you let them use it.

## Problems

- **"Codriver is not available on this server."** A panel admin needs to add an access rule.
- **No API key.** Add one on the server's Codriver page or ask for a shared key.
- **"Codriver is not set up on this panel"** in game. The panel URL and token are not set on the GBX service.
- **A budget is reached.** Raise it or wait for the next month.

Setup details for operators are in the [README](https://github.com/tmservers/tmcontrolpanel/blob/master/README.md).

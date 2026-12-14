---
title: How to make a public status page for your Trackmania server
description: Publish a live status page for your Trackmania server with the current map, players and leaderboard, and add it to your website or Discord.
category: managing
order: 8
updated: 2026-12-13
keywords:
  [
    trackmania server status page,
    trackmania live leaderboard embed,
    trackmania discord server status,
  ]
related: [live-matches, game-settings, players]
---

At the end of this guide you have a public page showing what happens on your server, which you can link in Discord or embed on a website. Visitors need no account. You need an **Admin** role on the server.

## What visitors see

The page always shows whether the server is online and, when it is, the current map and mode. You choose which of these sections to add:

| Section          | Content                                                |
| ---------------- | ------------------------------------------------------ |
| Players          | Nicknames of the players who are online.               |
| Live leaderboard | Ranking, times and points of the current map or match. |
| Recent matches   | The last recorded matches on this server.              |
| Server records   | The best times on this server on the current map.      |

Player logins and account IDs are never shown. Nicknames appear without Trackmania color codes. The data is cached for about 10 seconds.

## Enable the page

1. Open your server and choose **Status page**.
2. Turn on **Enabled**.
3. Tick the sections you want. All four are on by default.
4. Press **Save**.

After the first save, a **Share** card appears with your links.

## Share it

The **Share** card gives you:

- **Page URL**: the public page. Paste it into Discord and it shows a live preview card.
- **Embed**: an `<iframe>` snippet for your website, 400 by 220 pixels. You can change the size in the code.
- **Badge image URL**: an image showing the server status.
- **Badge (Markdown)**: for a GitHub readme or a forum that takes Markdown.
- **Badge (HTML)**: the same badge as an HTML link.

Each has a copy button. **Open page** opens the page so you can check what visitors see.

### Add it to a website

Paste the **Embed** code into your page's HTML:

```html
<iframe
  src="https://your-panel.example/status/YOUR-LINK/embed"
  width="400"
  height="220"
  frameborder="0"
  title="Server status"
></iframe>
```

Copy the real code from the panel; the address above is only an example. Clicking the embed opens the full status page. Only the embed address can be shown in a frame, so do not frame the normal page URL.

### Add it to Discord

Post the **Page URL** in a channel, or pin it in your server's info channel. Discord builds the preview from the page.

If you want messages posted by the server when something happens, use **Webhooks** instead. The status page does not post anything by itself.

## Control who can see it

The long random part of the URL is the only protection. Anyone who has the link can open the page.

- To stop sharing, turn off **Enabled** and press **Save**. The link then returns a 404.
- If the link leaked or you want a fresh one, press **Regenerate link**. The old page link, embeds and badges stop working, so replace them everywhere you used them.

> [!WARNING]
> Turn off **Players** if your players would not want their nicknames listed publicly.

## Troubleshooting

- **The link gives a 404**: the page is disabled, or the link was regenerated.
- **A section is empty**: the section is on but there is nothing to show yet, for example no records on the current map.
- **The server shows as offline**: the panel is not connected to the dedicated server. See [Keep servers healthy](/guides/managing/health-watchdog).

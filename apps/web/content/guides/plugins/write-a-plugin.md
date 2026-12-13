---
title: How to write a Trackmania server plugin
description: "Build your first TMControlPanel plugin in TypeScript: scaffold it, add a welcome message, pack it and run it on your server."
category: plugins
order: 7
updated: 2026-12-13
keywords:
  [
    trackmania server plugin,
    trackmania plugin development,
    manialink widget,
    tmcontrolpanel plugin sdk,
  ]
related: [marketplace, first-party, chat-commands]
---

At the end a plugin you wrote runs on your server. It shows a small widget, answers a chat command and welcomes players who join.

You need:

- [Git](https://git-scm.com) and [Bun](https://bun.sh) on your computer.
- Basic TypeScript.
- The `plugins:upload` permission in your panel, and the **Admin** role on a test server.

## 1. Get the SDK

The SDK is not on npm yet, so you run its command line tool from a copy of the panel repository.

```bash
git clone https://github.com/tmservers/tmcontrolpanel.git
cd tmcontrolpanel
bun install
```

## 2. Create the project

Run this in the repository folder. The folder name becomes the plugin's slug.

```bash
bun packages/plugin-sdk/src/cli/main.ts init ~/my-plugin
```

A slug has 3-40 lowercase letters, digits and dashes, and may not be a reserved or first-party name. You get:

- `tmcp-plugin.json`: the manifest, with name, version, permissions, commands and settings.
- `src/index.ts`: the code.
- `templates/widgets/main.hbs`: the in-game widget.
- `README.md`: shown on the plugin's marketplace page.

## 3. Add a welcome message

Open `~/my-plugin/src/index.ts` and replace it with this.

```ts
import { definePlugin } from "@tmcontrolpanel/plugin-sdk";

interface Config {
  message: string;
}

export default definePlugin<Config>({
  create(ctx) {
    const widget = ctx.ui.widget({
      id: "main",
      template: "widgets/main",
      withUpdate: false,
      position: { x: -158, y: 40 },
    });

    const render = () => {
      widget.setData({ message: ctx.config().message });
      widget.display();
    };

    ctx.command("my-plugin", (_args, login) =>
      ctx.chat.sendTo(login, ctx.config().message),
    );
    ctx.action("hello", (answer) =>
      ctx.chat.sendTo(answer.login, ctx.config().message),
    );
    ctx.on("playerConnect", (player) =>
      ctx.chat.sendTo(player.login, `Welcome, ${player.nickName}`),
    );

    return {
      start: render,
      onConfigUpdate: render,
    };
  },
});
```

What happens here:

- `create` runs when the plugin loads on a server.
- `ctx.command` handles `/my-plugin`. The command must also be listed under `commands` in the manifest.
- `ctx.action` handles a click on the widget.
- `ctx.on` listens to server events.
- `ctx.config()` returns the settings an admin filled in.

The manifest already asks for `ui` and `chat:send`, which is all this needs. Change `author` and `description` while you are there.

## 4. Pack it

From the repository folder:

```bash
bun packages/plugin-sdk/src/cli/main.ts pack ~/my-plugin
```

This builds, zips and checks the plugin the same way a panel does. It writes `~/my-plugin/dist/my-plugin-0.1.0.zip` and prints its permissions and checksum.

## 5. Install it on your server

1. Open **Plugins** and the **Uploaded** tab.
2. Choose **Upload plugin** and drop the zip.
3. Choose **Install**, pick your test server, accept the permissions and confirm.

Join the server. You should see the widget and the welcome message. Type `/my-plugin` to try the command.

## 6. Change it

Raise `version` in `tmcp-plugin.json`, for example to `0.1.1`, then pack and upload again. On **Server → Plugins**, choose **Update** on the plugin card.

To debug, use `ctx.log.info(...)`. It goes to the GBX service log, so you can only read it if you run the panel yourself.

> [!TIP]
> Keep callbacks short. A callback that runs too long is interrupted, and a plugin that uses too much processing time or memory is turned off on that server.

## Go further

- Records, maps, storage, windows, tables, web requests and widgets written in TSX are in the [plugin SDK reference](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/plugin-sdk.md).
- A complete example with settings and storage is in [`examples/hello`](https://github.com/tmservers/tmcontrolpanel/tree/master/packages/plugin-sdk/examples/hello).
- To share it, publish it to the marketplace with a pull request on the [plugin registry](https://github.com/tmservers/tmcontrolpanel-plugins).

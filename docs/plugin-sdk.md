# Plugin SDK

Plugins add widgets, windows, chat commands and automation to Trackmania servers managed by TMControlPanel. A plugin is a small package: a manifest, one JavaScript bundle and its manialink templates. Admins install it per server from the [marketplace](./plugin-marketplace.md), or upload it privately to their own panel. It runs in a sandbox and can only do what the admin allowed when they installed it.

This guide is for plugin authors. For how panels run and review plugins, see [plugin-marketplace.md](./plugin-marketplace.md). The first-party plugins published in the registry are written with this SDK too; see [first-party-plugins.md](./first-party-plugins.md).

## Quick start

```bash
tmcp-plugin init my-plugin   # tmcp-plugin.json, src/index.ts, a widget template and a README
cd my-plugin
tmcp-plugin pack             # builds and checks dist/my-plugin-0.1.0.zip
```

Upload the zip on **Plugins → Uploaded**, then install it on one of your servers. It's private to you until you [publish it](#publishing-to-the-marketplace).

> **The SDK is not on npm yet.** Until it is, run the CLI from a clone of this repository, for example `bun packages/plugin-sdk/src/cli/main.ts init ~/my-plugin`. The other commands work the same way. For editor types, install it from the clone: `npm install --save-dev ../tmcontrolpanel/packages/plugin-sdk`. The build doesn't need it installed. A plain `npm install` in a generated project fails with a 404, because its `package.json` asks npm for the SDK. The `tmcp-plugin` command that npm links is `packages/plugin-sdk/dist/cli.js`, which is not in Git: run `bun install` and `bun run --filter @tmcontrolpanel/plugin-sdk build` in the clone first, or keep using the `bun packages/plugin-sdk/src/cli/main.ts` form.

| Command                           | What it does                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tmcp-plugin init <dir>`          | Creates a plugin project. `--slug` and `--name` override the defaults taken from the folder name.                                                                                                                                                                                                                                                                                |
| `tmcp-plugin build [dir]`         | Bundles `src/index.ts` (or `.js`) into `dist/<entry>`. `--minify` is available, but reviewers prefer readable bundles.                                                                                                                                                                                                                                                           |
| `tmcp-plugin pack [dir]`          | Builds, zips and validates the package exactly as a panel will. It prints the sha256 and the registry entry you need to publish.                                                                                                                                                                                                                                                 |
| `tmcp-plugin validate <file.zip>` | Checks an existing package and prints its manifest and capabilities.                                                                                                                                                                                                                                                                                                             |
| `tmcp-plugin registry`            | Builds the marketplace site from a registry repository (used by the registry's CI). `--registry <dir>` is the registry (default: the current folder) and `--out <dir>` is where the site goes (default: `site` in the current folder, not in the registry). `--check` validates without writing. See [plugin-marketplace.md](./plugin-marketplace.md#building-the-site-locally). |

## Project layout

```
my-plugin/
├─ tmcp-plugin.json        manifest
├─ src/index.ts           the plugin; bundled into one script
├─ templates/             manialink templates, e.g. templates/widgets/main.hbs
├─ README.md              shown on the plugin's marketplace page
├─ CHANGELOG.md           optional
├─ LICENSE                optional
└─ icon.png               optional, at most 256 KB
```

A package may be at most 5 MB, unpack to at most 10 MB and hold at most 500 files. The bundle may be 2 MB, each template 256 KB, and docs 200 KB each. The names `manialink`, `widget`, `window`, `components/table` and `scripts/hide` are reserved for the layouts every plugin can extend.

## The manifest

`tmcp-plugin.json`:

```json
{
  "slug": "hello",
  "name": "Hello",
  "version": "1.0.0",
  "sdk": 5,
  "description": "Greets players when they join.",
  "author": "Your name",
  "license": "MIT",
  "repository": "https://github.com/you/hello",
  "commands": ["hello"],
  "capabilities": ["ui", "chat:send", "storage"],
  "configSchema": {
    "type": "object",
    "properties": {
      "greeting": {
        "type": "string",
        "title": "Greeting",
        "default": "Welcome",
        "maxLength": 100
      }
    }
  },
  "helpText": "/hello - the server says hi"
}
```

| Field                               | Rules                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `slug`                              | 3-40 characters: lowercase letters, digits and dashes, starting with a letter and not ending in a dash, with no double dashes. It identifies the plugin and prefixes its widget ids and actions. The names of the [first-party plugins](./first-party-plugins.md) and a few others (`help`, `plugins`, `server`, ...) are reserved.                                                                |
| `name`, `description`, `author`     | At most 60, 300 and 100 characters.                                                                                                                                                                                                                                                                                                                                                                |
| `version`                           | A [semantic version](https://semver.org): `1.2.3`, or `1.2.3-beta.1` for a pre-release.                                                                                                                                                                                                                                                                                                            |
| `sdk`                               | The plugin SDK version the plugin targets. Currently `5` (SDK 1 to 4 packages remain supported). SDK 3 adds [plugin events](#plugin-events), SDK 4 adds the [theme](#widgets-and-windows) colors, SDK 5 adds admin checks, admin-only buttons, the shared table helper, raw GBX callbacks, exception reporting and Trackmania Events imports. Panels refuse plugins for a newer SDK than they run. |
| `license`, `repository`, `homepage` | Optional. The links must be `https://`.                                                                                                                                                                                                                                                                                                                                                            |
| `entry`                             | Path of the bundle inside the package. Default `index.js`.                                                                                                                                                                                                                                                                                                                                         |
| `gamemodes`                         | Modes the plugin runs in: `timeattack`, `rounds`, `reversecup`, `cup`, `tmwc`, `tmwt`, `teams`, `knockout`. Leave it out to run in every mode.                                                                                                                                                                                                                                                     |
| `commands`                          | Chat commands the plugin may register, without the slash. At most 20, each 1-32 lowercase letters, digits, `-` or `_`. `help`, `version`, `uptime`, `status`, `plugins`, `ping`, `sysinfo`, `diagnostics`, `co` and `ai` belong to the panel.                                                                                                                                                      |
| `capabilities`                      | What the plugin may do. See [Capabilities](#capabilities).                                                                                                                                                                                                                                                                                                                                         |
| `configSchema`                      | The plugin's settings form. See [Settings](#settings).                                                                                                                                                                                                                                                                                                                                             |
| `hideUiModules`                     | SDK 7 only. For example, `{ "modules": ["Race_Record"], "setting": "hideNativeRecords" }` hides that game UI module while the boolean setting (default `true`) is enabled. Plugin hiding takes precedence over the server HUD layout; modules are restored when the plugin is disabled or uninstalled, or the setting is turned off.                                                               |
| `helpText`                          | Shown by `/help <slug>`. At most 1000 characters.                                                                                                                                                                                                                                                                                                                                                  |

The manifest is strict: a field that isn't in this table makes the package invalid.

## Writing the plugin

```ts
import { definePlugin, type Widget } from "@tmcontrolpanel/plugin-sdk";

interface Config {
  greeting: string;
}

export default definePlugin<Config>({
  create(ctx) {
    ctx.command("hello", (_args, login) =>
      ctx.chat.sendTo(login, ctx.config().greeting),
    );
    ctx.on("playerConnect", (player) =>
      ctx.chat.sendTo(player.login, ctx.config().greeting),
    );

    return {
      start() {
        // Show widgets and load state here
      },
      onConfigUpdate() {
        // The admin saved new settings; ctx.config() already returns them
      },
      stop() {
        // Only for your own cleanup
      },
    };
  },
});
```

`create(ctx)` runs when the plugin loads on a server. Register commands, events and actions there, and return the hooks you need. A plugin is loaded when it is installed and turned on for the server and the current game mode matches `gamemodes`. It is unloaded when either stops being true, the server disconnects or another version is installed. Everything registered through `ctx` is removed on unload: event handlers, commands, actions, timers, widgets and buttons. Every server runs its own copy with its own settings and storage.

Callbacks may be `async`. A callback that throws or rejects is logged with the plugin's id and never reaches the player.

## The context

| Member                                                                                                                                                                                                                           | Capability      | What it does                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------- |
| `pluginId`, `serverId`, `serverName()`                                                                                                                                                                                           |                 | Identity of the plugin and of the server.                                                             |
| `log.debug/info/warn/error(message, data?)`                                                                                                                                                                                      |                 | Writes to the GBX service log, tagged with the plugin id.                                             |
| `config()` / `saveConfig(config)`                                                                                                                                                                                                |                 | The settings with defaults filled in. `saveConfig` is validated against `configSchema`.               |
| `on(event, handler)`                                                                                                                                                                                                             |                 | Server events and other plugins' events. See [Events](#events).                                       |
| `emit(name, payload?)`                                                                                                                                                                                                           |                 | An event of your own for other plugins. See [Plugin events](#plugin-events).                          |
| `command(name, handler)`                                                                                                                                                                                                         |                 | A chat command from the manifest. The handler gets `(args, login)`.                                   |
| `action(name, handler)`                                                                                                                                                                                                          |                 | A manialink button. See [Widgets](#widgets-and-windows).                                              |
| `setTimeout(fn, ms)`, `setInterval(fn, ms)`, `sleep(ms)`                                                                                                                                                                         |                 | Timers that are cleared on unload. Both return a cancel function. Intervals run at most every 100 ms. |
| `live.liveInfo`, `live.activePlayers`, `live.activeMapUid`, `live.roundNumber`, `live.isReverseCup`, `live.findActivePlayer(login)`, `live.reverseCupGetPlayerStatus(login)`, `live.reverseCupGetPointsRepartition(playerCount)` |                 | Read-only live state of the server. Reads in one handler share one copy; don't modify it.             |
| `players.get(login)`                                                                                                                                                                                                             |                 | A player, from the live state or the server.                                                          |
| `players.isAdmin(login)`                                                                                                                                                                                                         |                 | Whether the login holds a panel admin role on this server (SDK 5).                                    |
| `ui.widget(options)`, `ui.window(options)`, `ui.addButton(button)`, `ui.removeButton(name)`                                                                                                                                      | `ui`            | Widgets, windows and the shared button bar.                                                           |
| `chat.send(message)`, `chat.sendTo(login, message)`                                                                                                                                                                              | `chat:send`     | Chat messages.                                                                                        |
| `storage.get/set/delete/keys`                                                                                                                                                                                                    | `storage`       | JSON values kept per server.                                                                          |
| `records.local(mapUid)`, `records.forPlayers(mapUid, logins)`, `records.top(mapUid, limit)`                                                                                                                                      | `records:read`  | Records stored by the panel. `top` returns each player's best, fastest first, 1-100 entries (SDK 7).  |
| `maps.findByUid(uid)`, `maps.findByFileNames(names)`                                                                                                                                                                             | `maps:read`     | Maps stored by the panel.                                                                             |
| `nadeo.worldRecord`, `nadeo.personalBests`, `nadeo.accountNames`                                                                                                                                                                 | `nadeo:read`    | Nadeo leaderboards and names, through the panel's Nadeo account.                                      |
| `files.scripts()`, `files.maps()`                                                                                                                                                                                                | `files:read`    | Mode script and map paths from the server's file manager (SDK 6).                                     |
| `notifyAdmins(message, description?)`                                                                                                                                                                                            | `notifications` | A notification for the server's admins in the panel.                                                  |
| `server.setPaused(paused)`, `server.setScriptName(script)`                                                                                                                                                                       | `mode:control`  | Pause the match, change the mode script.                                                              |
| `gbx.call(method, ...params)`, `gbx.callScript(method, ...params)`                                                                                                                                                               | per method      | Dedicated server calls. See [Server calls](#server-calls).                                            |
| `http.fetch(url, request?)`                                                                                                                                                                                                      | `http:<host>`   | HTTPS requests. See [Web requests](#web-requests).                                                    |

Calling something behind a capability the plugin didn't declare, or that the admin didn't grant, throws a `CapabilityError`. Going over a rate limit throws a `RateLimitError`.

## Capabilities

Admins see these when they install the plugin, and an update that adds one needs their consent again.

| Capability         | Risk   | Unlocks                                                                                                                   |
| ------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------- |
| `ui`               | medium | Widgets, windows and buttons. Their ManiaScript runs in the players' game and can open links.                             |
| `chat:send`        | low    | `ctx.chat`.                                                                                                               |
| `storage`          | low    | `ctx.storage`.                                                                                                            |
| `records:read`     | low    | `ctx.records`.                                                                                                            |
| `maps:read`        | low    | `ctx.maps`, and the `GetMapList` and `GetMapInfo` calls.                                                                  |
| `maps:write`       | medium | Changing the map list and skipping, restarting or jumping to maps.                                                        |
| `players:moderate` | high   | Kicking, banning, forcing spectator, and editing the black list, guest list and ignore list.                              |
| `mode:control`     | high   | `ctx.server`, mode script settings, and mode script events that change the match.                                         |
| `notifications`    | low    | `ctx.notifyAdmins`.                                                                                                       |
| `nadeo:read`       | low    | `ctx.nadeo`.                                                                                                              |
| `files:read`       | low    | `ctx.files` (SDK 6): lists only, no file contents. Rejects when the server has no file manager.                           |
| `http:<host>`      | medium | HTTPS requests to that host. `http:*.example.com` covers every subdomain. At most 10 hosts; IP addresses are not allowed. |

Ask only for what the plugin needs. Reviewers turn down plugins that ask for more, and admins are less likely to install them.

## Events

`ctx.on(name, handler)` takes the events of `PluginEvents` in the SDK's types, with typed payloads:

- **Players:** `playerConnect`, `playerConnectInfo`, `playerDisconnect`, `playerDisconnectInfo`, `playerInfo`, `playerInfoChanged`, `playerList`, `playerChat`.
- **Maps and rounds:** `beginMap`, `endMap`, `startMap`, `beginMatch`, `startRound`, `beginRound`, `endRound`, `live-endRound`, `scores`.
- **Driving:** `checkpoint`, `live-checkpoint`, `finish`, `live-finish`, `personalBest`, `giveUp`, `live-giveUp`, `startLine`, `skipOutro`.
- **Mode:** `warmUpStart`, `warmUpEnd`, `warmUpStartRound`, `updatedSettings`, `elimination`, `modeChange`, `playerUpdated`, `teamUpdated`.
- **Connection:** `connect`, `disconnect`.

The `live-*` events fire after the live state was updated, so use those to render it. Answers to other plugins' manialinks are not available. Use `ctx.action` for your own.

### Raw GBX callbacks (SDK 5)

Subscribe with `gbx:<name>` to receive a dedicated server callback. XML-RPC payloads are params arrays; mode script payloads are parsed JSON (or text if parsing fails). `gbx:*` receives every callback, so subscribe only to what you need. Manialink answers and tunnel data are never delivered; use `ctx.action()` for your own pages. No capability is needed, and `gbx` is a reserved slug.

```ts
// A mode script callback the panel doesn't turn into an event
ctx.on("gbx:Trackmania.Event.Respawn", (event: { login: string }) => {
  ctx.log.info(`${event.login} respawned`);
});

// An XML-RPC callback: the payload is the params array
ctx.on("gbx:ManiaPlanet.PlayerAlliesChanged", ([login]: [string]) => {
  ctx.log.info(`${login} changed allies`);
});
```

Callbacks count toward the same entry time and CPU limits as other events, so `gbx:*` can be expensive on a busy server.

### Plugin events

Plugins can talk to each other through events. `ctx.emit(name, payload)` sends an event under your own slug, and other plugins listen with `"<slug>:<name>"`:

```ts
// In the plugin "records"
ctx.emit("newRecord", { login, time });

// In any other plugin
ctx.on<{ login: string; time: number }>(
  "records:newRecord",
  (record, source) => {
    ctx.log.info(`${source.plugin} reported ${record.login}`);
  },
);
// Every event of the "records" plugin
ctx.on("records:*", (payload, source) => ctx.log.debug(source.name, payload));
```

### Reporting exceptions (SDK 5)

Use `ctx.captureException(error, extra?)` to report an exception to the panel operator's Sentry, tagged with your plugin slug and version, the server id, and `source: plugin`. It is a no-op when Sentry is not configured. At most 10 reports per minute per plugin per server are kept; extra reports are dropped and the plugin keeps running. `extra` must be a plain object of at most 4 KB of JSON, or it is left out. Messages are capped at 1024 characters.

```ts
try {
  await doWork();
} catch (error) {
  ctx.captureException(error, { task: "sync" });
}
```

- Names use 1-64 letters, digits, `-`, `_` and `.`. The slug comes from the host, so a plugin cannot emit as another one.
- The payload is copied as JSON and may be at most 64 KB. Every listener gets its own copy.
- Listeners run after the call to `emit` returns, never inside it. Emitting is limited to bursts of 50 and 20 per second.
- Events are not stored. A plugin that loads later, or is turned off, misses what was emitted before. Treat payloads from other plugins like any other input.
- The service sees every event as `pluginEvent` on the server's event bus, with `{ plugin, name, payload }`. They are not sent to the panel.

No capability is needed to emit or to listen. Panels older than SDK 3 have no `ctx.emit`: declare `"sdk": 3` if your plugin needs it, or call `ctx.emit?.(...)` to keep running there. Document the events your plugin emits and their payloads in its README, since other plugins depend on them.

## Widgets and windows

A widget is a manialink page rendered from one of the package's templates. Templates are Handlebars, rendered inside the sandbox, and can extend these layouts:

- `widget`: a positioned frame with a script loop. Fill the blocks `widget` (the elements), `globals`, `script`, `main`, `events` and `loop`. Set `hideWhileDriving` to slide it away while the player drives.
- `window`: a centred window with a title bar and a close button. Fill `window`, `globals`, `script`, `main`, `events` and `loop`.
- `manialink`: a bare page; fill `content`.
- `components/table`: a shared partial included with `{{> components/table table=data.table pos="0 -9" prev=(action "page-prev") next=(action "page-next")}}`. Its hash parameters are `table` (the object from `buildTable`), optional `pos` (frame position, default `0 0`), and optional `prev` and `next` action strings. It shows pager controls only for multiple pages and adds actions only for available directions.

`buildTable` creates the data for the partial. Pass `columns` (`title`, `width`, optional `align`, `key`, `text(row)` and `color(row)`), the full `rows` list, and optional 1-based `page`, `pageSize` (default 10), `rowHeight` (default 4) and `empty` label. The helper slices the full row list to the requested page and returns layout, cell and pager data, clamping page to the available range.

```hbs
{{#extend "window"}}{{#content "window"}}
  {{> components/table table=data.table prev=(action "page-prev") next=(action "page-next")}}
{{/content}}{{/extend}}
```

```ts
const pages = new Map<string, number>();
ctx.action("page-prev", (answer) => turnPage(answer.login, -1));
ctx.action("page-next", (answer) => turnPage(answer.login, 1));
function turnPage(login: string, delta: number) {
  if (!ctx.players.isAdmin(login)) return;
  pages.set(login, Math.max(1, (pages.get(login) ?? 1) + delta));
  showWindow(login);
}
function showWindow(login: string) {
  const table = buildTable({
    columns,
    rows: allRows,
    page: pages.get(login),
    pageSize: 13,
  });
  pages.set(login, table.page);
  ctx.ui
    .window({
      id: "list",
      template: "windows/list",
      login,
      title: "List",
      data: { table },
    })
    .display();
}
```

```hbs
{{#extend "widget"}}
  {{#content "widget"}}
    <frame pos="0 0">
      <quad
        pos="0 0"
        size="50 8"
        bgcolor="{{@theme.quad.background}}"
        opacity="0.85"
      />
      <label
        pos="2 -4"
        size="38 6"
        text="{{data.text}}"
        valign="center"
        textsize="1.5"
        textcolor="{{@theme.label.foreground}}"
      />
      <label
        pos="45 -4"
        size="8 6"
        text="Hi"
        halign="center"
        valign="center"
        action="{{action 'wave'}}"
      />
    </frame>
  {{/content}}
{{/extend}}
```

```ts
const widget = ctx.ui.widget({
  id: "greeting", // letters, digits, - and _
  template: "widgets/greeting", // templates/widgets/greeting.hbs
  withUpdate: false, // see below
  position: { x: -158, y: 60 },
  hideWhileDriving: true,
  login: undefined, // set it to show the widget to one player only
});
widget.setData({ text: "Hello" });
widget.display();

ctx.action("wave", (answer) => ctx.chat.sendTo(answer.login, "Hi!"));
```

- **Ids and actions are prefixed** with the plugin's slug: the page id is `plg.<slug>.<id>` and actions are `<slug>:<name>`. Use `{{action "name"}}` in templates (`{{action "pick-" uid}}` joins its arguments) and `ctx.action("name", ...)` in code. In ManiaScript, `{{actionPrefix}}` gives the prefix. A pattern like `ctx.action("pick-{uid}", ...)` passes the matched part as `params.uid`. Anyone can send any action from their game client, so check `answer.login` before doing something privileged.
- **Update pages.** By default a widget is a pair of pages: `<template>` holds the layout and script, and `<template>-update` carries only data. `widget.update()` sends the data page, so the main page keeps its client-side state. With `withUpdate: false` there's a single page, and `display()` re-renders it.
- **Windows** belong to one player: `ctx.ui.window({ id, template, login, title, onClose })`. The close button and `window.close()` remove the window and call `onClose`.
- **The button bar** in the top-left corner: `ctx.ui.addButton({ name, icon, action, adminOnly })`, where `icon` is a text glyph or, with `type: "image"`, an image URL. With `adminOnly: true` (SDK 5) only connected panel admins see the button. That only hides it: anyone can send any action, so check `ctx.players.isAdmin(login)` in the handler. `isAdmin` picks up role changes within a minute; the button bar on the player's next reconnect.
- **Theme.** Every template, including `-update` pages and inside `{{#each}}`, gets the panel's colors in two palettes, `@theme.quad.*` and `@theme.label.*`, each with `foreground`, `background`, `foregroundMuted` and `backgroundMuted`: three-digit hex without `#`, such as `DDD`. Pick the palette by element: every color attribute on a `<quad>` (`bgcolor`, `focusareacolor`) uses `quad`, and every color attribute on a `<label>` or `<entry>` (`textcolor`, `color`, `focusareacolor1`, `focusareacolor2`) uses `label`. In ManiaScript the same rule applies: `(x as CMlQuad).BgColor` uses `quad` and `(x as CMlLabel).TextColor` uses `label`. Use them instead of fixed colors, e.g. `bgcolor="{{ @theme.quad.background }}"` or `CL::Hex3ToRgb("{{ @theme.label.foreground }}")`, so plugins match the panel's windows. Declare `"sdk": 4` when you use them, so older panels refuse the plugin instead of rendering it without colors. Admins pick the colors in the **Theme** tab of a server's Plugins page, or per group under Admin, Groups. A server's own theme wins over its group's (the oldest group when several have one), then the default, `DDD`/`222`/`CCC`/`333` for both palettes. Plugins reload when the theme changes.
- **Rules for pages.** A rendered page must be one `<manialink>` element with the page's own id, at most 128 KB. Pages that break this are refused with an error. Template helpers: `default`, `eq`, `bool`, `boolToNum`, `length`, `jsonLength`, `range`, `add`, `subtract`, `multiply`, `divide`, `action`, `actionPrefix`.

## Writing widgets in TSX

Instead of a Handlebars template, a widget or window can be a TSX component. The plugin's bundle renders it inside the sandbox, themed with the server's preset, and `tmcp-plugin build` compiles it, including any client code. Template plugins keep working unchanged.

Name the entry `src/index.tsx` and import the SDK as usual. The UI kit and maniatsx come with the SDK, so a plugin project installs nothing extra.

```tsx
import {
  definePlugin,
  type WidgetRenderProps,
} from "@tmcontrolpanel/plugin-sdk";
import { Label, Panel, WidgetFrame } from "@tmcontrolpanel/plugin-sdk/ui";
import { Manialink } from "maniatsx";
import { client, Publish, type Integer } from "maniatsx/client";

interface Score {
  points: Integer;
}

// Written by the update page, read by the main page
const score = client.shared<Score>("score", { points: 0 });

export default definePlugin({
  create(ctx) {
    function Board(props: WidgetRenderProps) {
      return (
        <WidgetFrame {...props}>
          <Panel tone="surface" size={[40, 10]} />
          <Label
            tone="text"
            pos={[2, -2]}
            text={client.bind(() => `${score.value.points}`)}
          />
        </WidgetFrame>
      );
    }

    function BoardUpdate(props: WidgetRenderProps) {
      const data = props.data as { points: number };
      return (
        <Manialink id={props.id}>
          <Publish to={score} value={{ points: data.points }} />
        </Manialink>
      );
    }

    return {
      start() {
        ctx.ui
          .widget({
            id: "board",
            component: Board,
            updateComponent: BoardUpdate,
            data: { points: 0 },
          })
          .display();
      },
    };
  },
});
```

### Components

- `ctx.ui.widget({ component, updateComponent?, ... })` and `ctx.ui.window({ component, ... })` take a component instead of `template`. Passing both is an error.
- A component receives `{ id, position, size, title, hideWhileDriving, data }` and returns a whole page. Wrap a widget in `<WidgetFrame {...props}>`: it places the content at `position`, reveals it after load and hides it while driving when `hideWhileDriving` is set, like template widgets. Update components only carry data, so a bare `<Manialink id={props.id}>` is enough there.
- `updateComponent` renders the small `-update` page that `widget.update()` re-sends. Publish new data from it with `client.shared` and `<Publish>`; the main page reads `shared.value` in bindings and `client.watch`, and keeps its own client state.

### Theming

- `@tmcontrolpanel/plugin-sdk/ui` exports `WidgetFrame`, `Page`, `Panel`, `Label`, `Table` and `WindowFrame`. They take a `tone` that maps to the preset's tokens (`surface`, `content`, `text`, `textMuted`, ...), so a preset restyles your widget without changes on your side.
- `Panel` accepts `corners="all" | "none" | "left" | "right" | "top" | "bottom"` to choose rounded edges. It uses a plain quad when the radius is zero, corners are disabled, a client binding or script-facing attribute prevents framing, or the panel is smaller than twice the radius.
- `kit.useTokens()` gives the raw `color` (including `accent` and `record`, also usable as `Label` tones), `font`, `opacity.surface`/`opacity.content`, and `shape.radius`/`shape.gap` tokens for anything the primitives don't cover. `ctx.ui.themeData()` returns the whole preset. Available presets include **Default** and **Broadcast**.
- The primitives are maniatsx slots: future presets can ship their own look for them, and your widget picks it up.

### Select

`Select` from `@tmcontrolpanel/plugin-sdk/ui` is a dropdown built from one named entry, so the picked value arrives in `answer.entries[name]` with whatever action the player triggers next. Opening, scrolling and picking run in the game and send nothing to the server. Props: `name`, `value`, `options` (`value`, `label`, optional `detail`), `width`, and optionally `pos`, `maxVisible` (default 10), `custom` and `disabled`. `custom: { label }` adds a last option that switches to a free text entry. A `value` that isn't one of the options opens in that mode. `GAME_MODE_SCRIPTS` from `@tmcontrolpanel/plugin-sdk` lists the built-in mode scripts.

```tsx
<Select
  name="script"
  value={current}
  width={50}
  options={GAME_MODE_SCRIPTS.map((s) => ({ value: s.file, label: s.label }))}
  custom={{ label: "Custom script…" }}
/>
```

### CountryFlag

`CountryFlag` from `@tmcontrolpanel/plugin-sdk/ui` (SDK 7) draws a player's country flag in a quad, including players who are no longer connected. Props: `size`, and optionally `pos`, `login`, `id` and `z-index`. It renders `<quad class="tmcp-flag" data-login="...">` with the World flag, and a shared script (included once per page, however many flags it has) keeps the image in step with the quad's `login` data attribute. Set `login` statically, or change it from client code with `quad.DataAttributeSet("login", login)`; an empty login, a fake player (`*...`) or anything that isn't a 22-character account login shows the World flag.

The script uses the flag of a connected player at once, otherwise a cached result, otherwise it queues the account for one batched zone lookup and shows `ZoneFlags/Login` until the answer arrives. It checks about every 250 ms, and re-checks the connected players every second while a flag is unresolved or a miss.

```tsx
<CountryFlag pos={[6.25, -1]} size={[4.5, 3]} />
```

### Client code

Client code is TypeScript that runs in the game, compiled to ManiaScript at build time: `client.state`, `client.bind`, `client.handler` (for `onClick` and friends), `client.ref`, `client.shared`, `client.watch`, `client.onInit` and `client.onFrame`. It is a strict subset: numbers must be typed `Integer` or `Real`, there are no classes, closures, async code or try/catch, and only game API methods can be called. The build reports anything outside the subset with a file, line and a suggested fix.

Storage keys of `client.shared` and persisted `client.state` are prefixed with your plugin's slug automatically. The game keeps that storage after a page is gone and shares it between all pages, so the prefix keeps plugins from reading each other's values.

### Actions

`ctx.ui.action(name)` returns an action with your plugin's prefix. Call `.trigger(...args)` from client code; your `ctx.action(name, handler)` receives the arguments as `params.args`.

```tsx
const pick = ctx.ui.action("pick");
ctx.action("pick", (answer, params) =>
  ctx.chat.sendTo(answer.Login, `Picked ${params.args[0]}`),
);
// in a component:
<quad size={[6, 6]} onClick={client.handler(() => pick.trigger("42"))} />;
```

Arguments are joined with `|` and not escaped, so an argument must not contain `|`.

### Game pitfalls

Valid XML is not the same as a page that looks right. Things that are easy to get wrong:

- **Fonts:** use `GameFontRegular`, `GameFontSemiBold`, `GameFontExtraBold` or `GameFontBlack`. Unknown names silently fall back to the default font.
- **Text size:** `textsize` is not linear. The font is about 10.5 + 6 × textsize px at 1080p, so small text is larger than you expect.
- **Label width:** a label squeezes its text horizontally to fit its `size`, without an ellipsis or a warning.
- **Right alignment:** `halign="right"` makes `pos` the right edge of the label.
- **Clipping:** frames clip their children to the frame's `size`. Position nested content relative to its own frame.
- **Colors:** use `textcolor` on labels; `color` is ignored.
- **Storage:** `for This` / `for Page` storage survives re-sends and outlives the layer, so don't assume a fresh start.

## Settings

`configSchema` describes the settings form admins fill in on the server's Plugins page. It is a small subset of JSON Schema: an object whose `properties` are at most 50 fields. Property names start with a letter and continue with letters, digits or `_`, up to 64 characters, so `my-key` is not allowed. Keywords that aren't listed below, such as `pattern`, make the manifest invalid.

| Field type          | Keywords                                                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `string`            | `title`, `description`, `default`, `enum` (a dropdown), `minLength`, `maxLength`, `multiline` (a text area), `secret`      |
| `number`, `integer` | `title`, `description`, `default`, `minimum`, `maximum`                                                                    |
| `boolean`           | `title`, `description`, `default`                                                                                          |
| `array`             | `title`, `description`, `default`, `minItems`, `maxItems`, `items` (any supported field), `addLabel`, `defaultFrom`, `csv` |
| `object`            | `title`, `description`, `properties`, `required`                                                                           |

The root schema can optionally declare `tabs`, each with an `id`, `title`, and
`properties` list of root field names. Tabs must have unique IDs and assign every
root property exactly once. Switching tabs preserves edited values; saving validates
all tabs and opens the first tab with an error. Without `tabs`, fields render together.

SDK 2 adds nested objects and lists (at most five nested fields and 500 list items),
with the same validation in the panel and runtime. Tabs, nested objects, `visibleWhen`
and the string `widget`, `format` and `maxItemsFrom` keywords need `"sdk": 2` or higher
in the manifest; the validator refuses them with `"sdk": 1`. Fields can declare
`visibleWhen: { "property": "type", "equals": "team" }` relative to their containing
object. This controls visibility; hidden saved values are still validated and retained.

String `widget` values provide `user` (search and explicit login selection), `map`
(server map selector), `script` (server script selector), or `order` (pick/ban/random
steps stored as `p:1,b:2,r`). An order can set `maxItemsFrom: "maps"` to limit steps
against a root list. `format: "underscore-pair"` validates exactly one underscore.
These are fixed panel controls, not executable code from plugins.

Arrays with `addLabel` render repeatable rows with a full-width Add button.
A user-login list can set `defaultFrom: "current-user"` to initially include the
current admin when no stored value/default exists. Object lists can declare a CSV
mapping, for example:

```json
"csv": {
  "columns": { "name": "Team" },
  "lists": { "players": ["Player Login 1", "Player Login 2"] },
  "seed": "seed"
}
```

`columns` maps config properties to CSV column headers, `lists` collects nonempty
columns into a list property, and `seed` fills that property with the row number
starting at 1. Imported JSON and CSV are validated before replacing the form values.

The root-level `tmevents` keyword (SDK 5) maps Trackmania Events data to config
fields. At least one dotted path is required; `maps` points to a list of map files,
`teams` and `players` to participant lists, `type` to the mode field, and `order`
to a pick-and-ban order field. For example:

```json
"tmevents": { "maps": "maps", "type": "pickAndBan.type", "teams": "pickAndBan.teams", "players": "pickAndBan.players", "order": "pickAndBan.order" }
```

`required` lists the fields that must have a value. `pattern` is not supported, because the regex would run on the panel.

`secret` fields must be top-level strings (API keys). They are write-only: the panel never shows a saved value, a field left empty keeps it, and config exports leave it out.

`ctx.config()` returns the settings with the defaults filled in. When an update changes the schema, stored values that no longer fit fall back to their default, field by field. Without a `configSchema` the plugin has no settings form, and `ctx.config()` returns `{}` unless the plugin saved something itself.

## Storage

`ctx.storage` keeps JSON values per server. Each server holds at most 1000 keys and 1 MB for a plugin, with up to 64 KB per value. Keys are 1-128 printable characters without spaces, and `keys(prefix)` lists them. The data is deleted when the plugin is uninstalled from the server.

## Server calls

`ctx.gbx.call(method, ...params)` reaches the dedicated server directly, limited per capability:

- **Always:** `GetCurrentMapInfo`, `GetNextMapInfo`, `GetCurrentMapIndex`, `GetNextMapIndex`, `GetPlayerList`, `GetPlayerInfo`, `GetMainServerPlayerInfo`, `GetModeScriptInfo`, `GetModeScriptSettings`, `GetScriptName`, `GetServerName`, `GetServerComment`, `GetVersion`, `GetMaxPlayers`, `GetMaxSpectators`.
- **`maps:read`:** `GetMapList`, `GetMapInfo`.
- **`maps:write`:** `NextMap`, `RestartMap`, `JumpToMapIndex`, `JumpToMapIdent`, `SetNextMapIndex`, `SetNextMapIdent`, `AddMap`, `AddMapList`, `InsertMap`, `InsertMapList`, `RemoveMap`, `RemoveMapList`, `ChooseNextMap`, `ChooseNextMapList`.
- **`players:moderate`:** `Kick`, `Ban`, `UnBan`, `BanAndBlackList`, `BlackList`, `UnBlackList`, `ForceSpectator`, `ForceSpectatorTarget`, `SpectatorReleasePlayerSlot`, `ForcePlayerTeam`, `AddGuest`, `RemoveGuest`, `Ignore`, `UnIgnore`, `GetBanList`, `GetBlackList`, `GetGuestList`, `GetIgnoreList`.
- **`mode:control`:** `SetModeScriptSettings`, `SetScriptName`.

`ctx.gbx.callScript(method, ...params)` triggers mode script events (`TriggerModeScriptEventArray`). The state reads (`Trackmania.GetScores`, `Trackmania.WarmUp.GetStatus`, `Maniaplanet.WarmUp.GetStatus`, `Maniaplanet.Pause.GetStatus`, `Trackmania.GetPointsRepartition`, `Maniaplanet.Mode.GetUseTeams`) are always allowed; everything else needs `mode:control`.

Manialink and chat methods are never available here: use `ctx.ui` and `ctx.chat`. Methods that return passwords or IP addresses aren't available at all.

## Web requests

`ctx.http.fetch(url, { method, headers, body, timeoutMs })` needs an `http:<host>` capability for the URL's host, and:

- only `https://` on the default port, without credentials in the URL;
- never to a private, loopback or link-local address, wherever the name points;
- no redirects are followed;
- bodies up to 256 KB, answers up to 1 MB, 10 seconds by default and 30 at most;
- `Host`, `Connection` and other hop-by-hop headers can't be set.

The answer is `{ status, headers, body, json() }`.

## Limits

Every plugin runs in its own QuickJS interpreter inside a WebAssembly instance, without Node.js, network or file access, and without the service's environment variables.

| Limit                                             | Value                          | When it's crossed   |
| ------------------------------------------------- | ------------------------------ | ------------------- |
| Memory                                            | 32 MB                          | turned off          |
| Loading (evaluating the bundle and `create`)      | 2 s                            | turned off          |
| One callback, timer or promise continuation       | 500 ms                         | interrupted, warned |
| CPU per minute, all callbacks together            | 6 s                            | turned off          |
| `start()` and `stop()` finishing their async work | 10 s                           | load fails / logged |
| Uncaught errors                                   | 100 per minute                 | turned off          |
| Rate limit rejections                             | 300 per minute                 | turned off          |
| Server calls                                      | 20 per second, bursts of 50    | `RateLimitError`    |
| Chat messages                                     | 2 per second, bursts of 10     | `RateLimitError`    |
| Widget updates                                    | 40 per second, bursts of 100   | `RateLimitError`    |
| Storage writes                                    | 10 per second, bursts of 50    | `RateLimitError`    |
| Web and Nadeo requests                            | 1 per second, bursts of 10     | `RateLimitError`    |
| File manager lists                                | 1 every 2 seconds, bursts of 5 | `RateLimitError`    |
| Admin notifications                               | 1 per minute, bursts of 3      | `RateLimitError`    |
| Timers / handlers / widgets / calls in flight     | 100 / 1000 / 200 / 100         | `LimitError`        |

A plugin that is turned off stays off on that server until an admin turns it back on. The admins get a notification saying why. A callback that runs too long is stopped where it is, but the plugin keeps running; the admins get a warning notification, at most one per plugin every 10 minutes. A plugin that keeps doing it runs into the CPU budget and is turned off.

## Testing your plugin

- Unit-test the plugin's own logic with any test runner. `definePlugin` only registers the plugin when it runs inside a panel.
- Try it on a test server. Upload the zip on **Plugins → Uploaded**, install it on a server you're an admin of, and watch the GBX service log: everything the plugin logs carries its `pluginId`.
- To work on TMControlPanel itself, `apps/gbx-service/test/plugins/sandbox.test.ts` runs packaged plugins against a fake dedicated server.

## Publishing to the marketplace

The marketplace is a GitHub repository. Its pull requests are the review:

1. Run `tmcp-plugin pack`, and attach the zip to a release of your plugin's repository.
2. Open a pull request on the registry that adds `plugins/<slug>/versions/<version>.json` with the `url`, `sha256` and `publishedAt` printed by `pack`, plus an optional `changelog`.
3. The registry's CI downloads the package, checks its sha256 and validates it the same way a panel does. A maintainer reviews the code and the capabilities.

Once merged, the version shows up in every panel within minutes. See the registry's README for the review checklist.

**Updates** are new versions with a higher version number. Admins choose when to update, and an update that asks for more capabilities needs their consent again. A version can't be changed after it is published; publish a new one instead.

## Example

[`packages/plugin-sdk/examples/hello`](../packages/plugin-sdk/examples/hello) is a complete plugin. It greets players when they join, counts the greetings per player in storage, and shows a widget with a button. It uses settings, a command, an event, an action, a widget and storage.

# Changelog

Release notes of TMControlPanel, newest first. The entries are the descriptions of the [GitHub releases](https://github.com/tmservers/tmcontrolpanel/releases).

## [1.5.0] - 2026-12-13

### New Features

- **Custom dashboards**: build your own page from widgets of several servers at once, for example the map carousel, player list and chat of one server next to the live ranking and chat of another. Open **Dashboards** in the sidebar, add widgets, and drag and resize them on the grid. Each user can keep several named dashboards.
- **Dashboard widgets**: map carousel, map info, jukebox, live players, live ranking, scores, team scores, chat, chat log, player list, watchdog, access lists, match settings, recent matches and server status. Every widget follows the permissions of its server, so a widget you can't use shows a lock instead of its data. Panel admins can add widgets of every server.
- **Shared dashboards**: share a dashboard with users or groups, read-only or with edit rights. Shared dashboards appear under **Shared with you**, where you can duplicate one into your own or leave it. Only the owner can rename, delete or change the sharing.
- **Dashboard view**: switch between dashboards from the title, preview each layout on the dashboards page, and use **Expand** to fill the panel window or **Fullscreen** for the whole screen.
- Dashboard keyboard shortcuts: `g b` opens the dashboards, `{` and `}` switch to the previous or next one, `e` expands, `f` goes fullscreen, `Shift+E` toggles editing, `a` adds a widget and `Ctrl+S` saves. They can be changed in **Settings** like the other shortcuts.
- **Controllers on other machines**: connect the machine of any server over SSH from **Server → Server controller → Other machine**, without a cloud project, and link and manage the controller that runs there. Each server gets its own SSH key, stored encrypted with `SECRETS_KEY`. A password is only used once to install the key and is not stored; without one, the page shows the command that adds the key. An expected host key fingerprint is optional. Status, logs, power, update, settings and plugins work on these controllers; installing, switching and removing a controller is still limited to servers in a cloud project.

### Changes

- The map carousel and map info adapt to the space they get: in a narrow or tall dashboard widget the map info stacks vertically, and carousel cards size to the widget instead of the window.
- `scripts/rotate-encryption-keys.ts` also rotates the SSH keys of connected machines.

### Bug Fixes

- A refused SSH login to a controller machine is no longer reported as a changed host key.
- With a wrong expected host key fingerprint, the machine is no longer saved and shown as connected.
- The settings of a controller stack started with its default `.env` file are shown again.
- Updating a controller that is already on the latest version says so instead of "updated from X to X".
- Adding the panel's SSH key keeps the last key of an `authorized_keys` file that has no newline at the end.

## [1.4.1] - 2026-12-11

### New Features

- **Avoid Duplicate Commands**: when a server controller is linked, the panel ignores its own chat commands that the controller also has, so a command no longer runs twice. With PyPlanet, for example, `//skip` skipped two maps. On by default, under **Server → Settings**. Linking, switching or removing a controller applies it without a reconnect. Only chat is affected: panel buttons and the API still run these commands, and the controller's own admin list decides who may use them.
- **Disabled Chat Commands**: turn **Avoid Duplicate Commands** off to choose the disabled commands yourself, for example for a controller that isn't linked to the panel. `/help` and `/commands` leave out disabled commands, and snapshots keep the list.
- `//spec` accepts a player's name as well as a login. Case, colours and spaces in names don't matter. When several players match, nobody is moved and the matches are listed.

### Bug Fixes

- A player without a staff role who typed a staff command such as `//pause` no longer sets off an endless stream of refusals in the panel's live chat. `/sysinfo` and `/diagnostics` had the same problem. The service now ignores the dedicated server's own messages, both as commands and for manual chat routing.
- The **Moderator** and **Admin** labels in the `/commands` window are readable again in the default theme.

## [1.4.0] - 2026-12-11

### Breaking Changes

- **Multi-host setups**: update the panel host and let its migrations finish before you update hosts that only run the GBX service. A new GBX service on an old database turns off the health watchdog of servers with a Hetzner machine as target. The single-host compose files already start in the right order.

### New Features

- **More cloud providers**: next to Hetzner Cloud, the panel can now create and manage Trackmania servers on **Amazon Lightsail** and **Amazon EC2**. An AWS project needs an IAM access key and a region; the key is checked when you save it and stored encrypted with `HETZNER_KEY`. Create machines, add, restart, stop and delete Trackmania servers on them, read their logs, and see prices, CPU and network use.
- **Own VPS**: install Trackmania servers on a Debian or Ubuntu machine you already have, over SSH. The panel checks the machine first, shows the setup log, and leaves the machine untouched when you unlink it. It can also be the machine the panel runs on, which needs the new `extra_hosts` entry from the compose file.
- **Match events**: plan a server that only exists for a match. The panel creates the machine before the start (20 minutes by default), loads a saved setup with maps, scripts, settings, plugin theme and guest list, and deletes the machine once the server is empty after the end. A planned event can be edited until its machine is being created. It can switch to a similar machine when yours is sold out, replaces a machine that doesn't come online, and keeps the recorded matches as a CSV download. Works in Hetzner, Lightsail and EC2 projects, from **Match events** on the project page.
- **Server controllers**: manage the PyPlanet, EvoSC, MiniControl or ManiaControl next to a server from **Server → Server controller**. See its version, status and logs, start, stop, restart or update it, change its admins and basic settings, and turn its plugins on and off. On servers the panel set up you can also add, switch or remove a controller. Works on every cloud project, including your own VPS. New servers are linked automatically; link existing ones once on the page. PyPlanet admins can be changed without a restart.
- **Schedules and idle stop for EC2**: start and stop a machine on a weekly schedule, and stop it after 15 to 1440 minutes without players. Off by default.
- **Duplicate cloud projects**: copy a project with its key and members, for example to use another AWS region or switch between Lightsail and EC2.
- **Public status pages**: share a page without login that shows whether a server is online, its current map and the player count. Admins choose whether to also show players, the live leaderboard, recent matches and server records under **Server → Status page**. Comes with an embed for websites, a badge and a Discord preview. Shows nicknames only, never logins. Off by default.
- **Keyboard shortcuts**: `Ctrl+K` opens a command palette with pages, servers and server and plugin actions, `Ctrl+Space` switches servers, and `?` lists every shortcut. Skipping, restarting and pausing a map ask for confirmation. Change, disable or reset shortcuts per account in **Settings**.
- **Staff chat commands**: moderators and admins can use `//skip`, `//res`, `//endround`, `//pause`, `//unpause`, `//kick`, `//mute`, `//unmute` and `//spec` in game, without a plugin. `//ban` and `//unban` are for admins only, and use the dedicated server's own ban list, which is cleared when that server restarts.
- **Commands window**: `/commands` opens a list in game of every panel, staff and plugin command. Staff commands are only shown to staff.

### Changes

- **Admin → Hetzner** is now **Admin → Cloud**. Existing projects, roles and permissions keep working, and old links redirect.
- Server pages moved to a second sidebar next to the main one, which collapses to icons on those pages and expands on hover. On other pages it's the other way around: the pages of the selected server stay next to the main sidebar as icons, and the two swap sizes when you hover them.
- Quick setup works with Hetzner, Lightsail and EC2 projects.
- Watchdog recovery can restart or reboot Lightsail, EC2 and own VPS machines too. It stays away from machines that were stopped on purpose.
- The dashboard shows the machines of every cloud project with their provider.
- New cloud machines need at least 2 GB of RAM, because the setup runs out of memory on smaller ones. Smaller plans are no longer listed.

### Bug Fixes

- The panel connects to a server where EvoSC, MiniControl or another controller already routes the chat. It used to refuse the whole connection.
- The HUD page works on servers with PyPlanet, which reports the game's API version in another format.
- Tooltips open when you tap them on a touch screen and stay open until you tap again or elsewhere.
- **Restart** on a cloud machine, and the restart by the health watchdog, now really restart the game server. Before, they only did so when a new image was available, so a server that hung stayed that way.
- Deleting a Trackmania server from a cloud machine also deletes its server controller, the controller's database and their volumes. They kept running before. To clean up after a server you deleted earlier, run `docker compose -p stack-N down -v` on the machine, where `N` is the number of the deleted server.
- Setup commands that fail on a cloud machine show the output of the script instead of an empty error.
- A panel that stops while it applies a server snapshot blocks the next one for 2 minutes instead of 15.

### Plugins

Plugins can now use **Plugin SDK 7**. SDK 6 and older plugins keep working. **Local Leaderboard**, **Scoreboard** and the new versions of **Live Round** and **Time Attack Leaderboard** need this panel version.

- **New: Local Leaderboard** (`local-leaderboard` 1.3.1): lists the server's best times on the current map and updates live. Replaces the game's records widget; turn off "Hide the game's records widget" to keep it.
- **New: Scoreboard** (`scoreboard` 1.2.2): replaces the game's scoreboard with one that shows ranks, flags, points or times, teams and round progress. In reverse cup, icons mark eliminated players and players on their last chance.
- **Live Round** 2.1.12 → 2.2.0: hides the game's small scores table by default, also for existing installs; turn off "Hide the game's scores table" to keep it. Close finishes show on the right player, and clicking a row no longer leaves a player stuck as a spectator for the next round.
- **Live Ranking** 2.1.3 → 2.1.5: clicking a row no longer leaves a player stuck as a spectator for the next round.
- **Time Attack Leaderboard** 2.1.4 → 2.2.2: players who left the server keep their country flag.
- **Team Score** 2.1.5 → 2.2.0: slides off the top of the screen while driving.
- **Admin Help** 2.1.2 → 2.1.3, **eCircuitMania** 2.2.1 → 2.2.2, **Map Info** 2.1.10 → 2.1.11, **Match** 2.1.7 → 2.1.8, **Openplanet Control** 2.1.3 → 2.1.4, **Player Info** 2.1.3 → 2.1.4, **Records Info** 2.1.8 → 2.1.9 and **Time Attack Active Runs** 2.1.7 → 2.1.8. Rebuilt with the updated UI kit, with no other changes.
- For plugin authors: `records.top` returns the best local times on a map, the `hideUiModules` manifest field hides built-in game UI while a plugin runs, and the UI kit has a `CountryFlag` component and a `hideDirection` option on `WidgetFrame`. Plugins can no longer declare a `commands` chat command.

### Documentation

- New guides for cloud providers (AWS setup, IAM policies, costs, schedules, match events and own VPS), server controllers and public status pages. The plugin SDK guide covers SDK 7.
- The privacy policy covers cloud providers, match events, server controllers and public status pages.

### Known Issues

- Restarting the GBX service while a machine is stopped on purpose makes the health watchdog report its servers as offline. It doesn't try to recover them, and the alerts stop once the machine runs again.
- Deleting a Trackmania server from a cloud machine doesn't free its slot. A machine whose last slot was used takes no new servers; create a new machine instead.
- On macOS, `Ctrl+Space` also switches the input source. Pick another shortcut for the server switcher in **Settings**.

## [1.3.0] - 2026-12-03

### New Features

- **Server snapshots**: save, compare, restore and clone a server's setup from the new **Snapshots** page: server settings (without passwords), mode script and settings, map list order and plugin state, config and version. Restores and clones snapshot the current setup first, and the panel takes an automatic snapshot before bulk map changes, match settings loads and playlist changes (25 kept per server).
- **Health watchdog**: the GBX service checks each server every 15 seconds for failed pings, long offline periods, silent callbacks and mode scripts that stop responding while players are online. It can notify you, restart the Trackmania container or power-cycle a Hetzner machine, backing off up to 1 hour between attempts. Turn it on per server on the new **Health watchdog** page; off by default.
- **Webhooks**: send server, match, record, moderation, plugin and watchdog events to Discord or any HTTP endpoint, per server or per group, with a delivery log, test sends and automatic retries. Generic webhooks are signed with HMAC. Private and loopback targets are blocked unless listed in `WEBHOOK_ALLOWED_PRIVATE_HOSTS`.
- **Scheduled tasks**: restart the map, load or export match settings, or post a chat announcement on a cron schedule (with time zone) or a fixed interval, from **Server → Scheduled tasks**. Missed runs are logged instead of replayed.
- **Player profiles and search**: the new **Players** page searches players by login or nickname across every server you can open. A profile shows known nicknames, first and last seen, playtime per server, records and matches, and, for servers you moderate, moderation history and recent chat. Playtime is counted from this release on.
- **Chat log**: store player chat per server and search it by text, login and date on the new **Chat** tab of the Players page, or open a player's recent messages from the player list. Off by default; turn on **Chat log** in a server's settings and pick a retention of 1 to 365 days (default 30).
- **Group bans**: ban a player from every server in a group from **Admin → Groups → Bans**, with a reason and an optional expiry. Banned players are kicked when they join or when the ban is added, and ban lists can be exported and imported as JSON.
- **HUD layout**: move, scale and hide the game's built-in UI modules per server and mode script from the **HUD Layout** tab on the server plugins page, with a draggable preview. Needs a mode with script API 3.2.0 or later; the layout is applied on connect, mode change and map start.
- **Admin game window** in game: open it with `/game` or the admin action button to jump to a map, set the next map, remove maps, add maps from the server's files, skip or restart, and change the mode script and its settings.
- **Metrics**: the GBX service can serve Prometheus metrics for connections, cluster leases, plugins, the event archive, HTTP and WebSocket traffic and process resources. Set `METRICS_TOKEN` for `/metrics` on the service port, or `METRICS_PORT` and `METRICS_HOST` for a separate listener; off by default. The new **Admin → Metrics** page shows the same data without Prometheus, for admins and roles with the new `metrics:view` permission.
- **Account deletion**: users can delete their own account from Settings, after seeing which servers, groups and Hetzner projects they still manage. Their access, API keys, notifications, chat messages and player sessions are removed. The last panel admin can't delete their account.
- **Server switcher** in the sidebar, and Hetzner quick setup can now use an existing machine, choose the controller, put the new server in a group and show provisioning progress.
- **First-visit guide** that walks new users through the panel, adapted to their permissions. Restart it from the account menu with **Show guide**.
- Signed-out visitors to `/` see the landing page instead of being sent to the login page.

### Changes

- The panel has a refreshed look, and the server sidebar is grouped into sections. **Files** is under Advanced and **Scheduled tasks** sits at the bottom.
- Every panel page has a title and description, buttons have tooltips, and loading text is replaced with skeletons and spinners.
- The game, plugins, maps, live, Hetzner project and admin servers pages load their data in parallel, and the game page streams its settings in.
- Mode script settings and the script name refresh when a new map starts.
- Game modes show readable names.
- Plugin uploads use a drag-and-drop area.
- The cluster tab shows workers as cards, separate from the server list.
- In-game windows update in place instead of flickering on every redraw.

### Bug Fixes

- Server settings, the HUD layout tab, tab bars, modals and wide tables fit narrow screens instead of widening the page.
- Form inputs line up when labels have hints or a required marker, and the dedicated server login hint shows under both credential fields.
- The map records table fills the modal next to the map card, and the plugin config dialog no longer widens while maps load.
- Plugin version delete buttons and the Hetzner server actions menu are aligned and sized correctly.

### Plugins

Plugins can now use **Plugin SDK 6**. SDK 5 and older plugins keep working.

- New `files:read` capability: list the mode scripts and maps in the server's file manager without seeing their contents or the file manager credentials. Requires SDK 6.
- The SDK `Select` no longer shows the hidden entry through the field, and its open list is no longer clipped.
- **Live Round** 2.1.11 → 2.1.12, **Live Ranking** 2.1.2 → 2.1.3, **Player Info** 2.1.2 → 2.1.3, **Time Attack Leaderboard** 2.1.3 → 2.1.4 and **Time Attack Active Runs** 2.1.4 → 2.1.7. Country flags load for players who join late, and fake players show the World flag.
- **Admin Help** 2.1.1 → 2.1.2, **eCircuitMania** 2.2.0 → 2.2.1, **Hello** 1.2.1 → 1.2.2, **Map Info** 2.1.9 → 2.1.10, **Match** 2.1.6 → 2.1.7, **Openplanet Control** 2.1.2 → 2.1.3, **Records Info** 2.1.7 → 2.1.8 and **Team Score** 2.1.4 → 2.1.5. Rebuilt with the select and window flicker fixes, with no other changes.

### File Manager

File manager 1.5.2, image `marijnregterschot/trackmania-server-fm:latest`. Pull the new image to get this fix.

- Files whose names contain `#`, `?` or `%` open, download and save correctly.

## [1.2.0] - 2026-11-28

### New Features

- **Event archive.** The GBX service can store every raw callback of a server as compressed NDJSON in an S3-compatible bucket such as Cloudflare R2, without database or Redis writes. Turn it on with `EVENT_ARCHIVE_ENDPOINT`, `EVENT_ARCHIVE_BUCKET`, `EVENT_ARCHIVE_ACCESS_KEY_ID` and `EVENT_ARCHIVE_SECRET_ACCESS_KEY`, mount a persistent volume at `/data/events`, and enable **Record Events** in each server's settings. See `docs/event-archive.md`.

### Changes

- A plugin callback over the time limit no longer turns the plugin off. The callback is still interrupted, and the server's admins get a warning notification, at most once per plugin every 10 minutes. The limit per callback goes from 100 ms to 500 ms. Crashes, memory, the CPU budget and rate limit abuse still turn a plugin off.
- Personal best lookups for the same map are merged into one Nadeo request, simultaneous world record lookups share one, and map ids are cached for 24 hours, so joins and map changes no longer queue up behind the shared rate limit.
- Plugins that read live data (`ctx.live.liveInfo`, `activePlayers`) several times in one callback get it copied into the sandbox once per callback instead of on every read. Every installed plugin version gets this speedup, for example Live Round on a 27-player lobby uses about seven times less sandbox CPU.
- Requests to eCircuitMania, from the panel and the eCircuitMania plugin, send `NADEO_CONTACT` as the user agent. Other plugin hosts still get the generic one.

### Bug Fixes

- Pausing between the end of a round and its score table no longer makes plugins skip that round or lets the next round overwrite its records. The pause takes effect once the round is scored.
- The event archive stores mode script callbacks that the dedicated server sends as indented JSON under their script event name, instead of as escaped strings under `ManiaPlanet.ModeScriptCallbackArray`.
- Finishes during warm-up and pauses are stored without a match, and finishes of cancelled or repeated runs are detached instead of overwritten.

### Plugins

Versions below are the latest published ones.

- **eCircuitMania** 2.1.1 → 2.2.0. Requests are paced to stay under the rate limit, so finishes and rounds are no longer lost, and a failed request is retried once before it is reported to Sentry. Sending player finishes is now an option that is off by default, also for existing installs: turn on "Send player finishes" to keep sending every finish.
- **Live Round** 2.1.8 → 2.1.11. Uses far less CPU during busy rounds, so large lobbies no longer get the widget turned off. Joining players show up right away with their personal bests.
- **Player Info** 2.1.1 → 2.1.2. Personal bests of joining players are requested together, and players who join during a map change no longer go missing.
- **Team Score** 2.1.1 → 2.1.4. Long team names wrap onto two lines inside the name panel, and live data is read once per update.
- **Live Ranking** 2.1.1 → 2.1.2. Reads live data once per update instead of on every row.

## [1.1.0] - 2026-11-20

### Breaking changes

- Manialink color themes are replaced by **theme presets**. Servers and groups now pick a preset (Default or Broadcast) or inherit one. Custom color themes saved before this release are ignored and fall back to Default, so pick a preset again on the server or group theme page.
- The plugin API is now **SDK 5**. Plugins built for SDK 4 and older keep working, but the first-party plugin updates listed below need SDK 5 and are only offered to panels on this release.

### New Features

- **Theme presets** for in-game Manialinks, with a preview in the panel. The new **Broadcast** preset gives every core page and first-party widget a broadcast-style layout. Changing a server's preset re-renders open pages in game without a reconnect.
- **Trackmania Events import** in plugin settings. Connect your Trackmania Events account under Settings, Connected apps, then import an event's teams, seeding, maps and pick and ban into a plugin (Match plugin). Every step can be edited before it is applied, and tracks missing from the server are downloaded during the import. Configure with `TMEVENTS_CLIENT_ID`, `TMEVENTS_CLIENT_SECRET` and `TMEVENTS_REDIRECT_URI`.
- **Plugin SDK 5.**
  - Write widgets and windows as TSX components (maniatsx) instead of Handlebars templates, with a shared UI kit (`@tmcontrolpanel/plugin-sdk/ui`: `Page`, `WindowFrame`, `WidgetFrame`, `Panel`, `UiTable`, `Label` and `HideWhileDriving`), typed actions and access to the server's theme preset with `ctx.ui.themeData()`. Handlebars templates still work.
  - Check whether a player is a panel admin of the server with `ctx.players.isAdmin`, and show action buttons only to admins with `adminOnly`.
  - Build paginated tables with the shared `components/table` partial.
  - Subscribe to any dedicated server callback with `gbx:` events (`gbx:*` for all). Manialink answers and tunnel data are never delivered.
  - Report exceptions to the operator's Sentry with `ctx.captureException`, tagged with the plugin and server.
  - Config schemas can declare where a Trackmania Events import writes (`tmevents`).
- "Check for updates" button on the server plugins page, so a newly published plugin version shows up without waiting for the marketplace cache.
- Plugin settings forms show Nadeo display names next to player logins.
- The action group and Codriver window in game are rendered from TSX and follow the server's theme preset.

### Changes

- Page headings moved into the shared panel layout.
- TMControlPanel chat notices use the panel's primary green.
- The Codriver confirmation hint in game is on its own line.
- Published the privacy notice with contact details.

### Bug Fixes

- Plugin list buttons are aligned.
- The Trackmania Events credentials are passed to the web container in the compose files.

### Plugins

The first-party plugins in the marketplace are rewritten as TSX components on SDK 5 and have Broadcast theme layouts. Versions below are the latest published ones.

- **New: Openplanet Control** (`openplanet` 2.1.2). Detects Openplanet and its signature mode, enforces whether it is allowed, which signature modes are accepted and a minimum version (warn, force to spectator or delayed kick), and gives admins a window with every player's signature. Flagged players get a help window that explains how to fix it.
- **New: Team Score** (`team-score` 2.1.1). Head-to-head scoreboard for teams mode with custom team names, colors and logos, a marker for the team leading the round, an orange status strip during warm-up, and automatic team placement for configured players.
- **Match** 1.4.1 → 2.1.6. Imports teams, seeding, maps and pick and ban from Trackmania Events, replacing the CSV team import. Pick and ban rows start below the header, and player name styling no longer leaks into chat messages.
- **eCircuitMania** 1.2.1 → 2.1.1. Failed eCircuitMania requests are reported to Sentry.
- **Map Info** 1.1.1 → 2.1.9. White map names now end in the widget's text color.
- **Live Round** 1.2.1 → 2.1.8 and **Live Ranking** 1.1.1 → 2.1.1. The rank quad is only colored in teams mode.
- **Time Attack Leaderboard** 1.1.1 → 2.1.3. The personal best box is drawn above its row.
- **Admin Help** 1.2.1 → 2.1.1, **Player Info** 1.2.1 → 2.1.1, **Records Info** 1.3.1 → 2.1.7 and **Time Attack Active Runs** 1.1.1 → 2.1.4. Ported to TSX with Broadcast layouts.

## [1.0.0] - 2026-11-06

### TMControlPanel Release

### Breaking changes

- GoControlPanel is now **TMControlPanel**. New name, branding and identifiers.
- The panel is split into two containers: the web panel and a new **GBX service** that holds the dedicated server connections, live updates, match recording and plugins. You now run both images (`tmcontrolpanel` + `tmcontrolpanel-gbx-service`, with `-postgres` variants).
- Server credentials are now stored encrypted.
- Upgrading from the beta is a side-by-side migration. Follow `docs/migrating-beta-to-release.md` before pulling `:latest`.

### New Features

- **Plugin marketplace**: install third-party plugins that run in a sandbox. The built-in plugins are now first-party marketplace packages.
  - Plugin settings use config schemas and tabbed forms.
  - Plugins can send events to other plugins.
  - Manialink themes for plugin UIs (SDK 4).
- **Public API** (`/api/v1`) with API keys per server or group. Covers players, maps, jukebox, game control, chat, server settings, plugins, file manager, fake players and server commands. Interactive docs are built in.
- **Codriver** (experimental): an AI assistant that runs server tasks in the panel or in game via `/co`. Includes budgets, usage history and permissions.
- **Clustering**: run several GBX workers and nodes. Servers are spread across them and handed over automatically, and a cluster status view is included.
- Send selected match rounds to eCircuitMania from Records (admin only).
- File manager: move, rename and download files.
- Hetzner: update Trackmania servers and file managers over SSH.
- Native system commands for server management and diagnostics.
- Database backup script, plus guides for moving the database and Redis to their own host.
- Mode type strings listed in the script generator.
- Trackmania formatting shown in map and nickname pickers.
- New landing page.

### Security

- Admin actions are authorized on the server side for every linked resource, and match deletion and exports are scoped to their server.
- Audit log access limited to targets you administer. Secrets stay out of audit entries and the browser.
- Map downloads restricted to public hosts.
- SSH host keys verified for provisioned servers.
- Security headers and request size limits added.
- Revoking a user's permissions now takes effect on open live connections.
- Runtime dependencies with published advisories upgraded.

### Bug Fixes

- Panel shows a notice instead of crashing when a server is unreachable.
- Servers that have never connected keep retrying instead of giving up.
- Fixed lost records and errors when players connect.
- Chat config is saved before it's applied to the server.
- Dialogs fit on small screens.
- Trackmania-formatted text is escaped properly before rendering.

## [0.12.0-beta] - 2026-08-26

### New Features

- Added button to randomize map order on Maps page.
- Added turn timeout to Match plugin pickban.
- Added controller support to Match plugin pickban.
- Added server messages for: (manage on Plugins page -> Chat tab)
  - Script change
  - Match settings load
  - Script settings change
  - Maplist change

### Bug Fixes

- Fixed checkpoint delta times not being calculated correctly in Live Round plugin

## [0.11.3-beta] - 2026-08-12

### New Features

- Added check to Match plugin config so that there can't be more pickban steps than maps.

### Bug Fixes

- Fixed deprecated web identities request.
- Fixed commands and actions from plugins not unloading.

### Changes

- Updated Next, React, and Next WS packages.

## [0.11.2-beta] - 2026-08-01

### New Features

- Added Sentry support for more detailed telemetry. This is disabled by default, check the [documentation](https://github.com/tmservers/tmcontrolpanel#2-modify-the-configuration) to enable and configure it.

### Changes

- Set max retry count of client connection to 10.

## [0.11.1-beta] - 2026-07-25

### New Features

- Added checkbox to toggle `/help` command to server settings.
- Added option to update existing server when creating a Hetzner server.

## [0.11.0-beta] - 2026-07-25

### New Features

- Added the Match plugin. With this plugin you can manage a match on the server it includes the following features:
  - Script to use for the match.
  - Maps to be used for the match. Select from local maps on the server or pick a folder with maps to use.
  - A pick and ban system.
    - Set player or team mode.
    - Set pick and ban order.
    - Option to let players choose the picked map's position.
    - Integrated pick and ban widget.
  - A lobby map and script.
  - Commands that admins can execute.
    - `/matchstart` - Starts the match.
    - `/matchstop` - Stops the match.
    - `/pause` - Pauses the match.
    - `/unpause` - Unpauses the match.
    - `/pickban` - Starts the pick and ban phase.
    - `/lobby` - Loads the lobby script and map.
    - `/setseeds <seed1> <seed2> ...` - Sets the seeds for the pick and ban order.
- Added the password to the joinlink if set.
- Added modal to view the logs of the following services on a Hetzner server.
  - Dedicated server
  - Filemanager
  - Servercontroller
- Added option to automatically create the server and add it to a group when creating a Trackmania server on Hetzner.
- Added a script generator to generate scripts with custom settings.
- Added config to the Live Round plugin.
  - Local Record text in widget.
  - Option to show points or just a finish flag when someone finishes.
  - Row count to update the number of players to display.
- Added `/help <plugin>` command to get information about a plugin.
- Added more detailed logging, this includes the type of action, the module and the function.

### Bug Fixes

- Removed deleted records from map records.
- Fixed server passwords that contained`$` not working.
- Refresh the map list when adding a new map.
- Fixed Nadeo account names search not returning the correct results.

### Changes

- Changed checkpoint splits from checkpoint diff to time diff in Live Round widget.

## [0.10.0-beta] - 2026-07-06

### New Features

- Added support for Plausible. You can enable Plausible by setting the new `PLAUSIBLE_API_HOST` environment variable.
- Added a filterbox for matchsettings files.
  - Requires the latest version (v1.3.0) for `marijnregterschot/trackmania-server-fm`.
- Added the Advanced page, on this page you can:
  - Manage fake players.
  - Get the server join link.
- Added option to set team points for Teams, TMWT, and TMWC modes.
- Added chat widget to the Live page, with this widget you can:
  - Send messages (Moderator and Admin only).
  - Read live chat.
  - Read chat history.

### Bug Fixes

- Fixed map records including deleted records.
- Fixed records not being deleted when deleting a match.
- Fixed maps getting downloaded to undefined folder when path is empty.
- Fixed mode script settings not being cast to the correct type.

### Changes

- Changed prefix of downloaded TMX maps from `map` to `TMX`.

## [0.9.1-beta] - 2026-07-01

### Bug Fixes

- Fixed players getting filtered out of live round after surpassing points limit in Teams mode.
- Set the correct points repartition when in Teams mode.

### Changes

- Use new `location` field in Hetzner Server object as `datacenter` is deprecated.

## [0.9.0-beta] - 2026-06-09

### New Features

- Added the Server Plugins tab to the Plugins page where you can manage server plugins.
  - Requires the latest version (v1.2.0) for `marijnregterschot/trackmania-server-fm`.
- Added more control for Trackmania servers on Hetzner like restarting and stopping the server.
  - Note this only works for servers created after this release.
- Added input to select SSH keys when creating a Hetzner server.
- Admins can now see all groups.

### Bug Fixes

- Fixed day on TOTD being the previous day.
- Now only sends scores from players who started the round to eCircuitMania.

### Changes

- Renamed Interface page to Plugins.

## [0.8.1-beta] - 2026-05-20

### Bug Fixes

- Fixed the UserData volume being mounted to the wrong directory in ManiaControl.

## [0.8.0-beta] - 2026-04-17

### New Features

- Added team colors to Live Round and Live Rankings plugins for Teams mode.
- Added support for multiple Trackmania servers per Hetzner server.

### Bug Fixes

- Specify server id when storing manialinks.

> Note: Multiserver only works with Hetzner servers created after this release. Server controllers are also not implemented for now.

## [0.7.8-beta] - 2026-04-10

### New Features

- Added button to reload all plugins.

### Bug Fixes

- Clear all Manialinks in cache after start.

## [0.7.7-beta] - 2026-04-08

### New Features

- Added disconnect button to client.

### Changes

- Storing Manialinks in Redis now for more consistency.

## [0.7.6-beta] - 2026-04-03

### New Features

- Added ordering to groups and servers.
- Added record notifiers in Live Round plugin.

## [0.7.5-beta] - 2026-03-29

### Bug Fixes

- Actually log the fucking response. :clown:

## [0.7.4-beta] - 2026-03-29

### Documentation

- Added logging to Trackmania OAuth request.

## [0.7.3-beta] - 2026-03-28

### New Features

- Added next map button under carousel when the current map is not in the map list.

### Bug Fixes

- Fixed records info plugin not resetting records correctly on new map.

## [0.7.2-beta] - 2026-03-27

### New Features

- Added clients page to manage connections to server clients.
- Added option to change text of Local Record widget.

### Bug Fixes

- Fixed bug while retrieving local record on server in group without shareRecords enabled.

### Changes

- Added pino for logging.
- Notification stored for every server admin.

## [0.7.1-beta] - 2026-03-21

### New Features

- Added imports and exports for plugin configs.
- Added export for records.
- Can visit certain pages when server is not connected.

## [0.7.0-beta] - 2026-03-12

### New Features

- Added option to share records between servers in a group.
- Added menu to set the match points of a player on the Live page.
- Added reverse cup mode support.
- Added player info plugin and widget with the following fields:
  - Device
  - Camera
  - Online personal best
  - Local personal best

### Bug Fixes

- Fixed plugin not initializing with correct config.

## [0.6.3-beta] - 2026-01-04

### Bug Fixes

- Updated to latest Next and React versions to fix a vulnerability.

## [0.6.2-beta] - 2025-12-13

### Bug Fixes

- Fixed Hetzner deployment script.

## [0.6.1-beta] - 2025-12-13

### New Features

- Export match data to CSV.

### Bug Fixes

- Fixed Hetzner server setup not working because of missing Handlebars helper.

## [0.6.0-beta] - 2025-11-23

### New Features

- Added TMX map randomizer.
- Added `recording` and `editors` fields to eCircuitMania plugin.
- Added GoControlPanel server UI!
  - Map Info widget
  - Records Info widget
  - Time Attack Leaderboard widget
  - Time Attack Active Runs widget
  - Live Ranking widget
  - Live Round widget
  - Notify Admin widget
  - eCircuitMania window

### Bug Fixes

- Fixed map records showing DNFs as fastest times.
- Fixed TMX infinite scrolling on initial page render.

### Changes

- Removed `commands` table from database.
- Removed `interfaces` table from database.
- Removed interface editor.

## [0.5.0-beta] - 2025-09-11

### New Features

- Added audit logs page. Here admins can see every action done by users.

### Bug Fixes

- Removed clubs from Nadeo OAuth scope.
- Fixed nadeo campaigns not being downloaded in the correct path.
- Fixed being unable to remove maps from map list.

## [0.4.0-beta] - 2025-09-03

### New Features

- Added eCircuitMania plugin. Just enter your key and match data will be sent to eCircuitMania.
- Added points to round records in matches.
- New Nadeo page. Add maps and campaigns uploaded to nadeo. This includes:
  - Track of the Day
  - Weekly Shorts
  - Seasonal Campaigns
  - Club Campaigns
  - Clubs

### Bug Fixes

- Fixed player info not updating correctly on the Live page.

### Documentation

- Updated the docs with the latest pages.
- Added a wiki to the Github repository.

## [0.3.1-beta] - 2025-08-26

### Bug Fixes

- Fixed records being created double for a match.

## [0.3.0-beta] - 2025-08-26

### New Features

- Added Matches! Every time a map gets played a new match will be created. The records driven during the match will be stored.
- Records page. On this page you can see your matches with the records and all the records from the server maps.
- Hetzner Pricing page. In your Hetzner project there is now a page where you can see all the details and pricing of the different servers.

### Bug Fixes

- Fixed select dropdown not being visible when opened in a modal.

### Changes

- Made database name in the server setup optional.
- Filtered databases in the server setup based on the selected server controller.
- Connect to servers on project start instead of on first request.

## [0.2.1-beta] - 2025-08-25

### New Features

- Store SSH keys from created Hetzner servers in the database.

### Bug Fixes

- Live page active players not updating correctly.
- Fixed Hetzner servers not being able to get the IP address consistently.

## [0.2.0-beta] - 2025-08-08

### New Features

- Added option to host database on the same server as the dedicated server.

### Bug Fixes

- Fixed ranking on Live page not being calculated correctly.
- Sending changelog after the images are actually released.

### Changes

- Improved download of TMX mappacks by allowing a longer timeout and having a more efficient download process.

### Known Issues

- TMX might sometimes still timeout if the mappack is very big. The limit is at max 100 maps per mappack right now.

## [0.1.0-beta] - 2025-08-07

### New Features

- Added TMX support. You can search for maps and mappacks and download them or add them straight to your server.

### Bug Fixes

- Fixed background color being the wrong color.

### Changes

- Refactored the commands to be plugins.

> Note: If you had the admin command enabled you need to enable it again.

## [0.0.7-beta] - 2025-08-05

### New Features

- Added a button to remove all maps from the map list.
- Added a button to add all filtered maps to the map list.

### Changes

- Added icons to buttons.

## [0.0.6-beta] - 2025-08-02

### Changes

- Added metadata to the head.
- Updated some CI workflows.

## [0.0.5-beta] - 2025-07-30

### New Features

- Metrics modal for Hetzner servers.

### Bug Fixes

- Fix removing all users when searching for an empty string.

## [0.0.4-beta] - 2025-07-30

### Bug Fixes

- Refreshing table when adding, modifying or deleting a record.
- Fixed servers websocket connection reinitializing everytime you close/open the sidebar on mobile.

### Changes

- Search users now only returns the exact search input.
- Minor consistency changes.
- Added Created At column to every table and added default sort.

## [0.0.3-beta] - 2025-07-28

### New Features

- Added Hetzner server caching so it's easier to add a recently created server.
- Added Servercontroller support to Hetzner for EvoSC, ManiaControl, MiniControl and PyPlanet.
- Added Network and Volume management for Hetzner.
- Added Database setup for Hetzner.

## [0.0.2-beta] - 2025-07-25

### Bug Fixes

- Fixed duplicate mapUid issue if there are multiple maps with the same filename on the server.

## [0.0.1-beta] - 2025-07-25

### New Features

- Added Docker images for both the base MySQL build and a Postgres build.

### Changes

- Updated setup process to include the new Docker image

### Documentation

- Updated setup documentation using the new Docker image

[Unreleased]: https://github.com/tmservers/tmcontrolpanel/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/tmservers/tmcontrolpanel/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/tmservers/tmcontrolpanel/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/tmservers/tmcontrolpanel/compare/v0.12.0-beta...v1.0.0
[0.12.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.11.3-beta...v0.12.0-beta
[0.11.3-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.11.2-beta...v0.11.3-beta
[0.11.2-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.11.1-beta...v0.11.2-beta
[0.11.1-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.11.0-beta...v0.11.1-beta
[0.11.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.10.0-beta...v0.11.0-beta
[0.10.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.9.1-beta...v0.10.0-beta
[0.9.1-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.9.0-beta...v0.9.1-beta
[0.9.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.8.1-beta...v0.9.0-beta
[0.8.1-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.8.0-beta...v0.8.1-beta
[0.8.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.7.8-beta...v0.8.0-beta
[0.7.8-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.7.7-beta...v0.7.8-beta
[0.7.7-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.7.6-beta...v0.7.7-beta
[0.7.6-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.7.5-beta...v0.7.6-beta
[0.7.5-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.7.4-beta...v0.7.5-beta
[0.7.4-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.7.3-beta...v0.7.4-beta
[0.7.3-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.7.2-beta...v0.7.3-beta
[0.7.2-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.7.1-beta...v0.7.2-beta
[0.7.1-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.7.0-beta...v0.7.1-beta
[0.7.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.6.3-beta...v0.7.0-beta
[0.6.3-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.6.2-beta...v0.6.3-beta
[0.6.2-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.6.1-beta...v0.6.2-beta
[0.6.1-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.6.0-beta...v0.6.1-beta
[0.6.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.5.0-beta...v0.6.0-beta
[0.5.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.4.0-beta...v0.5.0-beta
[0.4.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.3.1-beta...v0.4.0-beta
[0.3.1-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.3.0-beta...v0.3.1-beta
[0.3.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.2.1-beta...v0.3.0-beta
[0.2.1-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.2.0-beta...v0.2.1-beta
[0.2.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.1.0-beta...v0.2.0-beta
[0.1.0-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.0.7-beta...v0.1.0-beta
[0.0.7-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.0.6-beta...v0.0.7-beta
[0.0.6-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.0.5-beta...v0.0.6-beta
[0.0.5-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.0.4-beta...v0.0.5-beta
[0.0.4-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.0.3-beta...v0.0.4-beta
[0.0.3-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.0.2-beta...v0.0.3-beta
[0.0.2-beta]: https://github.com/tmservers/tmcontrolpanel/compare/v0.0.1-beta...v0.0.2-beta
[0.0.1-beta]: https://github.com/tmservers/tmcontrolpanel/releases/tag/v0.0.1-beta

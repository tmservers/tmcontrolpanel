---
name: changelog
description: Write TMControlPanel release notes (emoji section headings) and CHANGELOG.md entries (plain section headings), covering the panel, GBX service, first-party plugins and the file manager. Use when asked to write, draft or update a changelog, release notes, a GitHub release description or a "what changed" summary for a version.
---

# Writing a TMControlPanel changelog

A changelog entry is the GitHub release description. The same sections go into `CHANGELOG.md` under a version heading, without emojis and with more detail, because the release message has to fit in a Discord embed. Write it for server admins and self-hosters, not for contributors.

## 1. Gather what changed

Collect changes since the previous release from all three sources:

- **Panel and GBX service** (this repo):
  `git describe --tags --abbrev=0` for the last tag, then
  `git log <last-tag>..HEAD --no-merges --oneline` and
  `gh pr list --state merged --base dev --search "merged:>=<last-release-date>"`.
  Read the PR bodies and diffs when a commit message doesn't explain the user-facing effect.
- **Plugins**: `../tmcontrolpanel-plugins` (`tmservers/tmcontrolpanel-plugins`). Compare `registry.json` and each plugin's `manifest.json` version against the previous release. Use the latest published version.
- **File manager**: `../trackmania-server-fm` (`MRegterschot/trackmania-server-fm`, image `marijnregterschot/trackmania-server-fm`). `git log <last-fm-tag>..HEAD --oneline`. Also include changes to the panel's file manager pages in this repo.

Skip internal-only work: refactors with no visible effect, test changes, CI tweaks, and formatting. Merge related commits into one bullet. Several small fixes to one feature become one line.

## 2. Format

Use these sections in this order. The emojis are only for the GitHub release description; `CHANGELOG.md` uses the same names without them (see step 4). **Leave out any section that has no entries.** Never write "None".

```markdown
### 💥 Breaking Changes
### 🚀 New Features
### 🔄 Changes
### 🐛 Bug Fixes
### 🔒 Security
### 🧩 Plugins
### 📁 File Manager
### 📚 Documentation
### ⚠️ Known Issues
```

| Section | What goes in it |
| --- | --- |
| 💥 Breaking Changes | Anything an operator must act on when upgrading: renamed or required env vars, removed features, migrations that need a manual step, SDK bumps that drop old plugins. Say what to do. |
| 🚀 New Features | New capabilities a user can turn on or use. |
| 🔄 Changes | Existing behavior that works differently, including performance, limits, defaults and UI moves. |
| 🐛 Bug Fixes | Something that was broken and now works. |
| 🔒 Security | Hardening, auth or permission fixes. Describe the fix, never how to exploit the old behavior. |
| 🧩 Plugins | First-party plugin releases and plugin SDK changes that plugin users notice. |
| 📁 File Manager | Changes to the file manager service and the panel's file manager pages. Mention the file manager version when it was released. |
| 📚 Documentation | New or substantially rewritten docs, described by topic. |
| ⚠️ Known Issues | Problems in this release that are not fixed yet, with a workaround if there is one. |

## 3. Writing style

- One bullet per change. Start with what the user sees, not with what the code does: "Finishes during warm-up are no longer overwritten", not "Refactored finish persistence".
- For a headline feature, start with its name in bold followed by a colon: `- **Event archive**: the GBX service can …`.
- Bug fixes say what works now: "Pausing between rounds no longer skips that round", not "Fixed pause bug".
- Put env vars, file paths, volumes, commands and code identifiers in backticks: `EVENT_ARCHIVE_BUCKET`, `/data/events`.
- Put UI labels, setting names and plugin names in bold: **Record Events**, **Live Round**.
- State defaults and opt-ins explicitly, especially when existing installs are affected: "Off by default, also for existing installs."
- Give concrete numbers when they exist: "from 100 ms to 500 ms", "about 7x less sandbox CPU".
- Don't link docs (`docs/…`) in the entries. Mention the env vars and settings a user needs, and leave the full setup to the docs.
- Keep bullets to one to three sentences. Plain language, no marketing words ("seamless", "powerful", "blazing").
- No PR numbers, commit hashes or contributor handles unless asked.
- No jokes, even if the chat is full of them.

### Plugin bullets

`- **<Plugin name>** <new version>: <what changed for the user>.`

- One bullet per plugin, newest published version only. In `CHANGELOG.md`, show the version step: `**Live Round** 2.1.8 → 2.1.11`.
- New plugins: `- **New: <Plugin name>** (\`<plugin-id>\` <version>): <what it does>.`
- If plugins need a new SDK or panel version, say so at the top of the section in one line.

### File manager bullets

- Start the section with the version when there is one: `File manager <version>, image \`marijnregterschot/trackmania-server-fm:latest\`.`
- Then one bullet per change, same style as the other sections. Say if operators need to pull the new image or change a volume.

## 4. Where it goes

- **GitHub release description**: the sections only, no version heading. It is posted to Discord as an embed, so it must stay **under 4096 characters** (check with `wc -m`; aim for about 3500 to leave room). Keep it short: one line per feature, group small fixes, list plugins by name and new version. The full detail goes in `CHANGELOG.md`.
- **`CHANGELOG.md`**: add the entry at the top, under the intro. Use the same sections and bullets, but **no emojis**: the headings are `### Breaking Changes`, `### New Features`, `### Changes`, `### Bug Fixes`, `### Security`, `### Plugins`, `### File Manager`, `### Documentation` and `### Known Issues`.

  ```markdown
  ## [1.3.0] - 2026-12-10

  ### New Features

  - …
  ```

  Newest first. Keep a blank line after each heading and leave older entries untouched. Format the file with the installed Prettier afterwards.

Show the draft to the user before you create or edit a GitHub release.

## Example (GitHub release description)

```markdown
### 🚀 New Features
- **Event archive**: the GBX service can store every raw callback of a server in an S3-compatible bucket such as Cloudflare R2. Set `EVENT_ARCHIVE_ENDPOINT`, `EVENT_ARCHIVE_BUCKET`, `EVENT_ARCHIVE_ACCESS_KEY_ID` and `EVENT_ARCHIVE_SECRET_ACCESS_KEY`, mount the `event-spool` volume at `/data/events`, and turn on **Record Events** in a server's settings. Off by default.

### 🔄 Changes
- A slow plugin callback no longer turns the plugin off. The callback is interrupted and admins get a warning instead, and the limit per callback goes from 100 ms to 500 ms.
- Plugins that read live data are much faster: **Live Round** on a 27-player lobby uses about 7x less sandbox CPU, on every installed plugin version.
- Personal best and world record lookups are grouped into fewer Nadeo requests, so joins and map changes no longer queue up behind the rate limit.
- Requests to eCircuitMania send `NADEO_CONTACT` as the user agent.

### 🐛 Bug Fixes
- Pausing between the end of a round and the score table no longer skips that round in plugins or overwrites its records.
- Finishes during warm-up, pauses and cancelled runs are no longer overwritten.

### 🧩 Plugins
- **eCircuitMania** 2.2.0: requests are paced to stay under the rate limit, so finishes and rounds are no longer lost, and a failed request is retried once before it goes to Sentry. Sending player finishes is now an option that is **off by default, also for existing installs**: turn on "Send player finishes" to keep sending every finish.
- **Live Round** 2.1.11: uses far less CPU during busy rounds, so large lobbies no longer get the widget turned off. Joining players show up right away with their personal bests.
- **Player Info** 2.1.2: personal bests of joining players are requested together, and players who join during a map change no longer go missing.
- **Team Score** 2.1.4: long team names wrap onto two lines inside the name panel, and live data is read once per update.
- **Live Ranking** 2.1.2: reads live data once per update instead of on every row.

### 📁 File Manager
File manager 1.5.1, image `marijnregterschot/trackmania-server-fm:latest`.
- Files and folders can be downloaded from the file manager.
- Files whose names contain `#`, `?` or `%` open correctly.
- The gamemode scripts folder is created when it is missing.
```

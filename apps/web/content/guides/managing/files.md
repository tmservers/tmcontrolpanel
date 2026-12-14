---
title: Where are the files on a Trackmania dedicated server?
description: Find your Trackmania server's maps, match settings, scripts and config files, and upload, edit and download them in the browser with the file manager.
category: managing
order: 9
updated: 2026-12-13
keywords:
  [
    trackmania dedicated server files,
    trackmania userdata folder,
    trackmania server dedicated_cfg,
  ]
related: [maps, game-settings, snapshots]
---

At the end of this guide you know where your server's files are and can upload, edit and download them from the browser. You need an **Admin** role on the server, and a file manager set up for it. Moderators can add maps but cannot open the **Files** page.

## Connect a file manager

The dedicated server has no file upload of its own. TMControlPanel uses a small file manager service that runs next to it and shares its `UserData` folder. The repository's Docker Compose file includes one, but the panel still needs its URL and password on the server.

If your server has no **Files** page:

1. Run the file manager (`marijnregterschot/trackmania-server-fm`) next to your server, with the server's `UserData` volume mounted at `/app/UserData`. The [Docker Compose file](https://github.com/tmservers/tmcontrolpanel/blob/master/docker-compose.yml) shows how.
2. Make sure the panel can reach it over the network.
3. Open **Admin**, then **Servers**, edit your server and fill in **Filemanager url** and **Filemanager password**. This needs permission to edit the server.

> [!WARNING]
> The file manager can change everything in `UserData`. Protect it with a password and do not open it to the whole internet if only the panel needs it.

## What lives where

The **Files** page opens in `UserData`. The folders you will use:

| Folder or file       | Contents                                                     |
| -------------------- | ------------------------------------------------------------ |
| `Maps`               | Your `.Map.Gbx` files. Subfolders are fine.                  |
| `Maps/Downloaded`    | Maps the panel downloaded from TMX or Nadeo.                 |
| `Maps/MatchSettings` | Match settings `.txt` files: map list plus mode settings.    |
| `Scripts/Modes`      | Custom game mode scripts, `.Script.txt`.                     |
| `Config`             | Dedicated server configuration, such as `dedicated_cfg.txt`. |

Some folders only appear once something has been saved in them.

## Work with files

On the **Files** page you can:

- **Upload** files, or drag them onto the page.
- **Create File** or **Create Folder**.
- Select items, then **Download**, **Move / Rename** or **Delete** them. With several items selected the button reads **Move**.

Click a text file to open it in the built-in editor, change it and press **Save**. **Cancel** leaves it unchanged.

### Edit match settings or scripts

Match settings and mode scripts are plain text, so you can fix a value without downloading anything. After editing a match settings file, load it on **Game** under **Match Settings** to apply it. See [Add and manage maps](/guides/managing/maps).

Custom mode scripts in `Scripts/Modes` show up under **Script Name** on the **Game** page. See [Game modes and settings](/guides/managing/game-settings).

### Edit the server configuration

Settings such as the server name, password and player limits are easier and safer to change on the **Settings** page than in `dedicated_cfg.txt`. Edit the file only for things the panel does not offer, and restart the dedicated server afterwards, because it reads the file at startup.

> [!WARNING]
> A broken `dedicated_cfg.txt` can stop your server from starting. Download a copy before you edit it.

## Back up your files

[Snapshots](/guides/managing/snapshots) do not include files. Download your own maps, scripts and match settings now and then, especially before you rebuild a server.

## Troubleshooting

- **No Files page**: no file manager URL is set for the server, or you are not an admin of it.
- **"Failed to get files."**: the panel cannot reach the file manager. Check that it is running, that the URL is correct and that the password matches.
- **Map not in the list after upload**: add it on **Maps** with **Add map**.

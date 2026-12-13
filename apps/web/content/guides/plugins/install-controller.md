---
title: How to install a Trackmania server controller
description: Install, link, update, switch or remove PyPlanet, EvoSC, ManiaControl or MiniControl on your Trackmania server with TMControlPanel.
category: plugins
order: 2
updated: 2026-12-13
keywords:
  [
    install pyplanet,
    install evosc,
    install maniacontrol,
    install minicontrol,
    trackmania server controller setup,
  ]
related: [server-controllers-compared, chat-commands, trackmania-oauth-app]
---

At the end, a server controller runs next to your Trackmania server and you manage it from the panel. You need a server in the panel, and a machine where the controller runs in Docker. Not sure which one to take? Read the [controller comparison](/guides/plugins/server-controllers-compared).

## What you need

- You must be an admin of the server, directly or through a group. This covers status, logs, power, updates, settings, linking and unlinking.
- To install, switch or remove a controller, you also need to be an admin of the cloud project, or have the right to manage its machines.

The panel can install a controller only on a server that it set up in a [cloud project](/guides/getting-started/create-a-server). For other servers, set up the controller yourself and then link it.

## Install a controller

A server you create in a cloud project can get a controller during setup. It is then linked automatically. To add one later:

1. Open **Server → Server controller**.
2. On the **Cloud project** tab, pick the **Cloud project** and the **Machine**. The panel suggests the machine when it recognises the server's address.
3. Find the server marked **This server** and choose **Install a controller**.
4. In **Server controller**, pick EvoSC, ManiaControl, MiniControl or PyPlanet.
5. Fill in the fields. For ManiaControl, MiniControl and PyPlanet, add admin logins. Your own login is filled in. MiniControl also needs **Contact info**, so Nadeo can reach you. **Identifier** and **Secret** come from a [Trackmania OAuth application](/guides/plugins/trackmania-oauth-app) and are needed for its world records plugin. You can list **Excluded plugins** too.
6. Choose **Install controller**. This can take a few minutes while the image downloads.

Every controller gets its own database. The game server keeps running and its container is not recreated.

## Link a controller that already runs

The controller must run in Docker. Controllers that run directly on the host are not supported.

### On a machine in a cloud project

1. Open **Server → Server controller** and pick the **Cloud project** and **Machine**.
2. Choose **Link** next to the controller.

### On another machine

For a server you added by its address only, you do not need a cloud project.

1. Open **Server → Server controller** and choose **Other machine**. Without access to a cloud project you only see this form.
2. Enter **Host**, **SSH port** and **User**. Use `root`, or a user in the `docker` group who can read and change the controller's Compose files and their folder.
3. Enter **Password (optional)**. With a password, the panel logs in once and installs its own key. The password is not stored. Without one, the page shows a command that adds the key: run it on the machine as that user, then choose **Retry**.
4. Optionally enter **Expected host key fingerprint**. You find it with `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`.
5. Choose **Connect machine**, then **Link** next to the controller.

> [!WARNING]
> Every admin of the server can control any supported controller on a connected machine. Root and members of the `docker` group can do anything on a machine. Only connect machines when you trust all admins of the server.

On such a machine the panel cannot install, switch or remove a controller.

## Check status and settings

The page shows the state (Running, Stopped, Crashed and so on), version, container and restart count. Buttons let you **Start**, **Restart**, **Stop** and **Update**. Below are the **Settings** tab, a tab for **Modules**, **Plugins** or **Apps**, and **Logs**. You only see what the linked container supports.

Saving settings or plugins restarts a running controller, so the panel asks you to confirm. A stopped controller stays stopped. PyPlanet admin changes usually apply without a restart after the first save.

## Update

Choose **Update** to pull the latest image and recreate the container. Settings and data are kept.

> [!NOTE]
> EvoSC keeps its code in a Docker volume, and the panel copies the new code into it. Your `config` folder and own modules are kept, but changes to EvoSC's own files are overwritten.

## Switch or remove

Open the menu at the top right of the controller card.

- **Switch or reinstall:** pick another controller, choose **Switch controller** and confirm. The old one is removed and its data kept. Switching back later finds the old data.
- **Remove controller:** removes it from the machine and unlinks it. Its Docker volumes are kept until you delete the Trackmania server.
- **Unlink:** the controller keeps running, the panel just stops managing it.

If an image cannot be downloaded or the new configuration is not valid, the old controller is put back. Stopping, switching or removing a controller clears its leftover windows in game, as long as the panel is connected to the server.

## Fix duplicate chat commands

The panel and the controller both see every chat message. A shared command such as `//skip` would run twice. **Avoid Duplicate Commands** under **Server → Settings** prevents this and is on by default. See [chat commands](/guides/plugins/chat-commands).

Also check your panel plugins. The controller page lists those turned on for the server. If a plugin and the controller show the same widget or answer the same command, turn one of the two off.

## If it does not connect

| Message                                      | Likely cause                                                                                         |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| All configured authentication methods failed | The key is not in `authorized_keys`, the password is wrong, or password or root login is not allowed |
| Permission denied (Docker socket)            | The user is not in the `docker` group. Run `usermod -aG docker <user>` as root                       |
| The machine's SSH host key doesn't match     | Wrong fingerprint, a reinstalled machine, or another machine                                         |
| Timed out or connection refused              | A firewall blocks SSH from the panel, or host or port is wrong                                       |
| No controller in Docker was found            | The controller runs directly on the host, or on another machine                                      |

After a reinstall, choose **Disconnect** (after **Unlink**) and connect again. Remove the old line from `~/.ssh/authorized_keys` yourself.

More detail is in the [server controllers reference](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/server-controllers.md).

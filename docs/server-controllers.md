# Server controllers

The panel can manage the PyPlanet, EvoSC, MiniControl or ManiaControl that runs next to a dedicated server. Open **Server → Server controller** to see its version and status, read its logs, start, stop, restart or update it, and change its settings.

The panel works on the controller's Docker container over SSH. The machine can be in a [cloud project](cloud-providers.md), or any other machine you [connect over SSH](#servers-outside-a-cloud-project). The controller must run in Docker. Controllers that run directly on the host aren't supported.

## Link a controller

A server that is set up from a cloud project with a controller is linked automatically. For another server on a machine in a cloud project:

1. Open **Server → Server controller**, choose **Cloud project** and pick the cloud project and machine. The panel suggests the machine when it recognises the server's address.
2. Choose **Link** next to the controller. The server that matches the panel server's XML-RPC port is marked **This server**.

**Unlink** only removes the link. The controller keeps running. Deleting the Trackmania server or the machine from the panel also removes the link.

## Servers outside a cloud project

A server you only added by its address can have its own SSH connection. You don't need a cloud project or rights on one, only admin rights on the server.

1. Open **Server → Server controller** and choose **Other machine**. Without access to a cloud project you only see this form.
2. Enter the host, SSH port and user.
   - Use `root`, or a user in the `docker` group who can read and change the controller's Compose files and their folder.
   - For the machine the panel itself runs on, use `host.docker.internal` (see [Panel on the same VPS](cloud-providers.md#panel-on-the-same-vps)). With GBX workers on several hosts, use an address that means the same machine everywhere.
3. Enter the user's password, or leave it empty. With a password, the panel logs in once and installs its own key. Without one, the page shows a command that adds the key: run it on the machine as that user, then choose **Retry**.
4. Optionally enter the SSH host key fingerprint you expect. The panel checks it before it saves the machine, also without a password. Without it, the first key the panel sees is trusted. Later connections are refused when the key changes.
5. Choose **Link** next to the controller.

Only Docker and SSH are needed on the machine, and SSH must be reachable from the panel. Connecting installs nothing except the key.

The page works the same as for a cloud machine, with one limit: the panel can't install, switch or remove a controller there. Set it up yourself, then link it. If you also want that, or other Trackmania servers on the machine, register it as an [own VPS](cloud-providers.md#own-vps) instead.

To use another machine, or after the machine was reinstalled and has a new host key, choose **Unlink**, then **Disconnect**, and connect again. **Disconnect** deletes the panel's copy of the key. Remove the matching line from `~/.ssh/authorized_keys` on the machine yourself. Deleting the server from the panel deletes the key too.

### How it works

- Each server gets its own SSH key pair, made when you connect. The private key is encrypted with `SECRETS_KEY` in the `server_machines` table and never reaches the browser. `HETZNER_KEY` isn't needed. The password is not stored.
- Two servers on one machine each need their own connection.
- Connecting again always makes a new key, so a key is never offered to another host than it was made for.

### If it doesn't connect

| Message                                      | Cause                                                                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| All configured authentication methods failed | The key isn't in `authorized_keys` of that user, the password is wrong, or the machine doesn't allow password or root login.          |
| Permission denied (Docker socket)            | The user isn't in the `docker` group. Run `usermod -aG docker <user>` as root.                                                        |
| The machine's SSH host key doesn't match     | The fingerprint you entered is wrong, the machine was reinstalled, or you reach another machine. Check this before you connect again. |
| Timed out or connection refused              | A firewall blocks SSH from the panel, or the host or port is wrong.                                                                   |
| No controller in Docker was found            | The controller runs directly on the host, or on another machine.                                                                      |

## What each controller supports

| Controller       | Settings                                                   | Turn on and off |
| ---------------- | ---------------------------------------------------------- | --------------- |
| **PyPlanet**     | Admins and their level                                     | Apps            |
| **EvoSC**        | Admins, map cooldown, AFK timeout, join and leave messages | Modules         |
| **MiniControl**  | Admins, contact info, Trackmania API identifier and secret | Plugins         |
| **ManiaControl** | Master admins                                              | Plugins         |

The page only shows what the linked container supports. Settings and updates of PyPlanet, MiniControl and ManiaControl need the Docker Compose files the container was created with, and settings also need the variables that the panel's own setup uses in the env file: the one passed with `--env-file`, or else the `.env` next to the Compose file. A controller you set up yourself may therefore only show its status, logs and power buttons.

- Saving settings or plugins restarts the controller if it is running, so the panel asks for confirmation first. A stopped controller stays stopped.
- Some PyPlanet apps need another app, for example `rankings` needs `local_records`. PyPlanet doesn't start when the other app is off, so the panel turns such apps on and off together.
- Plugins can be turned on and off, but the panel can't change the settings of a single plugin. Use the controller's own in-game windows or files for that.
- EvoSC and PyPlanet store their admins in their database, so the list also shows admins that were added in game. The other controllers only list the admins from their configuration. Removing a ManiaControl master admin makes them a normal player.
- Each PyPlanet admin has a level: operator, admin or master admin. Removing someone from the list takes away their rights, also when they were an owner from the setup.
- The first time you save PyPlanet's admins, the panel adds a small app to PyPlanet (`apps.tmcp_admins`) and restarts it. After that, admin changes apply without a restart. Removing or demoting an owner from the setup still needs one. If you turn the app off on the Apps tab, every admin change restarts PyPlanet again.
- MiniControl doesn't start with the world records plugin until it has an API identifier and secret. The panel keeps that plugin off until then.

## Update

**Update** pulls the latest image and recreates the container. Settings, data and plugins that were installed in ManiaControl's game window are kept.

EvoSC keeps its code in a Docker volume, so the panel also copies the new code into that volume. Its `config` folder and your own modules are kept, but changes to EvoSC's own files are overwritten.

## Add, switch or remove

For Trackmania servers the panel set up in a cloud project, you can install a controller on a server without one, switch to another controller, or remove it. The game server keeps running and its container is not recreated.

- Every controller gets its own database. Switching back to an earlier controller finds its old data.
- Removing or switching keeps the Docker volumes of the old controller. They are deleted with the Trackmania server.
- The game keeps showing a controller's windows after it stops. The panel clears them, and resets the HUD to your saved layout, when you stop, restart, switch or remove a controller or change its plugins. This needs the panel to be connected to the server.
- If an image can't be downloaded or the new configuration isn't valid, the old controller is put back.
- The panel writes a `controller.yml` next to the server's `restart.sh` and `down.sh`, and both scripts use it from then on. Changes to `controller.yml` are overwritten.

## Controllers and panel plugins

A controller and a [panel plugin](plugin-marketplace.md) can do the same job. Both may answer `/pause`, or both may show a records widget. Neither knows about the other, so players see both. The page lists the panel plugins that are turned on for the server. Turn the feature off on one side: the plugin on the server's plugins page, or the controller's module, app or plugin on this page.

## Duplicate chat commands

The panel and a controller both see every chat message, so a command they share, like PyPlanet's `//pause` or `//skip`, would run twice. **Avoid Duplicate Commands** under **Server → Settings** prevents this and is on by default: the panel ignores its own commands that the linked controller also has.

| Controller       | Panel commands that are turned off                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **PyPlanet**     | `/help`, `/version`, `//ban`, `//endround`, `//kick`, `//mute`, `//pause`, `//res`, `//skip`, `//unban`, `//unmute`, `//unpause` |
| **EvoSC**        | `/help`, `/version`, `//ban`, `//endround`, `//kick`, `//mute`, `//res`, `//skip`, `//unmute`                                    |
| **MiniControl**  | `/help`, `/version`, `//ban`, `//kick`, `//res`, `//skip`, `//unban`                                                             |
| **ManiaControl** | `/help`, `/version`, `//ban`, `//endround`, `//kick`, `//mute`, `//res`, `//skip`, `//unban`, `//unmute`                         |

Turn the setting off to choose **Disabled Chat Commands** yourself. Do this when:

- the controller isn't linked to the panel, because the panel then can't know about it;
- you installed extra apps, modules or plugins with commands the panel also has;
- you turned off the part of the controller that has a command, or stopped the controller, and want the panel's command back.

Who may use a command depends on who answers it: the controller checks its own admins, not the panel's roles. Turning a command off only affects chat; the buttons and the API of the panel keep working.

## Permissions

| Action                                                                  | Needs                                                                |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Status, logs, power, update, settings, plugins, unlink                  | Admin of the server, directly or through a group                     |
| Connect or disconnect the server's own machine, link a controller on it | Admin of the server, directly or through a group                     |
| Link on a cloud machine, install, switch, remove                        | The above, plus admin of the cloud project or managing cloud servers |

Linking gives every admin of that server control over the linked container, even without access to the cloud project. Connecting a machine lets them link any supported controller on it, so only connect a machine when you trust all admins of the server. Root and members of the `docker` group can do anything on a machine. The panel only runs its own fixed commands with that access, but someone who controls the panel gets it too.

Server admins can make the panel connect over SSH to any host and port they enter.

Every change is recorded in the audit log with the action `server.controller.*`, including failed attempts. Logs and error messages are shown with the passwords and secrets from the container's environment replaced by `*****`. The MiniControl secret is never sent to the browser: leave the field empty to keep the stored one. Passwords that only exist in a controller's own files or database can't be recognised.

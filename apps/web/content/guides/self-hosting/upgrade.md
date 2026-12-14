---
title: How to upgrade a self-hosted TMControlPanel
description: Update your self-hosted Trackmania server panel safely with a backup, new Docker images and migrations, or move from the beta to the release.
category: self-hosting
order: 5
updated: 2026-12-13
keywords:
  [
    update tmcontrolpanel,
    upgrade trackmania server panel,
    docker compose pull,
    tmcontrolpanel beta,
  ]
related: [backups, install, multi-host]
---

At the end of this guide your panel runs the new version with your data intact. You need shell access to the host, permission to use `docker`, and a few minutes in which the panel may be down.

Matches are not recorded while the GBX service restarts, so pick a moment without an event.

## 1. Read the release notes

Read the [releases](https://github.com/tmservers/tmcontrolpanel/releases) or the [changelog](https://github.com/tmservers/tmcontrolpanel/blob/master/CHANGELOG.md) for every version between yours and the new one. Look for breaking changes and new settings.

To see the version you run now, type `/version` in the in-game chat of a connected server.

## 2. Back up

Back up the database and keep a copy of `.env`. With the [backup script](/guides/self-hosting/backups):

```bash
scripts/backup-db.sh --no-upload
cp .env .env.before-upgrade
```

## 3. Check for compose file changes

New versions can add services, volumes or settings to the compose file. Compare yours with the current one:

```bash
curl -fsSL https://raw.githubusercontent.com/tmservers/tmcontrolpanel/master/docker-compose.yml \
  | diff docker-compose.yml -
```

Copy over what you need. Do not replace your file as a whole, or you lose your addresses and other edits.

## 4. Pull and restart

```bash
docker compose pull
docker compose up -d
```

`docker compose pull` also updates the other images in the file that use a moving tag, such as the dedicated server and `mariadb:latest`. To update only the panel:

```bash
docker compose pull tmcontrolpanel gbx-service
docker compose up -d
```

The web container applies the database migrations when it starts. You do not run them by hand.

## 5. Verify

```bash
docker compose ps
docker compose logs tmcontrolpanel gbx-service
curl http://localhost:3100/health
```

Then check in the panel:

- You can sign in.
- Your servers show as connected.
- A live page updates and in-game widgets appear.
- A server's **Files** page opens.

## Pin a version

The compose file uses `latest`, which follows the newest release. To decide yourself when to upgrade, use a version tag on both images, and keep them equal:

```yaml
image: marijnregterschot/tmcontrolpanel:v1.5.0
```

```yaml
image: marijnregterschot/tmcontrolpanel-gbx-service:v1.5.0
```

PostgreSQL installs use the same tags on the `-postgres` images.

## Go back to an older version

Database migrations only go forward. To return to the old version, stop the panel and GBX service, restore the dump you made before the upgrade, set the old version tag on both images and start again. Anything recorded after the backup is lost. See [restore](/guides/self-hosting/backups).

## Upgrading several hosts

Use the same version on all hosts and check the release notes before rolling from one to the next. Update the host with the web panel first and let its migrations finish, then update hosts that only run the GBX service. See [run on several hosts](/guides/self-hosting/multi-host).

## Moving from the beta

The beta image `marijnregterschot/gocontrolpanel:beta` is no longer updated. The release differs a lot:

- Two containers, `tmcontrolpanel` and `gbx-service`, replace the single one.
- New secrets are required: `SECRETS_KEY`, `GBX_SERVICE_TOKEN` and `WS_TICKET_SECRET`.
- Dedicated server passwords must be encrypted with `SECRETS_KEY`. Plain text values are rejected.
- Browsers connect to the GBX service on port 3100 for live updates.

Starting a fresh stack is the recommended route. If you do migrate, it is at your own risk. Build the new stack next to the old one, so the old one stays untouched:

1. Create a new directory with the current compose file and copy your old settings into its `.env`.
2. Add the new secrets and new database and Redis passwords.
3. Use temporary ports, for example `3001` and `3101`.
4. Dump the old database and import it into the new one.
5. Start only the web container once, so it runs the migrations, then stop it.
6. Encrypt the server passwords with `scripts/encrypt-server-credentials.sh`.
7. Test the new panel, then repeat the copy with fresh data and switch over.

Keep your old `NEXTAUTH_SECRET` and `HETZNER_KEY`.

> [!WARNING]
> Only one controller may be connected to a dedicated server. Never run the old `gocontrolpanel` container and the new `gbx-service` at the same time.

The [beta migration guide](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/migrating-beta-to-release.md) has the exact commands for every step, including rollback. Follow it rather than this summary.

## If something goes wrong

- **A container keeps restarting.** Its log usually names a missing or too short secret.
- **Live pages stay empty.** Check that `GBX_SERVICE_WS_URL` is reachable from your browser and that the panel address is in `WS_ALLOWED_ORIGINS`. A socket closed with code `4403` means the origin does not match.
- **Migrations seem to wait.** With several hosts, another web container may be migrating. Check its log and let it finish.
- **Everything is recorded twice.** An old controller is still running.

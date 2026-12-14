---
title: How to back up and restore a self-hosted TMControlPanel
description: Schedule encrypted database backups of your Trackmania server panel, copy them off the machine and restore them on MariaDB or PostgreSQL.
category: self-hosting
order: 3
updated: 2026-12-13
keywords:
  [
    tmcontrolpanel backup,
    trackmania server backup,
    docker database backup,
    restore,
  ]
related: [upgrade, migrate-database, snapshots]
---

At the end of this guide your panel's database is dumped every night, optionally encrypted and copied to another place, and you know how to restore it. You need shell access to the machine that runs the panel, permission to use `docker`, and the standard [Docker Compose install](/guides/self-hosting/install) or something like it.

## What is and is not backed up

The backup script `scripts/backup-db.sh` dumps the application database named in `DATABASE_URL`. That holds your servers, users, groups, match results and records, plugins and settings. MariaDB, MySQL and PostgreSQL work.

It does **not** include:

- **Your `.env` file.** Without `SECRETS_KEY` and `HETZNER_KEY`, the encrypted passwords and tokens in a restored database cannot be read. Store a copy in a password manager.
- **Dedicated server files**, such as maps and match settings. They live in the `user-data` volume, see below.
- **Redis.** It only holds sessions, caches and short-lived state. Losing it signs users out, but no recorded match data is lost.

[Server snapshots](/guides/managing/snapshots) in the panel save a server's configuration. They are stored in the database and are no replacement for a backup.

## Get the script

Run this in the directory with your `docker-compose.yml`:

```bash
mkdir -p scripts
cd scripts
curl -fsSLO https://raw.githubusercontent.com/tmservers/tmcontrolpanel/master/scripts/backup-db.sh
curl -fsSLO https://raw.githubusercontent.com/tmservers/tmcontrolpanel/master/scripts/backup.env.example
chmod +x backup-db.sh
cp backup.env.example backup.env
chmod 600 backup.env
cd ..
```

Read the script before you run it.

## Configure it

1. Find the database container name with `docker compose ps`, for example `tmcontrolpanel-db-1`.
2. Find `MARIADB_PASSWORD` in your `.env`.
3. In `scripts/backup.env`, set the values below and add the `DATABASE_URL` line. The compose file builds that URL itself, so your `.env` does not contain it.

```env
DATABASE_URL=mysql://tmcontrolpanel:<MARIADB_PASSWORD>@db:3306/tmcontrolpanel
BACKUP_DB_CONTAINER=tmcontrolpanel-db-1
BACKUP_DIR=/var/backups/tmcontrolpanel
BACKUP_KEEP_DAYS=14
```

For PostgreSQL use `postgresql://tmcontrolpanel:<password>@db:5432/tmcontrolpanel`.

The user that runs the script must be able to write to `BACKUP_DIR`. Create it first, or leave the value empty to use a `backups` folder next to your compose file:

```bash
sudo install -d -m 700 -o "$USER" /var/backups/tmcontrolpanel
```

4. Test it without uploading:

```bash
scripts/backup-db.sh --no-upload
```

You get a file named `tmcp-<database>-<UTC timestamp>.sql.gz` with a `.sha256` file next to it. The script checks that the dump is complete before it keeps it.

## Encrypt the backups

A dump contains user records and tokens. Encrypt it before it leaves the machine.

```bash
(umask 077; openssl rand -base64 32 > ~/.tmcp-backup-pass)
```

Add to `scripts/backup.env`:

```env
BACKUP_ENCRYPT_PASSFILE=~/.tmcp-backup-pass
```

Backups are then encrypted with AES-256 and end in `.sql.gz.enc`.

> [!WARNING]
> Keep a copy of the passphrase somewhere else. If the machine is lost and the passphrase was only there, the backups are useless.

## Send a copy somewhere else

A backup on the same disk does not survive losing the machine. Set `BACKUP_UPLOAD` to `rsync` or `rclone`.

```env
BACKUP_UPLOAD=rsync
BACKUP_RSYNC_TARGET=user@backup.example.com:/srv/backups/tmcp/
BACKUP_SSH_KEY=~/.ssh/tmcp_backup
```

The SSH key must work without a passphrase prompt. For cloud storage, create a remote with `rclone config`, then:

```env
BACKUP_UPLOAD=rclone
BACKUP_RCLONE_TARGET=<remote>:<bucket>/<folder>
```

| Setting                   | Default | Meaning                                                                |
| ------------------------- | ------- | ---------------------------------------------------------------------- |
| `BACKUP_REMOTE_KEEP_DAYS` | empty   | Delete uploaded backups older than this                                |
| `BACKUP_SSH_PORT`         | `22`    | SSH port for rsync                                                     |
| `BACKUP_PING_URL`         | empty   | Pinged on success, and with `/fail` on failure (healthchecks.io style) |

A failed upload leaves the local copy in place. For Backblaze B2 keys that can add but not delete files, see the [backup reference](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/backups.md).

## Schedule it

Open your crontab with `crontab -e` and use the full path:

```bash
15 3 * * * /path/to/tmcontrolpanel/scripts/backup-db.sh >> $HOME/tmcp-backup.log 2>&1
```

This runs every night at 03:15. The script exits with an error when anything fails. Set `BACKUP_PING_URL` to be told when a backup stops arriving.

## Restore

First check and, if needed, decrypt the file:

```bash
sha256sum -c tmcp-tmcontrolpanel-<timestamp>.sql.gz.enc.sha256
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass file:$HOME/.tmcp-backup-pass \
  -in tmcp-tmcontrolpanel-<timestamp>.sql.gz.enc -out dump.sql.gz
```

For an unencrypted backup, use the `.sql.gz` file as `dump.sql.gz`.

Then stop the panel and GBX service and leave the database running:

```bash
docker compose stop tmcontrolpanel gbx-service
```

For MariaDB, restore into an empty database. This deletes the current data, so be sure you have the right machine:

```bash
docker compose exec -T db sh -c 'exec mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -e "DROP DATABASE tmcontrolpanel; CREATE DATABASE tmcontrolpanel;"'
gunzip -c dump.sql.gz | docker compose exec -T db sh -c 'exec mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" tmcontrolpanel'
```

For PostgreSQL the dump drops and recreates the tables itself:

```bash
gunzip -c dump.sql.gz | docker compose exec -T db psql -U tmcontrolpanel -d tmcontrolpanel
```

Start everything again and check that your servers, users and results are there:

```bash
docker compose up -d
```

On a new machine, copy your saved `.env` there before the first start, so the keys match the data.

## Test your backups

A backup you never restored is a guess. From time to time, restore the latest one into a second database with another name, or onto a test machine, and check the data. Never let a GBX service that runs on restored production data connect to your live servers while the real panel is running.

## Back up the dedicated server files

If the dedicated server runs in the same stack, archive its volume. Check the volume name with `docker volume ls`.

```bash
docker run --rm -v tmcontrolpanel_user-data:/data:ro -v "$PWD":/backup alpine \
  tar czf /backup/user-data.tar.gz -C /data .
```

Copy the archive off the machine as well.

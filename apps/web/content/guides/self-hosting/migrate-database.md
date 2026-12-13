---
title: How to move your TMControlPanel database to a new server
description: Move your panel database to a new host or deployment, keep your encrypted server passwords readable, and learn what about MySQL and PostgreSQL.
category: self-hosting
order: 6
updated: 2026-12-13
keywords:
  [
    migrate tmcontrolpanel,
    move trackmania server panel,
    tmcontrolpanel mysql postgresql,
    rotate encryption keys,
  ]
related: [backups, install, multi-host]
---

At the end of this guide a new deployment runs with the data of your old one. You need shell access to both hosts, a new [install](/guides/self-hosting/install) on the target and a recent [backup](/guides/self-hosting/backups).

## MySQL to PostgreSQL is not supported

There is no converter between MariaDB or MySQL and PostgreSQL. A dump of one cannot be loaded into the other. Keep the same database type when you move. If you want the other type, start a new install with it and set up your servers again.

## Choose how to handle the keys

The database holds values that are encrypted with two keys from your environment.

| Key           | Encrypts                                                                              |
| ------------- | ------------------------------------------------------------------------------------- |
| `SECRETS_KEY` | XML-RPC and file manager passwords, SSH keys of connected machines, Codriver API keys |
| `HETZNER_KEY` | Cloud provider tokens and SSH keys of provisioned servers                             |

- **Keep the old keys** (simplest): copy both into the new `.env` before its first start and import the dump as it is.
- **Use new keys**: re-encrypt the data on the way, as described further down.

> [!WARNING]
> Only one GBX service may control a dedicated server. Stop the old panel and GBX service before the new GBX service starts with the imported data.

## Move with the same keys

1. On the old host, stop the applications and dump the database. This is for MariaDB:

```bash
docker compose stop tmcontrolpanel gbx-service
docker compose exec -T db sh -c 'exec mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --single-transaction tmcontrolpanel' \
  | gzip > old.sql.gz
gzip -t old.sql.gz && ls -lh old.sql.gz
```

2. Copy `old.sql.gz` to the new host, for example with `scp`.
3. In the new `.env`, set `SECRETS_KEY` and `HETZNER_KEY` to the old values. Keep `NEXTAUTH_SECRET` too if users should stay signed in. If the old setup used `HETZNER_KEY_PREVIOUS`, add it to `.env` and add an empty `HETZNER_KEY_PREVIOUS:` line to the `tmcontrolpanel` environment.
4. On the new host, start only the database and import into an empty database:

```bash
docker compose up -d db
docker compose exec -T db sh -c 'exec mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -e "DROP DATABASE IF EXISTS tmcontrolpanel; CREATE DATABASE tmcontrolpanel;"'
gunzip -c old.sql.gz | docker compose exec -T db sh -c 'exec mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" tmcontrolpanel'
```

A new database container needs a short while before it accepts connections. Retry if the first command is refused.

5. Start the stack with `docker compose up -d`. The web container applies pending migrations.

The new database should run the same major version as the old one or a newer one.

### PostgreSQL

Dump with:

```bash
docker compose exec -T db pg_dump -U tmcontrolpanel --clean --if-exists --no-owner --no-privileges tmcontrolpanel \
  | gzip > old.sql.gz
```

Import with the new web and GBX containers stopped:

```bash
docker compose up -d db
gunzip -c old.sql.gz | docker compose exec -T db psql -U tmcontrolpanel -d tmcontrolpanel -v ON_ERROR_STOP=1
```

## Move with new keys

The re-encryption runs on a temporary copy of the database on your own computer, so the new database never has to be reachable from outside. You need Docker, [Bun](https://bun.sh) and a checkout of the repository at the version the new deployment runs.

1. Dump the old database as above.
2. In the repository, run `bun install`, start a scratch database and load the dump:

```bash
docker run -d --name tmcp-rekey -e MARIADB_ROOT_PASSWORD=rekey \
  -e MARIADB_DATABASE=tmcontrolpanel -p 127.0.0.1:3307:3306 mariadb:11
until docker exec tmcp-rekey mariadb -h127.0.0.1 -uroot -prekey -e 'select 1' >/dev/null 2>&1; do sleep 1; done
gunzip -c old.sql.gz | docker exec -i tmcp-rekey mariadb -uroot -prekey tmcontrolpanel
export DB=mysql
export DATABASE_URL=mysql://root:rekey@127.0.0.1:3307/tmcontrolpanel
```

If your old database runs a newer MariaDB than 11, use that major version for the scratch container.

3. Bring the schema up to date:

```bash
(cd packages/db && bun run deploy)
```

4. Re-encrypt. Start each command with a space so your shell does not save the keys in its history (this needs `HISTCONTROL=ignorespace` in bash).

```bash
 export OLD_SECRETS_KEY='<old SECRETS_KEY>' SECRETS_KEY='<new SECRETS_KEY>'
 export OLD_HETZNER_KEY='<old HETZNER_KEY>' HETZNER_KEY='<new HETZNER_KEY>'

bun run rotate:encryption-keys --dry-run
bun run rotate:encryption-keys
```

If the old deployment used `HETZNER_KEY_PREVIOUS`, export it as `OLD_HETZNER_KEY_PREVIOUS`. The dry run reports what would change. If it cannot decrypt a value, an old key is wrong. Run the real command once only.

5. Dump the result:

```bash
docker exec tmcp-rekey mariadb-dump -uroot -prekey --single-transaction tmcontrolpanel | gzip > rekeyed.sql.gz
```

6. Import `rekeyed.sql.gz` on the new host, using the import commands from the first method.

Very old installs stored server passwords as plain text, and PostgreSQL needs different commands for the scratch database. Both cases are covered in the [database migration reference](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/migrating-database.md).

## Check the result

- Sign in. With a new `NEXTAUTH_SECRET`, everyone signs in again.
- `/health` of the GBX service reports your servers as connected.
- A server's file manager opens, which proves the passwords decrypt.
- A cloud project lists its servers, if you use one.

Server addresses such as `dedicated` or `filemanager` only resolve inside the old compose network. Change them in the panel if the dedicated servers did not move with the panel.

## Clean up

```bash
docker rm -f tmcp-rekey
shred -u old.sql.gz rekeyed.sql.gz
```

A dump together with its keys exposes every stored password. Delete the loose dumps once the new deployment works, and remove the old one only when you no longer need a way back.

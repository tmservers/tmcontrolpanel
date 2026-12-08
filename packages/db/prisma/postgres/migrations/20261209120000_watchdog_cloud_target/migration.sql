-- Hetzner watchdog targets move to cloudServerId (numeric id as text); hetznerServerId stays for rollbacks
UPDATE "server_watchdogs" SET "cloudServerId" = CAST("hetznerServerId" AS TEXT) WHERE "hetznerServerId" IS NOT NULL AND "cloudServerId" IS NULL;

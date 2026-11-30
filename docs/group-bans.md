# Shared ban lists

A shared ban list applies across every server in a group. Group admins, group moderators, and panel admins can manage it from **Admin → Groups → row menu → Bans**.

## Manage bans

Add a player by Trackmania login or Trackmania account ID (account IDs are converted to logins). A ban can include an optional reason of up to 255 characters and an optional expiry; leave expiry empty for a permanent ban. The panel records who added the ban and when. Adding a ban for a player already on the list replaces its reason and expiry. Remove a ban from the group's Bans page.

## Enforcement

When a player joins, the GBX service checks active bans in every group containing that server and kicks a matching player with a message such as `You are banned from Example Group: repeated disruption until 2026-12-31 18:00 UTC`. Players already connected to the group's servers are kicked when a ban is added. Players present when the controller connects are checked too. Expired bans stop applying automatically. If the ban lookup fails, such as when the database is unavailable, the player is allowed in.

## Import and export

Export downloads a JSON file containing active bans. Import accepts the same format, up to 5,000 entries. Expired entries are skipped, and players already banned in the group are left unchanged.

```json
{
  "version": 1,
  "bans": [
    {
      "login": "player-login",
      "nickName": "Player",
      "reason": "Repeated disruption",
      "expiresAt": "2026-12-31T23:59:59.000Z"
    },
    {
      "login": "another-player",
      "nickName": "Another Player",
      "reason": null,
      "expiresAt": null
    }
  ]
}
```

`expiresAt` is an ISO date string or `null` for a permanent ban.

## Server bans and audit history

Group bans are separate from the dedicated server's own ban list and blacklist on the **Players** page. Those lists remain per server.

Ban additions, removals, and imports are recorded in the audit log as `group.bans.add`, `group.bans.remove`, and `group.bans.import`. Removing a ban stops it applying but does not erase its audit history.

# Chat log

The optional chat log stores player chat messages in the panel database so server moderators and admins can search them from the Players page.

## Enabling it

In **Server Settings**, turn on **Chat Log**. It is off by default. Set **Chat Log Retention** to the number of days to keep messages (1–365; default 30).

The GBX service records each player's server, login, nickname, message text, and timestamp. Messages starting with `/` are not stored, and messages are truncated to 1,000 characters.

## Retention and deletion

Messages older than the configured retention period are deleted hourly, even after chat logging is turned off. Deleting a server also deletes its chat messages.

## Reading the log

Server moderators and admins, either directly or through a group, can search messages on the **Players → Chat** tab by free text, player login, and time range. Use **View chat** in the players list to see a player's recent messages.

## Privacy and event archive

See [Privacy](privacy.md) for details on stored information and access. The [event archive](event-archive.md) is separate and stores raw server callbacks; those callbacks can also contain chat.

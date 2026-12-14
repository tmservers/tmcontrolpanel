---
title: How to create a Trackmania OAuth application
description: Register an app at api.trackmania.com to get the identifier and secret that MiniControl and a self-hosted TMControlPanel need.
category: plugins
order: 3
updated: 2026-12-13
keywords:
  [
    trackmania oauth,
    trackmania api client id,
    trackmania api secret,
    api.trackmania.com manager,
    minicontrol api key,
  ]
related: [install-controller, server-controllers-compared, nadeo-oauth]
---

At the end you have an identifier and a secret for the official Trackmania web API. You need a Trackmania (Ubisoft) account.

## Do you need one?

- **MiniControl:** its world records plugin needs an identifier and secret. Without them MiniControl does not start with that plugin, so the panel keeps the plugin off.
- **A self-hosted TMControlPanel:** required. Users sign in with their Trackmania account through your application.
- **The hosted panel at tmcontrolpanel.com:** not needed to sign in. You only need one if you use MiniControl's world records.

## Create the application

1. Go to [api.trackmania.com/manager](https://api.trackmania.com/manager) and sign in.
2. Choose to create a new OAuth2 application.
3. Enter a name that players can recognise. They see it when they sign in.
4. Add the redirect URIs, see below.
5. Fill in any other required fields and save.
6. Copy the **identifier** and the **secret**.

> [!WARNING]
> Treat the secret like a password. Do not commit it to Git, and do not post it in Discord or in screenshots.

## Redirect URIs

A redirect URI is the address Trackmania sends a player back to after sign-in. It must match exactly, including `http` or `https`, the port and the path.

For a self-hosted panel it is your panel's address followed by `/api/auth/callback/nadeo`:

```bash
https://panel.example.com/api/auth/callback/nadeo
http://localhost:3000/api/auth/callback/nadeo
```

The first line is for a panel on your own domain, the second for one you run locally. You can add both to one application.

MiniControl does not sign players in, so it does not use a redirect URI. If the form requires one, enter an address you control.

## Use it in MiniControl

When you [install MiniControl](/guides/plugins/install-controller) from the panel, fill in **Identifier** and **Secret** in the form.

For a MiniControl that is already linked:

1. Open **Server → Server controller**.
2. Open the **Settings** tab.
3. Enter **Identifier** and **Secret**, then choose **Save**.
4. Open the **Plugins** tab and turn on the world records plugin.

The secret is never sent back to your browser. Leave the field empty to keep the stored one. Clearing the identifier also removes the stored secret.

## Use it in a self-hosted panel

Set these variables for the web panel. The GBX service needs the client ID and secret too.

```env
NADEO_CLIENT_ID="your identifier"
NADEO_CLIENT_SECRET="your secret"
NADEO_REDIRECT_URI="https://panel.example.com/api/auth/callback/nadeo"
NADEO_CONTACT="TMControlPanel / you@example.com"
```

`NADEO_REDIRECT_URI` must be one of the redirect URIs of your application. `NADEO_CONTACT` tells Nadeo how to reach you.

> [!NOTE]
> The OAuth application is not the same as a dedicated server login. The panel also needs `NADEO_SERVER_LOGIN` and `NADEO_SERVER_PASSWORD`, which you create in the [dedicated server manager](https://www.trackmania.com/player/dedicated-servers). See [get a dedicated server login](/guides/getting-started/dedicated-server-login).

## Common problems

- **Sign-in fails after the Trackmania page:** the redirect URI differs from `NADEO_REDIRECT_URI`. Compare them character by character, including a trailing slash.
- **Sign-in fails with a client error:** the identifier or secret is wrong, or has extra spaces.
- **MiniControl world records stay empty:** check the identifier and secret, then read the **Logs** tab.

---
title: How to set up Trackmania sign-in for your own panel
description: Create a Trackmania OAuth application with the right callback URL so users can sign in to your self-hosted TMControlPanel with Ubisoft.
category: self-hosting
order: 2
updated: 2026-12-13
keywords:
  [
    trackmania oauth,
    nadeo oauth application,
    trackmania login api,
    redirect uri,
  ]
related: [install, permissions, trackmania-oauth-app]
---

A self-hosted TMControlPanel uses Trackmania's OAuth service for sign-in. At the end of this guide, the **Sign in with Ubisoft** button on your panel works.

You need a Trackmania (Ubisoft) account, the address your panel will use, and access to the files of your deployment. If you use the hosted panel at tmcontrolpanel.com, you do not need any of this.

## Work out your callback URL

The callback URL, also called the redirect URI, is where Trackmania sends the user after they approve the sign-in. It is your panel address followed by `/api/auth/callback/nadeo`.

| Panel address               | Callback URL                                        |
| --------------------------- | --------------------------------------------------- |
| `https://panel.example.com` | `https://panel.example.com/api/auth/callback/nadeo` |
| `http://localhost:3000`     | `http://localhost:3000/api/auth/callback/nadeo`     |

It must match exactly, including `http` or `https`, `www`, the port and the path. Do not add a trailing slash.

## Create the OAuth application

1. Open the [Trackmania API manager](https://api.trackmania.com/manager) and sign in with your Ubisoft account.
2. Create a new OAuth2 application.
3. Enter a name your users will recognise, for example the name of your community.
4. In the redirect URIs, enter your callback URL. You can list more than one, so add the `localhost` URL too if you also test locally.
5. Fill in the other required fields and create the application.
6. Copy the application's identifier and secret.

> [!WARNING]
> The secret is a password. Do not commit it to git or paste it in Discord or a support request.

## Add the values to your panel

With the standard Docker Compose setup, put the identifier and secret in the `.env` file next to `docker-compose.yml`:

```env
NADEO_CLIENT_ID=<identifier>
NADEO_CLIENT_SECRET=<secret>
```

The two addresses are written directly in `docker-compose.yml`, in the `tmcontrolpanel` service. Edit them there:

```yaml
NEXTAUTH_URL: https://panel.example.com
NADEO_REDIRECT_URI: https://panel.example.com/api/auth/callback/nadeo
```

Then recreate the containers. A plain restart does not pick up changed values.

```bash
docker compose up -d
```

The `gbx-service` container also uses `NADEO_CLIENT_ID` and `NADEO_CLIENT_SECRET`. The standard compose file reads both from the same `.env`.

### Coolify

The Coolify compose files build `NADEO_REDIRECT_URI` from the domain you assign to the web service. Set `NADEO_CLIENT_ID` and `NADEO_CLIENT_SECRET` in Coolify, and register `https://<your panel domain>/api/auth/callback/nadeo` with the application. Register one callback per environment or domain.

## OAuth application or dedicated server login

The panel needs two different sets of credentials. Do not mix them up.

| Variables                                     | Where to get them                                                               | Used for                                              |
| --------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `NADEO_CLIENT_ID`, `NADEO_CLIENT_SECRET`      | [api.trackmania.com/manager](https://api.trackmania.com/manager)                | Users signing in                                      |
| `NADEO_SERVER_LOGIN`, `NADEO_SERVER_PASSWORD` | [Dedicated server manager](https://www.trackmania.com/player/dedicated-servers) | The panel reading Nadeo data such as maps and records |

Both are required. Also set `NADEO_CONTACT` to something like `TMControlPanel / <your contact info>`, so Nadeo can reach you about your API use.

## Test the sign-in

1. Open your panel address. Use the same address as in `NEXTAUTH_URL`.
2. Click **Sign in with Ubisoft**.
3. Approve access on the Trackmania page.
4. You should land on your panel, signed in.

Who becomes admin is set with `DEFAULT_ADMINS`, and it is applied at the first sign-in only. See the [install guide](/guides/self-hosting/install) before you sign in for the first time.

## If sign-in fails

**Trackmania shows an error before you can approve.** The client ID is wrong or the callback URL sent by the panel is not registered. Compare `NADEO_REDIRECT_URI` with the application's redirect URIs character by character.

**You approve but end up on the login page again.** Read the web container's log:

```bash
docker compose logs tmcontrolpanel
```

`Failed to fetch access token` means Trackmania rejected the exchange. Check `NADEO_CLIENT_SECRET` and `NADEO_REDIRECT_URI`. Also check that `NEXTAUTH_URL` is the address you actually opened and that `NEXTAUTH_SECRET` is set.

**Check what the container really received.** This prints the two addresses without showing any secret:

```bash
docker compose exec tmcontrolpanel printenv NEXTAUTH_URL NADEO_REDIRECT_URI
```

**It works on one domain but not another.** The panel sends one callback URL, the value of `NADEO_REDIRECT_URI`. Pick one address for your users and redirect the others to it.

## Change the domain later

1. Add the new callback URL to the OAuth application.
2. Change `NEXTAUTH_URL` and `NADEO_REDIRECT_URI`.
3. Change `WS_ALLOWED_ORIGINS` on the GBX service to the new panel address, or live pages stay empty.
4. Run `docker compose up -d`.
5. Remove the old callback URL once the new one works.

## Trackmania Events sign-in is separate

Importing events into plugin settings uses a second, optional OAuth application from [Trackmania Events](https://trackmania.events/account/apps), with `TMEVENTS_CLIENT_ID`, `TMEVENTS_CLIENT_SECRET` and `TMEVENTS_REDIRECT_URI`. Its callback path is `/api/auth/callback/tmevents`. Leave these unset if you do not need the import.

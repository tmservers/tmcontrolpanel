import config from "@/lib/config";

export interface OAuthClient {
  id: string;
  name: string;
  // Exact-match allow-list; nothing else is ever redirected to
  redirectUris: string[];
}

export const DISCORD_CLIENT_ID = "discord-bot";

// The official Discord bot is the only built-in client, and exists while DISCORD_BOT_URL is set
export function listOAuthClients(): OAuthClient[] {
  const botUrl = config.DISCORD_BOT.URL;
  if (!botUrl) return [];
  return [
    {
      id: DISCORD_CLIENT_ID,
      name: "Discord bot",
      redirectUris: [`${botUrl}/oauth/callback`],
    },
  ];
}

export function getOAuthClient(id: string): OAuthClient | null {
  return listOAuthClients().find((client) => client.id === id) ?? null;
}

export function oauthClientName(id: string): string {
  return getOAuthClient(id)?.name ?? id;
}

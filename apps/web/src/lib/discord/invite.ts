import config from "@/lib/config";

export const DISCORD_BOT_ENABLED = () => config.DISCORD_BOT.URL !== "";

// OAuth2 invite that adds the bot with its slash commands; null without an application id
export function discordInviteUrl(applicationId: string): string | null {
  if (!/^\d{5,25}$/.test(applicationId)) return null;
  const url = new URL("https://discord.com/oauth2/authorize");
  url.searchParams.set("client_id", applicationId);
  url.searchParams.set("scope", "bot applications.commands");
  return url.toString();
}

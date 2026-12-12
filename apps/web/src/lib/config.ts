import { Config } from "@/types/config";
import { DEFAULT_MARKETPLACE_INDEX_URL } from "@tmcontrolpanel/shared";
import "dotenv/config";

// The official Discord bot service; DISCORD_BOT_URL="" turns the integration off
export const DEFAULT_DISCORD_BOT_URL = "https://discord.tmcontrolpanel.com";

const config: Config = {
  NODE_ENV: process.env.NODE_ENV || "development",
  HETZNER: {
    URL: "https://api.hetzner.cloud/v1",
    KEY: process.env.HETZNER_KEY || "",
    // Set while rotating HETZNER_KEY; values stored with it still decrypt
    PREVIOUS_KEY: process.env.HETZNER_KEY_PREVIOUS,
  },
  ECM: {
    URL: "https://us-central1-fantasy-trackmania.cloudfunctions.net",
  },
  DEFAULT_ADMINS: process.env.DEFAULT_ADMINS
    ? process.env.DEFAULT_ADMINS.split(",")
    : [],
  DEFAULT_PERMISSIONS: process.env.DEFAULT_PERMISSIONS
    ? process.env.DEFAULT_PERMISSIONS.split(",")
    : [],
  NADEO: {
    CLIENT_ID: process.env.NADEO_CLIENT_ID || "",
    CLIENT_SECRET: process.env.NADEO_CLIENT_SECRET || "",
    REDIRECT_URI: process.env.NADEO_REDIRECT_URI || "",
    SERVER_LOGIN: process.env.NADEO_SERVER_LOGIN || "",
    SERVER_PASSWORD: process.env.NADEO_SERVER_PASSWORD || "",
    CONTACT: process.env.NADEO_CONTACT || "",
  },
  // Optional Trackmania Events OAuth app, for importing events into plugin settings
  TMEVENTS: {
    CLIENT_ID: process.env.TMEVENTS_CLIENT_ID || "",
    CLIENT_SECRET: process.env.TMEVENTS_CLIENT_SECRET || "",
    REDIRECT_URI: process.env.TMEVENTS_REDIRECT_URI || "",
  },
  REDISURI: process.env.REDIS_URI || "",
  GBX_SERVICE: {
    // Reached by the web server only
    URL: process.env.GBX_SERVICE_URL || "http://localhost:3100",
    // Reached by the browser for live updates
    WS_URL: process.env.GBX_SERVICE_WS_URL || "ws://localhost:3100",
    TOKEN: process.env.GBX_SERVICE_TOKEN || "",
    WS_TICKET_SECRET: process.env.WS_TICKET_SECRET || "",
  },
  // Encrypts API keys stored in the database
  SECRETS_KEY: process.env.SECRETS_KEY || "",
  CODRIVER: {
    // Shared with the GBX service, which forwards /co chat commands; empty turns Codriver off
    INTERNAL_TOKEN: process.env.PANEL_INTERNAL_TOKEN || "",
    // Development fallback for the shared key when the operator has not stored one
    API_KEY: process.env.ANTHROPIC_API_KEY || "",
    // Development fallback for the Jev key, used only while Jev routing is turned on
    JEV_API_KEY: process.env.TYPESAFE_API_KEY || "",
  },
  MARKETPLACE: {
    INDEX_URL:
      process.env.MARKETPLACE_INDEX_URL ?? DEFAULT_MARKETPLACE_INDEX_URL,
  },
  DISCORD_BOT: {
    URL: (process.env.DISCORD_BOT_URL ?? DEFAULT_DISCORD_BOT_URL)
      .trim()
      .replace(/\/+$/, ""),
    // Discord application of the bot, used to build the "Add to Discord" invite link
    APPLICATION_ID: (process.env.DISCORD_BOT_APPLICATION_ID ?? "").trim(),
  },
};

export default config;

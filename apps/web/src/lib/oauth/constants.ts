// Lifetimes follow docs/discord-bot.md: hour-long access tokens, 60-day rotating refresh tokens
export const AUTH_CODE_TTL_MS = 5 * 60 * 1000;
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
export const REFRESH_TOKEN_TTL_MS = 60 * 24 * 60 * 60 * 1000;

export const REFRESH_TOKEN_PREFIX = "tmcr_";
export const MAX_LABEL_LENGTH = 191;
export const MAX_STATE_LENGTH = 512;

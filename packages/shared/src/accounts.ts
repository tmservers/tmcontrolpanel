const LOGIN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

// A Trackmania login is the account UUID in base64url; null for anything else (fake players, old logins)
export function loginToAccountId(login: string): string | null {
  if (!LOGIN_PATTERN.test(login)) return null;
  const binary = atob(login.replace(/-/g, "+").replace(/_/g, "/") + "==");
  const hex = Array.from(binary, (char) =>
    char.charCodeAt(0).toString(16).padStart(2, "0"),
  ).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

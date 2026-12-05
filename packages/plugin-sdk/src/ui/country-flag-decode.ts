// Constants and a TS mirror of the ManiaScript decoder in country-flag.tsx; keep the two in step.
export const FLAG_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export const FLAG_HEX = "0123456789abcdef";

// Same steps as TmcpFlag_Decode: login -> 6-bit weights -> 128 bits -> hex nibbles with dashes
export function flagLoginToAccountId(login: string): string {
  if (login.length !== 22) return "";
  const bits: number[] = [];
  for (let i = 0; i < 22; i++) {
    const value = FLAG_ALPHABET.indexOf(login.charAt(i));
    if (value < 0) return "";
    let rest = value;
    for (const weight of [32, 16, 8, 4, 2, 1]) {
      if (rest >= weight) {
        bits.push(1);
        rest -= weight;
      } else {
        bits.push(0);
      }
    }
  }
  let out = "";
  for (let n = 0; n < 32; n++) {
    if (n === 8 || n === 12 || n === 16 || n === 20) out += "-";
    const nibble =
      bits[n * 4]! * 8 +
      bits[n * 4 + 1]! * 4 +
      bits[n * 4 + 2]! * 2 +
      bits[n * 4 + 3]!;
    out += FLAG_HEX.charAt(nibble);
  }
  return out;
}

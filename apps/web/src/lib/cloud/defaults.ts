import { PREFERRED_SERVER_TYPES } from "@/lib/hetzner-defaults";
import type { CloudServerType } from "./types";

// Preferred Hetzner plans when sold there, otherwise the cheapest x86 plan
export function defaultCloudServerTypeId(
  serverTypes: CloudServerType[],
  location: string,
): string {
  const price = (type: CloudServerType) =>
    type.prices.find((p) => p.location === location);
  const sold = serverTypes.filter(price);
  // The dedicated server doesn't run on ARM
  const pool = (sold.length > 0 ? sold : serverTypes).filter(
    (type) => type.architecture === "x86",
  );
  for (const id of PREFERRED_SERVER_TYPES) {
    if (pool.some((type) => type.id === id)) return id;
  }
  const monthly = (type: CloudServerType) =>
    price(type)?.monthly ?? Number.MAX_VALUE;
  return [...pool].sort((a, b) => monthly(a) - monthly(b))[0]?.id ?? "";
}

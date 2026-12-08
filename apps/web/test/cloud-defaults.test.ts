import { defaultCloudServerTypeId } from "@/lib/cloud/defaults";
import type { CloudServerType } from "@/lib/cloud/types";
import { describe, expect, it } from "vitest";

const type = (
  id: string,
  monthly: number,
  locations = ["fsn1"],
  architecture: CloudServerType["architecture"] = "x86",
): CloudServerType => ({
  id,
  name: id,
  description: id,
  cores: 2,
  memoryGb: 4,
  diskGb: 40,
  architecture,
  includedTrafficGb: null,
  prices: locations.map((location) => ({
    location,
    monthly,
    hourly: monthly / 730,
    currency: "EUR",
  })),
});

describe("defaultCloudServerTypeId", () => {
  it("prefers the known Hetzner plans sold in the location", () => {
    const types = [type("cheap", 1), type("cpx22", 8), type("cx23", 4)];
    expect(defaultCloudServerTypeId(types, "fsn1")).toBe("cx23");
  });

  it("falls back to the cheapest plan sold in the location", () => {
    const types = [
      type("medium_3_0", 24),
      type("small_3_0", 12),
      type("elsewhere", 1, ["ash"]),
    ];
    expect(defaultCloudServerTypeId(types, "fsn1")).toBe("small_3_0");
  });

  it("never picks an ARM plan", () => {
    const types = [type("cax11", 1, ["fsn1"], "arm"), type("ccx13", 20)];
    expect(defaultCloudServerTypeId(types, "fsn1")).toBe("ccx13");
  });

  it("returns an empty id without plans", () => {
    expect(defaultCloudServerTypeId([], "fsn1")).toBe("");
  });
});

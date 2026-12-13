import { widgetMeta } from "@/components/custom-dashboard/widgets/meta";
import {
  DASHBOARD_WIDGET_TYPES,
  dashboardLayoutSchema,
  readDashboardLayout,
} from "@/lib/custom-dashboards";
import { describe, expect, it } from "vitest";

const widget = {
  id: "widget_1",
  type: "players",
  serverId: "server-1",
  x: 0,
  y: 1,
  w: 12,
  h: 4,
};

describe("dashboard layouts", () => {
  it("accepts a valid layout", () => {
    expect(
      dashboardLayoutSchema.safeParse({ version: 1, widgets: [widget] })
        .success,
    ).toBe(true);
  });

  it.each([
    [{ ...widget, type: "unknown" }],
    [{ ...widget, x: 12 }],
    [{ ...widget, w: 13 }],
    [{ ...widget, y: 1.5 }],
    [{ ...widget, serverId: "bad id" }],
  ])("rejects invalid widgets", (widgets) => {
    expect(
      dashboardLayoutSchema.safeParse({ version: 1, widgets }).success,
    ).toBe(false);
  });

  it("drops broken widgets while keeping valid ones", () => {
    expect(
      readDashboardLayout({ widgets: [widget, { ...widget, type: "bad" }] }),
    ).toEqual({
      version: 1,
      widgets: [widget],
    });
  });

  it.each([null, "garbage", {}, { widgets: "bad" }])(
    "returns an empty layout for invalid stored data",
    (raw) =>
      expect(readDashboardLayout(raw)).toEqual({ version: 1, widgets: [] }),
  );

  it("has meta that fits the grid for every widget type", () => {
    for (const type of DASHBOARD_WIDGET_TYPES) {
      const { defaultSize, minSize } = widgetMeta[type];
      expect(defaultSize.w).toBeGreaterThanOrEqual(minSize.w);
      expect(defaultSize.h).toBeGreaterThanOrEqual(minSize.h);
      expect(defaultSize.w).toBeLessThanOrEqual(12);
    }
  });
});

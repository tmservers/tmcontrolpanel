import {
  isTourDone,
  markTourDone,
  planSteps,
  stepBody,
  tourStorageKey,
  tours,
  type TourContext,
  type TourStep,
} from "@/lib/tour";
import { describe, expect, it } from "vitest";

describe("planSteps", () => {
  const ctx: TourContext = {
    hasServers: false,
    canAddServer: false,
    canUseHetzner: false,
    login: "player",
  };
  const steps: TourStep[] = [
    { id: "a", title: "A", body: "" },
    { id: "b", title: "B", body: "" },
    { id: "c", title: "C", body: "" },
  ];

  it("keeps the indices of available steps in order", () => {
    expect(planSteps(steps, ctx, (s) => s.id !== "b")).toEqual([0, 2]);
    expect(planSteps(steps, ctx, () => true)).toEqual([0, 1, 2]);
    expect(planSteps(steps, ctx, () => false)).toEqual([]);
  });

  it("drops steps whose condition is false even when available", () => {
    const conditional: TourStep[] = [
      { id: "hidden", title: "Hidden", body: "", when: () => false },
    ];
    expect(planSteps(conditional, ctx, () => true)).toEqual([]);
  });
});

describe("welcome tour context", () => {
  const welcome = tours.welcome;
  const step = (id: string) => welcome.find((item) => item.id === id)!;
  const context = (overrides: Partial<TourContext> = {}): TourContext => ({
    hasServers: false,
    canAddServer: false,
    canUseHetzner: false,
    login: "test-login",
    ...overrides,
  });

  it("plans no-access only without servers or create permissions", () => {
    const noAccess = welcome.findIndex(({ id }) => id === "no-access");
    expect(planSteps(welcome, context(), () => true)).toContain(noAccess);
    for (const ctx of [
      context({ hasServers: true }),
      context({ canAddServer: true }),
      context({ canUseHetzner: true }),
    ]) {
      expect(planSteps(welcome, ctx, () => true)).not.toContain(noAccess);
    }
  });

  it("uses contextual text for no-access, done, and get-started", () => {
    expect(stepBody(step("no-access"), context())).toContain("test-login");
    expect(stepBody(step("done"), context({ hasServers: true }))).not.toBe(
      stepBody(step("done"), context({ canAddServer: true })),
    );
    expect(stepBody(step("done"), context({ canAddServer: true }))).not.toBe(
      stepBody(step("done"), context()),
    );
    expect(
      stepBody(step("get-started"), context({ canUseHetzner: true })),
    ).toContain("Quick setup");
    expect(
      stepBody(step("get-started"), context({ canUseHetzner: false })),
    ).not.toContain("Quick setup");
  });
});

describe("tour completion storage", () => {
  it("stores completion per user and tour", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
    };
    expect(isTourDone(storage, "welcome", "u1")).toBe(false);
    markTourDone(storage, "welcome", "u1");
    expect(isTourDone(storage, "welcome", "u1")).toBe(true);
    expect(tourStorageKey("welcome", "u1")).not.toBe(
      tourStorageKey("welcome", "u2"),
    );
    expect(isTourDone(storage, "welcome", "u2")).toBe(false);
  });

  it("treats storage errors as completed and ignores write errors", () => {
    expect(
      isTourDone(
        {
          getItem: () => {
            throw new Error("blocked");
          },
        },
        "welcome",
        "u1",
      ),
    ).toBe(true);
    expect(() =>
      markTourDone(
        {
          setItem: () => {
            throw new Error("blocked");
          },
        },
        "welcome",
        "u1",
      ),
    ).not.toThrow();
  });
});

describe("welcome tour", () => {
  it("has unique step ids and centered first and last cards", () => {
    const steps = tours.welcome;
    expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length);
    expect(steps[0].target).toBeUndefined();
    expect(steps.at(-1)?.target).toBeUndefined();
  });
});

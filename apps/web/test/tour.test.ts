import {
  isTourDone,
  markTourDone,
  planSteps,
  tourStorageKey,
  tours,
  type TourStep,
} from "@/lib/tour";
import { describe, expect, it } from "vitest";

describe("planSteps", () => {
  const steps: TourStep[] = [
    { id: "a", title: "A", body: "" },
    { id: "b", title: "B", body: "" },
    { id: "c", title: "C", body: "" },
  ];

  it("keeps the indices of available steps in order", () => {
    expect(planSteps(steps, (s) => s.id !== "b")).toEqual([0, 2]);
    expect(planSteps(steps, () => true)).toEqual([0, 1, 2]);
    expect(planSteps(steps, () => false)).toEqual([]);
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
    expect(isTourDone(storage, "admin", "u1")).toBe(false);
    markTourDone(storage, "admin", "u1");
    expect(isTourDone(storage, "admin", "u1")).toBe(true);
    expect(tourStorageKey("admin", "u1")).not.toBe(
      tourStorageKey("admin", "u2"),
    );
    expect(isTourDone(storage, "admin", "u2")).toBe(false);
  });

  it("treats storage errors as completed and ignores write errors", () => {
    expect(
      isTourDone(
        {
          getItem: () => {
            throw new Error("blocked");
          },
        },
        "admin",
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
        "admin",
        "u1",
      ),
    ).not.toThrow();
  });
});

describe("admin tour", () => {
  it("has unique step ids and centered first and last cards", () => {
    const steps = tours.admin;
    expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length);
    expect(steps[0].target).toBeUndefined();
    expect(steps.at(-1)?.target).toBeUndefined();
  });
});

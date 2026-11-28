import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  updateMany: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/lib/sentry/report", () => ({ reportException: vi.fn() }));
vi.mock("@/lib/auth", async () => {
  const { ServerError } = await import("@/types/responses");
  return {
    withAuth: async () => {
      if (!mocks.session) throw new ServerError("Unauthorized", "Unauthorized");
      return mocks.session;
    },
  };
});
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({ users: { updateMany: mocks.updateMany } }),
}));

import { completeGuide } from "@/actions/database/guide";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session = { user: { id: "user-1" } };
});

describe("completeGuide", () => {
  it("stores completion for the signed-in user", async () => {
    const response = await completeGuide();

    expect(response.error).toBeUndefined();
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "user-1", guideCompletedAt: null },
      data: { guideCompletedAt: expect.any(Date) },
    });
  });

  it("rejects when there is no session", async () => {
    mocks.session = null;

    const response = await completeGuide();

    expect(response.error).toBeDefined();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
});

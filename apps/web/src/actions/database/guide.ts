"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { getClient } from "@/lib/dbclient";
import { ServerResponse } from "@/types/responses";

// Marks the first-visit guide as done for the signed-in user; keeps the first completion time
export async function completeGuide(): Promise<ServerResponse<void>> {
  return doServerActionWithAuth([], async (session) => {
    const db = getClient();
    await db.users.updateMany({
      where: { id: session.user.id, guideCompletedAt: null },
      data: { guideCompletedAt: new Date() },
    });
  });
}

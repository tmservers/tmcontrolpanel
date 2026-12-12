import { notFound, publicApiRoute } from "@/lib/public-api/route";
import { getPlayerMapRecordAs } from "@/services/database/records";
import { getPlayerMapRecord } from "@tmcontrolpanel/shared/public-api";

export const GET = publicApiRoute(
  getPlayerMapRecord,
  async ({ actor, params }) => {
    const record = await getPlayerMapRecordAs(
      actor,
      params.serverId,
      params.mapUid,
      params.login,
    );
    if (!record) throw notFound("No record for this player on this map");
    return { data: { ...record, achievedAt: record.achievedAt.toISOString() } };
  },
);

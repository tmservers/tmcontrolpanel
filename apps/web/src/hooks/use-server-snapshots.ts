"use client";

import {
  getServerSnapshot,
  getServerSnapshotDiff,
  getServerSnapshots,
  getSnapshotClonePreview,
  getSnapshotCloneTargets,
} from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { useQuery } from "@tanstack/react-query";

export const useServerSnapshots = (serverId: string) =>
  useQuery({
    queryKey: queryKeys.serverSnapshots(serverId),
    queryFn: ({ signal }) =>
      unwrap(getServerSnapshots(serverId, signal), "GetServerSnapshotsError"),
    enabled: !!serverId,
  });

export const useServerSnapshotDiff = (
  serverId: string,
  from: string,
  to: string,
) =>
  useQuery({
    queryKey: queryKeys.serverSnapshotDiff(serverId, from, to),
    queryFn: ({ signal }) =>
      unwrap(
        getServerSnapshotDiff(serverId, from, to, signal),
        "GetServerSnapshotDiffError",
      ),
    enabled: !!serverId && !!from && !!to && from !== to,
    // "current" reads the live server, so never show an old copy of it
    refetchOnMount: "always",
  });

export const useSnapshotCloneTargets = (serverId: string, enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.snapshotCloneTargets(serverId),
    queryFn: ({ signal }) =>
      unwrap(
        getSnapshotCloneTargets(serverId, signal),
        "GetSnapshotCloneTargetsError",
      ),
    enabled: !!serverId && enabled,
  });

export const useSnapshotClonePreview = (
  serverId: string,
  snapshot: string,
  target: string,
) =>
  useQuery({
    queryKey: queryKeys.snapshotClonePreview(serverId, snapshot, target),
    queryFn: ({ signal }) =>
      unwrap(
        getSnapshotClonePreview(serverId, snapshot, target, signal),
        "GetSnapshotClonePreviewError",
      ),
    enabled: !!serverId && !!snapshot && !!target,
    // Reads the target's live configuration
    refetchOnMount: "always",
  });

export const useServerSnapshot = (serverId: string, snapshotId: string) =>
  useQuery({
    queryKey: queryKeys.serverSnapshot(serverId, snapshotId),
    queryFn: ({ signal }) =>
      unwrap(
        getServerSnapshot(serverId, snapshotId, signal),
        "GetServerSnapshotError",
      ),
    enabled: !!serverId && !!snapshotId,
    // Snapshots never change once taken
    staleTime: Infinity,
  });

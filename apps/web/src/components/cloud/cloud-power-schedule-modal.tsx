"use client";

import { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import FormSkeleton from "@/components/skeletons/form";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import PowerScheduleForm from "@/forms/admin/cloud/power-schedule-form";
import { useCloudPowerSchedule } from "@/hooks/use-cloud-queries";
import { getErrorMessage } from "@/lib/utils";

export default function CloudPowerScheduleModal({
  data,
  closeModal,
}: DefaultModalProps<{
  projectId: string;
  serverId: string;
  serverName: string;
}>) {
  const {
    data: schedule,
    error,
    isFetchedAfterMount,
  } = useCloudPowerSchedule(data?.projectId ?? "", data?.serverId ?? "");

  if (!data) return null;

  return (
    <ModalContent
      aria-describedby="power-schedule-description"
      className="sm:max-w-[min(36rem,calc(100vw-2rem))]"
    >
      <DialogHeader className="pr-6">
        <DialogTitle className="break-words">
          Schedule {data.serverName}
        </DialogTitle>
        <DialogDescription id="power-schedule-description">
          The schedule starts and stops the machine at the window boundaries,
          from the next boundary on. Starting or stopping by hand holds until
          the next boundary.
        </DialogDescription>
      </DialogHeader>
      <p className="text-xs text-muted-foreground">
        A stopped EC2 machine still costs its Elastic IP and disk.
      </p>

      {/* The form takes its defaults once, so wait for a fresh read rather than the cache */}
      {!isFetchedAfterMount ? (
        <FormSkeleton fields={3} />
      ) : error || !schedule ? (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(error)}
        </p>
      ) : (
        <>
          {schedule.stoppedOnPurposeAt && (
            <p className="text-xs text-muted-foreground">
              Stopped by the panel on{" "}
              {new Date(schedule.stoppedOnPurposeAt).toLocaleString()}
            </p>
          )}
          <PowerScheduleForm
            projectId={data.projectId}
            serverId={data.serverId}
            schedule={schedule}
            callback={closeModal}
          />
        </>
      )}
    </ModalContent>
  );
}

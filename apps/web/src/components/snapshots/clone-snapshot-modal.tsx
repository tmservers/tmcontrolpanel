"use client";

import { cloneServerSnapshot } from "@/actions/database/snapshots";
import type { DefaultModalProps } from "@/components/modals/default-props";
import { ModalContent } from "@/components/modals/modal";
import Stepper from "@/components/steps/stepper";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useSnapshotClonePreview,
  useSnapshotCloneTargets,
} from "@/hooks/use-server-snapshots";
import { getErrorMessage } from "@/lib/utils";
import type {
  ServerSnapshotSummary,
  SnapshotClonePreview,
} from "@/services/database/snapshots";
import { ServerError } from "@/types/responses";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowRight,
  IconCopy,
} from "@tabler/icons-react";
import {
  SNAPSHOT_SECTION_LABELS,
  SNAPSHOT_SECTIONS,
  type SnapshotSection,
  type SnapshotSectionResult,
} from "@tmcontrolpanel/shared";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  buildSelection,
  isAvailable,
  ResultStep,
  ReviewStep,
  sectionItems,
  SectionStep,
  type Skipped,
} from "./clone-snapshot-steps";

const STEPS = [
  "Target",
  ...SNAPSHOT_SECTIONS.map((section) => SNAPSHOT_SECTION_LABELS[section]),
  "Review",
];
const REVIEW = STEPS.length - 1;

export default function CloneSnapshotModal({
  closeModal,
  onSubmit,
  serverId,
  data: snapshot,
}: DefaultModalProps<ServerSnapshotSummary>) {
  const targets = useSnapshotCloneTargets(serverId ?? "", true);
  const [target, setTarget] = useState("");
  const preview = useSnapshotClonePreview(
    serverId ?? "",
    snapshot?.id ?? "",
    target,
  );
  const [step, setStep] = useState(0);
  const [chosen, setChosen] = useState<SnapshotSection[]>([
    ...SNAPSHOT_SECTIONS,
  ]);
  const [skipped, setSkipped] = useState<Skipped>(new Set());
  const [results, setResults] = useState<SnapshotSectionResult[] | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!snapshot || !serverId) return null;

  // Parts drop out while the target is offline or when none of their changes is ticked
  const sections = preview.data
    ? chosen.filter(
        (section) =>
          isAvailable(section, preview.data!) &&
          sectionItems(section, preview.data!).some((id) => !skipped.has(id)),
      )
    : chosen;
  const targetName =
    targets.data?.find((server) => server.id === target)?.name ?? "";

  const toggleItems = (ids: string[], included: boolean) =>
    setSkipped((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (included) next.delete(id);
        else next.add(id);
      }
      return next;
    });

  const changeTarget = (next: string) => {
    setTarget(next);
    setSkipped(new Set());
  };

  const toggle = (section: SnapshotSection, included: boolean) =>
    setChosen((current) =>
      SNAPSHOT_SECTIONS.filter((s) =>
        s === section ? included : current.includes(s),
      ),
    );

  const handleClone = () => {
    startTransition(async () => {
      try {
        const { data, error } = await cloneServerSnapshot(
          serverId,
          snapshot.id,
          target,
          sections,
          preview.data ? buildSelection(preview.data, skipped) : {},
        );
        if (error) throw new ServerError(error, "CloneServerSnapshotError");
        toast.success(`Snapshot cloned to ${targetName}`);
        onSubmit?.();
        setResults(data.results);
      } catch (error) {
        toast.error("Failed to clone snapshot", {
          description: getErrorMessage(error),
        });
      }
    });
  };

  const canContinue = step === 0 ? !!preview.data : true;

  return (
    <ModalContent
      aria-describedby="clone-snapshot-description"
      className="w-full sm:max-w-[min(40rem,calc(100%-1rem))]"
      showCloseButton={!isPending}
      onEscapeKeyDown={(event) => {
        if (isPending) event.preventDefault();
      }}
    >
      <DialogHeader className="pr-6">
        <DialogTitle className="break-words">
          {results ? `Cloned to ${targetName}` : "Clone to server"}
        </DialogTitle>
        <DialogDescription id="clone-snapshot-description">
          Copies &quot;{snapshot.name}&quot; to another server, one part at a
          time.
        </DialogDescription>
      </DialogHeader>

      {results ? (
        <>
          <ResultStep
            targetName={targetName}
            results={results}
            sections={sections}
          />
          <DialogFooter>
            <Button onClick={closeModal}>Close</Button>
          </DialogFooter>
        </>
      ) : (
        <>
          <Stepper steps={STEPS} current={step} />

          {step === 0 && (
            <TargetStep
              targets={targets}
              target={target}
              onTargetChange={changeTarget}
              preview={preview}
            />
          )}

          {step > 0 && step < REVIEW && preview.data && (
            <SectionStep
              key={SNAPSHOT_SECTIONS[step - 1]}
              section={SNAPSHOT_SECTIONS[step - 1]}
              preview={preview.data}
              included={chosen.includes(SNAPSHOT_SECTIONS[step - 1])}
              onIncludedChange={(included) =>
                toggle(SNAPSHOT_SECTIONS[step - 1], included)
              }
              skipped={skipped}
              onToggleItem={(id, included) => toggleItems([id], included)}
              onToggleItems={toggleItems}
              disabled={isPending}
            />
          )}

          {step === REVIEW && preview.data && (
            <ReviewStep
              preview={preview.data}
              sections={chosen.filter((section) =>
                isAvailable(section, preview.data!),
              )}
              skipped={skipped}
            />
          )}

          <DialogFooter className="gap-2">
            {step > 0 && (
              <Button
                variant="outline"
                onClick={() => setStep(step - 1)}
                disabled={isPending}
              >
                <IconArrowLeft />
                Back
              </Button>
            )}
            {step < REVIEW ? (
              <Button onClick={() => setStep(step + 1)} disabled={!canContinue}>
                Next
                <IconArrowRight />
              </Button>
            ) : (
              <Button
                onClick={handleClone}
                disabled={isPending || sections.length === 0}
              >
                <IconCopy />
                {isPending ? "Cloning..." : "Clone"}
              </Button>
            )}
          </DialogFooter>
        </>
      )}
    </ModalContent>
  );
}

function TargetStep({
  targets,
  target,
  onTargetChange,
  preview,
}: {
  targets: ReturnType<typeof useSnapshotCloneTargets>;
  target: string;
  onTargetChange: (target: string) => void;
  preview: ReturnType<typeof useSnapshotClonePreview>;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <Label htmlFor="clone-target">Target server</Label>
        {targets.isPending ? (
          <Skeleton className="h-9 w-full" />
        ) : targets.error ? (
          <span className="text-sm text-destructive">
            Failed to load servers: {getErrorMessage(targets.error)}
          </span>
        ) : targets.data.length === 0 ? (
          <span className="text-sm text-muted-foreground">
            You are not an admin of any other server.
          </span>
        ) : (
          <Select value={target} onValueChange={onTargetChange}>
            <SelectTrigger id="clone-target" className="w-full">
              <SelectValue placeholder="Select a server" />
            </SelectTrigger>
            <SelectContent>
              {targets.data.map((server) => (
                <SelectItem key={server.id} value={server.id}>
                  {server.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {target &&
        (preview.isPending ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        ) : preview.error ? (
          <p role="alert" className="text-sm text-destructive">
            Could not compare with this server: {getErrorMessage(preview.error)}
          </p>
        ) : (
          <TargetSummary preview={preview.data} />
        ))}
    </div>
  );
}

function TargetSummary({ preview }: { preview: SnapshotClonePreview }) {
  const { contents, target } = preview;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="text-muted-foreground">
        The snapshot holds {contents.serverSettings} server settings, the{" "}
        {contents.script
          .split("/")
          .pop()
          ?.replace(/\.Script\.txt$/, "")}{" "}
        mode with {contents.modeSettings} settings, {contents.maps} maps and{" "}
        {contents.plugins} plugins. The next steps show what changes on{" "}
        {target.name} for each part.
      </p>
      {!target.connected && (
        <div className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3">
          <IconAlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {target.name} is not connected. Only the plugins can be copied now;
            server settings, mode and maps need the server online.
          </span>
        </div>
      )}
    </div>
  );
}

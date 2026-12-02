"use client";

import { resetUiModules, saveUiModules } from "@/actions/gbx/ui-modules";
import ConfirmModal from "@/components/modals/confirm-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Hint, IconButton } from "@/components/ui/hint";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useUiModules } from "@/hooks/use-ui-modules";
import { queryKeys } from "@/lib/api-client/query";
import { cn, getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { IconDeviceFloppy, IconRestore } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  UI_MODULE_POSITION_LIMIT as LIMIT,
  UI_MODULE_SCALE_LIMIT,
  UI_MODULES_MIN_API_VERSION,
  type UiModule,
  type UiModuleOverride,
  type UiModulesApplyResult,
} from "@tmcontrolpanel/shared";
import { useRef, useState, type PointerEvent } from "react";
import { toast } from "sonner";

type ModuleValues = Omit<UiModule, "id">;

const clamp = (value: number, limit: number) =>
  Math.min(limit, Math.max(-limit, value));
const round = (value: number) => Math.round(value * 2) / 2;

export default function HudLayout({ serverId }: { serverId: string }) {
  const queryClient = useQueryClient();
  const { data, isPending, error } = useUiModules(serverId);
  const [drafts, setDrafts] = useState<Record<string, ModuleValues>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<string | null>(null);

  if (isPending) {
    return <Skeleton className="h-64 w-full" />;
  }
  if (error) {
    return (
      <p className="text-sm text-destructive">
        Could not load the HUD layout: {getErrorMessage(error)}
      </p>
    );
  }
  if (!data.supported) {
    return (
      <p className="text-sm text-muted-foreground">
        The current mode script
        {data.apiVersion ? ` (script API ${data.apiVersion})` : ""} does not
        expose its UI modules. Moving and hiding them needs script API{" "}
        {UI_MODULES_MIN_API_VERSION} or newer.
      </p>
    );
  }

  const saved = new Set(data.saved.map((o) => o.id));
  const values = (module: UiModule): ModuleValues =>
    drafts[module.id] ?? {
      position: module.position,
      scale: module.scale,
      visible: module.visible,
    };
  const dirty = Object.keys(drafts);

  function update(module: UiModule, patch: Partial<ModuleValues>) {
    setDrafts((current) => ({
      ...current,
      [module.id]: { ...(current[module.id] ?? values(module)), ...patch },
    }));
  }

  async function run(
    action: () => Promise<{ data?: UiModulesApplyResult; error?: string }>,
    success: string,
  ) {
    setBusy(true);
    try {
      const { data: result, error } = await action();
      if (error) throw new ServerError(error, "UiModulesError");
      setDrafts({});
      toast.success(
        result?.applied
          ? success
          : `${success}; it is applied when this mode script runs again`,
      );
    } catch (err) {
      toast.error("Failed to update the HUD layout", {
        description: getErrorMessage(err),
      });
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.uiModules(serverId),
      });
    }
  }

  function onSave() {
    const modules: UiModuleOverride[] = dirty.map((id) => ({
      id,
      ...drafts[id],
    }));
    return run(
      () => saveUiModules(serverId, data!.script, modules),
      "HUD layout saved",
    );
  }

  function onReset(ids: string[]) {
    // Unsaved edits of a module are dropped with its reset
    setDrafts((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([id]) => !ids.includes(id)),
      ),
    );
    return run(
      () => resetUiModules(serverId, data!.script, ids),
      ids.length === 0 ? "HUD layout reset" : "Module reset",
    );
  }

  // Preview maps Manialink space (x -160..160, y -90..90) onto the 16:9 box
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const id = dragging.current;
    const rect = previewRef.current?.getBoundingClientRect();
    const module = data!.modules.find((m) => m.id === id);
    if (!id || !rect || !module) return;
    const x =
      ((event.clientX - rect.left) / rect.width) * 2 * LIMIT.x - LIMIT.x;
    const y =
      LIMIT.y - ((event.clientY - rect.top) / rect.height) * 2 * LIMIT.y;
    update(module, {
      position: [round(clamp(x, LIMIT.x)), round(clamp(y, LIMIT.y))],
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 basis-64 flex-col">
          <h2 className="text-lg font-bold">HUD Layout</h2>
          <p className="text-sm text-muted-foreground">
            Built-in UI modules of {data.script || "the current mode"}. The
            layout is saved for this mode script and reapplied on connect, mode
            change and map start.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy || dirty.length === 0}
            onClick={() => setDrafts({})}
          >
            Discard
          </Button>
          <Button
            variant="outline"
            disabled={busy || data.modules.length === 0}
            onClick={() => setConfirmResetAll(true)}
          >
            <IconRestore /> Reset all
          </Button>
          <Button disabled={busy || dirty.length === 0} onClick={onSave}>
            <IconDeviceFloppy /> Save
          </Button>
        </div>
      </div>

      {data.modules.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          This mode script has no UI modules loaded.
        </p>
      ) : (
        <div className="flex min-w-0 flex-col gap-6 2xl:flex-row">
          <div
            ref={previewRef}
            className="relative aspect-video w-full 2xl:w-1/2 shrink-0 self-start overflow-hidden rounded-md border bg-muted touch-none select-none"
            onPointerMove={onPointerMove}
            onPointerUp={() => (dragging.current = null)}
            onPointerCancel={() => (dragging.current = null)}
            aria-label="HUD preview"
          >
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
            <div className="pointer-events-none absolute inset-y-0 left-1/2 border-l border-dashed border-border" />
            {data.modules.map((module) => {
              const v = values(module);
              return (
                <Hint
                  key={module.id}
                  label={`${module.id} (${v.position[0]}, ${v.position[1]})`}
                >
                  <button
                    type="button"
                    className={cn(
                      "absolute -translate-x-1/2 -translate-y-1/2 cursor-grab rounded border bg-background/90 px-1.5 py-0.5 text-[10px] leading-tight whitespace-nowrap shadow-sm",
                      !v.visible && "opacity-40 line-through",
                      selected === module.id && "ring-2 ring-primary",
                      drafts[module.id] && "border-primary",
                    )}
                    style={{
                      left: `${((v.position[0] + LIMIT.x) / (2 * LIMIT.x)) * 100}%`,
                      top: `${((LIMIT.y - v.position[1]) / (2 * LIMIT.y)) * 100}%`,
                    }}
                    onPointerDown={(event) => {
                      event.currentTarget.parentElement?.setPointerCapture(
                        event.pointerId,
                      );
                      dragging.current = module.id;
                      setSelected(module.id);
                      // The list scrolls on its own, so bring the picked row into view
                      listRef.current
                        ?.querySelector(
                          `[data-module="${CSS.escape(module.id)}"]`,
                        )
                        ?.scrollIntoView({
                          block: "nearest",
                          behavior: "smooth",
                        });
                    }}
                  >
                    {module.id}
                  </button>
                </Hint>
              );
            })}
          </div>

          <div
            ref={listRef}
            className="flex max-h-[50vh] w-full min-w-0 flex-col divide-y overflow-y-auto pr-2 2xl:max-h-[70vh]"
          >
            {data.modules.map((module) => {
              const v = values(module);
              const field = `ui-module-${module.id}`;
              return (
                <div
                  key={module.id}
                  data-module={module.id}
                  className={cn(
                    "flex flex-wrap items-center gap-3 py-2",
                    selected === module.id && "bg-muted/50",
                  )}
                  onFocus={() => setSelected(module.id)}
                >
                  <div className="flex min-w-0 flex-1 basis-48 items-center gap-2">
                    <Checkbox
                      id={`${field}-visible`}
                      checked={v.visible}
                      onCheckedChange={(checked) =>
                        update(module, { visible: checked === true })
                      }
                      aria-label={`Show ${module.id}`}
                    />
                    <Label
                      htmlFor={`${field}-visible`}
                      className="font-mono text-sm break-all"
                    >
                      {module.id}
                    </Label>
                    {saved.has(module.id) && (
                      <Badge variant="secondary">Custom</Badge>
                    )}
                    {drafts[module.id] && <Badge>Unsaved</Badge>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <NumberField
                      label="X"
                      id={`${field}-x`}
                      value={v.position[0]}
                      min={-LIMIT.x}
                      max={LIMIT.x}
                      onChange={(x) =>
                        update(module, { position: [x, v.position[1]] })
                      }
                    />
                    <NumberField
                      label="Y"
                      id={`${field}-y`}
                      value={v.position[1]}
                      min={-LIMIT.y}
                      max={LIMIT.y}
                      onChange={(y) =>
                        update(module, { position: [v.position[0], y] })
                      }
                    />
                    <NumberField
                      label="Scale"
                      id={`${field}-scale`}
                      value={v.scale}
                      min={UI_MODULE_SCALE_LIMIT.min}
                      max={UI_MODULE_SCALE_LIMIT.max}
                      step={0.1}
                      onChange={(scale) => update(module, { scale })}
                    />
                    <IconButton
                      label="Reset to the mode default"
                      disabled={busy}
                      disabledReason="Saving changes"
                      onClick={() => onReset([module.id])}
                    >
                      <IconRestore />
                    </IconButton>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmResetAll}
        onClose={() => setConfirmResetAll(false)}
        onConfirm={() => {
          setConfirmResetAll(false);
          void onReset([]);
        }}
        title="Reset HUD layout"
        description="Restore every UI module of this mode script to its default and delete the saved layout?"
        confirmText="Reset all"
        cancelText="Cancel"
        variant="destructive"
      />
    </div>
  );
}

function NumberField({
  label,
  id,
  value,
  min,
  max,
  step = 0.5,
  onChange,
}: {
  label: string;
  id: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        className="h-8 w-20"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => {
          const next = Number.parseFloat(event.target.value);
          if (Number.isFinite(next)) {
            onChange(Math.min(max, Math.max(min, next)));
          }
        }}
      />
    </div>
  );
}

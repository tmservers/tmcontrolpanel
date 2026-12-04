"use client";

import { saveHotkeySettings } from "@/actions/database/hotkeys";
import { HotkeyKeys } from "@/components/hotkeys/kbd";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useHotkeySettings } from "@/hooks/use-hotkey-settings";
import { queryKeys } from "@/lib/api-client/query";
import {
  DEFAULT_HOTKEY_SETTINGS,
  HOTKEY_ACTIONS,
  HOTKEY_CATEGORY_LABELS,
  MAX_BINDING_STEPS,
  comboFromEvent,
  comboToString,
  findConflicts,
  resolveBindings,
  type HotkeyActionId,
  type HotkeyCategory,
  type HotkeySettings,
} from "@/lib/hotkeys";
import { getErrorMessage } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

const STEP_TIMEOUT_MS = 1000;

// Records up to two key combos while active; Escape cancels
function useRecorder(
  onCommit: (binding: string) => void,
  onCancel: () => void,
) {
  const commit = useRef(onCommit);
  const cancel = useRef(onCancel);
  useEffect(() => {
    commit.current = onCommit;
    cancel.current = onCancel;
  });

  useEffect(() => {
    const steps: string[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = () => {
      clearTimeout(timer);
      commit.current(steps.join(" "));
    };

    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      const combo = comboFromEvent(event);
      if (!combo) return;
      const plainEscape =
        combo.key === "escape" &&
        !combo.ctrl &&
        !combo.alt &&
        !combo.shift &&
        !combo.meta;
      if (plainEscape) {
        clearTimeout(timer);
        cancel.current();
        return;
      }
      steps.push(comboToString(combo));
      clearTimeout(timer);
      if (steps.length >= MAX_BINDING_STEPS) finish();
      else timer = setTimeout(finish, STEP_TIMEOUT_MS);
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);
}

function RecordingIndicator({
  onCommit,
  onCancel,
}: {
  onCommit: (binding: string) => void;
  onCancel: () => void;
}) {
  useRecorder(onCommit, onCancel);
  return (
    <span
      aria-live="polite"
      className="text-sm font-medium text-primary animate-pulse"
    >
      Press keys… <span className="font-normal">(Esc to cancel)</span>
    </span>
  );
}

const CATEGORIES = Object.keys(HOTKEY_CATEGORY_LABELS) as HotkeyCategory[];

function HotkeyEditor({ initial }: { initial: HotkeySettings }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<HotkeySettings>(initial);
  const [recording, setRecording] = useState<HotkeyActionId | null>(null);
  const [saving, startSaving] = useTransition();

  const resolved = useMemo(() => resolveBindings(draft), [draft]);
  const conflicts = useMemo(() => findConflicts(resolved), [resolved]);
  const labels = useMemo(
    () => Object.fromEntries(HOTKEY_ACTIONS.map((a) => [a.id, a.label])),
    [],
  );
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const hasConflicts = conflicts.size > 0;

  const setBinding = (id: HotkeyActionId, binding: string | null) =>
    setDraft((d) => ({ ...d, bindings: { ...d.bindings, [id]: binding } }));

  const resetBinding = (id: HotkeyActionId) =>
    setDraft((d) => {
      const bindings = { ...d.bindings };
      delete bindings[id];
      return { ...d, bindings };
    });

  const save = () =>
    startSaving(async () => {
      const { data, error } = await saveHotkeySettings(draft);
      if (error || !data) {
        toast.error(error ?? "Could not save the shortcuts");
        return;
      }
      queryClient.setQueryData(queryKeys.hotkeySettings(), data);
      setDraft(data);
      toast.success("Keyboard shortcuts saved");
    });

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-row items-center justify-between gap-3 p-4">
        <Label htmlFor="hotkeys-enabled" className="font-semibold">
          Enable keyboard shortcuts
        </Label>
        <Switch
          id="hotkeys-enabled"
          checked={draft.enabled}
          onCheckedChange={(enabled) => setDraft((d) => ({ ...d, enabled }))}
        />
      </Card>

      {CATEGORIES.map((category) => {
        const actions = HOTKEY_ACTIONS.filter((a) => a.category === category);
        return (
          <Card key={category} className="flex flex-col gap-2 p-4">
            <h3 className="font-semibold">
              {HOTKEY_CATEGORY_LABELS[category]}
            </h3>
            <ul className="flex flex-col divide-y">
              {actions.map((action) => {
                const binding = resolved[action.id];
                const overridden = draft.bindings[action.id] !== undefined;
                const clashing = conflicts.get(action.id);
                const isRecording = recording === action.id;
                return (
                  <li key={action.id} className="flex flex-col gap-1 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm">{action.label}</span>
                      <div className="flex flex-wrap items-center gap-2">
                        {isRecording ? (
                          <RecordingIndicator
                            onCommit={(b) => {
                              setBinding(action.id, b);
                              setRecording(null);
                            }}
                            onCancel={() => setRecording(null)}
                          />
                        ) : binding ? (
                          <HotkeyKeys binding={binding} />
                        ) : (
                          <span className="text-sm text-muted-foreground">
                            Disabled
                          </span>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Change shortcut for ${action.label}`}
                          onClick={() => setRecording(action.id)}
                        >
                          Change
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={binding === null}
                          aria-label={`Disable shortcut for ${action.label}`}
                          onClick={() => {
                            setBinding(action.id, null);
                            if (isRecording) setRecording(null);
                          }}
                        >
                          Disable
                        </Button>
                        {overridden && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Reset shortcut for ${action.label}`}
                            onClick={() => {
                              resetBinding(action.id);
                              if (isRecording) setRecording(null);
                            }}
                          >
                            Reset
                          </Button>
                        )}
                      </div>
                    </div>
                    {clashing && (
                      <p role="alert" className="text-xs text-destructive">
                        Conflicts with{" "}
                        {clashing.map((id) => labels[id]).join(", ")}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          onClick={save}
          disabled={!dirty || hasConflicts || saving}
        >
          {saving && <Spinner />}
          Save
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={() => {
            setRecording(null);
            setDraft(DEFAULT_HOTKEY_SETTINGS);
          }}
        >
          Reset all to defaults
        </Button>
        {hasConflicts && (
          <span className="text-sm text-destructive">
            Resolve the conflicts to save.
          </span>
        )}
      </div>
    </div>
  );
}

export default function KeyboardShortcuts() {
  const settings = useHotkeySettings();

  return (
    <section
      aria-labelledby="keyboard-shortcuts-title"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="keyboard-shortcuts-title" className="text-lg font-semibold">
          Keyboard shortcuts
        </h2>
        <p className="text-sm text-muted-foreground">
          Navigate the panel and run common actions from the keyboard.
        </p>
        <p className="text-xs text-muted-foreground">
          Shortcuts don&apos;t fire while you type in a field, unless they use
          Ctrl, Alt or Cmd.
        </p>
      </div>

      {settings.isPending ? (
        <Spinner>Loading shortcuts</Spinner>
      ) : settings.error || !settings.data ? (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(settings.error)}
        </p>
      ) : (
        <HotkeyEditor initial={settings.data} />
      )}
    </section>
  );
}

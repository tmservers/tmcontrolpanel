"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  HOTKEY_ACTIONS,
  HOTKEY_CATEGORY_LABELS,
  HotkeyActionId,
  HotkeyCategory,
} from "@/lib/hotkeys";
import { routes } from "@/routes";
import Link from "next/link";
import { HotkeyKeys } from "./kbd";

const CATEGORIES = Object.keys(HOTKEY_CATEGORY_LABELS) as HotkeyCategory[];

export function HotkeysHelp({
  open,
  onOpenChange,
  bindings,
  enabled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bindings: Record<HotkeyActionId, string | null>;
  enabled: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            {enabled
              ? "Shortcuts don't fire while you type in a field, unless they use Ctrl, Alt or Cmd."
              : "Keyboard shortcuts are turned off for your account."}{" "}
            <Link
              href={routes.settings}
              onClick={() => onOpenChange(false)}
              className="underline underline-offset-2"
            >
              Change them in your settings
            </Link>
            .
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 sm:grid-cols-2">
          {CATEGORIES.map((category) => (
            <section key={category} aria-labelledby={`hotkeys-${category}`}>
              <h3
                id={`hotkeys-${category}`}
                className="mb-2 text-xs font-semibold text-muted-foreground"
              >
                {HOTKEY_CATEGORY_LABELS[category]}
              </h3>
              <dl className="flex flex-col gap-1.5">
                {HOTKEY_ACTIONS.filter((a) => a.category === category).map(
                  (action) => (
                    <div
                      key={action.id}
                      className="flex items-center justify-between gap-3"
                    >
                      <dt>{action.label}</dt>
                      <dd>
                        {bindings[action.id] ? (
                          <HotkeyKeys binding={bindings[action.id]} />
                        ) : (
                          <span className="text-muted-foreground">Off</span>
                        )}
                      </dd>
                    </div>
                  ),
                )}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

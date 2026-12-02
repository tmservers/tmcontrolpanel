"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { IconAlertTriangle } from "@tabler/icons-react";
import {
  SNAPSHOT_SECTIONS,
  type SnapshotSection,
} from "@tmcontrolpanel/shared";

export const SECTION_LABELS: Record<SnapshotSection, string> = {
  server: "Server settings",
  game: "Mode and mode settings",
  maps: "Map list",
  plugins: "Plugin settings",
};

export function SectionPicker({
  sections,
  onChange,
  disabled,
  idPrefix,
}: {
  sections: SnapshotSection[];
  onChange: (sections: SnapshotSection[]) => void;
  disabled?: boolean;
  idPrefix: string;
}) {
  const toggle = (section: SnapshotSection, checked: boolean) =>
    onChange(
      SNAPSHOT_SECTIONS.filter((s) =>
        s === section ? checked : sections.includes(s),
      ),
    );

  return (
    <div className="flex flex-col gap-2">
      {SNAPSHOT_SECTIONS.map((section) => (
        <div key={section} className="flex items-center gap-2">
          <Checkbox
            id={`${idPrefix}-${section}`}
            checked={sections.includes(section)}
            disabled={disabled}
            onCheckedChange={(checked) => toggle(section, checked === true)}
          />
          <Label htmlFor={`${idPrefix}-${section}`}>
            {SECTION_LABELS[section]}
          </Label>
        </div>
      ))}
    </div>
  );
}

export function WarningList({ warnings }: { warnings: string[] }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
      <div className="flex items-center gap-2 font-medium">
        <IconAlertTriangle className="size-4" />
        Done, with warnings
      </div>
      <ul className="list-disc pl-6">
        {warnings.map((warning, index) => (
          <li key={index}>{warning}</li>
        ))}
      </ul>
    </div>
  );
}

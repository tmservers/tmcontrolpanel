"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PYPLANET_LEVELS,
  type ControllerSettings,
} from "@/lib/controllers/definitions";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import {
  AddAdminButton,
  AdminRow,
  UserLoginField,
  useLoginSearch,
} from "./user-login-field";

type Values = Extract<ControllerSettings, { type: "pyplanet" }>;

export default function PyplanetAdminList({
  names,
}: {
  // Nicknames by login
  names: Record<string, string>;
}) {
  const form = useFormContext<Values>();
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "admins",
  });
  const admins = useWatch({ control: form.control, name: "admins" }) ?? [];
  const search = useLoginSearch(
    fields.map((field) => field.login),
    names,
  );

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Admins</legend>
      {fields.map((field, index) => (
        <AdminRow key={field.id} index={index} onRemove={() => remove(index)}>
          <div className="min-w-0 flex-1">
            <UserLoginField name={`admins.${index}.login`} search={search} />
          </div>
          <Select
            value={String(admins[index]?.level ?? field.level)}
            onValueChange={(level) =>
              form.setValue(`admins.${index}.level`, Number(level), {
                shouldDirty: true,
              })
            }
          >
            <SelectTrigger
              className="w-32 shrink-0"
              aria-label={`Level of admin ${index + 1}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="z-9999">
              {PYPLANET_LEVELS.map(({ level, label }) => (
                <SelectItem key={level} value={String(level)}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </AdminRow>
      ))}
      <AddAdminButton onClick={() => append({ login: "", level: 2 })} />
    </fieldset>
  );
}

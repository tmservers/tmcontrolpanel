"use client";

import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/hint";
import type { SearchHandler } from "@/components/ui/search-input";
import { useSearchUsers } from "@/hooks/use-search-users";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";

// Trackmania logins are slug IDs
const LOGIN = /^[A-Za-z0-9_-]{22}$/;

// One user search for a whole list of logins
export function useLoginSearch(
  logins: string[],
  // Nicknames by login, for users the panel doesn't know
  names: Record<string, string> = {},
) {
  // The lookup refuses a list with anything else in it
  const [defaultUsers] = useState(() =>
    logins.filter((login) => LOGIN.test(login)),
  );
  const { search, searchResults, searching } = useSearchUsers({
    defaultUsers,
    field: "login",
  });
  const options = searchResults.map((user) => ({
    label: user.nickName,
    value: user.login,
  }));
  for (const [value, label] of Object.entries(names))
    if (!options.some((option) => option.value === value))
      options.push({ label, value });

  // A full login is accepted as is when nobody is found
  const onSearch: SearchHandler = async (query) => {
    const found = await search(query);
    const login = query?.trim() ?? "";
    return found.length === 0 && LOGIN.test(login)
      ? [{ label: login, value: login }]
      : found;
  };
  return { onSearch, options, isLoading: searching };
}

export function UserLoginField({
  name,
  search,
}: {
  // Path to a login in the surrounding form
  name: string;
  search: ReturnType<typeof useLoginSearch>;
}) {
  return (
    <FormElement<Record<string, unknown>>
      name={name}
      type="search"
      placeholder="Search by name or login..."
      rootClassName="max-w-full"
      className="w-full"
      {...search}
    />
  );
}

export function AdminRow({
  index,
  onRemove,
  children,
}: {
  index: number;
  onRemove: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2">
      {children}
      <IconButton
        label={`Remove admin ${index + 1}`}
        delay={600}
        type="button"
        variant="destructive"
        size="icon"
        onClick={onRemove}
      >
        <IconTrash />
      </IconButton>
    </div>
  );
}

export function AddAdminButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="self-start"
      onClick={onClick}
    >
      <IconPlus />
      Add admin
    </Button>
  );
}

export default function AdminLoginList({
  name,
}: {
  // Path to an array of logins in the surrounding form
  name: string;
}) {
  const form = useFormContext();
  const admins: string[] = useWatch({ control: form.control, name }) ?? [];
  const search = useLoginSearch(admins);
  // Stable keys, so a half-typed search stays in its own row when another one is removed
  const [keys, setKeys] = useState(() => admins.map((_, index) => index));
  const change = (next: string[]) =>
    form.setValue(name, next, { shouldDirty: true });
  const current = () => (form.getValues(name) as string[] | undefined) ?? [];

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Admins</legend>
      {admins.map((_, index) => (
        <AdminRow
          key={keys[index] ?? `row-${index}`}
          index={index}
          onRemove={() => {
            setKeys(keys.filter((_, i) => i !== index));
            change(current().filter((_, i) => i !== index));
          }}
        >
          <div className="min-w-0 flex-1">
            <UserLoginField name={`${name}.${index}`} search={search} />
          </div>
        </AdminRow>
      ))}
      <AddAdminButton
        onClick={() => {
          setKeys([...keys, Math.max(-1, ...keys) + 1]);
          change([...current(), ""]);
        }}
      />
    </fieldset>
  );
}

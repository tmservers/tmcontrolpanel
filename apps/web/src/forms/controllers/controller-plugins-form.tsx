"use client";

import { saveControllerPlugins } from "@/actions/controllers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { queryKeys } from "@/lib/api-client/query";
import type { ControllerPlugin } from "@/lib/controllers/definitions";
import { togglePlugin } from "@/lib/controllers/requirements";
import { cn, getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { IconDeviceFloppy } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { useRestartConfirm } from "./use-restart-confirm";

const listNames = (plugins: ControllerPlugin[]) =>
  plugins.map((p) => p.name).join(", ");

export default function ControllerPluginsForm({
  serverId,
  plugins,
  pluginsName,
  willRestart,
}: {
  serverId: string;
  plugins: ControllerPlugin[];
  pluginsName: string;
  willRestart: boolean;
}) {
  const queryClient = useQueryClient();
  const searchId = useId();
  const [search, setSearch] = useState("");
  // Only the switches the user flipped; everything else follows the server
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const [isSaving, setIsSaving] = useState(false);

  const isOn = (plugin: ControllerPlugin) =>
    changes[plugin.id] ?? plugin.enabled;
  const turnedOn = plugins.filter((p) => isOn(p) && !p.enabled);
  const turnedOff = plugins.filter((p) => !isOn(p) && p.enabled);
  const dirty = turnedOn.length + turnedOff.length > 0;
  const { request, modal } = useRestartConfirm(willRestart, save);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return plugins;
    return plugins.filter(
      (p) =>
        p.name.toLowerCase().includes(query) ||
        p.id.toLowerCase().includes(query),
    );
  }, [plugins, search]);

  function toggle(plugin: ControllerPlugin, value: boolean) {
    const enabled = togglePlugin(
      plugins,
      new Set(plugins.filter(isOn).map((p) => p.id)),
      plugin.id,
      value,
    );
    setChanges(
      Object.fromEntries(
        plugins
          .filter((p) => enabled.has(p.id) !== p.enabled)
          .map((p) => [p.id, enabled.has(p.id)]),
      ),
    );
  }

  async function save() {
    setIsSaving(true);
    try {
      const { error } = await saveControllerPlugins(
        serverId,
        plugins.filter(isOn).map((p) => p.id),
      );
      if (error) throw new ServerError(error, "SaveControllerPluginsError");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.serverController.all(serverId),
      });
      setChanges({});
      toast.success(`${pluginsName} saved`);
    } catch (error) {
      toast.error(`Failed to save ${pluginsName.toLowerCase()}`, {
        description: getErrorMessage(error),
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor={searchId} className="text-sm font-medium">
          Search {pluginsName.toLowerCase()}
        </label>
        <Input
          id={searchId}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={`Search ${pluginsName.toLowerCase()}`}
        />
      </div>

      {plugins.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No {pluginsName.toLowerCase()} found.
        </p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No {pluginsName.toLowerCase()} match your search.
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {visible.map((plugin) => {
            const id = `${searchId}-${plugin.id}`;
            const needs = plugins.filter((p) =>
              plugin.requires?.includes(p.id),
            );
            const broken = isOn(plugin) && !needs.every(isOn);
            return (
              <li
                key={plugin.id}
                className="flex min-w-0 items-center justify-between gap-3 rounded-md border px-3 py-2"
              >
                <label
                  htmlFor={id}
                  className="min-w-0 flex-1 cursor-pointer text-sm break-words"
                >
                  {plugin.name}
                  {plugin.name !== plugin.id && (
                    <span className="block text-xs text-muted-foreground">
                      {plugin.id}
                    </span>
                  )}
                  {needs.length > 0 && (
                    <span
                      className={cn(
                        "block text-xs",
                        broken ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      Needs {listNames(needs)}
                      {broken && ", which is off"}
                    </span>
                  )}
                </label>
                <Switch
                  id={id}
                  checked={isOn(plugin)}
                  disabled={isSaving}
                  onCheckedChange={(value) => toggle(plugin, value)}
                />
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          disabled={!dirty || isSaving}
          onClick={() =>
            request(
              [
                turnedOn.length && `Turns on: ${listNames(turnedOn)}.`,
                turnedOff.length && `Turns off: ${listNames(turnedOff)}.`,
              ]
                .filter(Boolean)
                .join(" "),
            )
          }
        >
          <IconDeviceFloppy />
          {isSaving ? "Saving..." : "Save"}
        </Button>
        {dirty && (
          <p className="text-xs text-muted-foreground">
            You have unsaved changes.
            {willRestart && " Saving restarts the controller."}
          </p>
        )}
      </div>
      {modal}
    </div>
  );
}

"use client";

import { setScriptName } from "@/actions/gbx/game";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import useMapEvents from "@/hooks/use-map-events";
import { useScriptName } from "@/hooks/use-script-name";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconScriptPlus } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { ScriptNameSchema, ScriptNameSchemaType } from "./game-schema";

export default function ScriptNameForm({
  scriptName,
  scripts,
  serverId,
}: {
  scriptName: string;
  scripts: string[];
  serverId: string;
}) {
  const scriptNameForm = useForm<ScriptNameSchemaType>({
    resolver: zodResolver(ScriptNameSchema),
    defaultValues: {
      scriptName,
    },
  });
  const queryClient = useQueryClient();
  const { data: currentScript } = useScriptName(serverId, scriptName);
  const { isDirty } = scriptNameForm.formState;

  useMapEvents(serverId, (type) => {
    if (type === "startMap") {
      queryClient.invalidateQueries({
        queryKey: queryKeys.scriptName(serverId),
      });
    }
  });

  // Follow the server's script unless the user is picking another one
  useEffect(() => {
    if (!isDirty) scriptNameForm.reset({ scriptName: currentScript });
  }, [currentScript, isDirty, scriptNameForm]);

  async function onSubmitScriptName(values: ScriptNameSchemaType) {
    try {
      const { error } = await setScriptName(serverId, values.scriptName);
      if (error) {
        throw new ServerError(error, "SetScriptNameError");
      }
      toast.success("Script successfully loaded");
      // The loaded script becomes the new baseline, so later map starts can update it again
      scriptNameForm.reset({ scriptName: values.scriptName });
      queryClient.invalidateQueries({
        queryKey: queryKeys.scriptName(serverId),
      });
    } catch (error) {
      toast.error("Failed to update Script Name", {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Form {...scriptNameForm}>
      <form
        onSubmit={scriptNameForm.handleSubmit(onSubmitScriptName)}
        className="flex flex-col gap-2"
      >
        <FormElement
          name={"scriptName"}
          label="Script Name"
          description="The name of the script to load."
          rootClassName="max-w-full"
          options={scripts.map((script) => ({
            label: script,
            value: script,
          }))}
          className="max-w-48 sm:max-w-full sm:w-1/2"
          type="select"
          isRequired
        >
          <Button
            type="submit"
            collapse="sm"
            disabled={scriptNameForm.formState.isSubmitting}
          >
            <IconScriptPlus />
            Load Script
          </Button>
        </FormElement>
      </form>
    </Form>
  );
}

"use client";

import { importGroupBans } from "@/actions/database/group-bans";
import { Button } from "@/components/ui/button";
import { FileUploadButton } from "@/components/ui/file-upload-button";
import { exportGroupBans } from "@/lib/api-client/database";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { IconDownload, IconUpload } from "@tabler/icons-react";
import { ChangeEvent, useState } from "react";
import { toast } from "sonner";

export default function GroupBansActions({
  group,
  refetch,
}: {
  group: { id: string; name: string };
  refetch: () => void;
}) {
  const [isImporting, setIsImporting] = useState(false);

  const handleExport = async () => {
    try {
      const { data, error } = await exportGroupBans(group.id);
      if (error) {
        throw new ServerError(error, "ExportGroupBansError");
      }
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `group-bans-${group.name || group.id}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error("Failed to export bans", {
        description: getErrorMessage(error),
      });
    }
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setIsImporting(true);
    try {
      const { data, error } = await importGroupBans(
        group.id,
        await file.text(),
      );
      if (error) {
        throw new ServerError(error, "ImportGroupBansError");
      }
      toast.success(`Imported ${data.added} bans, skipped ${data.skipped}`);
      refetch();
    } catch (error) {
      toast.error("Failed to import bans", {
        description: getErrorMessage(error),
      });
    } finally {
      // Lets the same file be picked again
      input.value = "";
      setIsImporting(false);
    }
  };

  return (
    <div className="flex gap-2">
      <Button type="button" variant="outline" onClick={handleExport}>
        <IconDownload />
        Export
      </Button>
      <FileUploadButton
        accept=".json,application/json"
        aria-label="Import ban list file"
        disabled={isImporting}
        onChange={handleImport}
      >
        <IconUpload />
        Import
      </FileUploadButton>
    </div>
  );
}

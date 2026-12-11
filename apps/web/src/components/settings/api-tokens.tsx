"use client";

import { createApiKeyColumns } from "@/components/api-keys/api-key-columns";
import CreateApiTokenModal from "@/components/modals/api-keys/create-api-token";
import Modal from "@/components/modals/modal";
import { DataTable } from "@/components/table/data-table";
import { Button } from "@/components/ui/button";
import { useMyApiTokens } from "@/hooks/use-api-keys";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { getErrorMessage } from "@/lib/utils";
import { IconPlus } from "@tabler/icons-react";
import { useMemo } from "react";

// Personal tokens act as the signed-in user, narrowed by scopes and optional restrictions
export default function ApiTokens() {
  const query = useMyApiTokens();
  useQueryErrorToast(query.error, "Failed to fetch API tokens");
  const refetch = query.refetch as () => void;

  const columns = useMemo(
    () =>
      createApiKeyColumns(refetch, {
        showAccess: true,
        showCreatedBy: false,
        canManage: () => ({ rename: true, revoke: true }),
      }),
    [refetch],
  );

  return (
    <section aria-labelledby="api-tokens-title" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="api-tokens-title" className="text-lg font-semibold">
          API tokens
        </h2>
        <p className="text-sm text-muted-foreground">
          Personal tokens for the public API. A token acts as you, with your
          current roles, limited to the scopes and servers you pick. Losing a
          role takes effect on the token immediately.
        </p>
      </div>
      {query.error ? (
        <span>Failed to load API tokens: {getErrorMessage(query.error)}</span>
      ) : (
        <DataTable
          columns={columns}
          data={query.data ?? []}
          isLoading={query.isPending}
          pagination
          actions={
            <Modal closeOnBackdropClick={false}>
              <CreateApiTokenModal onSubmit={refetch} />
              <Button collapse="sm">
                <IconPlus />
                Create token
              </Button>
            </Modal>
          }
        />
      )}
    </section>
  );
}

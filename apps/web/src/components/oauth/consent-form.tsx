"use client";

import { decideOAuthAuthorization } from "@/actions/oauth";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { useApiTokenTargets } from "@/hooks/use-api-keys";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { useState } from "react";
import { toast } from "sonner";

interface ConsentFormProps {
  // The authorize query string; the server action validates it again
  params: Record<string, string>;
  clientName: string;
  // Context the client sent, such as a Discord server name; rendered as plain text
  label: string | null;
  userName: string;
  scopes: { scope: string; description: string }[];
}

export default function ConsentForm({
  params,
  clientName,
  label,
  userName,
  scopes,
}: ConsentFormProps) {
  const targets = useApiTokenTargets(true);
  const [granted, setGranted] = useState(scopes.map((s) => s.scope));
  const [serverIds, setServerIds] = useState<string[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [fullAccess, setFullAccess] = useState(false);
  const [pending, setPending] = useState(false);

  const picked = serverIds.length > 0 || groupIds.length > 0;
  const needsChoice = !!targets.data?.requiresExplicitChoice && !picked;

  const toOptions = (items?: { id: string; name: string }[]) =>
    (items ?? []).map((item) => ({ label: item.name, value: item.id }));

  async function decide(decision: "approve" | "deny") {
    setPending(true);
    try {
      const { data, error } = await decideOAuthAuthorization({
        params,
        decision,
        scopes: granted,
        serverIds,
        groupIds,
        fullAccess: fullAccess && !picked,
      });
      if (error) throw new ServerError(error, "OAuthDecisionError");
      // Leaves the panel for the client's own redirect address
      window.location.assign(data.redirectUrl);
    } catch (error) {
      toast.error("Could not complete the authorization", {
        description: getErrorMessage(error),
      });
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold">
          {clientName} wants access to your account
        </h1>
        {label && (
          <p className="text-sm text-muted-foreground">
            Requested for: <span className="font-medium">{label}</span>
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          Signed in as {userName}. The app acts as you, with your current roles,
          and only for what you allow below.
        </p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Permissions</legend>
        {scopes.map(({ scope, description }) => (
          <div key={scope} className="flex items-start gap-2">
            <Checkbox
              id={`scope-${scope}`}
              className="mt-0.5"
              checked={granted.includes(scope)}
              onCheckedChange={(checked) =>
                setGranted((current) =>
                  checked === true
                    ? [...current, scope]
                    : current.filter((s) => s !== scope),
                )
              }
            />
            <Label
              htmlFor={`scope-${scope}`}
              className="flex flex-col items-start gap-0"
            >
              <span className="font-mono text-xs">{scope}</span>
              <span className="text-sm font-normal text-muted-foreground">
                {description}
              </span>
            </Label>
          </div>
        ))}
      </fieldset>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label>Servers</Label>
          <MultiSelect
            options={toOptions(targets.data?.servers)}
            value={serverIds}
            onValueChange={setServerIds}
            placeholder="Pick servers"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Groups</Label>
          <MultiSelect
            options={toOptions(targets.data?.groups)}
            value={groupIds}
            onValueChange={setGroupIds}
            placeholder="Pick groups"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Pick servers or groups to limit the app to them. Picking only groups
          gives no direct server access, and the other way round.
        </p>
        {needsChoice && (
          <div className="flex items-start gap-2 rounded-md border border-destructive/50 p-3">
            <Checkbox
              id="full-access"
              className="mt-0.5"
              checked={fullAccess}
              onCheckedChange={(checked) => setFullAccess(checked === true)}
            />
            <Label htmlFor="full-access" className="flex flex-col items-start">
              <span>Full panel access</span>
              <span className="text-xs font-normal text-muted-foreground">
                Warning: you can reach every server, so this app will too. Pick
                servers or groups above, or tick this to confirm.
              </span>
            </Label>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => void decide("deny")}
        >
          Deny
        </Button>
        <Button
          disabled={
            pending ||
            granted.length === 0 ||
            targets.isPending ||
            (needsChoice && !fullAccess)
          }
          onClick={() => void decide("approve")}
        >
          Allow
        </Button>
      </div>
    </div>
  );
}

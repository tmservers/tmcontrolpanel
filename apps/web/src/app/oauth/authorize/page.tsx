import ConsentForm from "@/components/oauth/consent-form";
import { Card } from "@/components/ui/card";
import { auth } from "@/lib/auth";
import {
  redirectWith,
  resolveAuthorizeRequest,
} from "@/lib/oauth/authorize-request";
import { routes } from "@/routes";
import { API_KEY_SCOPE_DESCRIPTIONS } from "@tmcontrolpanel/shared";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Authorize access",
  robots: { index: false, follow: false },
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-4">
      <Card className="w-full max-w-lg p-6">{children}</Card>
    </main>
  );
}

export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  // A repeated parameter is ambiguous, so it counts as missing
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string") params[key] = value;
  }

  const resolved = resolveAuthorizeRequest(params);
  if (resolved.type === "error") {
    return (
      <Shell>
        <h1 className="text-lg font-semibold">Cannot authorize</h1>
        <p className="text-sm text-muted-foreground">{resolved.message}</p>
      </Shell>
    );
  }
  if (resolved.type === "redirect") {
    redirect(
      redirectWith(resolved.redirectUri, {
        error: resolved.error,
        error_description: resolved.description,
        state: resolved.state,
      }),
    );
  }

  const session = await auth();
  if (!session) {
    const back = `/oauth/authorize?${new URLSearchParams(params).toString()}`;
    redirect(`${routes.login}?callbackUrl=${encodeURIComponent(back)}`);
  }

  const { request } = resolved;
  return (
    <Shell>
      <ConsentForm
        params={params}
        clientName={request.client.name}
        label={request.label}
        userName={session.user.displayName}
        scopes={request.scopes.map((scope) => ({
          scope,
          description: API_KEY_SCOPE_DESCRIPTIONS[scope],
        }))}
      />
    </Shell>
  );
}

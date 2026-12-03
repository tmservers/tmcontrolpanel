import { cn, generatePath } from "@/lib/utils";
import { routes } from "@/routes";
import Link from "next/link";
import type { ReactNode } from "react";

export function PlayerProfileLink({
  login,
  className,
  children = login,
}: {
  login: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Link
      href={generatePath(routes.playerProfile, {
        login: encodeURIComponent(login),
      })}
      // Underlined so it reads as a link, even when tm colours override the text colour
      className={cn(
        "underline decoration-muted-foreground/60 underline-offset-4 transition-colors hover:decoration-foreground",
        className,
      )}
    >
      {children}
    </Link>
  );
}

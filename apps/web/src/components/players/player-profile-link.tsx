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
      className={cn("hover:underline", className)}
    >
      {children}
    </Link>
  );
}

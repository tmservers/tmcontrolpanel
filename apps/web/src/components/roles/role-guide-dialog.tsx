"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  GROUP_ROLE_GUIDE,
  type RoleSummary,
  SERVER_ROLE_GUIDE,
} from "@/lib/role-guide";
import { routes } from "@/routes";
import { IconCheck, IconHelpCircle } from "@tabler/icons-react";
import Link from "next/link";

type RoleGuideScope = "server" | "group";

// "What can each role do?" button plus dialog, shown next to role pickers
export default function RoleGuideDialog({ scope }: { scope: RoleGuideScope }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="link" size="xs" className="h-auto px-0">
          <IconHelpCircle data-icon="inline-start" />
          What can each role do?
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="pr-6">
          <DialogTitle>Roles explained</DialogTitle>
          <DialogDescription>
            Each role includes everything the role before it can do. A role only
            applies to the servers it was given on.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue={scope}>
          <TabsList>
            <TabsTrigger value="server">Server roles</TabsTrigger>
            <TabsTrigger value="group">Group roles</TabsTrigger>
          </TabsList>
          <TabsContent value="server" className="flex flex-col gap-3 pt-2">
            <RoleColumns roles={SERVER_ROLE_GUIDE} />
            <p className="text-muted-foreground">
              Only a direct server Admin can change who has access to the server
              or delete it. Group admins cannot.
            </p>
          </TabsContent>
          <TabsContent value="group" className="flex flex-col gap-3 pt-2">
            <p className="text-muted-foreground">
              A group role gives that same server role on every server in the
              group (see Server roles), plus the group rights below.
            </p>
            <RoleColumns roles={GROUP_ROLE_GUIDE} />
          </TabsContent>
        </Tabs>

        <p className="text-muted-foreground">
          Panel-wide permissions and Admin access are separate from these roles.{" "}
          <Link
            href={`${routes.guides}/managing/permissions`}
            target="_blank"
            className="text-primary-text underline-offset-4 hover:underline"
          >
            Read the full guide
          </Link>
        </p>
      </DialogContent>
    </Dialog>
  );
}

function RoleColumns({ roles }: { roles: RoleSummary[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {roles.map((role, index) => (
        <section
          key={role.role}
          className="flex flex-col gap-2 rounded-lg p-3 ring-1 ring-foreground/10"
        >
          <div className="flex flex-col gap-1">
            <Badge variant={index === 2 ? "default" : "secondary"}>
              {role.role}
            </Badge>
            <p className="text-muted-foreground">{role.tagline}</p>
          </div>
          {index > 0 && (
            <p className="font-medium">
              Everything a {roles[index - 1].role.toLowerCase()} can, plus:
            </p>
          )}
          <ul className="flex flex-col gap-1">
            {role.can.map((item) => (
              <li key={item} className="flex gap-1.5">
                <IconCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          {role.inGame && (
            <div className="mt-auto flex flex-col gap-1 pt-1">
              <p className="font-medium">In-game commands</p>
              {role.inGame.map((cmd) => (
                <code
                  key={cmd}
                  className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.7rem]"
                >
                  {cmd}
                </code>
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

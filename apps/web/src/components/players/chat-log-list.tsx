"use client";

import { PaginationTable } from "@/components/table/pagination-table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEffect, useState } from "react";
import { createColumns } from "./chat-log-columns";

interface ChatLogListProps {
  serverId: string;
}

// A datetime-local value is local time; the API wants ISO, "" meaning unset
function toIso(value: string, extraMs = 0) {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? "" : new Date(time + extraMs).toISOString();
}

export default function ChatLogList({ serverId }: ChatLogListProps) {
  const [loginInput, setLoginInput] = useState("");
  const [login, setLogin] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  useEffect(() => {
    const timeout = setTimeout(() => setLogin(loginInput.trim()), 500);
    return () => clearTimeout(timeout);
  }, [loginInput]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-xs/relaxed">
        Chat is only stored when Chat Log is turned on in the server settings.
      </p>

      <div className="grid gap-2 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="chat-log-login">Player login</Label>
          <Input
            id="chat-log-login"
            value={loginInput}
            onChange={(e) => setLoginInput(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="chat-log-from">From</Label>
          <Input
            id="chat-log-from"
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="chat-log-to">To</Label>
          <Input
            id="chat-log-to"
            type="datetime-local"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      </div>

      <PaginationTable
        createColumns={createColumns}
        endpoint={`/api/servers/${encodeURIComponent(serverId)}/chat-messages`}
        // "To" includes the whole selected minute
        queryFilters={{ login, from: toIso(from), to: toIso(to, 59_999) }}
        filter
      />
    </div>
  );
}

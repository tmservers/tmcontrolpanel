import type { PlayerManialinkPageAnswer } from "@tmcontrolpanel/shared";
import type { Pager } from "../game/types";
import type { Logger } from "../logger";
import type { ActionRouter } from "../manialink/action-router";
import type { ManialinkDeps } from "../manialink/components/manialink";
import { Window } from "../manialink/components/window";
import { CommandsWindowPage } from "../manialink/tsx/commands-window";
import type { CommandEntry, CommandKind } from "./command-catalog";

// Longer text gets squashed by the game to fit the column
export const DESCRIPTION_MAX = 60;

// One line for the window: the first clause of the help text, cut at a word
export function shortDescription(text: string): string {
  const clause = text.split(/; |, e\.g\. /)[0].trim();
  if (clause.length <= DESCRIPTION_MAX) return clause;
  const cut = clause.slice(0, DESCRIPTION_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 20 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, "")}…`;
}

export const COMMANDS_WINDOW_ID = "commands-window";
// Distinct from plugin action names, which are prefixed with the plugin slug
const ACTION_PREFIX = "commands-window-";
const PAGE_SIZE = 14;

export type CommandsFilter = "all" | CommandKind;

export interface CommandRow {
  usage: string;
  description: string;
  source: string;
  staff: boolean;
}

export interface CommandsWindowData {
  filter: CommandsFilter;
  tabs: { filter: CommandsFilter; title: string; action: string }[];
  rows: CommandRow[];
  pager: Pager;
  actions: { prev: string; next: string };
}

export interface CommandsWindowsOptions {
  deps: ManialinkDeps;
  actions: Pick<ActionRouter, "register">;
  // Already filtered for the viewer
  entries(login: string): Promise<CommandEntry[]>;
  log: Logger;
}

interface Session {
  window: Window;
  entries: CommandEntry[];
  filter: CommandsFilter;
  page: number;
}

const TABS: { filter: CommandsFilter; title: string }[] = [
  { filter: "all", title: "All" },
  { filter: "panel", title: "Panel" },
  { filter: "staff", title: "Staff" },
  { filter: "plugin", title: "Plugins" },
];

function pager(total: number, page: number, pageSize: number): Pager {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  return {
    page: current,
    pages,
    from: total === 0 ? 0 : (current - 1) * pageSize + 1,
    to: Math.min(total, current * pageSize),
    total,
    hasPrev: current > 1,
    hasNext: current < pages,
  };
}

// Window listing every chat command the viewer can use, with its owner
export class CommandsWindows {
  private readonly sessions = new Map<string, Session>();

  constructor(private readonly options: CommandsWindowsOptions) {
    this.handle("page-prev", (session) => (session.page -= 1));
    this.handle("page-next", (session) => (session.page += 1));
    for (const tab of TABS)
      this.handle(`filter-${tab.filter}`, (session) => {
        session.filter = tab.filter;
        session.page = 1;
      });
  }

  // Re-opening while open re-renders from page 1 with fresh entries
  async open(login: string): Promise<void> {
    const entries = await this.options.entries(login);
    const existing = this.sessions.get(login);
    if (existing) {
      existing.entries = entries;
      existing.filter = "all";
      existing.page = 1;
      this.render(login);
      return;
    }
    const window = new Window(this.options.deps, {
      id: COMMANDS_WINDOW_ID,
      component: CommandsWindowPage,
      title: "Commands",
      login,
      size: { x: 140, y: 81 },
      data: null,
      onClose: () => this.sessions.delete(login),
    });
    this.sessions.set(login, { window, entries, filter: "all", page: 1 });
    this.render(login);
  }

  forget(login: string): void {
    this.close(login);
  }

  // The connection dropped; every window is gone
  reset(): void {
    for (const login of [...this.sessions.keys()]) this.close(login);
  }

  // Anyone can send any action, so ignore logins without a window
  private handle(action: string, run: (session: Session) => unknown) {
    this.options.actions.register(
      ACTION_PREFIX + action,
      async (raw: PlayerManialinkPageAnswer) => {
        const session = this.sessions.get(raw.Login);
        if (!session) return;
        try {
          await run(session);
        } catch (error) {
          this.options.log.warn(
            { err: error },
            "Commands window action failed",
          );
        }
        this.render(raw.Login);
      },
    );
  }

  private close(login: string) {
    this.sessions.get(login)?.window.destroy();
    this.sessions.delete(login);
  }

  private render(login: string) {
    const session = this.sessions.get(login);
    if (!session) return;
    session.window.setData(this.windowData(session));
    session.window.display();
  }

  // Public so tests can check the data without parsing manialinks
  windowData(session: Session): CommandsWindowData {
    const hasStaff = session.entries.some((entry) => entry.kind === "staff");
    // The Staff tab disappears for viewers without staff commands
    if (session.filter === "staff" && !hasStaff) session.filter = "all";
    const list = session.entries.filter(
      (entry) => session.filter === "all" || entry.kind === session.filter,
    );
    const page = pager(list.length, session.page, PAGE_SIZE);
    // Remember the clamped page so Prev works after the list shrinks
    session.page = page.page;
    const start = (page.page - 1) * PAGE_SIZE;
    return {
      filter: session.filter,
      tabs: TABS.filter((tab) => hasStaff || tab.filter !== "staff").map(
        (tab) => ({ ...tab, action: `${ACTION_PREFIX}filter-${tab.filter}` }),
      ),
      rows: list.slice(start, start + PAGE_SIZE).map((entry) => ({
        usage: entry.usage,
        description: shortDescription(entry.description),
        source: entry.source,
        staff: entry.kind === "staff",
      })),
      pager: page,
      actions: {
        prev: `${ACTION_PREFIX}page-prev`,
        next: `${ACTION_PREFIX}page-next`,
      },
    };
  }

  // Test helper: the viewer's current data, or null without a window
  dataFor(login: string): CommandsWindowData | null {
    const session = this.sessions.get(login);
    return session ? this.windowData(session) : null;
  }
}

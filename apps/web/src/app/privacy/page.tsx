import { BrandMark } from "@/components/brand-mark";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SITE_NAME } from "@/lib/site";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

const CONTACT_EMAIL = "marijn.regterschot@gmail.com";
const DISCORD_URL = "https://discord.gg/NjbtRvbCY8";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: `How ${SITE_NAME} handles the data of players and panel users.`,
  alternates: { canonical: "/privacy" },
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold tracking-tight text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5">{children}</ul>;
}

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] text-foreground">
      {children}
    </code>
  );
}

function TextLink({ href, children }: { href: string; children: ReactNode }) {
  const external = href.startsWith("http");
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      className="text-foreground underline underline-offset-4"
    >
      {children}
    </a>
  );
}

// Two-column table for the cookie and retention overviews
function InfoTable({
  head,
  rows,
}: {
  head: [string, string];
  rows: [ReactNode, ReactNode][];
}) {
  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{head[0]}</TableHead>
            <TableHead>{head[1]}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(([a, b], i) => (
            <TableRow key={i}>
              <TableCell className="align-top font-medium whitespace-normal text-foreground">
                {a}
              </TableCell>
              <TableCell className="align-top whitespace-normal">{b}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const reachOut = (
  <>
    send an email to{" "}
    <TextLink href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</TextLink> or
    reach out on <TextLink href={DISCORD_URL}>Discord</TextLink>
  </>
);

const cookieRows: [ReactNode, ReactNode][] = [
  [<Code key="c">next-auth.session-token</Code>, "Your login session."],
  [
    <>
      Other <Code>next-auth.</Code> cookies
    </>,
    "Protection against forged requests, and short-lived state during sign-in.",
  ],
  [
    <Code key="c">tmevents_oauth</Code>,
    "Set for at most 10 minutes while you link Trackmania Events.",
  ],
  [<Code key="c">sidebar_state</Code>, "Whether the sidebar is open."],
  [
    "Local and session storage",
    "Your theme, the state of the menu, the last 5 things you picked in the command palette, and your Codriver chat for as long as the tab is open.",
  ],
  ["Cloudflare", "May set a cookie of its own to filter out bots and attacks."],
];

const retentionRows: [ReactNode, ReactNode][] = [
  ["Login cookie", "Expires 1 day after your last visit"],
  ["Chat log", "30 days by default, adjustable per server from 1 to 365 days"],
  ["Codriver requests", "90 days by default, adjustable by Codriver admins"],
  ["Recorded game events", "90 days"],
  [
    "Trackmania Events link",
    "Until you unlink it, or 180 days without being used",
  ],
  [
    "Stored chat of a server",
    "Removed earlier when the server is removed from the panel",
  ],
  [
    "Player sessions",
    "Until you delete your account or ask us to remove them, even if the server is gone",
  ],
  [
    "Machines of match events",
    "Deleted with everything on them after the match. Recorded results stay in the panel",
  ],
  ["Match setups, including guest lists", "Until an admin deletes them"],
  [
    "Results, bans and the action log",
    "As long as the panel exists, as part of each server's history",
  ],
  ["Error reports in Sentry", "90 days"],
  ["Backups", "31 days"],
  ["Everything else", "Until it's deleted"],
];

export default function PrivacyPage() {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <BrandMark className="size-8 shrink-0" />
            <span className="font-bold">{SITE_NAME}</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-10 px-4 py-10 text-sm leading-relaxed text-muted-foreground sm:px-6 sm:text-base">
        <div className="space-y-4">
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Privacy policy
          </h1>
          <p>Effective from 11 December 2026</p>
          <p>
            {SITE_NAME} is used to run Trackmania servers, so it handles data
            about two groups of people: players on those servers, and people who
            sign in to the panel at tmcontrolpanel.com. This page describes
            both.
          </p>
        </div>

        <div className="space-y-3 rounded-lg border bg-muted/40 p-5">
          <p className="font-medium text-foreground">In short</p>
          <List>
            <li>
              Playing on a server we manage means your login, nickname and
              results end up in our database, even if you never visit this site.
            </li>
            <li>
              Signing in gives us your Trackmania account id and name. No email
              address, no password.
            </li>
            <li>No analytics, no ads, no tracking cookies, no selling data.</li>
            <li>
              {SITE_NAME} is hosted in Germany, with Cloudflare in front of it.
            </li>
          </List>
        </div>

        <Section title="Who is responsible">
          <p>
            {SITE_NAME} is a free, open-source spare-time project. Marijn
            Regterschot maintains it and is the controller of the data described
            here. For anything privacy related, {reachOut}. {SITE_NAME} has no
            connection with Ubisoft or Nadeo.
          </p>
          <p>
            The software can also be self-hosted. On an installation run by
            someone else, or on a server they manage with it, that person is in
            charge of your data and this policy doesn&apos;t apply.
          </p>
        </Section>

        <Section title="When you play on one of our servers">
          <p>
            Every player is recorded, signed in or not. For each server we keep:
          </p>
          <List>
            <li>
              Your Trackmania login and nickname, plus the moments you joined,
              were last seen and disconnected. The panel combines these into a
              player profile with your past nicknames and playtime.
            </li>
            <li>Your times, checkpoints, points and match results.</li>
            <li>
              Any ban placed on you, with the reason and end date. Group bans
              cover all servers in the group and can be exported by its
              moderators.
            </li>
            <li>
              Your chat messages, but only where the server has switched on the
              chat log. We save the text (capped at 1,000 characters, commands
              beginning with <Code>/</Code> skipped), your login and nickname,
              the time, and who a whisper went to.
            </li>
            <li>
              Raw game events, on servers with event recording switched on.
              Those can contain your login, account id, chat and input you give
              in in-game windows, and help us investigate bugs and disputes.
            </li>
            <li>
              Data kept by plugins, which see live game data and can store their
              own records, limited to what the server&apos;s admins allow.
            </li>
          </List>
          <p>
            The game server runs on a machine its admins picked: at a cloud
            provider or on a machine of their own, possibly outside the EU. Your
            game connects to that machine directly, so it sees your IP address,
            and it keeps its own files such as logs, replays, and guest and ban
            lists. A server controller like PyPlanet or EvoSC on the same
            machine has a database of its own with player names and times. Saved
            match setups in the panel include the logins on the guest list.
          </p>
          <p>
            Admins can also turn on a public status page for a server. Anyone
            with the link, or visiting a website that embeds it, can then see
            whether the server is online, the map and the number of players. If
            the admins leave those sections on, it also shows the nicknames of
            online players, the live leaderboard, recent matches and server
            records. Logins and account ids are never shown, and we ask search
            engines not to list these pages.
          </p>
          <p>
            Beyond that, your data is visible to the admins and moderators of
            the server or its group. Results can also appear in-game, in Discord
            channels the admins hook up, or at result services like
            eCircuitMania when admins submit them. We rely on legitimate
            interest here: servers can&apos;t run, show standings or stay fair
            without it.
          </p>
        </Section>

        <Section title="When you sign in to the panel">
          <p>
            You sign in through Trackmania. We receive your account id, login
            and display name, and look up your Ubisoft account id. Your email
            address and password stay with Ubisoft, and we throw away the tokens
            they hand us after sign-in. You stay signed in through a signed
            cookie; there is no table of your sessions, devices or IP addresses
            on our side.
          </p>
          <p>Once you&apos;re in, we also keep:</p>
          <List>
            <li>
              Your roles, permissions, group and server memberships, and whether
              you completed the tour.
            </li>
            <li>
              Whatever you set up: servers, groups, maps, settings, keyboard
              shortcuts, snapshots, plugins, files, scheduled tasks, cloud
              projects and match events. API keys are stored as a hash only.
              Webhook URLs and secrets, cloud provider keys, SSH keys, and
              server and match passwords are encrypted. A password you enter to
              connect your own machine over SSH is used once and not stored.
            </li>
            <li>Notifications sent to you.</li>
            <li>
              An action log recording who changed what and when. Admins of a
              server, group or cloud project can read the entries for it,
              including names.
            </li>
            <li>
              Encrypted Trackmania Events tokens, if you choose to link that
              account. Unlinking deletes them.
            </li>
          </List>
          <p>
            We keep this because you can&apos;t use the panel without it, and
            because it lets us deal with abuse and mistakes (legitimate
            interest).
          </p>
        </Section>

        <Section title="Codriver">
          <p>
            Codriver is an experimental AI assistant, used in the panel or with{" "}
            <Code>/co</Code> in-game. For every request we save the question,
            the reply, the actions taken, any feedback and usage figures. Server
            admins and Codriver admins can review them. To produce an answer,
            the question and relevant server and game details, which can include
            player names and results, go to Anthropic (see below).
          </p>
        </Section>

        <Section title="Errors and technical logs">
          <p>
            When something goes wrong in the panel or on the game server side, a
            report goes to Sentry: the error and where in the code it happened,
            the page, your browser and operating system, recent log lines and
            steps leading up to it, and timing data that shows us slow pages. If
            you&apos;re signed in, the report also carries your panel user id,
            Trackmania account id and display name, so we can follow up on
            problems you ran into. We strip your IP address, cookies and login
            headers before anything is sent.
          </p>
          <p>
            Our servers also keep their own logs of requests and errors, which
            can include your IP address. Both help us fix bugs, keep the panel
            fast and block abuse (legitimate interest). We don&apos;t use any
            analytics.
          </p>
        </Section>

        <Section title="Cookies and browser storage">
          <p>
            Only functional cookies are used. Nothing tracks you across sites or
            serves ads.
          </p>
          <InfoTable head={["Name", "Purpose"]} rows={cookieRows} />
        </Section>

        <Section title="Services we rely on">
          <List>
            <li>
              <span className="text-foreground">Hetzner</span> (Germany): hosts
              the panel and database. Also runs game servers, in the location
              the admins of a cloud project choose.{" "}
              <span className="text-foreground">Contabo</span> (Germany): runs a
              standby copy and stores backups.
            </li>
            <li>
              <span className="text-foreground">Amazon Web Services</span>: runs
              game servers for cloud projects that use Lightsail or EC2, under
              the AWS account of the project&apos;s admins and in the region
              they choose, which can be outside the EU. Amazon is a US company
              certified under the EU-US Data Privacy Framework. The panel and
              its database don&apos;t run there.
            </li>
            <li>
              <span className="text-foreground">Cloudflare</span>: all traffic,
              your IP address included, passes through it for speed and
              protection, and it stores recorded game events. It&apos;s a US
              company certified under the EU-US Data Privacy Framework, which
              the EU recognises as adequate.
            </li>
            <li>
              <span className="text-foreground">Ubisoft and Nadeo</span>:
              sign-in, the game servers themselves and game data, under their
              own privacy policies.
            </li>
            <li>
              <span className="text-foreground">Sentry</span> (US): receives the
              error reports described above. It&apos;s certified under the EU-US
              Data Privacy Framework.
            </li>
            <li>
              <span className="text-foreground">Anthropic</span> (US): the AI
              model behind Codriver, used only when someone asks Codriver
              something. Transfers fall under Anthropic&apos;s data processing
              terms with the EU standard contractual clauses.
            </li>
            <li>
              <span className="text-foreground">Trackmania Events</span>: only
              if you link your account, under its own privacy policy.
            </li>
            <li>
              <span className="text-foreground">
                Discord, eCircuitMania and similar
              </span>
              : only when a server&apos;s admins connect them, and only the
              results and player names they need.
            </li>
          </List>
          <p>Beyond these, nobody gets your data, and we never sell it.</p>
        </Section>

        <Section title="Retention">
          <InfoTable head={["Data", "Kept for"]} rows={retentionRows} />
          <p>
            Deleting something in the panel usually hides it rather than erasing
            it, so it can be restored. Backups may also hold deleted data until
            they expire.
          </p>
        </Section>

        <Section title="Removing your data">
          <p>
            You can delete your account yourself under{" "}
            <TextLink href="/settings">Settings</TextLink>. That erases your
            access, roles, group memberships, notifications, the API keys you
            created and your Trackmania Events link, together with your Codriver
            requests, chat messages and player sessions. The action log keeps
            its entries, but no longer says they were yours.
          </p>
          <p>
            Your login and nickname stay as a plain player, with your results
            and any bans, because other players&apos; standings and the
            servers&apos; moderation rely on them. Things you set up on a
            server, such as webhooks, snapshots and plugins, keep working
            without your name. Joining a server or signing in again records new
            data and starts a fresh account.
          </p>
          <p>
            Want your results or bans erased too, or something that was only
            hidden? Just {reachOut}. An admin can also disable an account, which
            blocks access but erases nothing.
          </p>
        </Section>

        <Section title="Your rights">
          <p>
            Under the GDPR you can request access to your data, a copy you can
            take elsewhere, correction, deletion or restricted use, and you can
            object to processing based on legitimate interest. To make a
            request, {reachOut}, mentioning your Trackmania login so we can find
            you. Never include passwords or API keys. You&apos;re also free to
            file a complaint with your data protection authority.
          </p>
        </Section>

        <Section title="Updates">
          <p>
            When this policy changes, the new version is published here with a
            new date at the top.
          </p>
        </Section>
      </main>
    </div>
  );
}

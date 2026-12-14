import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { slugify } from "@/lib/guides/content";
import { cn } from "@/lib/utils";
import {
  IconAlertTriangle,
  IconBulb,
  IconExternalLink,
  IconInfoCircle,
  IconLink,
} from "@tabler/icons-react";
import Link from "next/link";
import {
  Children,
  isValidElement,
  type ComponentProps,
  type ReactNode,
} from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CopyCodeButton } from "./copy-code-button";
import { remarkCallouts, type CalloutType } from "./remark-callouts";

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return textOf(node.props.children);
  }
  return "";
}

function Heading({ level, children }: { level: 2 | 3; children: ReactNode }) {
  const id = slugify(textOf(children));
  const Tag = level === 2 ? "h2" : "h3";
  return (
    <Tag
      id={id}
      className={cn(
        "group/heading scroll-mt-24 font-heading tracking-tight text-foreground",
        level === 2
          ? "mt-12 border-b pb-2 text-2xl font-bold first:mt-0"
          : "mt-8 text-lg font-semibold",
      )}
    >
      {children}
      <a
        href={`#${id}`}
        aria-label={`Link to ${textOf(children)}`}
        className="ml-2 inline-flex align-middle text-muted-foreground opacity-0 transition-opacity group-hover/heading:opacity-100 focus-visible:opacity-100"
      >
        <IconLink className="size-4" />
      </a>
    </Tag>
  );
}

const callouts: Record<
  CalloutType,
  { title: string; icon: typeof IconInfoCircle; className: string }
> = {
  note: {
    title: "Note",
    icon: IconInfoCircle,
    className: "border-primary/30 [&>svg]:text-primary",
  },
  tip: {
    title: "Tip",
    icon: IconBulb,
    className: "border-emerald-500/30 [&>svg]:text-emerald-500",
  },
  warning: {
    title: "Warning",
    icon: IconAlertTriangle,
    className: "border-amber-500/40 [&>svg]:text-amber-500",
  },
};

function GuideLink({ href = "", children }: ComponentProps<"a">) {
  const className =
    "font-medium text-primary-text underline underline-offset-4 hover:text-primary";
  if (href.startsWith("/") || href.startsWith("#")) {
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {children}
      <IconExternalLink className="ml-0.5 inline size-3.5 align-baseline" />
    </a>
  );
}

const components: Components = {
  h1: ({ children }) => <Heading level={2}>{children}</Heading>,
  h2: ({ children }) => <Heading level={2}>{children}</Heading>,
  h3: ({ children }) => <Heading level={3}>{children}</Heading>,
  h4: ({ children }) => (
    <h4 className="mt-6 font-semibold text-foreground">{children}</h4>
  ),
  p: ({ children }) => (
    <p className="leading-7 [&:not(:first-child)]:mt-4">{children}</p>
  ),
  a: GuideLink,
  strong: ({ children }) => (
    <strong className="font-semibold text-foreground">{children}</strong>
  ),
  ul: ({ children }) => (
    <ul className="mt-4 list-disc space-y-2 pl-6 marker:text-muted-foreground">
      {children}
    </ul>
  ),
  ol: ({ children, start }) => (
    <ol
      start={start}
      className="mt-4 list-decimal space-y-2 pl-6 marker:font-medium marker:text-muted-foreground"
    >
      {children}
    </ol>
  ),
  li: ({ children }) => (
    <li className="pl-1 leading-7 [&>ol]:mt-2 [&>p]:mt-2 [&>ul]:mt-2">
      {children}
    </li>
  ),
  hr: () => <hr className="my-10 border-border" />,
  blockquote: ({ children }) => (
    <blockquote className="mt-4 border-l-2 pl-4 text-muted-foreground italic">
      {children}
    </blockquote>
  ),
  aside: (props) => {
    const type = (props as { "data-callout"?: CalloutType })["data-callout"];
    const callout = callouts[type ?? "note"] ?? callouts.note;
    const Icon = callout.icon;
    return (
      <Alert role="note" className={cn("mt-6", callout.className)}>
        <Icon />
        <AlertTitle>{callout.title}</AlertTitle>
        <AlertDescription className="text-sm text-muted-foreground [&_p]:mt-0 [&_p+p]:mt-2">
          {props.children}
        </AlertDescription>
      </Alert>
    );
  },
  code: ({ children, className }) => (
    <code
      className={cn(
        "rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground",
        // Block code sits in <pre>, which styles it instead
        "[pre_&]:bg-transparent [pre_&]:p-0 [pre_&]:text-[0.85rem]",
        className,
      )}
    >
      {children}
    </code>
  ),
  pre: ({ children }) => {
    const code = textOf(Children.toArray(children)).replace(/\n$/, "");
    return (
      <div className="group/code relative mt-4">
        <pre className="overflow-x-auto rounded-lg border bg-muted/50 p-4 pr-12 leading-6">
          {children}
        </pre>
        <CopyCodeButton code={code} />
      </div>
    );
  },
  table: ({ children }) => (
    <div className="mt-6 overflow-hidden rounded-lg border">
      <Table>{children}</Table>
    </div>
  ),
  thead: ({ children }) => <TableHeader>{children}</TableHeader>,
  tbody: ({ children }) => <TableBody>{children}</TableBody>,
  tr: ({ children }) => <TableRow>{children}</TableRow>,
  th: ({ children }) => (
    <TableHead className="text-foreground">{children}</TableHead>
  ),
  td: ({ children }) => (
    <TableCell className="align-top whitespace-normal">{children}</TableCell>
  ),
  img: ({ src, alt }) => (
    // Guide screenshots are local files of unknown size, so a plain img keeps layout simple
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={typeof src === "string" ? src : undefined}
      alt={alt ?? ""}
      loading="lazy"
      className="mt-6 w-full rounded-lg border shadow-sm"
    />
  ),
};

// Guides are our own files, but raw HTML stays off so Markdown is the only format
export function GuideMarkdown({ children }: { children: string }) {
  return (
    <div className="text-base text-muted-foreground">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkCallouts]}
        skipHtml
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

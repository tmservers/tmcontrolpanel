// GitHub-style `> [!NOTE]` blockquotes become <aside data-callout="note"> for GuideMarkdown
type Node = {
  type: string;
  value?: string;
  children?: Node[];
  data?: { hName?: string; hProperties?: Record<string, unknown> };
};

const MARKER = /^\[!(NOTE|TIP|WARNING|IMPORTANT|CAUTION)\][ \t]*\n?/;

export const CALLOUT_TYPES = ["note", "tip", "warning"] as const;
export type CalloutType = (typeof CALLOUT_TYPES)[number];

function normalize(raw: string): CalloutType {
  const t = raw.toLowerCase();
  if (t === "tip") return "tip";
  if (t === "warning" || t === "caution") return "warning";
  return "note";
}

function visit(node: Node) {
  if (node.type === "blockquote") {
    const first = node.children?.[0];
    const text = first?.type === "paragraph" ? first.children?.[0] : undefined;
    const match = text?.type === "text" ? MARKER.exec(text.value ?? "") : null;
    if (text && match) {
      text.value = (text.value ?? "").slice(match[0].length);
      if (!text.value && first?.children) first.children.shift();
      node.data = {
        hName: "aside",
        hProperties: { dataCallout: normalize(match[1]) },
      };
    }
  }
  node.children?.forEach(visit);
}

export function remarkCallouts() {
  return (tree: Node) => visit(tree);
}

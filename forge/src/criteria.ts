// Extracts acceptance criteria from a Jira work item description (Atlassian Document Format).
// Convention for the spike: a heading or a paragraph whose text starts with "Acceptance criteria",
// followed by bullet, ordered or task lists, up to the next heading. Pure function, no I/O.
// The description is user content: treat the result as untrusted data (cap sizes, never execute it).

export type AdfNode = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string }[];
  content?: AdfNode[];
  version?: number;
};

export type Criterion = { id: string; text: string };

export const MAX_CRITERIA = 50;
export const MAX_CRITERION_CHARS = 500;

const LABEL = /^\s*acceptance\s+criteria\b/i;
const LISTS = new Set(["bulletList", "orderedList", "taskList"]);

function inlineText(node: AdfNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return " ";
  // Nested lists inside a list item are separate criteria; don't fold them into this one.
  if (LISTS.has(node.type)) return "";
  return (node.content ?? []).map(inlineText).join("");
}

function itemsOf(list: AdfNode): AdfNode[] {
  const out: AdfNode[] = [];
  for (const item of list.content ?? []) {
    out.push(item);
    for (const child of item.content ?? []) if (LISTS.has(child.type)) out.push(...itemsOf(child));
  }
  return out;
}

export function extractCriteria(description: AdfNode | null | undefined): Criterion[] {
  const blocks = description?.content ?? [];
  const texts: string[] = [];
  let inSection = false;

  for (const block of blocks) {
    const blockText = block.type === "heading" || block.type === "paragraph" ? inlineText(block) : "";
    if (LABEL.test(blockText)) {
      inSection = true;
      continue;
    }
    if (!inSection) continue;
    if (block.type === "heading") break;
    if (LISTS.has(block.type)) {
      for (const item of itemsOf(block)) {
        const t = inlineText(item).replace(/\s+/g, " ").trim();
        if (t) texts.push(t.slice(0, MAX_CRITERION_CHARS));
      }
    }
  }

  return texts.slice(0, MAX_CRITERIA).map((text, i) => ({ id: `AC${i + 1}`, text }));
}

import { describe, expect, it } from "vitest";
import { extractCriteria, type AdfNode } from "./criteria";

const text = (t: string): AdfNode => ({ type: "text", text: t });
const para = (...c: AdfNode[]): AdfNode => ({ type: "paragraph", content: c });
const heading = (t: string, level = 2): AdfNode => ({ type: "heading", attrs: { level }, content: [text(t)] });
const li = (t: string): AdfNode => ({ type: "listItem", content: [para(text(t))] });
const bullets = (...items: string[]): AdfNode => ({ type: "bulletList", content: items.map(li) });
const doc = (...c: AdfNode[]): AdfNode => ({ type: "doc", version: 1, content: c });

describe("extractCriteria", () => {
  it("returns [] for a missing or empty description", () => {
    expect(extractCriteria(null)).toEqual([]);
    expect(extractCriteria(undefined)).toEqual([]);
    expect(extractCriteria(doc())).toEqual([]);
  });

  it("reads the bullet list under an 'Acceptance criteria' heading", () => {
    const d = doc(
      para(text("Build a login page.")),
      heading("Acceptance criteria"),
      bullets("GET /login returns 200", "Wrong password shows an error"),
    );
    expect(extractCriteria(d)).toEqual([
      { id: "AC1", text: "GET /login returns 200" },
      { id: "AC2", text: "Wrong password shows an error" },
    ]);
  });

  it("accepts a bold paragraph label and an ordered list, case-insensitively", () => {
    const d = doc(para({ type: "text", text: "ACCEPTANCE CRITERIA:", marks: [{ type: "strong" }] }), {
      type: "orderedList",
      content: [li("one"), li("two")],
    });
    expect(extractCriteria(d).map((c) => c.text)).toEqual(["one", "two"]);
  });

  it("reads Jira task lists (taskItem holds inline text directly)", () => {
    const d = doc(heading("Acceptance Criteria"), {
      type: "taskList",
      content: [{ type: "taskItem", attrs: { state: "TODO" }, content: [text("Tests pass")] }],
    });
    expect(extractCriteria(d)).toEqual([{ id: "AC1", text: "Tests pass" }]);
  });

  it("stops at the next heading and ignores lists before the section", () => {
    const d = doc(
      bullets("not a criterion"),
      heading("Acceptance criteria"),
      bullets("a"),
      heading("Notes"),
      bullets("also not a criterion"),
    );
    expect(extractCriteria(d).map((c) => c.text)).toEqual(["a"]);
  });

  it("joins split text runs, trims whitespace and drops empty items", () => {
    const d = doc(heading("Acceptance criteria"), {
      type: "bulletList",
      content: [
        { type: "listItem", content: [para(text("  Page "), { type: "text", text: "loads", marks: [{ type: "code" }] }, text(" fast "))] },
        li("   "),
      ],
    });
    expect(extractCriteria(d)).toEqual([{ id: "AC1", text: "Page loads fast" }]);
  });

  it("caps the number of criteria and the length of each one", () => {
    const many = Array.from({ length: 60 }, (_, i) => `c${i}`);
    expect(extractCriteria(doc(heading("Acceptance criteria"), bullets(...many)))).toHaveLength(50);
    const long = "x".repeat(2000);
    expect(extractCriteria(doc(heading("Acceptance criteria"), bullets(long)))[0]!.text).toHaveLength(500);
  });
});

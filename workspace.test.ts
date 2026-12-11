import assert from "node:assert/strict";
import { stripVTControlCharacters } from "node:util";
import test from "node:test";
import { widthOf } from "tui";
import { diagramLines } from "./diagram.ts";
import { layoutFixture, widgetFixture } from "./scripts/fixtures.ts";
import { createPageView, parseWorkspace, renderPage, type Workspace } from "./workspace.ts";

const sample = parseWorkspace(widgetFixture);

type SinglePage = Extract<Workspace["pages"][number], { widget: unknown }>;
function open(type: SinglePage["widget"]["type"], rows = 8) {
  const page = sample.pages.find((page): page is SinglePage => "widget" in page && page.widget.type === type);
  assert.ok(page);
  return createPageView(page, 48, rows);
}

test("all workspace widgets render, including at a narrow width, and keep within the viewport", () => {
  for (const page of sample.pages) {
    assert.ok("widget" in page);
    for (const [width, height] of [[48, 10], [4, 1]]) {
      const { app } = createPageView(page, width, height);
      app.press("enter");
      const lines = renderPage(app);
      assert.equal(lines.length, height);
      assert.ok(lines.every((line) => widthOf(stripVTControlCharacters(line)) <= width), page.widget.type);
    }
  }
  assert.match(open("Diagram").app.screen().join("\n"), /│ Spec in ingresso │/);
  assert.match(renderPage(open("Image").app).join(""), /\x1b\[0;38;2;/);
});

test("input edits survive resize, a tree can collapse, and long text scrolls", () => {
  const input = open("Input").app;
  input.input("!");
  input.resize(30, 5);
  assert.match(input.screen()[0], /testo!/);
  const tree = open("Tree").app;
  assert.match(tree.screen().join("\n"), /index\.ts/);
  tree.press("left");
  assert.doesNotMatch(tree.screen().join("\n"), /index\.ts/);
  const log = open("ScrollArea", 3).app;
  log.press("down");
  assert.match(log.screen()[0], /Evento 2/);
});

test("select, dialog, checkbox and slider handle keyboard input locally", () => {
  const select = open("Select");
  select.app.press("enter");
  assert.ok(select.isModalOpen());
  select.app.press("down");
  select.app.press("enter");
  assert.ok(!select.isModalOpen());
  assert.match(select.app.screen()[0], /Estensione/);

  const dialog = open("Dialog");
  dialog.app.press("enter");
  assert.ok(dialog.isModalOpen());
  assert.match(dialog.app.screen().join("\n"), /Questo dialogo è locale/);
  dialog.app.press("escape");
  assert.ok(!dialog.isModalOpen());

  const checks = open("CheckboxGroup").app;
  checks.press("space");
  assert.match(checks.screen()[0], /◼/);
  const slider = open("Slider").app;
  slider.press("right");
  assert.match(slider.screen()[0], /73/);
});

test("Stepper updates the title, illustration and copy together and keeps its step on resize", () => {
  const view = createPageView({ title: "Cycle", widget: { type: "Stepper", steps: [
    { title: "Intake", text: "Air flows in", pixels: ["#."] },
    { title: "Compression", text: "Pressure rises", pixels: [".#"] },
  ] } }, 60, 10);
  const screen = () => stripVTControlCharacters(view.render().join("\n"));
  assert.match(screen(), /1\/2 · Intake[\s\S]*⠁.*Air flows in/);
  view.app.press("right");
  assert.match(screen(), /2\/2 · Compression[\s\S]*⠈.*Pressure rises/);
  assert.doesNotMatch(screen(), /⠁|Air flows in/);
  view.app.press("right");
  view.resize(22, 6);
  assert.match(screen(), /2\/2 · Compression[\s\S]*⠈[\s\S]*Pressure rises/);
  assert.ok(screen().split("\n").every((line) => widthOf(line) <= 22));
  view.app.press("left");
  assert.match(screen(), /1\/2 · Intake/);
});

test("rejects control sequences, malformed components, invalid parents, and mismatched image data", () => {
  for (const widget of [
    { type: "Markdown", text: "\x1b]8;;https://example.test\x07" },
    { type: "Button", message: "hello", command: "echo hi" },
    { type: "Tree", items: [{ label: "loop", parent: 0 }] },
    { type: "Table", columns: ["a", "b"], rows: [["missing"]] },
    { type: "Image", width: 3, height: 2, rgb: "12abef" },
    { type: "Stepper", steps: [{ title: "Only one", text: "test" }] },
    { type: "Stepper", steps: [{ title: "OK", text: "test" }, { title: "Bad pixels", text: "test", pixels: ["#X"] }] },
    { type: "Stepper", steps: Array.from({ length: 13 }, () => ({ title: "Step", text: "test" })) },
    { type: "Stepper", steps: [{ title: "OK", text: "test" }, { title: "Unsafe", text: "\x1b[2J" }] },
    { type: "Unknown" },
  ]) {
    const spec = { root: "workspace", elements: { workspace: { type: "Workspace", props: { title: "Test", pages: [{ title: "Page", widget }] } } } };
    assert.throws(() => parseWorkspace(spec));
  }
});


test("layout columns stack on narrow terminals and reject invalid panel lists", () => {
  const [page] = parseWorkspace(layoutFixture).pages;
  const view = createPageView(page, 100, 12);
  assert.match(stripVTControlCharacters(view.render()[0]), /Pipeline.*Decisioni/);
  view.resize(36, 12);
  const lines = view.render().map(stripVTControlCharacters);
  assert.match(lines[0], /Pipeline/);
  assert.doesNotMatch(lines[0], /Decisioni/);
  assert.match(lines[6], /Decisioni/);
  assert.ok(lines.every((line) => widthOf(line) <= 36));

  const spec = structuredClone(layoutFixture);
  spec.elements.workspace.props.pages[0] = { title: "Invalid", layout: "rows", panels: [] };
  assert.throws(() => parseWorkspace(spec));
});

test("Tab and Shift+Tab move between panels and reveal them in a short viewport", () => {
  const [, page] = parseWorkspace(layoutFixture).pages;
  const view = createPageView(page, 40, 7);
  assert.match(view.app.focused(), /^panel-0\//);
  view.app.input("!");
  view.app.press("tab");
  assert.match(view.app.focused(), /^panel-1\//);
  view.app.press("space");
  assert.match(stripVTControlCharacters(view.render().join("\n")), /◼ Spec validata/);
  view.app.press("tab");
  view.app.press("down");
  assert.match(view.app.focused(), /^panel-2\//);
  assert.match(stripVTControlCharacters(view.render().join("\n")), /Evento 2/);
  view.app.press("shift+tab");
  view.app.press("shift+tab");
  view.resize(30, 8);
  assert.match(stripVTControlCharacters(view.render().join("\n")), /Nota locale!/);
});


test("branching diagrams render shared visual nodes and scroll; narrow widths preserve named links", () => {
  const graphPage = parseWorkspace(layoutFixture).pages[2];
  const wide = createPageView(graphPage, 64, 10);
  const screen = wide.app.screen().join("\n");
  assert.match(screen, /│ Catalogo │.*│ Zod │/);
  assert.match(screen, /▼.*▼/);
  assert.match(screen, /┌.*Dashboard/);
  assert.equal(screen.match(/Spec JSON/g)?.length, 1);
  wide.app.press("end");
  assert.match(wide.app.screen().join("\n"), /│ Renderer │/);
  wide.resize(26, 10);
  wide.app.press("home");
  const narrow = wide.app.screen().join("\n");
  assert.match(narrow, /\[1\] "Spec JSON" → \[2\][^\n]*\n"Catalogo"/);
  assert.doesNotMatch(narrow, /│ Spec JSON │/);
  assert.doesNotMatch(narrow, /source → catalog/);
});

test("bad graph references are rejected; cycles, long jumps and isolated nodes stay readable", () => {
  const a = { id: "a", label: "界" };
  const b = { id: "b", label: "界面" };
  for (const nodes of [[a, a], [a]]) {
    const spec = structuredClone(layoutFixture);
    spec.elements.workspace.props.pages[2] = { title: "Invalid", widget: { type: "Diagram", nodes, edges: [{ from: "a", to: "b", label: "broken" }] } };
    assert.throws(() => parseWorkspace(spec), /unique node IDs and known endpoints/);
  }
  const screen = diagramLines({ nodes: [a, b], edges: [{ from: "a", to: "b", label: "消息" }] }, 32);
  assert.match(screen.join("\n"), /消息/);
  assert.ok(screen.every((line) => widthOf(line) <= 32));
  const cycle = [{ from: "a", to: "b" }, { from: "b", to: "a" }];
  assert.deepEqual(diagramLines({ nodes: [a, b, { id: "c", label: "Isolato" }], edges: cycle }, 60), ['[1] "界" → [2] "界面"', '[2] "界面" → [1] "界"', '[3] "Isolato"']);
  assert.deepEqual(diagramLines({ edges: [
    { from: "A", to: "B" }, { from: "B", to: "C" }, { from: "A", to: "C" },
  ] }, 60), ['[1] "A" → [2] "B"', '[2] "B" → [3] "C"', '[1] "A" → [3] "C"']);
});

test("routes that would connect unrelated ports fall back to the exact edge list", () => {
  const edges = [
    { from: "A", to: "B", label: "reads" },
    { from: "C", to: "D", label: "writes" },
    { from: "A", to: "D", label: "publishes" },
  ];
  assert.deepEqual(diagramLines({ edges }, 64), ['[1] "A" → [2] "B"  ·  "reads"', '[3] "C" → [4] "D"  ·  "writes"', '[1] "A" → [4] "D"  ·  "publishes"']);
  assert.deepEqual(diagramLines({ edges: edges.toReversed() }, 64), ['[1] "A" → [2] "D"  ·  "publishes"', '[3] "C" → [2] "D"  ·  "writes"', '[1] "A" → [4] "B"  ·  "reads"']);
});

test("resizing a diagram preserves the identities of equally named nodes", () => {
  const spec = structuredClone(layoutFixture);
  spec.elements.workspace.props.pages[2] = { title: "Workers", widget: {
    type: "Diagram",
    nodes: [{ id: "east", label: "Worker" }, { id: "db", label: "DB" }, { id: "west", label: "Worker" }],
    edges: [{ from: "east", to: "db", label: "writes" }, { from: "db", to: "west", label: "reads" }],
  } };
  const view = createPageView(parseWorkspace(spec).pages[2], 64, 18);
  const visual = view.app.screen().join("\n");
  assert.match(visual, /│ 1\. Worker \[east\] │/);
  assert.match(visual, /│ 3\. Worker \[west\] │/);
  view.resize(24, 18);
  const fallback = view.app.screen().filter(Boolean).map((line) => line.trim()).join(" ");
  assert.match(fallback, /\[1\] "1\. Worker \[east\]" → \[2\] "2\. DB".*\[2\] "2\. DB" → \[3\] "3\. Worker \[west\]"/);
});

test("resizing quotes endpoint labels that contain the relation separator", () => {
  const view = createPageView({ title: "Separators", widget: {
    type: "Diagram",
    edges: [{ from: "API → DB", to: "Cache" }, { from: "API", to: "DB → Cache" }],
  } }, 64, 10);
  assert.match(view.app.screen().join("\n"), /╭.*╮/);
  view.resize(24, 10);
  const relations = view.app.screen().filter((line) => line.trim()).join(" ");
  assert.equal(relations, '[1] "API → DB" → [2] "Cache" [3] "API" → [4] "DB → Cache"');
});

test("wrapped relation labels retain stable node references across resize", () => {
  const view = createPageView({ title: "Gateways", widget: {
    type: "Diagram",
    edges: [
      { from: "Production API gateway east", to: "Cache" },
      { from: "Production API gateway  east", to: "Cache" },
    ],
  } }, 96, 12);
  assert.match(view.app.screen().join("\n"), /╭.*╮/);
  view.resize(25, 12);
  const compact = view.app.screen().map((line) => line.trim()).join(" ");
  assert.match(compact, /\[1\] "Production API gateway east" → \[2\] "Cache"/);
  assert.match(compact, /\[3\] "Production API gateway ?\\u0020\\u0020east" → \[2\] "Cache"/);
});

test("Tab and Shift+Tab move the visible focus marker between side-by-side panels", () => {
  const [page] = parseWorkspace(layoutFixture).pages;
  const view = createPageView(page, 96, 15);
  const header = () => stripVTControlCharacters(view.render()[0]);
  const initial = header();
  assert.match(initial, /▶ Pipeline/);
  assert.doesNotMatch(initial, /▶ Decisioni/);
  view.app.press("tab");
  assert.match(header(), /▶ Decisioni/);
  assert.doesNotMatch(header(), /▶ Pipeline/);
  view.app.press("shift+tab");
  assert.equal(header(), initial);
});

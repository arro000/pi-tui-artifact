import { z } from "zod";
import { diagramLines } from "./diagram.ts";
import {
  Button, CheckboxGroup, Dialog, Input, Listbox, RadioGroup, ScrollArea, Select,
  Slider, Switch, Table, Tabs, Textarea, Tree, classicTheme, createCanvas, createChart,
  createImage, createMarkdown, createTestApp, drawBox, drawCanvas, drawImage, drawLines, drawMeter, drawSparkline, setCell, split, text, wrap,
  type Frame, type Rect, type TreeItem,
} from "tui";

const unsafe = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const label = z.string().min(1).max(100).refine((value) => !unsafe.test(value));
const prose = z.string().max(4000).refine((value) => !unsafe.test(value.replaceAll("\n", "")));
const pct = z.number().min(0).max(100);
const series = z.array(pct).min(1).max(60);
const options = z.array(label).min(1).max(20);
const pixels = z.array(z.string().regex(/^[#.]{1,96}$/)).min(1).max(64);
const widget = z.discriminatedUnion("type", [
  z.strictObject({ type: z.enum(["Text", "Markdown"]), text: prose }),
  z.strictObject({ type: z.literal("ScrollArea"), lines: z.array(label).min(1).max(100) }),
  z.strictObject({ type: z.literal("Image"), width: z.int().min(1).max(48), height: z.int().min(1).max(32), rgb: z.string().regex(/^[0-9a-f]+$/i).max(48 * 32 * 6) })
    .refine(({ width, height, rgb }) => rgb.length === width * height * 6, "RGB must have six hex digits per pixel"),
  z.strictObject({
    type: z.literal("Diagram"),
    nodes: z.array(z.strictObject({ id: label, label })).min(1).max(24).optional(),
    edges: z.array(z.strictObject({ from: label, to: label, label: label.optional() })).max(25),
  }).refine(({ nodes, edges }) => {
    if (!nodes) return edges.length > 0;
    const ids = new Set(nodes.map(({ id }) => id));
    return ids.size === nodes.length && edges.every(({ from, to }) => ids.has(from) && ids.has(to));
  }, "Diagram requires unique node IDs and known endpoints"),
  z.strictObject({ type: z.literal("Tree"), items: z.array(z.strictObject({ label, parent: z.int().nonnegative().optional() })).min(1).max(48)
    .refine((items) => items.every(({ parent }, i) => parent === undefined || parent < i), "Tree parents must be earlier item indices") }),
  z.strictObject({ type: z.literal("Table"), columns: z.array(label).min(1).max(6), rows: z.array(z.array(label).max(6)).max(40) })
    .refine(({ columns, rows }) => rows.every((row) => row.length === columns.length), "Every row must match the column count"),
  z.strictObject({ type: z.literal("Chart"), series: z.array(series).min(1).max(4) }),
  z.strictObject({ type: z.literal("Meter"), value: pct }),
  z.strictObject({ type: z.literal("Sparkline"), values: series }),
  z.strictObject({ type: z.enum(["Listbox", "Select", "RadioGroup", "CheckboxGroup", "Tabs"]), options }),
  z.strictObject({ type: z.literal("Input"), value: label.optional() }),
  z.strictObject({ type: z.literal("Textarea"), value: prose.optional() }),
  z.strictObject({ type: z.literal("Slider"), value: pct }),
  z.strictObject({ type: z.literal("Switch"), checked: z.boolean() }),
  z.strictObject({ type: z.enum(["Button", "Dialog"]), message: prose }),
  z.strictObject({ type: z.literal("PixelArt"), pixels }),
  z.strictObject({ type: z.literal("Stepper"), steps: z.array(z.strictObject({
    title: label, text: prose, pixels: pixels.optional(),
  })).min(2).max(12) }),
]);

const panel = z.strictObject({ title: label, widget });
const page = z.union([panel, z.strictObject({ title: label, layout: z.enum(["rows", "columns"]), panels: z.array(panel).min(2).max(4) })]);
const workspace = z.strictObject({ title: label, pages: z.array(page).min(1).max(24) });
const workspaceSpec = z.strictObject({
  root: z.literal("workspace"),
  elements: z.strictObject({ workspace: z.strictObject({ type: z.literal("Workspace"), props: workspace }) }),
});
export const parseWorkspace = (spec: unknown) => workspaceSpec.parse(spec).elements.workspace.props;
export type Workspace = z.infer<typeof workspace>;
type Page = Workspace["pages"][number];
type Panel = z.infer<typeof panel>;

function createPanel({ title, widget }: Panel, id: string) {
  const chart = createChart();
  const canvas = createCanvas("braille");
  const steps = widget.type === "Stepper" ? widget.steps.map((_, i) => ({ value: String(i), label: String(i + 1) })) : [];
  let stepOffset = 0;
  let dialog = false;
  let select = false;
  let pressed = false;
  let markdown: ReturnType<typeof createMarkdown> | undefined;
  let diagram: { width: number; lines: string[] } | undefined;
  const image = widget.type === "Image" ? createImage(
    Uint8Array.from({ length: widget.width * widget.height * 4 }, (_, i) => {
      const at = (i - Math.floor(i / 4)) * 2;
      return i % 4 === 3 ? 255 : Number.parseInt(widget.rgb.slice(at, at + 2), 16);
    }), widget.width, widget.height,
  ) : undefined;
  const tree: (TreeItem & { children: TreeItem[] })[] = [];
  const roots: TreeItem[] = [];
  if (widget.type === "Tree") {
    widget.items.forEach(({ label, parent }, i) => {
      const item = { value: String(i), label, children: [] };
      tree.push(item);
      (parent === undefined ? roots : tree[parent].children).push(item);
    });
  }
  let area: Rect;
  function draw(frame: Frame, rect: Rect) {
    area = rect;
    const props = { id, label: title };
    const width = Math.max(1, area.columns - 1);
    const scroll = (source: string | string[]) => {
      const lines = typeof source === "string" ? wrap(source, width) : source;
      ScrollArea.Root(frame, { ...props, lines }, (root) => ScrollArea.Viewport(root, area));
    };
    switch (widget.type) {
      case "Text": return scroll(widget.text);
      case "ScrollArea": return scroll(widget.lines.join("\n"));
      case "Image": return drawImage(frame, area, image!);
      case "Diagram":
        if (diagram?.width !== width) diagram = { width, lines: diagramLines(widget, width) };
        return scroll(diagram.lines);
      case "Markdown": {
        markdown ??= createMarkdown(frame.styles, frame.theme);
        const lines = markdown.lines(widget.text, Math.max(1, area.columns - 1));
        return ScrollArea.Root(frame, { ...props, total: lines.length }, (root) =>
          ScrollArea.Viewport(root, area, (part) => drawLines(frame, part.rect, lines, root.api.offset())));
      }
      case "Tree": return Tree.Root(frame, { ...props, items: roots, defaultExpanded: tree.map((item) => item.value) }, (root) => Tree.Content(root, area));
      case "Table": return Table.Root(frame, {
        ...props, columns: widget.columns.map((label) => ({ label })),
        rows: widget.rows.map((cells, i) => ({ value: String(i), cells })),
      }, (root) => Table.Content(root, area));
      case "Chart": return chart.draw(frame, area, { min: 0, max: 100, series: widget.series.map((values, i) => ({ values, style: { fg: [6, 3, 5, 2][i] } })) });
      case "Sparkline": return drawSparkline(frame, { ...area, rows: Math.min(3, area.rows) }, widget.values, { max: 100 });
      case "Meter":
        text(frame, area.x, area.y, `${widget.value}%`, undefined, area);
        if (area.rows > 1) drawMeter(frame, { ...area, y: area.y + 1, rows: 1 }, widget.value / 100);
        return;
      case "PixelArt":
        canvas.resize(Math.min(area.columns, 48), Math.min(area.rows, 16));
        widget.pixels.forEach((row, y) => [...row].forEach((pixel, x) => { if (pixel === "#") canvas.set(x, y, 0xffffff); }));
        return drawCanvas(frame, area, canvas);
      case "Stepper": return Tabs.Root(frame, { ...props, items: steps, loop: false, onValueChange: () => { stepOffset = 0; } }, (root) => {
        const index = Number(root.api.value());
        const step = widget.steps[index];
        Tabs.List(root, { ...area, rows: Math.min(1, area.rows) }, (part) =>
          text(frame, area.x, area.y, `←/→ ${index + 1}/${steps.length} · ${step.title}`, part.focusWithin ? frame.theme.highlight : frame.theme.active, part.rect));
        if (area.rows < 2 || area.columns < 2) return;
        let body = { ...area, y: area.y + 1, rows: area.rows - 1 };
        if (step.pixels) {
          const across = body.columns >= 48;
          const size = across ? Math.min(24, Math.floor(body.columns / 2)) : Math.floor(body.rows / 2);
          if (size > 0) {
            const [art, copy] = split(body, across ? "columns" : "rows", [size, -1], across ? 1 : 0);
            body = copy;
            const pixelWidth = Math.max(...step.pixels.map((row) => row.length));
            canvas.resize(Math.min(art.columns, Math.ceil(pixelWidth / 2)), Math.min(art.rows, Math.ceil(step.pixels.length / 4)));
            const scale = Math.min(1, canvas.width / pixelWidth, canvas.height / step.pixels.length);
            step.pixels.forEach((row, y) => [...row].forEach((pixel, x) => {
              if (pixel === "#") canvas.set(x * scale, y * scale, 0xffffff);
            }));
            drawCanvas(frame, art, canvas);
          }
        }
        markdown ??= createMarkdown(frame.styles, frame.theme);
        const lines = markdown.lines(step.text, Math.max(1, body.columns - 1));
        ScrollArea.Root(frame, { ...props, id: `${id}-step-copy`, total: lines.length, offset: stepOffset,
          onOffsetChange: (offset) => { stepOffset = offset; } }, (copy) =>
          ScrollArea.Viewport(copy, body, (part) => drawLines(frame, part.rect, lines, copy.api.offset())));
      });
      case "Input": return Input.Root(frame, { ...props, defaultValue: widget.value }, (root) => Input.Field(root, { ...area, rows: 1 }));
      case "Textarea": return Textarea.Root(frame, { ...props, defaultValue: widget.value }, (root) => Textarea.Field(root, area));
      case "Slider": return Slider.Root(frame, { ...props, defaultValue: widget.value }, (root) => Slider.Content(root, { ...area, rows: 1 }));
      case "Switch": return Switch.Root(frame, { ...props, defaultChecked: widget.checked }, (root) => Switch.Content(root, { ...area, rows: 1 }));
      case "Button":
      case "Dialog": {
        Button.Root(frame, { ...props, onPress: () => { if (widget.type === "Dialog") dialog = area.columns > 2 && area.rows > 2; else pressed = true; } },
          (root) => Button.Content(root, { ...area, rows: 1 }));
        if (pressed) wrap(widget.message, area.columns).slice(0, area.rows - 1)
          .forEach((line, i) => text(frame, area.x, area.y + i + 1, line, undefined, area));
        if (dialog && area.columns > 2 && area.rows > 2) {
          Dialog.Root(frame, { id: `${id}-dialog`, title, open: dialog, onOpenChange: (open) => { dialog = open; } }, (root) =>
            Dialog.Content(root, area, (part) => wrap(widget.message, part.rect.columns).slice(0, part.rect.rows)
              .forEach((line, i) => text(frame, part.rect.x, part.rect.y + i, line, undefined, part.rect))));
        }
        return;
      }
      default: {
        const choices = { ...props, items: widget.options.map((label, i) => ({ value: String(i), label })) };
        switch (widget.type) {
          case "Tabs": return Tabs.Root(frame, choices, (root) => Tabs.List(root, { ...area, rows: 1 }));
          case "Listbox": return Listbox.Root(frame, choices, (root) => Listbox.Content(root, area));
          case "RadioGroup": return RadioGroup.Root(frame, choices, (root) => RadioGroup.Content(root, area));
          case "CheckboxGroup": return CheckboxGroup.Root(frame, choices, (root) => CheckboxGroup.Content(root, area));
          case "Select": return Select.Root(frame, { ...choices, onOpenChange: (open) => { select = open; } }, (root) => Select.Content(root, area));
        }
      }
    }
  }
  return { draw, isModalOpen: (focus: string) => (select && focus.startsWith(`${id}/`)) || (dialog && area.rows > 2) };
}

export function createPageView(page: Page, columns: number, rows: number) {
  const panels = "panels" in page ? page.panels : [page];
  const widgets = panels.map((panel, i) => createPanel(panel, `panel-${i}`));
  const perRow = (width: number) => "layout" in page && page.layout === "columns" && width >= 64 ? 2 : 1;
  const fullHeight = (width: number, height: number) => widgets.length === 1 ? height
    : Math.max(height, Math.ceil(widgets.length / perRow(width)) * 6);
  const panelIndex = (focus: string) => Number(/^panel-(\d+)[/-]/.exec(focus)?.[1] ?? -1);
  let areas: Rect[] = [];
  let viewport = rows;
  let offset = 0;
  let lastFocus = "";
  const app = createTestApp({ columns, rows: fullHeight(columns, rows), theme: classicTheme, view(frame) {
    if (widgets.length === 1) return widgets[0].draw(frame, frame.rect);
    const count = perRow(frame.rect.columns);
    const bands = split(frame.rect, "rows", Array(Math.ceil(widgets.length / count)).fill(-1));
    areas = bands.flatMap((band, row) => split(band, "columns", Array(Math.min(count, widgets.length - row * count)).fill(-1), 1));
    const active = panelIndex(frame.focused);
    widgets.forEach((widget, i) => {
      const rect = areas[i];
      const title = i === active && rect.columns >= 8 ? `▶ ${panels[i].title}` : panels[i].title;
      const area = drawBox(frame.cells, rect, { title, border: "rounded" });
      if (i === active && rect.columns < 8) setCell(frame.cells, rect.x, rect.y, "▶".charCodeAt(0));
      widget.draw(frame, area);
    });
  } });
  function scroll(delta: number) {
    offset = Math.max(0, Math.min(offset + delta, app.frame.rect.rows - viewport));
  }
  return {
    app,
    isModalOpen: () => widgets.some((widget) => widget.isModalOpen(app.focused())),
    scroll,
    resize(width: number, height: number) {
      if (app.frame.rect.columns === width && viewport === height) return;
      app.resize(width, fullHeight(width, height));
      viewport = height;
      lastFocus = "";
      scroll(0);
    },
    render(drawCursor?: (text: string) => string) {
      const focus = app.focused();
      if (focus !== lastFocus) {
        const area = areas[panelIndex(focus)];
        if (area && (area.y < offset || area.y + area.rows > offset + viewport)) scroll(area.y - offset);
        lastFocus = focus;
      }
      return renderPage(app, drawCursor).slice(offset, offset + viewport);
    },
  };
}

// Translate only styling we own, never raw escapes or hyperlinks from the spec.
function sgrColor(color: string | number, channel: 38 | 48) {
  if (typeof color === "number") return `;${channel};5;${color}`;
  if (!/^#[a-f0-9]{6}$/i.test(color)) return "";
  const rgb = color.slice(1).match(/../g)!;
  return `;${channel};2;${rgb.map((byte) => Number.parseInt(byte, 16)).join(";")}`;
}

export function renderPage(app: ReturnType<typeof createTestApp>, drawCursor?: (text: string) => string) {
  app.settle();
  const { columns, rows } = app.frame.rect;
  const cursor = app.frame.cursor;
  return Array.from({ length: rows }, (_, y) => {
    let line = "";
    let style = "";
    for (let x = 0; x < columns; x++) {
      const cell = app.cell(x, y);
      if (!cell.text) continue;
      const atCursor = cursor?.x === x && cursor.y === y;
      const next = `${cell.bold ? ";1" : ""}${cell.dim ? ";2" : ""}${cell.italic ? ";3" : ""}${cell.underline ? ";4" : ""}${cell.inverse || (atCursor && !drawCursor) ? ";7" : ""}${sgrColor(cell.fg, 38)}${sgrColor(cell.bg, 48)}`;
      if (next !== style) line += `\x1b[0${next}m`;
      const printable = cell.text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "");
      line += atCursor && drawCursor ? drawCursor(printable) : printable;
      style = next;
    }
    return line.trimEnd() + (style ? "\x1b[0m" : "");
  });
}

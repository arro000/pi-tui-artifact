import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { CURSOR_MARKER, matchesKey, renderFakeCursor, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { parseArtifact, renderArtifact } from "./artifact.ts";
import { createPageView, parseWorkspace, type Workspace } from "./workspace.ts";

const artifactType = "tui-dashboard-artifact";
const widgetGuide = "Text/Markdown{text}, Diagram{nodes?:[{id,label}],edges:[{from,to,label?}]}, Tree{items:[{label,parent?:earlier index}]}, Table{columns,rows}, Chart{series:number[][]}, Meter/Slider{value:0..100}, Sparkline{values}, PixelArt{pixels:string[] of # and .}, Stepper{steps:[{title,text:Markdown,pixels?:string[] of # and .}]} (2–12 steps, ←/→), Image{width,height,rgb:hex RGB}, ScrollArea{lines}, Listbox/Select/RadioGroup/CheckboxGroup/Tabs{options:string[]}, Input/Textarea{value?}, Switch{checked}, Button/Dialog{message}";

function parseSpec(spec: string) {
  if (spec.length > 16384) throw new Error("Spec too large (max 16384 characters)");
  const data = JSON.parse(spec);
  return data?.root === "workspace"
    ? { kind: "workspace" as const, props: parseWorkspace(data) }
    : { kind: "dashboard" as const, props: parseArtifact(spec) };
}

async function openWorkspace(ctx: ExtensionContext, workspace: Workspace) {
  if (ctx.mode !== "tui") return;
  await ctx.ui.custom<void>((tui, theme, _keys, done) => {
    let active = 0;
    const views = new Map<number, ReturnType<typeof createPageView>>();
    const viewComponent = {
      focused: false,
      render(width: number) {
        if (width < 4 || tui.terminal.rows < 8) return [truncateToWidth("Esc / F10", width)];
        const columns = Math.min(width - 2, 120);
        const height = Math.max(1, Math.min(30, tui.terminal.rows - 7));
        const page = workspace.pages[active];
        let view = views.get(active);
        if (!view) {
          view = createPageView(page, columns, height);
          views.set(active, view);
        } else view.resize(columns, height);
        const lines = [
          theme.fg("accent", workspace.title),
          `${active + 1}/${workspace.pages.length} · ${page.title}${"widget" in page ? ` [${page.widget.type}]` : ""}`,
          ...view.render(viewComponent.focused ? (cell) => CURSOR_MARKER + renderFakeCursor(cell) : undefined),
          theme.fg("dim", "Esc / F10 chiudi · Ctrl+←/→ schede · Tab focus · Alt+↑/↓ scorri"),
        ];
        const border = (text: string) => theme.fg("accent", text);
        return [
          border(`╭${"─".repeat(columns)}╮`),
          ...lines.map((line) => {
            const text = truncateToWidth(line, columns);
            return border("│") + text + " ".repeat(columns - visibleWidth(text)) + border("│");
          }),
          border(`╰${"─".repeat(columns)}╯`),
        ];
      },
      handleInput(data: string) {
        const view = views.get(active);
        if (matchesKey(data, "f10") || (matchesKey(data, "escape") && !view?.isModalOpen())) return done();
        if (matchesKey(data, "ctrl+left") || matchesKey(data, "ctrl+right")) {
          const count = workspace.pages.length;
          active = (active + count + (matchesKey(data, "ctrl+left") ? -1 : 1)) % count;
        } else if (matchesKey(data, "alt+up") || matchesKey(data, "alt+down")) {
          view?.scroll(matchesKey(data, "alt+up") ? -3 : 3);
        } else if (matchesKey(data, "escape")) view?.app.press("escape");
        else {
          view?.app.input(data);
          view?.app.advance(250);
        }
        tui.requestRender();
      },
      invalidate() {},
    };
    return viewComponent;
  }, { overlay: true, overlayOptions: { anchor: "center", width: 122, margin: 1 } });
}

export default function (pi: ExtensionAPI) {
  let pendingWorkspace: Workspace | undefined;
  pi.on("agent_settled", (event, ctx) => {
    const workspace = pendingWorkspace;
    pendingWorkspace = undefined;
    if (!workspace || event.aborted) return;
    // Don't hold up the agent lifecycle while the user browses the workspace.
    void openWorkspace(ctx, workspace).catch(() => ctx.ui.notify("Impossibile aprire il workspace. Usa /artifact-open.", "warning"));
  });

  pi.registerCommand("artifact-open", {
    description: "Open the latest workspace in the current branch; optionally pass its number (1 = latest)",
    handler: async (args, ctx) => {
      if (ctx.mode !== "tui") return;
      const workspaces = ctx.sessionManager.getBranch().flatMap((entry) => {
        if (entry.type !== "custom" || entry.customType !== artifactType) return [];
        const data = entry.data;
        if (!data || typeof data !== "object" || !("spec" in data) || typeof data.spec !== "string") return [];
        try {
          const artifact = parseSpec(data.spec);
          return artifact.kind === "workspace" ? [artifact.props] : [];
        } catch { return []; }
      }).toReversed();
      const number = args.trim() ? Number(args.trim()) : 1;
      const workspace = Number.isSafeInteger(number) && number > 0 ? workspaces[number - 1] : undefined;
      if (!workspace) {
        ctx.ui.notify("Workspace non trovato. Chiedi a Pi di creare un artifact interattivo.", "warning");
        return;
      }
      await openWorkspace(ctx, workspace);
    },
  });

  pi.registerEntryRenderer<{ spec: string }>(artifactType, (entry) => {
    if (typeof entry.data?.spec !== "string") return undefined;
    let artifact: ReturnType<typeof parseSpec>;
    try { artifact = parseSpec(entry.data.spec); }
    catch { return undefined; }
    let cachedWidth: number | undefined;
    let cachedLines: string[];
    return {
      render(width) {
        if (width === cachedWidth) return cachedLines;
        let lines: string[] = [];
        if (artifact.kind === "dashboard") lines = renderArtifact(artifact.props, width);
        else if (width >= 4) {
          const { title, pages } = artifact.props;
          const preview = createPageView(pages[0], Math.min(width, 120), "panels" in pages[0] ? 12 : 6);
          lines = [title, ...preview.render(), `${pages.length} schede · /artifact-open`];
        }
        cachedLines = lines.map((line) => truncateToWidth(line, width));
        cachedWidth = width;
        return cachedLines;
      },
      invalidate() { cachedWidth = undefined; },
    };
  });

  pi.registerTool({
    name: "show_artifact",
    label: "Artifact",
    description: "Save a dashboard or a browsable, local workspace in Pi's transcript. Use a Workspace to show architecture across several pages.",
    parameters: Type.Object({
      open: Type.Optional(Type.Boolean({ description: "Open the workspace in a modal after the answer. Set true when the user asks for an interactive TUI; omit for a transcript preview. Ignored for dashboards." })),
      spec: Type.String({ description: `JSON. Dashboard: {root:"dashboard",elements:{dashboard:{type:"Dashboard",props:{title,progress,history}}}}. Workspace: {root:"workspace",elements:{workspace:{type:"Workspace",props:{title,pages:[{title,widget:{type,...fields}}]}}}}. For multiple widgets a page can instead be {title,layout:"rows"|"columns",panels:[{title,widget}]} (2–4 panels). Widget fields: ${widgetGuide}.` }),
    }),
    async execute(_id, { spec, open }, _signal, _onUpdate, ctx) {
      const artifact = parseSpec(spec);
      pi.appendEntry(artifactType, { spec });
      const autoOpen = open === true && artifact.kind === "workspace" && ctx.mode === "tui";
      if (autoOpen) pendingWorkspace = artifact.props;
      const text = artifact.kind === "dashboard" ? `Dashboard shown: ${artifact.props.title}`
        : `Workspace shown: ${artifact.props.title} (${autoOpen ? "opens when the agent finishes" : "open with /artifact-open"})`;
      return { content: [{ type: "text", text }], details: {} };
    },
  });
}

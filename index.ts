import { Type } from "typebox";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { CURSOR_MARKER, matchesKey, renderFakeCursor, truncateToWidth } from "@earendil-works/pi-tui";
import { demo, parseArtifact, renderArtifact } from "./artifact.ts";
import { createPageView, parseWorkspace } from "./workspace.ts";
import { layoutDemo, workspaceDemo } from "./workspace-demo.ts";

const artifactType = "tui-dashboard-artifact";
const widgetGuide = "Text/Markdown{text}, Diagram{nodes?:[{id,label}],edges:[{from,to,label?}]}, Tree{items:[{label,parent?:earlier index}]}, Table{columns,rows}, Chart{series:number[][]}, Meter/Slider{value:0..100}, Sparkline{values}, PixelArt{pixels:string[] of # and .}, Image{width,height,rgb:hex RGB}, ScrollArea{lines}, Listbox/Select/RadioGroup/CheckboxGroup/Tabs{options:string[]}, Input/Textarea{value?}, Switch{checked}, Button/Dialog{message}";

function parseSpec(spec: string) {
  if (spec.length > 16384) throw new Error("Spec too large (max 16384 characters)");
  const data = JSON.parse(spec);
  return data?.root === "workspace"
    ? { kind: "workspace" as const, props: parseWorkspace(data) }
    : { kind: "dashboard" as const, props: parseArtifact(spec) };
}

export default function (pi: ExtensionAPI) {
  pi.registerCommand("artifact-demo", {
    description: "Show a sample dashboard in the transcript",
    handler: async () => { pi.appendEntry(artifactType, { spec: JSON.stringify(demo) }); },
  });

  pi.registerCommand("artifact-workspace-demo", {
    description: "Show a sample workspace with all supported widgets",
    handler: async () => { pi.appendEntry(artifactType, { spec: JSON.stringify(workspaceDemo) }); },
  });

  pi.registerCommand("artifact-layout-demo", {
    description: "Show a sample architecture workspace with multi-widget pages",
    handler: async () => { pi.appendEntry(artifactType, { spec: JSON.stringify(layoutDemo) }); },
  });

  pi.registerCommand("artifact-open", {
    description: "Open the latest workspace in the current branch; optionally pass its number (1 = latest)",
    handler: async (args, ctx) => {
      if (!ctx.hasUI) return;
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
        ctx.ui.notify("Workspace non trovato. Prova /artifact-workspace-demo, poi /artifact-open.", "warning");
        return;
      }
      await ctx.ui.custom<void>((tui, theme, _keys, done) => {
        let active = 0;
        const views = new Map<number, ReturnType<typeof createPageView>>();
        const viewComponent = {
          focused: false,
          render(width: number) {
            if (width < 4) return [];
            const columns = Math.min(width, 120);
            const height = Math.max(1, Math.min(20, tui.terminal.rows - 7));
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
              theme.fg("dim", "Ctrl+←/→ schede · Tab focus · Alt+↑/↓ scorri pagina · Esc / F10 chiudi"),
            ];
            return lines.map((line) => truncateToWidth(line, width));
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
      });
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
    parameters: Type.Object({ spec: Type.String({ description: `JSON. Dashboard example: ${JSON.stringify(demo)}. Workspace: {root:"workspace",elements:{workspace:{type:"Workspace",props:{title,pages:[{title,widget:{type,...fields}}]}}}}. For multiple widgets a page can instead be {title,layout:"rows"|"columns",panels:[{title,widget}]} (2–4 panels). Widget fields: ${widgetGuide}.` }) }),
    async execute(_id, { spec }) {
      const artifact = parseSpec(spec);
      pi.appendEntry(artifactType, { spec });
      const text = artifact.kind === "dashboard" ? `Dashboard shown: ${artifact.props.title}`
        : `Workspace shown: ${artifact.props.title} (open with /artifact-open)`;
      return { content: [{ type: "text", text }], details: {} };
    },
  });
}

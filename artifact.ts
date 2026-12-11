import { defineSchema } from "@json-render/core";
import { createTestApp, drawBox, drawMeter, drawSparkline, text } from "tui";
import { z } from "zod";

const dashboardProps = z.strictObject({
  title: z.string().min(1).max(60).regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u),
  progress: z.number().min(0).max(100),
  history: z.array(z.number().min(0).max(100)).min(1).max(60),
});

const catalog = defineSchema((s) => ({
  spec: s.object({
    root: s.string(),
    elements: s.object({ dashboard: s.object({
      type: s.ref("catalog.components"),
      props: s.propsOf("catalog.components"),
    }) }),
  }),
  catalog: s.object({ components: s.map({ props: s.zod() }) }),
})).createCatalog({ components: { Dashboard: { props: dashboardProps } } });

export const demo = {
  root: "dashboard",
  elements: { dashboard: { type: "Dashboard", props: {
    title: "Deploy preview", progress: 72, history: [12, 21, 18, 35, 44, 58, 49, 72],
  } } },
};

// shortcut: one static dashboard, generalize the tree only when a second layout is needed.
export function parseArtifact(json: string) {
  if (json.length > 4096) throw new Error("Spec too large (max 4096 characters)");
  const result = catalog.validate(JSON.parse(json));
  if (!result.success || result.data?.root !== "dashboard") {
    throw new Error("Expected a json-render spec with Dashboard at root 'dashboard'");
  }
  // The catalog also accepts dynamic expressions; this renderer only accepts literal props.
  return dashboardProps.parse(result.data.elements.dashboard.props);
}

export function renderArtifact(props: z.infer<typeof dashboardProps>, width: number) {
  if (width < 4) return [];
  return createTestApp({ columns: Math.min(width, 64), rows: 7, view(frame) {
    const inner = drawBox(frame.cells, frame.rect, { title: props.title, border: "rounded" });
    text(frame, inner.x, inner.y, `Progress: ${props.progress}%`, undefined, inner);
    drawMeter(frame, { ...inner, y: inner.y + 1, rows: 1 }, props.progress / 100);
    drawSparkline(frame, { ...inner, y: inner.y + 3, rows: 2 }, props.history, { max: 100 });
  } }).screen();
}

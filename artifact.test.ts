import assert from "node:assert/strict";
import test from "node:test";
import { parseArtifact, renderArtifact } from "./artifact.ts";

const fixture = {
  root: "dashboard",
  elements: { dashboard: { type: "Dashboard", props: {
    title: "Deploy preview", progress: 72, history: [12, 21, 18, 35, 44, 58, 49, 72],
  } } },
};

test("renders a validated dashboard off-screen at normal and narrow widths", () => {
  const props = parseArtifact(JSON.stringify(fixture));
  const lines = renderArtifact(props, 40);
  assert.match(lines[0], /Deploy preview/);
  assert.match(lines[1], /72%/);
  assert.match(lines[2], /█/);
  assert.match(lines[5], /[▁-█]/);
  assert.ok(renderArtifact(props, 4).every((line) => [...line].length <= 4));
  assert.deepEqual(renderArtifact(props, 1), []);
});

test("rejects unexpected roots, components, dynamic props and terminal escapes", () => {
  for (const change of [
    (spec: any) => { spec.root = "missing"; },
    (spec: any) => { spec.elements.dashboard.type = "Unknown"; },
    (spec: any) => { spec.elements.dashboard.props.progress = { $state: "/progress" }; },
    (spec: any) => { spec.elements.dashboard.props.title = "\x1b[2J"; },
  ]) {
    const spec = structuredClone(fixture);
    change(spec);
    assert.throws(() => parseArtifact(JSON.stringify(spec)));
  }
});

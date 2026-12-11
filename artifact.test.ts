import assert from "node:assert/strict";
import test from "node:test";
import { demo, parseArtifact, renderArtifact } from "./artifact.ts";

test("renders a validated dashboard off-screen at normal and narrow widths", () => {
  const props = parseArtifact(JSON.stringify(demo));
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
    const spec = structuredClone(demo);
    change(spec);
    assert.throws(() => parseArtifact(JSON.stringify(spec)));
  }
});

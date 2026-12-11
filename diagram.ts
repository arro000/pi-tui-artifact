import { createCells, drawBox, rowText, setCell, widthOf, wrap, write } from "tui";

type Edge = { from: string; to: string; label?: string };
type Diagram = { nodes?: { id: string; label: string }[]; edges: Edge[] };

function layer(graph: Map<string, string>, edges: Edge[]) {
  const incoming = new Map(Array.from(graph.keys(), (id) => [id, 0]));
  const outgoing = new Map(Array.from(graph.keys(), (id) => [id, [] as Edge[]]));
  for (const edge of edges) {
    incoming.set(edge.to, incoming.get(edge.to)! + 1);
    outgoing.get(edge.from)!.push(edge);
  }
  const layers: string[][] = [];
  const ranks = new Map<string, number>();
  let ready = Array.from(graph.keys()).filter((id) => incoming.get(id) === 0);
  while (ready.length) {
    const next: string[] = [];
    for (const id of ready) {
      ranks.set(id, layers.length);
      for (const edge of outgoing.get(id)!) {
        const count = incoming.get(edge.to)! - 1;
        incoming.set(edge.to, count);
        if (count === 0) next.push(edge.to);
      }
    }
    layers.push(ready);
    ready = next;
  }
  // shortcut: route adjacent layers only; use the text view for cycles and long jumps until a general edge router is needed.
  if (ranks.size !== graph.size || edges.some(({ from, to }) => ranks.get(to)! - ranks.get(from)! !== 1)) return;
  return { layers, ranks };
}

const UP = 1, DOWN = 2, LEFT = 4, RIGHT = 8;
const connectors = " │││─┘┐┤─└┌├─┴┬┼";

function drawGraph(graph: Map<string, string>, edges: Edge[], width: number) {
  const layout = layer(graph, edges);
  if (!layout || width < 24) return;
  const { layers, ranks } = layout;
  const labelWidth = Math.max(0, ...edges.map((edge) => widthOf(edge.label ?? "")));
  const usable = labelWidth ? width - labelWidth - 2 : width;
  const centers = new Map<string, number>();
  for (const ids of layers) {
    const slot = Math.floor(usable / ids.length);
    if (ids.some((id) => widthOf(graph.get(id)!) + 5 > slot)) return;
    ids.forEach((id, i) => centers.set(id, slot * i + Math.floor(slot / 2)));
  }
  const bands = layers.map((_, i) => edges.filter((edge) => ranks.get(edge.from) === i));
  const sources = new Set(edges.map((edge) => edge.from));
  const destinations = new Set(edges.map((edge) => edge.to));
  const cells = createCells(width, layers.length * 3 + edges.length + layers.length - 1);
  let top = 0;
  for (const [rank, ids] of layers.entries()) {
    for (const id of ids) {
      const label = graph.get(id)!;
      const columns = widthOf(label) + 4;
      const x = centers.get(id)! - Math.floor(columns / 2);
      drawBox(cells, { x, y: top, columns, rows: 3 });
      write(cells, x + 2, top + 1, label);
      if (destinations.has(id)) write(cells, centers.get(id)!, top, "┴");
      if (sources.has(id)) write(cells, centers.get(id)!, top + 2, "┬");
    }
    top += 3;
    const band = bands[rank];
    if (!band.length) continue;
    const paths = Array.from({ length: band.length }, () => new Uint8Array(usable));
    const ports = new Map<number, string>();
    // Only branches from the same source or merges into the same target may share a cell.
    function mark(row: number, x: number, bits: number, port: string) {
      const cell = row * usable + x;
      const owner = ports.get(cell);
      if (owner !== undefined && owner !== port) return false;
      ports.set(cell, port);
      paths[row][x] |= bits;
      return true;
    }
    const targets = new Set<number>();
    for (const [i, { from, to, label }] of band.entries()) {
      const x = centers.get(from)!;
      const end = centers.get(to)!;
      const source = `from:${from}`;
      const target = `to:${to}`;
      for (let row = 0; row < i; row++) if (!mark(row, x, UP | DOWN, source)) return;
      for (let row = i + 1; row < band.length; row++) if (!mark(row, end, UP | DOWN, target)) return;
      if (x === end) {
        if (!mark(i, x, UP | DOWN, `edge:${i}`)) return;
      } else {
        if (!mark(i, x, UP | (x < end ? RIGHT : LEFT), source)) return;
        if (!mark(i, end, DOWN | (x < end ? LEFT : RIGHT), target)) return;
        for (let col = Math.min(x, end) + 1; col < Math.max(x, end); col++) {
          if (!mark(i, col, LEFT | RIGHT, `edge:${i}`)) return;
        }
      }
      if (label) write(cells, usable + 2, top + i, label);
      targets.add(end);
    }
    paths.forEach((line, i) => line.forEach((mask, x) => {
      if (mask) setCell(cells, x, top + i, connectors.charCodeAt(mask));
    }));
    top += band.length;
    for (const x of targets) write(cells, x, top, "▼");
    top++;
  }
  return Array.from({ length: cells.rows }, (_, y) => rowText(cells, y).trimEnd());
}

function quoted(label: string) {
  // Escapes make whitespace that a terminal wrap can eat visible instead.
  return JSON.stringify(label).replace(/ {2,}|(?<=") | (?=")|[^\S ]/gu, (spaces) =>
    Array.from(spaces, (space) => `\\u${space.charCodeAt(0).toString(16).padStart(4, "0")}`).join(""));
}

export function diagramLines({ nodes, edges }: Diagram, width: number) {
  const graph = new Map(nodes?.map(({ id, label }) => [id, label])
    ?? edges.flatMap(({ from, to }) => [[from, from], [to, to]]));
  if (new Set(graph.values()).size !== graph.size) {
    // Number every node so even an arbitrary label that looks like an alias cannot collide.
    const labels = Array.from(graph.values());
    let index = 0;
    for (const [id, label] of graph) {
      const repeated = labels.indexOf(label) !== labels.lastIndexOf(label);
      graph.set(id, `${++index}. ${label}${repeated ? ` [${id}]` : ""}`);
    }
  }
  const drawing = drawGraph(graph, edges, width);
  if (drawing) return drawing;
  const refs = new Map(Array.from(graph, ([id, label], i) => [id, `[${i + 1}] ${quoted(label)}`]));
  const connected = new Set(edges.flatMap(({ from, to }) => [from, to]));
  return [
    ...edges.map(({ from, to, label }) => `${refs.get(from)} → ${refs.get(to)}${label ? `  ·  ${quoted(label)}` : ""}`),
    ...Array.from(refs).filter(([id]) => !connected.has(id)).map(([, ref]) => ref),
  ].flatMap((line) => wrap(line, width));
}

<div align="center">
  <h1>Pi TUI Artifact</h1>
  <p><strong>A Pi extension that turns JSON into dashboards and interactive workspaces inside your terminal.</strong></p>

  [![Pi 1.9.1](https://img.shields.io/badge/Pi-tested%20with%201.9.1-4338CA?style=flat-square)](#requirements)
  [![Node.js 24+](https://img.shields.io/badge/Node.js-24%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)](#requirements)
  [![MIT License](https://img.shields.io/badge/license-MIT-A8FF60?style=flat-square&labelColor=17162F)](LICENSE)
</div>

## Why Pi TUI Artifact?

Architecture diagrams, tables, and logs can get buried in a long Pi conversation. Artifacts keep a compact preview in the transcript and let you reopen a workspace to inspect it without leaving Pi.

## Highlights

- **Responsive layouts**: put one widget on a page or arrange two to four panels in rows or columns. Side-by-side panels stack on narrow terminals.
- **Readable diagrams**: automatically draw supported graphs and fall back to a labeled edge list when they cannot be drawn clearly.
- **Keyboard interaction**: switch pages, scroll logs, and interact with form controls without a mouse.
- **Reopen from the transcript**: browse workspaces from the current conversation branch, newest first.

## Requirements

- Node.js 24+ and npm
- [Pi](https://github.com/earendil-works/pi), tested with `@earendil-works/pi-coding-agent` 1.9.1

## Quick Start

```sh
git clone https://github.com/arro000/pi-tui-artifact.git
cd pi-tui-artifact
npm ci
pi -e ./index.ts
```

If Pi isn't installed, use `npm exec --package=@earendil-works/pi-coding-agent@1.9.1 -- pi -e ./index.ts` instead of the last line.

To keep the extension enabled, run `pi install .` from the repository after `npm ci`, then restart Pi or use `/reload`.

Ask Pi: “Explain how a four-stroke gasoline engine works in an interactive artifact and open it when you're done.”

Use **`/artifact-open [number]`** to reopen a workspace from the current branch; `1` is the latest and can be omitted.

- **Ctrl+← / Ctrl+→** switches pages. **Tab / Shift+Tab** moves focus between panels; **▶** marks the focused panel.
- **Arrows / Enter / Space** interact with the focused widget. **Home / End** jumps to the start or end of scrollable content.
- **Alt+↑ / Alt+↓** scrolls the page. **Esc** dismisses an open menu or dialog, or returns to the transcript. **F10** closes the workspace directly.

## Artifact Specs

The `show_artifact` tool takes a JSON string in `spec`. For a `Workspace`, the agent can pass `open: true` to open a modal after the answer finishes in interactive Pi. If several workspaces request it in the same response, only the last one opens. Without `open: true`, or for a `Dashboard`, the artifact stays in the transcript. Closing a modal leaves the preview where it was.

Here's a small workspace spec:

```json
{
  "root": "workspace",
  "elements": {
    "workspace": {
      "type": "Workspace",
      "props": {
        "title": "Architecture",
        "pages": [{
          "title": "Overview",
          "layout": "columns",
          "panels": [
            {
              "title": "Flow",
              "widget": {
                "type": "Diagram",
                "nodes": [{"id": "pi", "label": "Pi"}, {"id": "render", "label": "Renderer"}],
                "edges": [{"from": "pi", "to": "render", "label": "JSON spec"}]
              }
            },
            {
              "title": "Notes",
              "widget": {"type": "Markdown", "text": "Pi owns the **terminal**."}
            }
          ]
        }]
      }
    }
  }
}
```

Use `{title, widget}` for a single-widget page or `{title, layout, panels}` for multiple panels. For diagrams, node IDs must be unique and edges must refer to existing nodes. If `nodes` is omitted, edge endpoints serve as both IDs and labels. See [the schema](workspace.ts) for supported widgets and validation rules.

A `Stepper` keeps a sequence on one page. Pass 2–12 steps, each with a `title`, Markdown `text`, and optional `pixels` (`#` for drawn pixels, `.` for empty pixels):

```json
{
  "type": "Stepper",
  "steps": [
    {"title": "Intake", "text": "The piston moves down.", "pixels": ["#..#", "#..#", "####"]},
    {"title": "Compression", "text": "The piston moves up.", "pixels": ["#..#", "####", "#..#"]}
  ]
}
```

In the modal, use **← / →** on the step header to change frames. **Tab** moves focus to the explanation so you can scroll it; **Ctrl+← / Ctrl+→** still changes workspace pages.

## Privacy And Limits

- Specs are validated and size-limited. They describe widgets, not executable commands. Image widgets accept inline RGB pixels, not network URLs or file paths.
- Pi stores the original spec as a custom entry in the local session, outside model context. Treat saved specs as session data and avoid putting secrets in them.
- Widget edits and selections are temporary: closing and reopening a workspace resets them. Pi only writes a new session to disk after the conversation has started.

## Development

From the repository root, after `npm ci`:

```sh
npm test
python3 scripts/smoke-tui.py
```

The smoke test needs Python 3, a Unix PTY, and `pi` on your `PATH`. It exercises Pi in fullscreen and regular modes using temporary sessions and an in-process model fixture. It does not contact a model provider.

- [`index.ts`](index.ts) integrates commands, tools, and transcript previews with Pi.
- [`artifact.ts`](artifact.ts) renders dashboards; [`workspace.ts`](workspace.ts) and [`diagram.ts`](diagram.ts) handle layouts, widgets, and diagrams.

## License

Pi TUI Artifact is available under the [MIT License](LICENSE). Dependencies retain their own licenses.

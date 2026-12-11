import type { Workspace } from "../workspace.ts";

export const widgetFixture = {
  root: "workspace",
  elements: { workspace: { type: "Workspace", props: {
    title: "Architettura di Pi TUI Artifact",
    pages: [
      { title: "Flusso", widget: { type: "Diagram", edges: [
        { from: "Spec in ingresso", to: "Validazione", label: "spec JSON" },
        { from: "Validazione", to: "Sessione Pi", label: "appendEntry" },
        { from: "Sessione Pi", to: "Renderer locale", label: "spec salvata" },
        { from: "Renderer locale", to: "Transcript Pi", label: "righe di testo" },
      ] } },
      { title: "Moduli", widget: { type: "Tree", items: [
        { label: "Estensione" }, { label: "index.ts – integrazione con Pi", parent: 0 },
        { label: "artifact.ts – dashboard originale", parent: 0 },
        { label: "workspace.ts – componenti e rendering", parent: 0 },
      ] } },
      { title: "Responsabilità", widget: { type: "Table", columns: ["Parte", "Responsabilità"], rows: [
        ["Pi", "Terminale, input e sessione"], ["Estensione", "Validazione e rendering"], ["tui", "Widget off-screen"],
      ] } },
      { title: "Decisioni", widget: { type: "Markdown", text: "# Sessione\n\n- Si salva la **spec**, non il disegno.\n- La spec salvata non torna nel contesto LLM.\n- I controlli cambiano solo lo stato locale della vista." } },
      { title: "Testo", widget: { type: "Text", text: "Pi gestisce il terminale.\nI widget vivono su uno schermo virtuale." } },
      { title: "Grafico", widget: { type: "Chart", series: [[8, 24, 55, 37, 65, 92]] } },
      { title: "Progresso", widget: { type: "Meter", value: 72 } },
      { title: "Storico", widget: { type: "Sparkline", values: [12, 21, 18, 35, 44, 58, 49, 72] } },
      { title: "Canvas", widget: { type: "PixelArt", pixels: [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."] } },
      { title: "Bitmap", widget: { type: "Image", width: 4, height: 4, rgb: "26a69a".repeat(4) + "ffca28".repeat(8) + "5c6bc0".repeat(4) } },
      { title: "Log", widget: { type: "ScrollArea", lines: Array.from({ length: 25 }, (_, i) => `Evento ${i + 1} · rendering locale`) } },
      { title: "Lista", widget: { type: "Listbox", options: ["Pi", "Estensione", "tui"] } },
      { title: "Selezione", widget: { type: "Select", options: ["Pi", "Estensione", "tui"] } },
      { title: "Radio", widget: { type: "RadioGroup", options: ["Statico", "Interattivo"] } },
      { title: "Checklist", widget: { type: "CheckboxGroup", options: ["Spec validata", "Artifact salvato", "Vista aperta"] } },
      { title: "Schede", widget: { type: "Tabs", options: ["Flusso", "Dati", "Rendering"] } },
      { title: "Input", widget: { type: "Input", value: "Modifica questo testo" } },
      { title: "Note", widget: { type: "Textarea", value: "Scrivi qui.\nLe modifiche sono temporanee." } },
      { title: "Slider", widget: { type: "Slider", value: 72 } },
      { title: "Interruttore", widget: { type: "Switch", checked: false } },
      { title: "Mostra messaggio", widget: { type: "Button", message: "Nessuna azione esterna è stata eseguita." } },
      { title: "Apri dialogo", widget: { type: "Dialog", message: "Questo dialogo è locale. Premi Esc per chiuderlo." } },
    ],
  } satisfies Workspace } },
};

const architecture = {
  type: "Diagram" as const,
  nodes: [
    { id: "source", label: "Spec JSON" }, { id: "catalog", label: "Catalogo" },
    { id: "zod", label: "Zod" }, { id: "pi", label: "Sessione Pi" }, { id: "view", label: "Renderer" },
  ],
  edges: [
    { from: "source", to: "catalog", label: "Dashboard" }, { from: "source", to: "zod", label: "Workspace" },
    { from: "catalog", to: "pi", label: "appendEntry" }, { from: "zod", to: "pi", label: "appendEntry" },
    { from: "pi", to: "view", label: "spec" },
  ],
};

export const layoutFixture = {
  root: "workspace",
  elements: { workspace: { type: "Workspace", props: {
    title: "Architettura interattiva",
    pages: [
      { title: "Panoramica", layout: "columns", panels: [
        { title: "Pipeline", widget: architecture },
        { title: "Decisioni", widget: { type: "Markdown", text: "# Sessione\n\nSi salva la **spec**, non il disegno. Pi possiede il terminale; la libreria disegna fuori schermo." } },
      ] },
      { title: "Prova tastiera", layout: "rows", panels: [
        { title: "Appunti", widget: { type: "Input", value: "Nota locale" } },
        { title: "Controlli", widget: { type: "CheckboxGroup", options: ["Spec validata", "Anteprima verificata"] } },
        { title: "Log", widget: { type: "ScrollArea", lines: Array.from({ length: 10 }, (_, i) => `Evento ${i + 1}`) } },
      ] },
      { title: "Diagramma completo", widget: architecture },
      { title: "Sequenza", widget: { type: "Stepper", steps: [
        { title: "Ingresso", text: "La spec entra nel parser.", pixels: ["#."] },
        { title: "Uscita", text: "Il workspace viene mostrato.", pixels: [".#"] },
      ] } },
    ],
  } satisfies Workspace } },
};

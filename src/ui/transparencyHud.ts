import type { SceneSpec } from "../config/schema";
import type { PerceptionDiagnostics } from "../perception/loop";
import type { SpecStore } from "../state/specStore";

export interface HudRow { label: string; proposed: string; committed: string; changed: boolean; }
export interface HudView {
  state: "ACTIVE" | "HOLD" | "MANUAL";
  reason: string;
  tier: string;
  confidencePct: number;
  applied: boolean;
  rows: HudRow[];
  notes: readonly string[];
}

const n2 = (value: number): string => value.toFixed(2);
const deg = (value: number): string => `${Math.round(value)}°`;
const bpm = (value: number): string => `${Math.round(value)}`;

/** Pure: turns one perception cycle + the committed scene into a display model for the transparency panel. */
export function buildHudView(diag: PerceptionDiagnostics | null, committed: Readonly<SceneSpec>, notes: readonly string[]): HudView {
  const proposal = diag?.proposal ?? null;
  const field = (label: string, format: (spec: Readonly<SceneSpec>) => string): HudRow => {
    const committedText = format(committed);
    const proposedText = proposal ? format(proposal) : "—";
    return { label, proposed: proposedText, committed: committedText, changed: proposal !== null && proposedText !== committedText };
  };
  return {
    state: diag ? diag.state : "MANUAL",
    reason: diag ? diag.reason : "You are steering. The model is not proposing.",
    tier: diag ? diag.tier : "—",
    confidencePct: diag ? Math.round(Math.max(0, Math.min(1, diag.confidence)) * 100) : 0,
    applied: diag ? diag.applied : false,
    rows: [
      field("valence", (s) => n2(s.mood.valence)),
      field("arousal", (s) => n2(s.mood.arousal)),
      field("tempo", (s) => `${bpm(s.music.bpm)} bpm`),
      field("density", (s) => n2(s.music.density)),
      field("brightness", (s) => n2(s.music.brightness)),
      field("hue", (s) => deg(s.light.hue))
    ],
    notes
  };
}

/**
 * Renders the perception→guardrail→commit pipeline live: what the model PROPOSED versus what the
 * engine COMMITTED, its ACTIVE/HOLD state, confidence, and the guardrail decisions. Makes the
 * "model proposes, rules dispose, the engine holds" thesis visible.
 */
export class TransparencyHud {
  private latest: PerceptionDiagnostics | null = null;

  constructor(private readonly root: HTMLElement, private readonly store: SpecStore) {}

  record(diagnostics: PerceptionDiagnostics): void { this.latest = diagnostics; }
  reset(): void { this.latest = null; }

  render(): void {
    const view = buildHudView(this.latest, this.store.current, this.store.notes);
    this.root.replaceChildren(this.header(view), this.table(view), this.footer(view));
  }

  private header(view: HudView): HTMLElement {
    const badge = el("span", "hud-badge", view.state);
    badge.dataset.state = view.state;
    const tier = el("span", "hud-tier", view.state === "MANUAL" ? "manual" : `tier ${view.tier}`);
    const meter = el("div", "hud-meter");
    const fill = el("div", "hud-meter-fill");
    fill.style.width = `${view.confidencePct}%`;
    meter.append(fill);
    const confidence = el("span", "hud-confidence", view.state === "MANUAL" ? "" : `confidence ${view.confidencePct}%`);
    const head = el("div", "hud-head");
    head.append(badge, tier);
    const row = el("div", "hud-confidence-row");
    row.append(meter, confidence);
    const wrap = el("div", "hud-header");
    wrap.append(head, el("p", "hud-reason", view.reason), row);
    return wrap;
  }

  private table(view: HudView): HTMLElement {
    const table = el("div", "hud-table");
    const heading = el("div", "hud-trow hud-thead");
    heading.append(el("span", "hud-cell", "field"), el("span", "hud-cell", "proposed"), el("span", "hud-cell", "committed"));
    table.append(heading);
    for (const r of view.rows) {
      const tr = el("div", "hud-trow");
      if (r.changed) tr.dataset.changed = "true";
      tr.append(el("span", "hud-cell hud-field", r.label), el("span", "hud-cell", r.proposed), el("span", "hud-cell", r.committed));
      table.append(tr);
    }
    return table;
  }

  private footer(view: HudView): HTMLElement {
    const footer = el("div", "hud-footer");
    if (view.notes.length) for (const note of view.notes) footer.append(el("p", "hud-note", `⛩ ${note}`));
    else footer.append(el("p", "hud-note", view.applied ? "✓ proposal accepted and eased in" : "held — last committed scene retained"));
    return footer;
  }
}

function el(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

import { FONT_FACES } from './font-faces';

/**
 * Local stand-in for WS1's tokens (app/design/v2/tokens.css).
 * Values are the WATERLINE OKLCH set. When those custom properties exist
 * on the page, the var() fallbacks pick them up.
 */
export const TRUST_CSS = `${FONT_FACES}
.wl {
  --abyss: var(--wl-abyss, oklch(0.115 0.012 255));
  --sea: var(--wl-sea, oklch(0.145 0.014 255));
  --surface-1: var(--wl-surface-1, oklch(0.175 0.012 255));
  --surface-2: var(--wl-surface-2, oklch(0.21 0.012 255));
  --hairline: oklch(1 0 0 / 0.07);
  --hairline-strong: oklch(1 0 0 / 0.12);
  --text-1: oklch(0.96 0.005 255);
  --text-2: oklch(0.74 0.01 255);
  --text-3: oklch(0.56 0.012 255);
  --lumen: oklch(0.92 0.06 205);
  --ember: oklch(0.80 0.14 62);
  --gold: oklch(0.84 0.12 85);
  --hatch: repeating-linear-gradient(135deg, oklch(1 0 0 / 0.16) 0 1px, transparent 1px 6px);
  color: var(--text-1);
  background:
    radial-gradient(90% 40% at 18% 0%, oklch(0.2 0.02 250 / 0.45), transparent 60%),
    var(--abyss);
  font-family: "Geist Sans", "Geist", sans-serif;
  font-weight: 400;
  min-height: 100%;
  box-sizing: border-box;
}
.wl, .wl * { box-sizing: border-box; }
.wl button {
  appearance: none;
  background: none;
  border: 0;
  color: inherit;
  font: inherit;
  padding: 0;
  margin: 0;
  text-align: inherit;
  cursor: pointer;
}
.wl button:focus-visible {
  outline: 2px solid var(--lumen);
  outline-offset: 3px;
}
.wl-phone {
  width: 393px;
  min-height: 852px;
  padding: 59px 20px 34px;
}
.wl-desktop {
  width: 1440px;
  min-height: 900px;
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr) 360px;
  gap: 24px;
  padding: 24px 24px 24px 0;
}
.wl-rail {
  display: flex;
  flex-direction: column;
  gap: 22px;
  padding: 8px 0 0 18px;
  color: var(--text-3);
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 11px;
  letter-spacing: 0.06em;
}
.wl-rail span[data-active="true"] {
  color: var(--text-1);
  box-shadow: inset 2px 0 0 var(--lumen);
  padding-left: 8px;
}
.wl-kicker, .wl-micro {
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 11px;
  line-height: 14px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-2);
}
.wl-kicker {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 28px;
}
.wl-kicker b { font-weight: 500; color: var(--text-2); }
.wl-nav-btn { display: block; width: 100%; text-align: left; }
.wl-nav {
  font-family: "Geist Mono", ui-monospace, monospace;
  font-weight: 500;
  font-size: 56px;
  line-height: 56px;
  letter-spacing: -0.045em;
  font-variant-numeric: tabular-nums;
}
.wl-desktop .wl-nav { font-size: 72px; line-height: 72px; }
.wl-sub {
  display: flex;
  gap: 18px;
  margin-top: 12px;
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 15px;
  line-height: 22px;
  font-variant-numeric: tabular-nums;
}
.wl-loss { color: var(--ember); }
.wl-gain { color: var(--lumen); }
.wl-flat { color: var(--text-1); }
.wl-dim { color: var(--text-2); }
.wl-since {
  margin: 22px 0 0;
  padding: 12px 0;
  border-top: 1px solid var(--hairline);
  border-bottom: 1px solid var(--hairline);
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 13px;
  line-height: 18px;
  color: var(--text-2);
  letter-spacing: 0;
  text-transform: none;
}
.wl-day { margin-top: 22px; }
.wl-day h2 {
  margin: 0 0 10px;
  font-family: "Instrument Serif", "Times New Roman", serif;
  font-size: 22px;
  font-weight: 400;
  letter-spacing: -0.02em;
  color: var(--text-1);
}
.wl-row {
  display: grid;
  grid-template-columns: 92px minmax(88px, max-content) minmax(0, 1fr);
  column-gap: 14px;
  align-items: baseline;
  min-height: 26px;
  border-top: 1px solid var(--hairline);
  padding: 6px 0;
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 13px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
}
.wl-row span:first-child { color: var(--text-3); letter-spacing: 0.04em; text-transform: uppercase; font-size: 11px; }
.wl-row span:nth-child(2) { white-space: nowrap; }
.wl-row span:last-child { color: var(--text-3); text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wl-shore {
  display: flex;
  align-items: center;
  gap: 0;
  margin-top: 26px;
  padding-top: 8px;
  border-top: 1px solid var(--hairline-strong);
}
.wl-summary {
  margin-left: 14px;
  align-self: center;
  color: var(--text-2);
}
.wl-lamp {
  width: 28px;
  display: flex;
  justify-content: center;
}
.wl-dark { margin: 8px 0 0; min-height: 14px; }
.wl-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--lumen);
  opacity: 0.32;
}
.wl-lamp[data-lamp-state="broken"] .wl-dot {
  opacity: 1;
  background: var(--ember);
  box-shadow: 0 0 8px oklch(0.8 0.14 62 / 0.65);
}
.wl-lamp[data-lamp-state="no_signal"] .wl-dot {
  width: 11px;
  height: 11px;
  border-radius: 2px;
  opacity: 1;
  background: var(--hatch), var(--surface-2);
}
.wl-lamp small {
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-2);
}
.wl-lamp[data-lamp-state="held"] small { display: none; }
.wl-desk-lamps { display: flex; flex-direction: column; gap: 0; margin-top: 8px; }
.wl-desk-lamp {
  display: grid;
  grid-template-columns: 16px 1fr auto;
  gap: 8px;
  align-items: center;
  width: 100%;
  min-height: 28px;
  color: var(--text-2);
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.wl-desk-lamp[data-lamp-state="held"] { color: var(--text-3); }
.wl-desk-lamp[data-lamp-state="broken"] { color: var(--ember); }
.wl-desk-lamp[data-lamp-state="no_signal"] {
  background: var(--hatch);
  color: var(--text-1);
}
.wl-desk-lamp .wl-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--lumen);
  opacity: 0.32;
}
.wl-desk-lamp[data-lamp-state="broken"] .wl-dot {
  opacity: 1;
  background: var(--ember);
}
.wl-desk-lamp[data-lamp-state="no_signal"] .wl-dot {
  width: 11px;
  height: 11px;
  border-radius: 2px;
  opacity: 1;
  background: var(--hatch), var(--surface-2);
}
.wl-voice { margin-top: 22px; display: flex; flex-direction: column; gap: 14px; }
.wl-voice article {
  display: grid;
  grid-template-columns: 16px 1fr;
  gap: 8px;
  font-family: "Instrument Serif", "Times New Roman", serif;
  font-size: 19px;
  line-height: 26px;
  letter-spacing: -0.005em;
  color: var(--text-1);
}
.wl-desktop .wl-voice article { font-size: 20px; line-height: 28px; }
.wl-voice i {
  font-style: normal;
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 12px;
  color: var(--lumen);
  padding-top: 6px;
}
.wl-voice time {
  display: block;
  margin-top: 2px;
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 11px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-3);
}
.wl-voice p {
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.wl-letter {
  margin-top: 18px;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding-top: 12px;
  border-top: 1px solid var(--hairline);
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 13px;
  color: var(--text-2);
}
.wl-card {
  margin-top: 18px;
  padding: 16px 16px 14px;
  border-radius: 14px;
  background: color-mix(in oklch, var(--surface-1) 62%, transparent);
  border: 1px solid var(--hairline-strong);
  box-shadow: inset 0 1px 0 oklch(1 0 0 / 0.14), 0 8px 24px oklch(0 0 0 / 0.35);
  backdrop-filter: blur(20px) saturate(140%);
  position: relative;
  overflow: hidden;
  animation: wl-reveal 280ms cubic-bezier(0.16, 1, 0.3, 1);
}
.wl-card::before {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(80% 40% at var(--light-x, 12%) 0%, oklch(1 0 0 / 0.16), transparent 55%);
  pointer-events: none;
}
.wl-card header, .wl-card dl { position: relative; }
.wl-card header {
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 11px;
  letter-spacing: 0.02em;
  text-transform: none;
  color: var(--text-3);
}
.wl-card strong {
  display: block;
  margin: 6px 0 12px;
  font-family: "Geist Mono", ui-monospace, monospace;
  font-weight: 500;
  font-size: 22px;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}
.wl-card dl { margin: 0; display: grid; gap: 6px; }
.wl-card div { display: grid; grid-template-columns: 72px 1fr; gap: 8px; }
.wl-card dt {
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-3);
}
.wl-card dd { margin: 0; font-family: "Geist Mono", ui-monospace, monospace; font-size: 13px; color: var(--text-1); }
.wl-hatch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 22px;
  padding: 0 6px;
  background: var(--hatch);
  color: var(--text-2);
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 11px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.wl-side h2 {
  margin: 8px 0 0;
  font-family: "Geist Mono", ui-monospace, monospace;
  font-size: 11px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  font-weight: 500;
  color: var(--text-2);
  display: flex;
  justify-content: space-between;
}
.wl-hold {
  margin-top: 18px;
  color: var(--text-3);
}
@keyframes wl-reveal {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
}
@media (prefers-reduced-motion: reduce) {
  .wl-card { animation: wl-fade 150ms linear; }
  @keyframes wl-fade { from { opacity: 0; } to { opacity: 1; } }
}
`;

// Generates the Application/LLM layer security research slide deck (.pptx)
const pptxgen = require("pptxgenjs");
const path = require("path");

const OUT = process.argv[2];

// ---- Palette (Midnight Executive, security-themed) ----
const NAVY = "1E2761";     // dominant dark
const NAVY2 = "2A3576";    // lighter navy for cards on dark
const ICE = "CADCFC";      // cool accent
const WHITE = "FFFFFF";
const LIGHT = "F4F6FB";    // light content bg (not cream)
const CARD = "FFFFFF";
const INK = "1A1F3A";      // dark text
const MUTED = "5B6478";    // muted text
const GREEN = "2E7D5B";    // strength / pass
const AMBER = "B5700A";    // gap / finding (AA on white)
const RED = "A4232B";      // higher-severity accent

const HEAD = "Cambria";
const BODY = "Calibri";

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5
pres.author = "AWolf89";
pres.title = "Security Research — Application/LLM Layer";

const W = 13.33, H = 7.5, M = 0.6;

function tb(slide, text, opts) {
  slide.addText(text, Object.assign({ isTextBox: true }, opts));
}
function card(slide, x, y, w, h, fill) {
  slide.addShape(pres.ShapeType.roundRect, {
    x, y, w, h, rectRadius: 0.08,
    fill: { color: fill || CARD },
    line: { type: "none" },
    shadow: { type: "outer", color: "9AA3B8", blur: 6, offset: 2, angle: 90, opacity: 0.35 },
  });
}
function circleNum(slide, x, y, d, n, fill, txtcolor) {
  slide.addShape(pres.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color: fill }, line: { type: "none" } });
  tb(slide, String(n), { x, y, w: d, h: d, align: "center", valign: "middle", margin: 0,
    fontFace: HEAD, fontSize: 18, bold: true, color: txtcolor || WHITE });
}

// ---------- Slide 1: Title (dark) ----------
let s = pres.addSlide();
s.background = { color: NAVY };
s.addShape(pres.ShapeType.ellipse, { x: 10.3, y: -1.6, w: 4.6, h: 4.6, fill: { color: NAVY2 }, line: { type: "none" } });
s.addShape(pres.ShapeType.ellipse, { x: 11.6, y: 4.9, w: 3.2, h: 3.2, fill: { color: NAVY2 }, line: { type: "none" } });
tb(s, "SECURITY RESEARCH REPORT", { x: M, y: 1.5, w: 9, h: 0.5, fontFace: BODY, fontSize: 15, bold: true, color: ICE, charSpacing: 3 });
tb(s, "The Application / LLM Layer", { x: M, y: 2.1, w: 11, h: 1.1, fontFace: HEAD, fontSize: 46, bold: true, color: WHITE });
tb(s, "Penetration-test research on the broadest attack surface of the Career Evidence Agent", { x: M, y: 3.35, w: 10.5, h: 0.8, fontFace: BODY, fontSize: 18, color: ICE });
tb(s, "Career Evidence Agent  ·  Next.js 16 · Supabase · OpenRouter", { x: M, y: 5.9, w: 9, h: 0.4, fontFace: BODY, fontSize: 13, color: ICE });
tb(s, "AWolf89  ·  Week 6  ·  2026-12-06", { x: M, y: 6.3, w: 9, h: 0.4, fontFace: BODY, fontSize: 13, color: "9FB0E0" });

// ---------- Slide 2: Executive summary ----------
s = pres.addSlide();
s.background = { color: LIGHT };
tb(s, "The layer is well-hardened — the gaps are defense-in-depth", { x: M, y: 0.5, w: W - 2 * M, h: 0.7, fontFace: HEAD, fontSize: 28, bold: true, color: INK });
tb(s, "This layer authenticates, validates, talks to Postgres, and — uniquely — sends user and document text to an LLM and acts on the result. It carries both classic OWASP web risk and the newer LLM risks.", { x: M, y: 1.3, w: W - 2 * M, h: 0.7, fontFace: BODY, fontSize: 15, color: MUTED });

// strengths column
card(s, M, 2.2, 5.9, 4.6, CARD);
tb(s, "STRENGTHS", { x: M + 0.3, y: 2.4, w: 5.3, h: 0.4, fontFace: BODY, fontSize: 13, bold: true, color: GREEN, charSpacing: 2 });
tb(s, [
  { text: "Server-only API keys (no NEXT_PUBLIC secret)", options: { bullet: true, breakLine: true } },
  { text: "Explicit max_tokens, timeout, retry caps", options: { bullet: true, breakLine: true } },
  { text: "Zod structured output + defensive parse", options: { bullet: true, breakLine: true } },
  { text: "Untrusted text fenced before every model call", options: { bullet: true, breakLine: true } },
  { text: "Model output allow-listed in code, not trusted", options: { bullet: true, breakLine: true } },
  { text: "Open-redirect double-validated; no SSRF surface", options: { bullet: true } },
], { x: M + 0.3, y: 2.85, w: 5.3, h: 3.8, fontFace: BODY, fontSize: 13.5, color: INK, paraSpaceAfter: 8, bullet: { indent: 14 } });

// gaps column
card(s, M + 6.2, 2.2, 5.9, 4.6, CARD);
tb(s, "WEAK SPOTS (DEFENSE-IN-DEPTH)", { x: M + 6.5, y: 2.4, w: 5.3, h: 0.4, fontFace: BODY, fontSize: 13, bold: true, color: AMBER, charSpacing: 2 });
tb(s, [
  { text: "No HTTP security headers (CSP, HSTS, frame)", options: { bullet: true, breakLine: true } },
  { text: "IDOR protection delegated entirely to RLS", options: { bullet: true, breakLine: true } },
  { text: "No idempotency on cost-bearing LLM calls", options: { bullet: true, breakLine: true } },
  { text: "Residual prompt-injection via file / image text", options: { bullet: true, breakLine: true } },
  { text: "Host-header trust in OAuth callback origin", options: { bullet: true } },
], { x: M + 6.5, y: 2.85, w: 5.3, h: 3.8, fontFace: BODY, fontSize: 13.5, color: INK, paraSpaceAfter: 10, bullet: { indent: 14 } });

tb(s, "No live criticals found — a small set of hardening fixes, ranked by value-to-effort.", { x: M, y: 6.95, w: W - 2 * M, h: 0.4, fontFace: BODY, fontSize: 13, italic: true, color: MUTED });

// ---------- Slide 3: What the layer is ----------
s = pres.addSlide();
s.background = { color: WHITE };
tb(s, "What the Application / LLM layer is", { x: M, y: 0.5, w: W - 2 * M, h: 0.7, fontFace: HEAD, fontSize: 28, bold: true, color: INK });
tb(s, "Four kinds of component inside one Next.js deployable", { x: M, y: 1.2, w: W - 2 * M, h: 0.4, fontFace: BODY, fontSize: 15, color: MUTED });
const comps = [
  ["Route Handlers", "HTTP endpoints — OAuth code exchange and claims export", "src/app/**/route.ts"],
  ["Server Actions", "The mutation surface — auth, files, claims, projects, interview", "src/lib/**/actions.ts"],
  ["Agent FSMs", "Explicit state machines with human-in-the-loop gates", "src/lib/interview, orchestrator"],
  ["LLM Gateway", "Single server module every model + embedding call passes through", "src/lib/llm/"],
];
comps.forEach((c, i) => {
  const x = M + (i % 2) * 6.2, y = 2.0 + Math.floor(i / 2) * 2.35;
  card(s, x, y, 5.9, 2.0, LIGHT);
  circleNum(s, x + 0.35, y + 0.35, 0.6, i + 1, NAVY);
  tb(s, c[0], { x: x + 1.15, y: y + 0.32, w: 4.5, h: 0.45, fontFace: HEAD, fontSize: 18, bold: true, color: NAVY });
  tb(s, c[1], { x: x + 1.15, y: y + 0.82, w: 4.55, h: 0.7, fontFace: BODY, fontSize: 13, color: INK });
  tb(s, c[2], { x: x + 1.15, y: y + 1.5, w: 4.55, h: 0.35, fontFace: "Courier New", fontSize: 11, color: MUTED });
});

// ---------- Slide 4: Trust boundaries / data flow ----------
s = pres.addSlide();
s.background = { color: LIGHT };
tb(s, "Trust boundaries: three untrusted inputs converge on the model", { x: M, y: 0.5, w: W - 2 * M, h: 0.7, fontFace: HEAD, fontSize: 26, bold: true, color: INK });

const inputs = ["Browser form / URL params", "Uploaded file (PDF / DOCX)", "Image (vision read)"];
inputs.forEach((t, i) => {
  const y = 1.85 + i * 1.0;
  card(s, M, y, 3.5, 0.8, CARD);
  tb(s, t, { x: M + 0.2, y, w: 3.1, h: 0.8, valign: "middle", margin: 0, fontFace: BODY, fontSize: 12.5, bold: true, color: INK });
  s.addShape(pres.ShapeType.rightArrow, { x: M + 3.65, y: y + 0.28, w: 0.7, h: 0.24, fill: { color: NAVY }, line: { type: "none" } });
});
// gateway box
card(s, M + 4.6, 1.85, 3.3, 3.0, NAVY);
tb(s, "LLM GATEWAY", { x: M + 4.6, y: 2.05, w: 3.3, h: 0.4, align: "center", margin: 0, fontFace: BODY, fontSize: 12, bold: true, color: ICE, charSpacing: 2 });
tb(s, [
  { text: "wrapUntrusted() fences text", options: { bullet: true, breakLine: true } },
  { text: "runStructured + Zod parse", options: { bullet: true, breakLine: true } },
  { text: "max_tokens · timeout · retries", options: { bullet: true, breakLine: true } },
  { text: "output allow-listed in code", options: { bullet: true } },
], { x: M + 4.8, y: 2.5, w: 2.95, h: 2.2, fontFace: BODY, fontSize: 12, color: WHITE, paraSpaceAfter: 7, bullet: { indent: 12 } });
s.addShape(pres.ShapeType.rightArrow, { x: M + 8.05, y: 3.2, w: 0.7, h: 0.24, fill: { color: NAVY }, line: { type: "none" } });
// outputs
card(s, M + 9.0, 1.85, 3.1, 1.35, CARD);
tb(s, "OpenRouter model", { x: M + 9.2, y: 2.0, w: 2.7, h: 0.4, fontFace: HEAD, fontSize: 15, bold: true, color: NAVY });
tb(s, "Fixed base URL; output treated as untrusted", { x: M + 9.2, y: 2.42, w: 2.7, h: 0.7, fontFace: BODY, fontSize: 11.5, color: MUTED });
card(s, M + 9.0, 3.5, 3.1, 1.35, CARD);
tb(s, "Postgres (RLS)", { x: M + 9.2, y: 3.65, w: 2.7, h: 0.4, fontFace: HEAD, fontSize: 15, bold: true, color: NAVY });
tb(s, "Per-user rows via auth.uid()", { x: M + 9.2, y: 4.07, w: 2.7, h: 0.6, fontFace: BODY, fontSize: 11.5, color: MUTED });

card(s, M, 5.3, W - 2 * M, 1.4, NAVY2);
tb(s, "The key design decision", { x: M + 0.35, y: 5.45, w: 5, h: 0.4, fontFace: BODY, fontSize: 13, bold: true, color: ICE, charSpacing: 1 });
tb(s, "Model output is treated as untrusted input — validated with Zod, and where it names database entities, re-checked against a code-side allow-list. The model cannot invent an id that reaches the database.", { x: M + 0.35, y: 5.85, w: W - 2 * M - 0.7, h: 0.8, fontFace: BODY, fontSize: 14.5, color: WHITE });

// ---------- Slide 5: Classic web attacks ----------
s = pres.addSlide();
s.background = { color: WHITE };
tb(s, "Classic web attacks (OWASP Top 10, 2021)", { x: M, y: 0.5, w: W - 2 * M, h: 0.7, fontFace: HEAD, fontSize: 28, bold: true, color: INK });
const web = [
  ["A01 · Broken Access Control / IDOR", "Actions filter by row id only; tenant isolation is 100% Postgres RLS. One bad policy = cross-tenant IDOR.", AMBER],
  ["A05 · Security Misconfiguration", "No CSP, HSTS, X-Frame-Options, nosniff, or Referrer-Policy set in next.config.ts.", AMBER],
  ["A03 · Injection (SQL / XSS)", "No SQLi surface (parameterized SDK); React auto-escapes. Keep model text out of raw HTML.", GREEN],
  ["A10 · SSRF & Open Redirect", "No fetch to user URLs; OAuth redirect double-validated by safeNextPath().", GREEN],
];
web.forEach((c, i) => {
  const x = M + (i % 2) * 6.2, y = 1.9 + Math.floor(i / 2) * 2.4;
  card(s, x, y, 5.9, 2.1, LIGHT);
  s.addShape(pres.ShapeType.ellipse, { x: x + 0.3, y: y + 0.35, w: 0.22, h: 0.22, fill: { color: c[2] }, line: { type: "none" } });
  tb(s, c[0], { x: x + 0.65, y: y + 0.28, w: 5.0, h: 0.6, fontFace: HEAD, fontSize: 15.5, bold: true, color: NAVY });
  tb(s, c[1], { x: x + 0.3, y: y + 0.95, w: 5.35, h: 1.0, fontFace: BODY, fontSize: 13, color: INK });
});

// ---------- Slide 6: LLM attacks ----------
s = pres.addSlide();
s.background = { color: WHITE };
tb(s, "LLM-specific attacks (OWASP Top 10 for LLM Apps)", { x: M, y: 0.5, w: W - 2 * M, h: 0.7, fontFace: HEAD, fontSize: 26, bold: true, color: INK });
const llm = [
  ["LLM01 · Prompt Injection", "File + image text flow into prompts. wrapUntrusted + allow-list mitigate; residual steering of free-text output.", AMBER],
  ["LLM02 · Insecure Output Handling", "Strong: fences stripped, JSON.parse, Zod safeParse, ≤2 self-correction turns, typed errors.", GREEN],
  ["LLM04 · Denial of Wallet / DoS", "Caps present, but no idempotency key — a double-submit duplicates OpenRouter spend.", AMBER],
  ["LLM08 · Excessive Agency", "Strong: a save is reachable only after an explicit human accept (HITL gate, ADR-0013).", GREEN],
];
llm.forEach((c, i) => {
  const x = M + (i % 2) * 6.2, y = 1.9 + Math.floor(i / 2) * 2.4;
  card(s, x, y, 5.9, 2.1, LIGHT);
  s.addShape(pres.ShapeType.ellipse, { x: x + 0.3, y: y + 0.35, w: 0.22, h: 0.22, fill: { color: c[2] }, line: { type: "none" } });
  tb(s, c[0], { x: x + 0.65, y: y + 0.28, w: 5.0, h: 0.6, fontFace: HEAD, fontSize: 15.5, bold: true, color: NAVY });
  tb(s, c[1], { x: x + 0.3, y: y + 0.95, w: 5.35, h: 1.0, fontFace: BODY, fontSize: 13, color: INK });
});

// ---------- Slide 7: Priority hardening ----------
s = pres.addSlide();
s.background = { color: LIGHT };
tb(s, "Priority hardening — ranked by value-to-effort", { x: M, y: 0.5, w: W - 2 * M, h: 0.7, fontFace: HEAD, fontSize: 28, bold: true, color: INK });
const fixes = [
  ["Add HTTP security headers", "CSP, HSTS, frame-ancestors, nosniff, Referrer-Policy in next.config.ts — biggest win, smallest change."],
  ["Audit RLS per table + add ownership checks", "App-layer .eq(user_id) as defense-in-depth; enumerate RLS coverage per table and RPC."],
  ["Add idempotency keys to LLM mutations", "Client Request ID + processed_requests / version column on cost-bearing actions (R2 §2)."],
  ["Document residual prompt-injection risk", "Keep model output non-actionable; no tool-use driven by output."],
  ["Normalize the Host header at the proxy", "Prevent spoofed Host shifting the OAuth redirect origin; keep Supabase allow-list tight."],
];
fixes.forEach((f, i) => {
  const y = 1.75 + i * 1.02;
  card(s, M, y, W - 2 * M, 0.88, CARD);
  circleNum(s, M + 0.22, y + 0.17, 0.55, i + 1, i < 3 ? NAVY : NAVY2);
  tb(s, f[0], { x: M + 1.0, y: y + 0.1, w: 5.4, h: 0.7, valign: "middle", margin: 0, fontFace: HEAD, fontSize: 16, bold: true, color: NAVY });
  tb(s, f[1], { x: M + 6.5, y: y + 0.1, w: 5.4, h: 0.7, valign: "middle", margin: 0, fontFace: BODY, fontSize: 12.5, color: INK });
});

// ---------- Slide 8: Closing ----------
s = pres.addSlide();
s.background = { color: NAVY };
s.addShape(pres.ShapeType.ellipse, { x: -1.5, y: 5.0, w: 4.2, h: 4.2, fill: { color: NAVY2 }, line: { type: "none" } });
tb(s, "From research to a tested PenTest", { x: M, y: 2.2, w: 11, h: 0.9, fontFace: HEAD, fontSize: 36, bold: true, color: WHITE });
tb(s, "Each attack class above becomes a concrete test in the OWASP checklist, a finding with a severity in the Security Testing Report, and a fix written as a Notion requirement + Kanban card.", { x: M, y: 3.3, w: 10.5, h: 1.0, fontFace: BODY, fontSize: 17, color: ICE });
tb(s, "Deep-dive layer: Application / LLM   ·   All layers tested in Phase 2", { x: M, y: 5.6, w: 11, h: 0.4, fontFace: BODY, fontSize: 13, color: "9FB0E0" });

pres.writeFile({ fileName: OUT }).then((f) => console.log("WROTE", f));

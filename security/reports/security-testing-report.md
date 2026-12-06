# Security Testing Report — Career Evidence Agent (Week 6 PenTest)

**Target:** Career Evidence Agent (CEA) — Next.js 16 · React 19 · Material UI · Supabase (Postgres + RLS + Storage) · OpenRouter · Vercel.
**Engagement:** White-hat penetration test of the author's own application (AI Development Residency, Week 6).
**Date:** 2026-12-06 · **Tester:** AWolf89, assisted by Claude Code agents.
**Method:** OWASP Cheat Sheet Series + OWASP Top 10 (2021) + OWASP Top 10 for LLM Apps (2025), driven by [`owasp-test-checklist.md`](owasp-test-checklist.md).
**Tooling:** Claude Code sub-agents (per-layer code audit), `npm audit` (SCA), git-history secret scan, Aikido (SAST/SCA, running), WireShark MCP / `tshark` (network — live capture pending, see §7).

---

## 1. Executive summary

The application is **well-engineered for security**. Testing found **no Critical vulnerabilities and no cross-tenant data-read hole** — the single most important result, because the app's access-control model delegates tenant isolation entirely to Postgres Row-Level Security (RLS), and that delegation was verified to hold for reads across all 29 user-owned tables and Storage.

The findings are a small, coherent set: one hardening gap in HTTP configuration, a family of **missing write-side ownership checks** in RLS (one of which rises to High because a global unique constraint turns it into a cross-tenant save-blocking vector), a wallet-denial gap in the LLM layer, and minor items.

### Findings by severity

| Severity | Count | IDs |
|---|---|---|
| **Critical** | 0 | — |
| **High** | 2 | F-01, F-02 |
| **Medium** | 2 | F-03, F-04 |
| **Low** | 4 | F-05, F-06, F-07, F-08 |
| **Info / hardening** | 1 | F-09 |

### Verified-secure (no finding)

No cross-tenant reads (RLS complete) · Storage bucket folder-scoped to `auth.uid()` · search RPCs are `SECURITY INVOKER` · no XSS sinks · open-redirect closed (`safeNextPath`) · no reflected content-spoofing · no client-side secret leakage (`server-only` enforced; no service-role key in `src/`) · hardened session cookies · `getUser()`-based middleware · no CORS misconfig · no SSRF surface · no SQL-injection surface · no raw error/stack-trace leakage · no secrets in git history · LLM output validated (Zod + defensive parse) · HITL approval gates · runtime token/timeout/retry caps.

---

## 2. Scope & methodology

All five layers were tested:

| Layer | How tested |
|---|---|
| Presentation (React/MUI/browser) | Static audit: XSS sinks, URL/param handling, client-bundle secret leakage, error boundaries. |
| Application/Logic + LLM | Static audit of Server Actions, Route Handlers, the LLM gateway, agent FSMs; prompt-injection data-flow; idempotency; authz. |
| Data source (Supabase/RLS) | Full migration audit: RLS enablement, per-operation policy scoping, child-table FK ownership, Storage, RPC `SECURITY INVOKER/DEFINER`. |
| Network | Header/CORS review; TLS/HSTS review; **live `tshark` capture pending session restart (§7).** |
| Cross-cutting | `npm audit` (SCA), git secret scan, cookie/session flags, config misconfig, Aikido (SAST, in progress). |

Each row of the OWASP checklist was exercised; this report records the resulting findings. Severities use: **Critical** = cross-tenant read/write or RCE; **High** = cross-tenant write/denial or significant exposure; **Medium** = write-integrity / exploitable under conditions; **Low** = defense-in-depth / limited impact.

---

## 3. Findings

### F-01 · HIGH · Missing HTTP security headers
**Layer:** Presentation / Network · **OWASP:** A05 Security Misconfiguration · **Where:** `next.config.ts` (only `cacheComponents: false`).

The app ships **no** `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, or `Permissions-Policy`.

**Impact:** The app can be framed (clickjacking); no MIME-sniffing protection; no CSP backstop if an XSS sink is ever introduced; transport security relies solely on Vercel's edge defaults (not portable).

**Fix:** Add an `async headers()` block in `next.config.ts` for `source: "/(.*)"`:
`Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` · `X-Frame-Options: DENY` · `X-Content-Type-Options: nosniff` · `Referrer-Policy: strict-origin-when-cross-origin` · `Permissions-Policy: camera=(), microphone=(), geolocation=()` · a `Content-Security-Policy` (start report-only; MUI needs `style-src 'self' 'unsafe-inline'` or a nonce).

### F-02 · HIGH · `requirement_gap_assessments` — cross-tenant save-blocking (upsert poisoning)
**Layer:** Data / RLS · **OWASP:** A01 Broken Access Control · **Where:** `supabase/migrations/20261114140000_add_requirement_gap_assessments.sql`.

The INSERT policy checks only `with check ((select auth.uid()) = user_id)`, while the table has `role_requirement_id uuid not null unique` (a **global** unique constraint). An authenticated attacker can insert an assessment carrying **their own** `user_id` but a **victim's** `role_requirement_id`. The unique constraint then blocks the victim's own save (the save path upserts on this key; the `on conflict do update` targets a row the victim's RLS cannot update).

**Impact:** No cross-tenant *read*, but an attacker can **deny or poison another user's gap-assessment writes** — a cross-tenant integrity/DoS vector.

**Fix:** Add parent-ownership to the INSERT/UPDATE `with check`, matching the `claim_evidence` pattern:
`exists (select 1 from role_requirements rr where rr.id = role_requirement_id and rr.user_id = (select auth.uid()))` (and the same for `target_role_id`).

### F-03 · MEDIUM · Missing write-side FK-ownership checks on child/junction tables
**Layer:** Data / RLS · **OWASP:** A01 Broken Access Control · **Where:** several migrations (table → missing check):

| Table | Missing ownership check |
|---|---|
| `record_versions` | `decision_record_id` |
| `record_requirement_links` | `decision_record_id`, `role_requirement_id` |
| `evidence_links` | `decision_record_id` (file_id & learning_moment_id already hardened) |
| `file_reference_tags` | `file_id` (+ global `unique(file_id, reference_item_id)`) |
| `missing_info_items` | UPDATE re-checks only `user_id`, not subject FKs |
| *Low/defense-in-depth:* `file_text`, `extraction_runs`, `evidence_chunks`, `role_requirements`, `record_reviews`, `interview_sessions` | parent FK |

Each INSERT/UPDATE policy verifies `auth.uid() = user_id` but does **not** verify that the client-supplied foreign keys point at rows the user owns. Because the created rows are attacker-owned, there is **no cross-tenant read**; the risk is write-integrity (dangling/cross-referencing rows) and inconsistency — the project already hardened `claim_evidence`, `interview_turns`, `evidence_links` (partially), `learning_moments`, `record_review_flags`, so the standard exists and should be applied uniformly.

**Fix:** Bring every child/junction INSERT **and** UPDATE policy up to the `claim_evidence` standard: add an `exists(...)` ownership check for each client-supplied FK.

### F-04 · MEDIUM · No idempotency keys on cost-bearing LLM mutations
**Layer:** Application / LLM · **OWASP:** LLM04 Model DoS / R2 §2 (project rule) · **Where:** `src/app/dashboard/gap-check/actions.ts` (`runGapCheck`, one model call *per requirement*), `src/lib/file-analysis/orchestrator.ts` (`analyzeAllAction`), orchestrator step actions, summary/accept flows.

No mutating action carries a client-generated Request ID or a `processed_requests`/version guard. A double-click or client retry re-runs the model calls, duplicating OpenRouter spend and `llm_runs` rows.

**Impact:** "Denial of wallet" (self-inflicted cost) + duplicate rows. No cross-user impact. This is a deviation from the project's own R2 §2 idempotency rule.

**Fix:** Add a client Request ID + a `processed_requests` unique-insert, or an optimistic-concurrency version column, on cost-bearing actions. Debounce/disable the trigger button client-side as a stop-gap.

### F-05 · LOW · Residual prompt-injection via document/image ingestion
**Layer:** Application / LLM · **OWASP:** LLM01 Prompt Injection · **Where:** `src/lib/file-analysis/orchestrator.ts`, `src/lib/files/describe-image.ts`, prompt templates.

Uploaded document text and image vision descriptions flow into model calls. Defenses are strong: `wrapUntrusted()` fences all untrusted text, system prompts declare tagged text as data, and model output that names DB entities is re-checked against a code-side allow-list (`validateTags()`), so an injection **cannot fabricate a persisted tag**. **Residual:** an injection can still steer free-text output (summaries, paraphrases) shown back to the user. Blast radius is bounded — no side-effectful tool-use is driven by model output.

**Fix:** Keep model output non-actionable (no tool-use from output); document the residual risk; consider an output-side injection heuristic on user-visible generated text.

### F-06 · LOW · Host-header trust in OAuth redirect origin
**Layer:** Application / Auth · **Where:** `src/lib/auth/oauth.ts` (`buildOAuthRedirectTo`).

The absolute OAuth callback origin is built from the `host`/`x-forwarded-proto` request headers. Behind a misconfigured proxy, a spoofed `Host` could shift the `redirectTo` origin. The `next` path itself is safe (double-validated), and Supabase's allow-listed redirect URLs are the backstop.

**Fix:** Ensure the deployment (Vercel) normalizes/validates the `Host` header; keep the Supabase redirect allow-list tight.

### F-07 · LOW · Dev-dependency vulnerabilities (production unaffected)
**Layer:** Supply chain · **OWASP:** A06 Vulnerable Components / SCA · **Evidence:** `npm audit`.

`npm audit` reports 14 vulnerabilities (3 critical: `tinypool`/`vitest` prototype-pollution→RCE, `cross-spawn` ReDoS; 11 moderate: `typescript-eslint`, `glob`/`minimatch`). **`npm audit --omit=dev` = 0 vulnerabilities** — every finding is in dev/test tooling that does not ship to the Vercel production bundle, so none is attacker-reachable in production.

**Fix:** `npm audit fix`; bump `vitest` (major) to clear `tinypool`; re-run. Add `npm audit --omit=dev` (fail on prod vulns) to CI.

### F-08 · LOW · No custom error / not-found boundaries
**Layer:** Presentation · **Where:** no `error.tsx` / `global-error.tsx` / `not-found.tsx` under `src/app`.

Not an info-leak (Next.js prod error page is generic, no stack trace), purely resilience/UX.

**Fix:** Add branded `app/error.tsx` and `app/not-found.tsx` with generic copy.

### F-09 · INFO · Centralize the auth gate as defense-in-depth
**Layer:** Application · **Where:** `src/middleware.ts` + per-page `getUser()`.

Auth is enforced per route (each page/route calls `getUser()` + `redirect`), which is correct today, but the middleware matcher does not itself gate `/dashboard`. A future route that forgets its own check would be silently public.

**Fix (optional):** Add a centralized `/dashboard`+API redirect in middleware as a backstop.

---

## 4. Per-layer result

- **Presentation:** 1 Low (F-08). No XSS, safe URL handling, no secret leakage. ✅
- **Application/LLM:** 1 Medium (F-04), 2 Low (F-05, F-06), 1 Info (F-09). Strong output validation + HITL. ✅
- **Data/RLS:** 1 High (F-02), 1 Medium family (F-03). **No cross-tenant read.** ✅ for reads.
- **Network:** 1 High (F-01, headers). TLS/HSTS review done; live capture pending (§7).
- **Cross-cutting:** 1 Low (F-07, dev deps). Secrets clean. Aikido SAST pending triage.

---

## 5. Remediation priority

1. **F-01** — Add HTTP security headers (biggest win, smallest change).
2. **F-02** — Fix `requirement_gap_assessments` RLS (only cross-tenant-impacting finding).
3. **F-03** — Harden all child-table write policies uniformly.
4. **F-04** — Add idempotency keys to cost-bearing LLM actions.
5. **F-07** — Clear dev-dependency vulns + add prod-only audit to CI.
6. **F-05 / F-06 / F-08 / F-09** — Document residual prompt-injection; normalize Host header; add error boundaries; consider centralized auth gate.

Each becomes a Vision/Scope + Technical requirement and a Kanban card in Phase 3.

---

## 6. Tools & evidence

- **Claude Code sub-agents** — three per-layer static audits (Application/LLM, Data/RLS, Presentation/config), evidence cited by `file:line` throughout.
- **`npm audit` / `--omit=dev`** — SCA; prod = 0, dev = 14.
- **git-history secret scan** — only `.env.example` ever committed; no real credentials.
- **WireShark MCP (`tshark` v5)** — custom MCP at `security/tools/wireshark-mcp/`; live capture in §7.
- **Aikido** — SAST/SCA connected to the repo; findings to be triaged and folded in.

## 7. Pending: live network capture (Phase 2b)

The WireShark MCP (`capture_live_traffic`, `check_encryption`) is installed and registered in `.mcp.json`, but its tools load only after a Claude Code session restart. After restart: capture a short session of app traffic and run `check_encryption` to confirm **no cleartext HTTP** (expect TLS-only), verify TLS 1.2+ and SNI, and dump response headers to confirm F-01's fixes land. Results will be appended here as **§7 Results**.

---

*No Critical findings. 2 High, 2 Medium, 4 Low, 1 Info. The app's RLS-based tenant isolation holds for reads; the actionable work is write-side policy hardening, HTTP headers, and LLM idempotency.*

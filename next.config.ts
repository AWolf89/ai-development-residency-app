import type { NextConfig } from "next";

// The Supabase origin (e.g. https://<project>.supabase.co), derived from the public
// project URL so nothing is hardcoded. The file preview (/dashboard/files/[id]) frames a
// short-lived signed Storage URL on this origin, so it must be allowed by frame-src and
// reachable by connect-src (QA F4). Falls back to empty when the env var is absent at build
// (e.g. a bare type-check) — the directive then just omits it rather than breaking.
function supabaseOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) return "";
  try {
    return new URL(raw).origin;
  } catch {
    return "";
  }
}

// Content-Security-Policy, shipped in REPORT-ONLY mode first (PenTest F-01).
// MUI emits inline styles and Next.js injects inline hydration scripts, so an
// enforcing CSP would break the app until it is tuned with a nonce. Report-only
// surfaces violations in the console/report endpoint without blocking, so we can
// tighten toward an enforcing policy (nonce-based script-src) in a follow-up.
const SUPABASE_ORIGIN = supabaseOrigin();
const frameSrc = ["frame-src 'self'", SUPABASE_ORIGIN]
  .filter(Boolean)
  .join(" ");
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  // Allow framing the signed Supabase Storage preview URL; without this, framing falls back
  // to default-src 'self' and the file preview iframe is blocked under an enforcing policy (QA F4).
  frameSrc,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

// Baseline security headers applied to every response (PenTest F-01, OWASP A05).
const securityHeaders = [
  // Force HTTPS for two years incl. subdomains; eligible for the preload list.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  // Clickjacking protection (enforcing; CSP frame-ancestors is the modern twin).
  { key: "X-Frame-Options", value: "DENY" },
  // Stop MIME-type sniffing.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Leak only the origin on cross-origin navigations.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Deny powerful features the app does not use.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  // CSP in report-only mode (see note above).
  { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
];

const nextConfig: NextConfig = {
  // Cache Components is an experimental Next.js 16 feature that makes auth
  // cookie reads require Suspense boundaries. We disable it so the standard
  // Supabase server-side auth pattern works cleanly. See docs/adr/0006.
  cacheComponents: false,

  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { STATIC_TITLES } from "@/lib/metadata/titles";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import { createClient } from "@/lib/supabase/server";
import { collectSignals } from "@/lib/investigations/signals";
import { buildQueue } from "@/lib/investigations/build";
import { collapseQueue } from "@/lib/investigations/grouping";
import PageHeading from "@/components/PageHeading";
import InvestigationsView from "./InvestigationsView";

const PAGE_SX = {
  px: { xs: 2, md: 7 },
  py: { xs: 4, md: 6 },
  maxWidth: 900,
} as const;

/**
 * Investigation Queue (MVP 2 Phase 3, §8). A read-only Server Component: it collects the user's
 * outstanding signals (RLS-scoped), derives a prioritised list of what to investigate next with the
 * pure assembler, and renders it. There is no queue table — the list is rebuilt on each visit, so
 * an item disappears the moment its source signal clears. Nothing is written here.
 */
export const metadata: Metadata = { title: STATIC_TITLES.investigations };

export default async function InvestigationsPage({
  searchParams,
}: {
  // The view toggle lives in the URL (?all=1) so the page stays a Server Component: grouped by
  // default (F9), fully itemised when the user asks to see everything. Next 16 passes it as a promise.
  searchParams: Promise<{ all?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  const showAll = (await searchParams).all === "1";
  const signals = await collectSignals(supabase, user.id);
  // The flat, fully-itemised queue is the "see all" view; the grouped view is the default so a
  // single pasted JD folds into one per-role entry instead of a dozen-plus lines (F9).
  const flat = buildQueue(signals);
  const items = showAll ? flat : collapseQueue(flat);

  return (
    <Box sx={PAGE_SX}>
      <Stack spacing={3}>
        <PageHeading
          title="Investigations"
          subtitle="What to look into next, in priority order — drawn from your own evidence. Resolve the underlying item and it clears from this list."
        />
        <InvestigationsView
          items={items}
          showAll={showAll}
          groupedCount={collapseQueue(flat).length}
          flatCount={flat.length}
        />
      </Stack>
    </Box>
  );
}

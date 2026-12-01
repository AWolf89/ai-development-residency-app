import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { STATIC_TITLES } from "@/lib/metadata/titles";
import ResetPasswordForm from "./ResetPasswordForm";

export const metadata: Metadata = { title: STATIC_TITLES.resetPassword };

export default async function ResetPasswordPage() {
  // Reachable only with a live recovery session (set by /auth/callback from the
  // emailed code). Without one, there is nothing to reset — send them to start.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?error=invalid_reset");
  }

  return <ResetPasswordForm />;
}

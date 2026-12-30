"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { saveDisplayName, DisplayNameError } from "./save";

export type ProfileState = {
  error?: string;
  notice?: string;
};

/**
 * Save the signed-in user's own display name, from the profile Edit dialog
 * (build order 40). A thin boundary (Humble Object): it re-checks auth, delegates
 * the validate-then-write to the {@link saveDisplayName} command, and maps its
 * domain {@link DisplayNameError} to a message for the form's `useActionState`.
 * Row-Level Security — enforced by the command writing only the user's own id —
 * guarantees a user can only ever change their own name.
 */
export async function updateDisplayName(
  _prevState: ProfileState | undefined,
  formData: FormData
): Promise<ProfileState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  try {
    await saveDisplayName(supabase, user.id, formData.get("display_name"));
  } catch (err) {
    if (err instanceof DisplayNameError) {
      return { error: err.message };
    }
    throw err;
  }

  revalidatePath("/dashboard");
  return { notice: "Saved." };
}

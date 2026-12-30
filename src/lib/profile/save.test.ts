import { describe, it, expect, vi } from "vitest";
import { saveDisplayName, DisplayNameError } from "./save";
import type { createClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Minimal fake of the Supabase server client: just the `profiles` upsert the
 * command makes. `upsertError` lets a test simulate a write failure. The recorded
 * `upserts`/`conflicts` let a test assert the row written and that it is keyed on
 * the user's own id (RLS ownership — the command never writes another id).
 */
function fakeSupabase(upsertError: { message: string } | null = null) {
  const upserts: unknown[] = [];
  const conflicts: unknown[] = [];
  const client = {
    from(table: string) {
      expect(table).toBe("profiles");
      return {
        upsert(row: unknown, options: unknown) {
          upserts.push(row);
          conflicts.push(options);
          return Promise.resolve({ error: upsertError });
        },
      };
    },
  };
  return { client: client as unknown as ServerClient, upserts, conflicts };
}

describe("saveDisplayName", () => {
  it("upserts the trimmed name onto the user's own profile row (AC: edit persists, RLS own-row)", async () => {
    const { client, upserts, conflicts } = fakeSupabase();
    await saveDisplayName(client, "user-1", "  Alex Doe  ");
    expect(upserts).toEqual([{ id: "user-1", display_name: "Alex Doe" }]);
    expect(conflicts).toEqual([{ onConflict: "id" }]);
  });

  it("throws a domain error on an invalid name and never writes", async () => {
    const { client, upserts } = fakeSupabase();
    await expect(
      saveDisplayName(client, "user-1", "   ")
    ).rejects.toBeInstanceOf(DisplayNameError);
    expect(upserts).toEqual([]);
  });

  it("throws a domain error when the write fails", async () => {
    const { client } = fakeSupabase({ message: "db down" });
    const fn = vi.fn();
    await expect(
      saveDisplayName(client, "user-1", "Alex")
    ).rejects.toBeInstanceOf(DisplayNameError);
    expect(fn).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from "vitest";
import { guardedRun } from "./server";
import type { createClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

const VALID_ID = "11111111-1111-4111-8111-111111111111";

/**
 * Minimal fake of the Supabase server client, just enough for the
 * `processed_requests` insert/delete the store makes. `insertError` lets a test
 * simulate a duplicate (code 23505) or a connectivity failure.
 */
function fakeSupabase(insertError: { code?: string } | null = null) {
  const inserts: unknown[] = [];
  const deletes: string[] = [];
  const client = {
    from(table: string) {
      expect(table).toBe("processed_requests");
      return {
        insert(row: unknown) {
          inserts.push(row);
          return Promise.resolve({ error: insertError });
        },
        delete() {
          return {
            eq(_col: string, value: string) {
              deletes.push(value);
              return Promise.resolve({ error: null });
            },
          };
        },
      };
    },
  };
  return { client: client as unknown as ServerClient, inserts, deletes };
}

describe("guardedRun", () => {
  it("runs fn directly (executed) when the request id is missing/invalid", async () => {
    const fn = vi.fn().mockResolvedValue("done");
    const result = await guardedRun(
      null as unknown as ServerClient,
      { requestId: "not-a-uuid", userId: "u1", operation: "op" },
      fn
    );
    expect(result).toEqual({ status: "executed", value: "done" });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("claims and runs fn once on a fresh valid id", async () => {
    const { client, inserts } = fakeSupabase(null);
    const fn = vi.fn().mockResolvedValue(42);
    const result = await guardedRun(
      client,
      { requestId: VALID_ID, userId: "u1", operation: "save" },
      fn
    );
    expect(result).toEqual({ status: "executed", value: 42 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(inserts).toEqual([
      { request_id: VALID_ID, user_id: "u1", operation: "save" },
    ]);
  });

  it("skips fn and returns duplicate when the id was already claimed", async () => {
    const { client } = fakeSupabase({ code: "23505" });
    const fn = vi.fn().mockResolvedValue("should not run");
    const result = await guardedRun(
      client,
      { requestId: VALID_ID, userId: "u1", operation: "save" },
      fn
    );
    expect(result).toEqual({ status: "duplicate" });
    expect(fn).not.toHaveBeenCalled();
  });

  it("releases the id when fn throws, so a retry can proceed", async () => {
    const { client, deletes } = fakeSupabase(null);
    const fn = vi.fn().mockRejectedValue(new Error("persist failed"));
    await expect(
      guardedRun(
        client,
        { requestId: VALID_ID, userId: "u1", operation: "save" },
        fn
      )
    ).rejects.toThrow("persist failed");
    expect(deletes).toEqual([VALID_ID]);
  });
});

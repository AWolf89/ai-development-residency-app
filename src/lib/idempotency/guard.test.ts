import { describe, it, expect, vi } from "vitest";
import { isValidRequestId, runOnce } from "./guard";
import { InvalidRequestIdError, type IdempotencyStore } from "./types";

// Pure-logic unit tests (Humble Object): the store is a fake, no network.

const VALID_ID = "123e4567-e89b-12d3-a456-426614174000";
const KEY = { requestId: VALID_ID, userId: "user-1", operation: "save" };

function fakeStore(
  claim: IdempotencyStore["claim"],
  release: IdempotencyStore["release"] = vi.fn(async () => {})
): IdempotencyStore {
  return { claim, release };
}

describe("isValidRequestId", () => {
  it("accepts a UUID", () => {
    expect(isValidRequestId(VALID_ID)).toBe(true);
    expect(isValidRequestId("123E4567-E89B-12D3-A456-426614174000")).toBe(true);
  });

  it("rejects non-strings and malformed ids", () => {
    expect(isValidRequestId(null)).toBe(false);
    expect(isValidRequestId(undefined)).toBe(false);
    expect(isValidRequestId(42)).toBe(false);
    expect(isValidRequestId("")).toBe(false);
    expect(isValidRequestId("not-a-uuid")).toBe(false);
    expect(isValidRequestId("123e4567e89b12d3a456426614174000")).toBe(false);
  });
});

describe("runOnce", () => {
  it("throws InvalidRequestIdError for a bad id and never claims", async () => {
    const claim = vi.fn<IdempotencyStore["claim"]>();
    const store = fakeStore(claim);
    const fn = vi.fn(async () => "x");

    await expect(
      runOnce(store, { ...KEY, requestId: "bad" }, fn)
    ).rejects.toBeInstanceOf(InvalidRequestIdError);
    expect(claim).not.toHaveBeenCalled();
    expect(fn).not.toHaveBeenCalled();
  });

  it("runs fn exactly once and returns its value on a fresh claim", async () => {
    const store = fakeStore(vi.fn(async () => "claimed" as const));
    const fn = vi.fn(async () => ({ recordId: "r1" }));

    const result = await runOnce(store, KEY, fn);

    expect(result).toEqual({ status: "executed", value: { recordId: "r1" } });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does NOT run fn on a duplicate claim", async () => {
    const release = vi.fn(async () => {});
    const store = fakeStore(
      vi.fn(async () => "duplicate" as const),
      release
    );
    const fn = vi.fn(async () => "should not run");

    const result = await runOnce(store, KEY, fn);

    expect(result).toEqual({ status: "duplicate" });
    expect(fn).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
  });

  it("releases the id and re-throws when fn fails", async () => {
    const release = vi.fn(async () => {});
    const store = fakeStore(
      vi.fn(async () => "claimed" as const),
      release
    );
    const boom = new Error("write failed");
    const fn = vi.fn(async () => {
      throw boom;
    });

    await expect(runOnce(store, KEY, fn)).rejects.toBe(boom);
    expect(release).toHaveBeenCalledWith(VALID_ID);
  });

  it("still re-throws the original error when release also fails", async () => {
    const release = vi.fn(async () => {
      throw new Error("release failed");
    });
    const store = fakeStore(
      vi.fn(async () => "claimed" as const),
      release
    );
    const boom = new Error("write failed");
    const fn = vi.fn(async () => {
      throw boom;
    });

    await expect(runOnce(store, KEY, fn)).rejects.toBe(boom);
    expect(release).toHaveBeenCalledTimes(1);
  });
});

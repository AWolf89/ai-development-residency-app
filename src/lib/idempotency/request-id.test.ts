import { describe, expect, it } from "vitest";
import { newRequestId } from "./request-id";
import { isValidRequestId } from "./guard";

describe("newRequestId", () => {
  it("returns a value the guard accepts as a valid request id", () => {
    const id = newRequestId();
    expect(isValidRequestId(id)).toBe(true);
  });

  it("returns a fresh id each call", () => {
    expect(newRequestId()).not.toBe(newRequestId());
  });
});

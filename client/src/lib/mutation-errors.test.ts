import { describe, it, expect } from "vitest";
import { INLINE_ERROR_META, toastsMutationError } from "./mutation-errors";

describe("toastsMutationError", () => {
  it("toasts by default and skips mutations that show the error in place", () => {
    expect(toastsMutationError(undefined)).toBe(true);
    expect(toastsMutationError({})).toBe(true);
    expect(toastsMutationError({ inlineError: false })).toBe(true);
    expect(toastsMutationError({ ...INLINE_ERROR_META })).toBe(false);
  });
});

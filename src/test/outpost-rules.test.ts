import { describe, expect, it } from "vitest";

import { LEVELS, WEAPONS } from "@/lib/ash-keep-rules";

describe("Crypt of the Fallen Star rules", () => {
  it("contains exactly one level", () => {
    expect(LEVELS).toHaveLength(1);
    expect(LEVELS[0]?.id).toBe("crypt-of-the-fallen-star");
  });

  it("offers three different spell weapons", () => {
    expect(WEAPONS.map((weapon) => weapon.element)).toEqual(["fire", "storm", "soul"]);
  });
});
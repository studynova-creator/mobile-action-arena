import { describe, expect, it } from "vitest";

import { LEVELS, WEAPONS } from "@/lib/ash-keep-rules";
import { createGameSimulation, movePlayer } from "@/game/sim/ash-keep";

describe("Crypt of the Fallen Star rules", () => {
  it("contains exactly one level", () => {
    expect(LEVELS).toHaveLength(1);
    expect(LEVELS[0]?.id).toBe("crypt-of-the-fallen-star");
  });

  it("offers three different spell weapons", () => {
    expect(WEAPONS.map((weapon) => weapon.element)).toEqual(["fire", "storm", "soul"]);
  });

  it("moves forward in the direction the first-person camera faces", () => {
    expect(movePlayer({ x: 0, z: 0 }, { forward: 1, strafe: 0 }, 0, 1, 1)).toEqual({ x: 0, z: -1 });
  });

  it("keeps movement relative to a turned camera", () => {
    const position = movePlayer({ x: 0, z: 0 }, { forward: 1, strafe: 0 }, -Math.PI / 2, 1, 1);
    expect(position.x).toBeCloseTo(1);
    expect(position.z).toBeCloseTo(0);
  });

  it("starts with all seven enemies and their spells loaded", () => {
    const simulation = createGameSimulation();
    expect(simulation.enemies).toHaveLength(7);
    expect(simulation.ammo["ember-rod"].magazine).toBe(12);
    expect(simulation.ammo["storm-staff"].magazine).toBe(30);
    expect(simulation.ammo.soulburst.magazine).toBe(6);
  });
});
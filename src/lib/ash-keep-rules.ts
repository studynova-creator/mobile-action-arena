export const LEVELS = [
  {
    id: "crypt-of-the-fallen-star",
    name: "Crypt of the Fallen Star",
    objective: "Break the curse",
    enemyCount: 7,
  },
] as const;

export const WEAPONS = [
  {
    id: "ember-rod",
    name: "Ember Rod",
    shortName: "EMBER",
    element: "fire",
    damage: 34,
    magazine: 12,
    reserve: 48,
    cooldownMs: 360,
    reloadMs: 1000,
    pellets: 1,
  },
  {
    id: "storm-staff",
    name: "Storm Staff",
    shortName: "STORM",
    element: "storm",
    damage: 19,
    magazine: 30,
    reserve: 120,
    cooldownMs: 150,
    reloadMs: 1300,
    pellets: 1,
  },
  {
    id: "soulburst",
    name: "Soulburst",
    shortName: "SOUL",
    element: "soul",
    damage: 16,
    magazine: 6,
    reserve: 36,
    cooldownMs: 680,
    reloadMs: 1550,
    pellets: 6,
  },
] as const;

export type WeaponId = (typeof WEAPONS)[number]["id"];
export type GamePhase = "running" | "paused" | "won" | "lost";

export const getWeapon = (id: WeaponId) => WEAPONS.find((weapon) => weapon.id === id);

export const clampHealth = (health: number) => Math.max(0, Math.min(100, health));

export const isLevelComplete = (remainingEnemies: number) => remainingEnemies <= 0;
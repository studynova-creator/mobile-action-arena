import { LEVELS, WEAPONS, clampHealth, getWeapon } from "@/lib/ash-keep-rules";
import type { GamePhase, WeaponId } from "@/lib/ash-keep-rules";

export const PLAYER_SPEED = 5.3;
export const PLAYER_BOUND = 13.2;
export const ENEMY_SPEED = 1.18;
export const ENEMY_REACH = 1.8;

export interface Position2D {
  x: number;
  z: number;
}

export interface MoveAxes {
  forward: number;
  strafe: number;
}

export interface AmmoStock {
  magazine: number;
  reserve: number;
}

export interface SimEnemy extends Position2D {
  id: string;
  health: number;
  alive: boolean;
  nextAttackAt: number;
}

export interface GameSimulation {
  player: Position2D & { health: number };
  enemies: SimEnemy[];
  ammo: Record<WeaponId, AmmoStock>;
  kills: number;
  phase: GamePhase;
}

const clampPosition = (value: number) => Math.max(-PLAYER_BOUND, Math.min(PLAYER_BOUND, value));

export function createGameSimulation(): GameSimulation {
  const ammo = {} as Record<WeaponId, AmmoStock>;
  for (const weapon of WEAPONS) {
    ammo[weapon.id] = { magazine: weapon.magazine, reserve: weapon.reserve };
  }

  return {
    player: { x: 0, z: 8.5, health: 100 },
    enemies: [
      { id: "wraith-1", x: -6, z: -7, health: 100, alive: true, nextAttackAt: 0 },
      { id: "wraith-2", x: -2, z: -10, health: 100, alive: true, nextAttackAt: 0 },
      { id: "wraith-3", x: 2, z: -12, health: 100, alive: true, nextAttackAt: 0 },
      { id: "wraith-4", x: 6, z: -8, health: 100, alive: true, nextAttackAt: 0 },
      { id: "wraith-5", x: -10, z: -1, health: 100, alive: true, nextAttackAt: 0 },
      { id: "wraith-6", x: 10, z: -1, health: 100, alive: true, nextAttackAt: 0 },
      { id: "wraith-7", x: 0, z: -14, health: 100, alive: true, nextAttackAt: 0 },
    ],
    ammo,
    kills: 0,
    phase: "running",
  };
}

export function movePlayer(
  position: Position2D,
  axes: MoveAxes,
  yaw: number,
  deltaSeconds: number,
  speed = PLAYER_SPEED,
): Position2D {
  const magnitude = Math.hypot(axes.forward, axes.strafe);
  const scale = magnitude > 1 ? 1 / magnitude : 1;
  const forward = axes.forward * scale;
  const strafe = axes.strafe * scale;

  return {
    x: clampPosition(position.x + (-Math.sin(yaw) * forward + Math.cos(yaw) * strafe) * speed * deltaSeconds),
    z: clampPosition(position.z + (-Math.cos(yaw) * forward - Math.sin(yaw) * strafe) * speed * deltaSeconds),
  };
}

export function moveEnemy(enemy: SimEnemy, player: Position2D, deltaSeconds: number): SimEnemy {
  if (!enemy.alive) return enemy;
  const deltaX = player.x - enemy.x;
  const deltaZ = player.z - enemy.z;
  const distance = Math.hypot(deltaX, deltaZ);
  if (distance <= ENEMY_REACH || distance === 0) return enemy;
  const travel = Math.min(ENEMY_SPEED * deltaSeconds, distance - ENEMY_REACH);
  return {
    ...enemy,
    x: enemy.x + (deltaX / distance) * travel,
    z: enemy.z + (deltaZ / distance) * travel,
  };
}

export function damageEnemy(enemy: SimEnemy, weaponId: WeaponId): SimEnemy {
  const weapon = getWeapon(weaponId);
  if (!weapon || !enemy.alive) return enemy;
  const health = Math.max(0, enemy.health - weapon.damage * weapon.pellets);
  return { ...enemy, health, alive: health > 0 };
}

export function damagePlayer(health: number, damage: number) {
  return clampHealth(health - damage);
}

export function isSimulationWon(simulation: GameSimulation) {
  const level = LEVELS[0];
  return Boolean(level && simulation.kills >= level.enemyCount);
}
import type { RefObject } from "react";

import type { WeaponId } from "@/lib/ash-keep-rules";

export type GamePhase = "running" | "paused" | "won" | "lost";

export interface ArenaControls {
  moveX: number;
  moveZ: number;
  fire: boolean;
  started: boolean;
  paused: boolean;
  weaponId: WeaponId;
  reloadToken: number;
}

export interface HudSnapshot {
  health: number;
  kills: number;
  remaining: number;
  ammo: number;
  reserve: number;
  weaponId: WeaponId;
  phase: GamePhase;
}

export type GameAudioEvent =
  | "shot"
  | "impact"
  | "enemy-down"
  | "player-hit"
  | "reload"
  | "victory"
  | "defeat";

export interface GameSceneProps {
  controlsRef: RefObject<ArenaControls>;
  roundId: number;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onAudio: (event: GameAudioEvent, weaponId: WeaponId) => void;
}
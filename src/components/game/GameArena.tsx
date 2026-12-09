import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Flame,
  ImagePlus,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Shield,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";

import type { ChangeEvent, PointerEvent as ReactPointerEvent, RefObject } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LEVELS, WEAPONS } from "@/lib/ash-keep-rules";
import { isPngFile } from "@/lib/game-sprite-file";
import type { WeaponId } from "@/lib/ash-keep-rules";
import type { ArenaControls, GameAudioEvent, HudSnapshot } from "./game-types";

const GameWorld = lazy(() => import("./GameWorld"));

type Direction = "forward" | "back" | "left" | "right";
type SpriteKind = "enemy" | "gun";

interface SpriteAsset {
  url: string;
  name: string;
}

function SpriteUploadField({
  id,
  label,
  asset,
  inputRef,
  onChange,
  onRemove,
}: {
  id: string;
  label: string;
  asset: SpriteAsset | null;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="game-sprite-field" aria-labelledby={`${id}-sprite-label`}>
      <p className="game-sprite-field-label" id={`${id}-sprite-label`}>{label}</p>
      <div className="game-sprite-preview">
        {asset ? (
          <img src={asset.url} alt={`${label} preview`} draggable={false} />
        ) : (
          <span className="game-sprite-empty" aria-hidden="true"><ImagePlus /></span>
        )}
      </div>
      <p className="game-sprite-name" title={asset?.name ?? "Default game sprite"}>
        {asset?.name ?? "DEFAULT SPRITE"}
      </p>
      <div className="game-sprite-field-actions">
        <Button
          type="button"
          variant="outline"
          className="game-sprite-upload-button"
          onClick={() => inputRef.current?.click()}
        >
          <ImagePlus />
          <span>{asset ? "REPLACE PNG" : "CHOOSE PNG"}</span>
        </Button>
        {asset && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="game-sprite-remove-button"
            aria-label={`Remove ${label}`}
            title={`Remove ${label}`}
            onClick={onRemove}
          >
            <Trash2 />
          </Button>
        )}
      </div>
      <input
        ref={inputRef}
        className="game-sprite-file-input"
        type="file"
        accept="image/png,.png"
        aria-label={`Choose ${label} PNG`}
        onChange={onChange}
      />
    </div>
  );
}

const makeInitialHud = (): HudSnapshot => {
  const firstWeapon = WEAPONS[0];
  return {
    health: 100,
    kills: 0,
    remaining: LEVELS[0]?.enemyCount ?? 0,
    ammo: firstWeapon?.magazine ?? 0,
    reserve: firstWeapon?.reserve ?? 0,
    weaponId: firstWeapon?.id ?? "ember-rod",
    phase: "running",
  };
};

class ArcaneAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private effectsBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private ambience: OscillatorNode[] = [];
  private enabled = true;

  unlock() {
    if (!window.AudioContext) return;
    if (!this.context) {
      const context = new window.AudioContext();
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.knee.value = 8;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.004;
      limiter.release.value = 0.16;
      this.master = context.createGain();
      this.master.gain.value = this.enabled ? 0.76 : 0;
      this.effectsBus = context.createGain();
      this.effectsBus.gain.value = 0.86;
      this.musicBus = context.createGain();
      this.musicBus.gain.value = 0.2;
      this.effectsBus.connect(this.master);
      this.musicBus.connect(this.master);
      this.master.connect(limiter);
      limiter.connect(context.destination);
      this.context = context;
    }

    if (this.context.state === "suspended") void this.context.resume();
    if (this.ambience.length === 0 && this.musicBus) {
      const filter = this.context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 360;
      filter.Q.value = 0.8;
      filter.connect(this.musicBus);

      const makeDrone = (type: OscillatorType, frequency: number, volume: number, detune: number) => {
        const oscillator = this.context?.createOscillator();
        const gain = this.context?.createGain();
        if (!oscillator || !gain) return null;
        oscillator.type = type;
        oscillator.frequency.value = frequency;
        oscillator.detune.value = detune;
        gain.gain.value = volume;
        oscillator.connect(gain);
        gain.connect(filter);
        oscillator.start();
        return oscillator;
      };

      const first = makeDrone("triangle", 55, 0.1, -3);
      const second = makeDrone("sawtooth", 82.41, 0.032, 4);
      const third = makeDrone("square", 110, 0.012, 0);
      const filterLfo = this.context.createOscillator();
      const filterDepth = this.context.createGain();
      filterLfo.type = "sine";
      filterLfo.frequency.value = 0.075;
      filterDepth.gain.value = 94;
      filterLfo.connect(filterDepth);
      filterDepth.connect(filter.frequency);
      filterLfo.start();
      this.ambience = [first, second, third, filterLfo].filter(
        (oscillator): oscillator is OscillatorNode => oscillator !== null,
      );
    }
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(enabled ? 0.76 : 0, this.context.currentTime, 0.045);
    }
  }

  private playTone(frequency: number, endFrequency: number, duration: number, gainValue: number, type: OscillatorType) {
    if (!this.context || !this.effectsBus) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(1, frequency), now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.effectsBus);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  private playNoise(duration: number, gainValue: number, cutoff: number) {
    if (!this.context || !this.effectsBus) return;
    const context = this.context;
    const now = context.currentTime;
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < channel.length; index += 1) {
      channel[index] = (Math.random() * 2 - 1) * (1 - index / channel.length);
    }
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.effectsBus);
    source.start(now);
    source.stop(now + duration + 0.02);
  }

  play(event: GameAudioEvent, weaponId: WeaponId) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.context) return;

    if (event === "shot") {
      if (weaponId === "ember-rod") {
        this.playTone(340, 62, 0.14, 0.25, "square");
        this.playTone(1420, 720, 0.055, 0.055, "square");
        this.playNoise(0.08, 0.12, 1800);
      } else if (weaponId === "storm-staff") {
        this.playTone(1280, 220, 0.12, 0.2, "square");
        this.playNoise(0.07, 0.08, 2600);
      } else {
        this.playTone(170, 34, 0.24, 0.29, "triangle");
        this.playTone(620, 150, 0.17, 0.085, "sawtooth");
        this.playNoise(0.14, 0.15, 850);
      }
      return;
    }

    const effects: Record<Exclude<GameAudioEvent, "shot">, [number, number, number, number, OscillatorType]> = {
      impact: [460, 120, 0.11, 0.24, "square"],
      "enemy-down": [280, 55, 0.32, 0.28, "square"],
      "player-hit": [122, 48, 0.33, 0.32, "sawtooth"],
      reload: [620, 250, 0.2, 0.16, "sine"],
      victory: [392, 784, 0.44, 0.18, "triangle"],
      defeat: [160, 39, 0.55, 0.27, "sine"],
    };
    const [start, end, duration, volume, type] = effects[event];
    this.playTone(start, end, duration, volume, type);
    if (event === "enemy-down") this.playTone(690, 180, 0.24, 0.075, "triangle");
    if (event === "impact" || event === "enemy-down" || event === "player-hit") {
      this.playNoise(duration * 0.72, volume * 0.42, event === "impact" ? 950 : 540);
    }
    if (event === "victory") {
      window.setTimeout(() => this.playTone(494, 988, 0.48, 0.14, "triangle"), 95);
      window.setTimeout(() => this.playTone(587, 1174, 0.52, 0.12, "triangle"), 180);
    }
  }

  dispose() {
    for (const oscillator of this.ambience) oscillator.stop();
    this.ambience = [];
    if (this.context) void this.context.close();
    this.context = null;
    this.master = null;
    this.effectsBus = null;
    this.musicBus = null;
  }
}

export default function GameArena() {
  const [hydrated, setHydrated] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(makeInitialHud);
  const [soundOn, setSoundOn] = useState(true);
  const [customSpritesOpen, setCustomSpritesOpen] = useState(false);
  const [enemySprite, setEnemySprite] = useState<SpriteAsset | null>(null);
  const [gunSprite, setGunSprite] = useState<SpriteAsset | null>(null);
  const [spriteUploadError, setSpriteUploadError] = useState("");
  const [roundId, setRoundId] = useState(0);
  const sceneRef = useRef<HTMLDivElement>(null);
  const soundRef = useRef<ArcaneAudio | null>(null);
  const enemySpriteUrlRef = useRef<string | null>(null);
  const gunSpriteUrlRef = useRef<string | null>(null);
  const enemySpriteInputRef = useRef<HTMLInputElement>(null);
  const gunSpriteInputRef = useRef<HTMLInputElement>(null);
  const soundOnRef = useRef(soundOn);
  const phaseRef = useRef(hud.phase);
  const directionsRef = useRef<Set<Direction>>(new Set());
  const keyboardRef = useRef<Set<Direction>>(new Set());
  const controlsRef = useRef<ArenaControls>({
    moveX: 0,
    moveZ: 0,
    fire: false,
    started: false,
    paused: false,
    weaponId: WEAPONS[0]?.id ?? "ember-rod",
    reloadToken: 0,
  });

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  useEffect(() => {
    phaseRef.current = hud.phase;
  }, [hud.phase]);

  useEffect(
    () => () => {
      soundRef.current?.dispose();
      if (enemySpriteUrlRef.current) URL.revokeObjectURL(enemySpriteUrlRef.current);
      if (gunSpriteUrlRef.current) URL.revokeObjectURL(gunSpriteUrlRef.current);
    },
    [],
  );

  const handleSpriteFile = (kind: SpriteKind) => async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    if (!(await isPngFile(file))) {
      setSpriteUploadError("That file is not a PNG image. Choose a PNG file.");
      return;
    }

    const url = URL.createObjectURL(file);
    const urlRef = kind === "enemy" ? enemySpriteUrlRef : gunSpriteUrlRef;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = url;
    const asset = { url, name: file.name };
    if (kind === "enemy") setEnemySprite(asset);
    else setGunSprite(asset);
    setSpriteUploadError("");
  };

  const removeSprite = (kind: SpriteKind) => {
    const urlRef = kind === "enemy" ? enemySpriteUrlRef : gunSpriteUrlRef;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    if (kind === "enemy") setEnemySprite(null);
    else setGunSprite(null);
    setSpriteUploadError("");
  };

  const ensureAudio = useCallback(() => {
    if (!soundRef.current) soundRef.current = new ArcaneAudio();
    soundRef.current.setEnabled(soundOnRef.current);
    soundRef.current.unlock();
    return soundRef.current;
  }, []);

  const startRun = useCallback(() => {
    if (phaseRef.current !== "running") return;
    controlsRef.current.started = true;
    if (soundOnRef.current) ensureAudio();
  }, [ensureAudio]);

  const receiveHud = useCallback((snapshot: HudSnapshot) => {
    phaseRef.current = snapshot.phase;
    setHud(snapshot);
  }, []);

  const playAudio = useCallback((event: GameAudioEvent, weaponId: WeaponId) => {
    if (soundOnRef.current) soundRef.current?.play(event, weaponId);
  }, []);

  const markReady = useCallback(() => {
    sceneRef.current?.setAttribute("data-scene-ready", "1");
  }, []);

  const refreshMovement = useCallback(() => {
    const held = new Set<Direction>([...directionsRef.current, ...keyboardRef.current]);
    controlsRef.current.moveX = Number(held.has("right")) - Number(held.has("left"));
    controlsRef.current.moveZ = Number(held.has("forward")) - Number(held.has("back"));
  }, []);

  const setDirection = useCallback(
    (direction: Direction, active: boolean, source: "touch" | "keyboard") => {
      const directions = source === "touch" ? directionsRef.current : keyboardRef.current;
      if (active) directions.add(direction);
      else directions.delete(direction);
      refreshMovement();
    },
    [refreshMovement],
  );

  const selectWeapon = useCallback((id: WeaponId) => {
    if (phaseRef.current !== "running") return;
    controlsRef.current.weaponId = id;
    setHud((current) => ({ ...current, weaponId: id }));
  }, []);

  const reload = useCallback(() => {
    if (phaseRef.current !== "running") return;
    startRun();
    controlsRef.current.reloadToken += 1;
  }, [startRun]);

  const togglePause = useCallback(() => {
    if (phaseRef.current !== "running" && phaseRef.current !== "paused") return;
    const nextPaused = !controlsRef.current.paused;
    controlsRef.current.paused = nextPaused;
    phaseRef.current = nextPaused ? "paused" : "running";
    setHud((current) => ({ ...current, phase: nextPaused ? "paused" : "running" }));
  }, []);

  const restart = useCallback(() => {
    directionsRef.current.clear();
    keyboardRef.current.clear();
    controlsRef.current = {
      moveX: 0,
      moveZ: 0,
      fire: false,
      started: false,
      paused: false,
      weaponId: WEAPONS[0]?.id ?? "ember-rod",
      reloadToken: 0,
    };
    phaseRef.current = "running";
    setHud(makeInitialHud());
    setRoundId((current) => current + 1);
  }, []);

  const toggleSound = useCallback(() => {
    const next = !soundOnRef.current;
    soundOnRef.current = next;
    setSoundOn(next);
    if (next) ensureAudio();
    else soundRef.current?.setEnabled(false);
  }, [ensureAudio]);

  const directionDown = (direction: Direction) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore a capture request if the pointer was already released.
    }
    setDirection(direction, true, "touch");
    startRun();
  };

  const directionUp = (direction: Direction) => () => setDirection(direction, false, "touch");

  const fireDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore a capture request if the pointer was already released.
    }
    controlsRef.current.fire = true;
    startRun();
  };

  const fireUp = () => {
    controlsRef.current.fire = false;
  };

  useEffect(() => {
    const directionByCode = new Map<string, Direction>([
      ["KeyW", "forward"],
      ["ArrowUp", "forward"],
      ["KeyS", "back"],
      ["ArrowDown", "back"],
      ["KeyA", "left"],
      ["ArrowLeft", "left"],
      ["KeyD", "right"],
      ["ArrowRight", "right"],
    ]);
    const onKeyDown = (event: KeyboardEvent) => {
      const direction = directionByCode.get(event.code);
      if (direction) {
        event.preventDefault();
        if (!event.repeat) setDirection(direction, true, "keyboard");
        startRun();
        return;
      }
      if (event.code === "Space") {
        event.preventDefault();
        controlsRef.current.fire = true;
        startRun();
      } else if (event.code === "KeyR") {
        reload();
      } else if (event.code === "Digit1") {
        selectWeapon("ember-rod");
      } else if (event.code === "Digit2") {
        selectWeapon("storm-staff");
      } else if (event.code === "Digit3") {
        selectWeapon("soulburst");
      } else if (event.code === "Escape") {
        togglePause();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const direction = directionByCode.get(event.code);
      if (direction) setDirection(direction, false, "keyboard");
      if (event.code === "Space") controlsRef.current.fire = false;
    };
    const onWindowBlur = () => {
      keyboardRef.current.clear();
      directionsRef.current.clear();
      controlsRef.current.fire = false;
      refreshMovement();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [refreshMovement, reload, selectWeapon, setDirection, startRun, togglePause]);

  return (
    <main className="game-shell" aria-label="The Ashen Keep first-person game">
      <div ref={sceneRef} className="game-scene">
        {hydrated ? (
          <Suspense fallback={<div className="game-loading">OPENING THE CRYPT</div>}>
            <GameWorld
              key={roundId}
              controlsRef={controlsRef}
              enemySpriteUrl={enemySprite?.url ?? null}
              roundId={roundId}
              onHudUpdate={receiveHud}
              onAudio={playAudio}
              onReady={markReady}
              onStart={startRun}
            />
          </Suspense>
        ) : (
          <div className="game-loading">OPENING THE CRYPT</div>
        )}
      </div>
      <div className="game-scanlines" aria-hidden="true" />
      <div className="game-vignette" aria-hidden="true" />

      <header className="game-topbar">
        <div className="game-brand">
          <div className="game-seal" aria-hidden="true"><Sparkles /></div>
          <div className="game-brand-copy">
            <p>THE ASHEN KEEP</p>
            <h1>CRYPT OF THE FALLEN STAR</h1>
          </div>
        </div>
        <div className="game-top-actions">
          <span className="game-level-chip"><span className="game-status-dot" />LEVEL 01</span>
          <Button
            variant="outline"
            size="icon"
            className="game-icon-button"
            aria-label="Custom Sprites"
            title="Custom Sprites"
            aria-haspopup="dialog"
            onClick={() => setCustomSpritesOpen(true)}
          >
            <ImagePlus />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="game-icon-button"
            aria-label={soundOn ? "Mute sound" : "Unmute sound"}
            title={soundOn ? "Mute sound" : "Unmute sound"}
            onClick={toggleSound}
          >
            {soundOn ? <Volume2 /> : <VolumeX />}
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="game-icon-button"
            aria-label={hud.phase === "paused" ? "Resume game" : "Pause game"}
            title={hud.phase === "paused" ? "Resume" : "Pause"}
            onClick={togglePause}
            disabled={hud.phase === "won" || hud.phase === "lost"}
          >
            {hud.phase === "paused" ? <Play /> : <Pause />}
          </Button>
        </div>
      </header>

      <Dialog open={customSpritesOpen} onOpenChange={setCustomSpritesOpen}>
        <DialogContent className="game-sprite-dialog">
          <DialogHeader>
            <DialogTitle>Custom Sprites</DialogTitle>
            <DialogDescription>
              Choose PNG images from this device. They stay here until you refresh the game.
            </DialogDescription>
          </DialogHeader>
          <div className="game-sprite-options">
            <SpriteUploadField
              id="enemy"
              label="ENEMY PNG"
              asset={enemySprite}
              inputRef={enemySpriteInputRef}
              onChange={handleSpriteFile("enemy")}
              onRemove={() => removeSprite("enemy")}
            />
            <SpriteUploadField
              id="gun"
              label="PLAYER GUN PNG"
              asset={gunSprite}
              inputRef={gunSpriteInputRef}
              onChange={handleSpriteFile("gun")}
              onRemove={() => removeSprite("gun")}
            />
          </div>
          <p className="game-sprite-error" aria-live="polite">{spriteUploadError}</p>
        </DialogContent>
      </Dialog>

      <section className="game-readout" aria-label="Game status">
        <div className="game-health-readout">
          <div className="game-readout-label"><Shield /> VITALS</div>
          <div className="game-health-line">
            <progress max={100} value={hud.health} aria-label={`Health ${hud.health} percent`} />
            <span>{hud.health}</span>
          </div>
        </div>
        <div className="game-stat-readout">
          <span className="game-readout-label">WRAITHS</span>
          <strong>{String(hud.remaining).padStart(2, "0")}</strong>
        </div>
        <div className="game-stat-readout game-kill-readout">
          <span className="game-readout-label">BANISHED</span>
          <strong>{String(hud.kills).padStart(2, "0")}</strong>
        </div>
        <div className="game-ammo-readout">
          <span className="game-readout-label">{WEAPONS.find((weapon) => weapon.id === hud.weaponId)?.shortName ?? "SPELL"}</span>
          <strong><span>{String(hud.ammo).padStart(2, "0")}</span><small> / {String(hud.reserve).padStart(2, "0")}</small></strong>
        </div>
      </section>

      <nav className="game-weapon-dock" aria-label="Choose a spell weapon">
        {WEAPONS.map((weapon) => (
          <Button
            key={weapon.id}
            variant="outline"
            className={`game-weapon-button${hud.weaponId === weapon.id ? " is-selected" : ""}`}
            aria-pressed={hud.weaponId === weapon.id}
            onClick={() => selectWeapon(weapon.id)}
          >
            {weapon.id === "ember-rod" ? <Flame /> : weapon.id === "storm-staff" ? <Zap /> : <Sparkles />}
            <span>{weapon.shortName}</span>
            <kbd>{weapon.id === "ember-rod" ? "1" : weapon.id === "storm-staff" ? "2" : "3"}</kbd>
          </Button>
        ))}
      </nav>

      <div className="game-reticle" aria-hidden="true"><span /></div>

      {gunSprite && (
        <img
          className="game-gun-sprite"
          src={gunSprite.url}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
      )}

      <div className="game-touch-controls">
        <div className="game-fire-side">
          <span className="game-control-caption">CAST</span>
          <Button
            variant="destructive"
            className="game-fire-button"
            aria-label="Fire spell"
            onPointerDown={fireDown}
            onPointerUp={fireUp}
            onPointerCancel={fireUp}
            onLostPointerCapture={fireUp}
          >
            <Flame />
            <span>FIRE</span>
          </Button>
        </div>

        <div className="game-move-side">
          <div className="game-move-toolbar">
            <span className="game-control-caption">MOVE</span>
            <Button
              variant="outline"
              size="sm"
              className="game-reload-button"
              aria-label="Reload spell energy"
              title="Reload (R)"
              onClick={reload}
            >
              <RotateCw />
              <span>RELOAD</span>
            </Button>
          </div>
          <div className="game-dpad" aria-label="Movement controls">
            <span />
            <Button variant="outline" size="icon" className="game-pad-button" aria-label="Move forward" onPointerDown={directionDown("forward")} onPointerUp={directionUp("forward")} onPointerCancel={directionUp("forward")} onLostPointerCapture={directionUp("forward")}><ChevronUp /></Button>
            <span />
            <Button variant="outline" size="icon" className="game-pad-button" aria-label="Move left" onPointerDown={directionDown("left")} onPointerUp={directionUp("left")} onPointerCancel={directionUp("left")} onLostPointerCapture={directionUp("left")}><ChevronLeft /></Button>
            <span className="game-pad-core" aria-hidden="true" />
            <Button variant="outline" size="icon" className="game-pad-button" aria-label="Move right" onPointerDown={directionDown("right")} onPointerUp={directionUp("right")} onPointerCancel={directionUp("right")} onLostPointerCapture={directionUp("right")}><ChevronRight /></Button>
            <span />
            <Button variant="outline" size="icon" className="game-pad-button" aria-label="Move backward" onPointerDown={directionDown("back")} onPointerUp={directionUp("back")} onPointerCancel={directionUp("back")} onLostPointerCapture={directionUp("back")}><ChevronDown /></Button>
            <span />
          </div>
        </div>
      </div>

      {hud.phase !== "running" && (
        <div className="game-result-scrim">
          <section className="game-result-panel" role="dialog" aria-modal="true" aria-labelledby="game-result-title">
            <p className="game-result-kicker">{hud.phase === "paused" ? "THE GATE STANDS STILL" : "CRYPT OF THE FALLEN STAR"}</p>
            <h2 id="game-result-title">
              {hud.phase === "paused" ? "PAUSED" : hud.phase === "won" ? "CURSE BROKEN" : "THE KEEP CLAIMS YOU"}
            </h2>
            <p className="game-result-summary">
              {hud.phase === "paused"
                ? ""
                : hud.phase === "won"
                  ? `${hud.kills} wraiths banished · the seal is yours`
                  : `${hud.kills} wraiths banished · the seal remains`}
            </p>
            <div className="game-result-actions">
              {hud.phase === "paused" && (
                <Button variant="outline" className="game-result-button" onClick={togglePause}>
                  <Play /> RESUME
                </Button>
              )}
              {hud.phase !== "paused" && (
                <Button variant="default" className="game-result-button" onClick={restart}>
                  <RotateCcw /> PLAY AGAIN
                </Button>
              )}
              {hud.phase === "paused" && (
                <Button variant="ghost" className="game-result-button game-restart-quiet" onClick={restart}>
                  <RotateCcw /> RESTART LEVEL
                </Button>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
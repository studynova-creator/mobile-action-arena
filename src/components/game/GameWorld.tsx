import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

import { LEVELS, WEAPONS, getWeapon, isLevelComplete } from "@/lib/ash-keep-rules";
import {
  createGameSimulation,
  damageEnemy,
  damagePlayer,
  moveEnemy,
  movePlayer,
  type GameSimulation,
  type SimEnemy,
} from "@/game/sim/ash-keep";
import type { ArenaControls, GameAudioEvent, HudSnapshot } from "./game-types";

interface Palette {
  sky: string;
  stone: string;
  stoneDark: string;
  stoneLight: string;
  rune: string;
  fire: string;
  storm: string;
  soul: string;
  foe: string;
  skin: string;
  gold: string;
  fill: string;
}

interface GameWorldProps {
  controlsRef: React.RefObject<ArenaControls>;
  enemySpriteUrl: string | null;
  roundId: number;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onAudio: (event: GameAudioEvent, weaponId: ArenaControls["weaponId"]) => void;
  onReady: () => void;
  onStart: () => void;
}

interface SpellTrail {
  object: THREE.Line | THREE.Mesh;
  life: number;
  duration: number;
}

function readToken(token: string) {
  const swatch = document.createElement("span");
  swatch.style.color = `var(${token})`;
  document.body.appendChild(swatch);
  const color = getComputedStyle(swatch).color;
  swatch.remove();
  return color;
}

function makePalette(): Palette {
  return {
    sky: readToken("--game-sky"),
    stone: readToken("--game-stone"),
    stoneDark: readToken("--game-stone-dark"),
    stoneLight: readToken("--game-stone-light"),
    rune: readToken("--game-rune"),
    fire: readToken("--game-fire"),
    storm: readToken("--game-storm"),
    soul: readToken("--game-soul"),
    foe: readToken("--game-foe"),
    skin: readToken("--game-skin"),
    gold: readToken("--game-gold"),
    fill: readToken("--game-fill"),
  };
}

function createStoneTexture(base: string, light: string, dark: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 96;
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.fillStyle = base;
  context.fillRect(0, 0, 96, 96);
  context.lineWidth = 3;
  context.strokeStyle = dark;
  for (let row = 0; row < 6; row += 1) {
    const offset = row % 2 === 0 ? 0 : 16;
    for (let column = -1; column < 4; column += 1) {
      const x = column * 32 + offset;
      const y = row * 16;
      context.fillStyle = row % 2 === 0 ? light : base;
      context.globalAlpha = 0.11;
      context.fillRect(x + 2, y + 2, 27, 11);
      context.globalAlpha = 1;
      context.strokeRect(x, y, 32, 16);
    }
  }

  let seed = 7341;
  for (let i = 0; i < 180; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const x = seed % 96;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const y = seed % 96;
    context.globalAlpha = i % 2 === 0 ? 0.12 : 0.07;
    context.fillStyle = i % 2 === 0 ? light : dark;
    context.fillRect(x, y, 2 + (i % 3), 2);
  }
  context.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function useEnemySpriteTexture(url: string | null) {
  const [loadedSprite, setLoadedSprite] = useState<{ url: string; texture: THREE.Texture } | null>(null);

  useEffect(() => {
    if (!url) return;
    let active = true;
    const texture = new THREE.TextureLoader().load(
      url,
      (loadedTexture) => {
        loadedTexture.colorSpace = THREE.SRGBColorSpace;
        loadedTexture.magFilter = THREE.NearestFilter;
        loadedTexture.minFilter = THREE.NearestFilter;
        loadedTexture.generateMipmaps = false;
        if (active) setLoadedSprite({ url, texture: loadedTexture });
        else loadedTexture.dispose();
      },
      undefined,
      () => {
        if (active) setLoadedSprite(null);
      },
    );

    return () => {
      active = false;
      texture.dispose();
    };
  }, [url]);

  return loadedSprite?.url === url ? loadedSprite.texture : null;
}

function containsObject(parent: THREE.Object3D, object: THREE.Object3D) {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current === parent) return true;
    current = current.parent;
  }
  return false;
}

function EnemyModel({
  enemy,
  index,
  palette,
  enemyTexture,
  groupRefs,
}: {
  enemy: SimEnemy;
  index: number;
  palette: Palette;
  enemyTexture: THREE.Texture | null;
  groupRefs: React.MutableRefObject<Array<THREE.Group | null>>;
}) {
  const image = enemyTexture?.image as { width?: number; height?: number } | undefined;
  const aspect = image?.width && image.height ? image.width / image.height : 0.78;
  const spriteWidth = Math.max(0.7, Math.min(2.2, aspect * 1.9));

  return (
    <group
      ref={(group) => {
        groupRefs.current[index] = group;
      }}
      position={[enemy.x, 0, enemy.z]}
      userData={{ enemyId: enemy.id }}
    >
      {enemyTexture ? (
        <mesh name="enemy-sprite" position={[0, 1.02, 0]}>
          <planeGeometry args={[spriteWidth, 1.9]} />
          <meshBasicMaterial
            map={enemyTexture}
            transparent
            alphaTest={0.025}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      ) : (
        <>
          <mesh name="enemy-body" position={[0, 0.88, 0]} castShadow>
            <capsuleGeometry args={[0.34, 0.62, 4, 7]} />
            <meshStandardMaterial color={palette.foe} emissive={palette.foe} emissiveIntensity={0.16} flatShading />
          </mesh>
          <mesh position={[0, 1.57, 0.015]} castShadow>
            <sphereGeometry args={[0.33, 8, 6]} />
            <meshStandardMaterial color={palette.stoneLight} flatShading />
          </mesh>
          <mesh position={[0, 1.61, 0.29]}>
            <boxGeometry args={[0.31, 0.075, 0.035]} />
            <meshBasicMaterial color={palette.fire} />
          </mesh>
          <mesh position={[0, 1.94, -0.02]} rotation={[0, 0, Math.PI]}>
            <coneGeometry args={[0.13, 0.43, 4]} />
            <meshStandardMaterial color={palette.gold} flatShading />
          </mesh>
        </>
      )}
    </group>
  );
}

function Torch({ position, palette }: { position: [number, number, number]; palette: Palette }) {
  return (
    <group position={position}>
      <mesh position={[0, -0.23, 0]}>
        <boxGeometry args={[0.32, 0.48, 0.26]} />
        <meshStandardMaterial color={palette.stoneLight} flatShading />
      </mesh>
      <mesh position={[0, 0.11, 0.02]}>
        <octahedronGeometry args={[0.18, 0]} />
        <meshBasicMaterial color={palette.fire} />
      </mesh>
      <pointLight color={palette.fire} intensity={2.2} distance={7} decay={2} />
    </group>
  );
}

function LookControls({
  controlsRef,
  yawRef,
  pitchRef,
  onStart,
}: {
  controlsRef: React.RefObject<ArenaControls>;
  yawRef: React.MutableRefObject<number>;
  pitchRef: React.MutableRefObject<number>;
  onStart: () => void;
}) {
  const { gl } = useThree();

  useEffect(() => {
    const canvas = gl.domElement;
    let activePointer: number | null = null;
    let previousX = 0;
    let previousY = 0;
    let activePointerType = "";
    canvas.style.touchAction = "none";

    const onDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      activePointer = event.pointerId;
      activePointerType = event.pointerType;
      previousX = event.clientX;
      previousY = event.clientY;
      controlsRef.current.started = true;
      if (event.pointerType === "mouse") controlsRef.current.fire = true;
      onStart();
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // The pointer can be released while the canvas is being replaced.
      }
    };
    const onMove = (event: PointerEvent) => {
      if (activePointer !== event.pointerId) return;
      const deltaX = event.clientX - previousX;
      const deltaY = event.clientY - previousY;
      previousX = event.clientX;
      previousY = event.clientY;
      yawRef.current -= deltaX * 0.0031;
      pitchRef.current = THREE.MathUtils.clamp(pitchRef.current - deltaY * 0.0024, -0.76, 0.76);
    };
    const onUp = (event: PointerEvent) => {
      if (activePointer !== event.pointerId) return;
      if (activePointerType === "mouse") controlsRef.current.fire = false;
      activePointer = null;
      activePointerType = "";
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };
  }, [controlsRef, gl, onStart, pitchRef, yawRef]);

  return null;
}

function ArenaScene({
  controlsRef,
  enemySpriteUrl,
  roundId,
  onHudUpdate,
  onAudio,
  onReady,
  onStart,
}: GameWorldProps) {
  const { camera, gl, scene } = useThree();
  const enemyTexture = useEnemySpriteTexture(enemySpriteUrl);
  const perspectiveCamera = camera as THREE.PerspectiveCamera;
  const paletteState = useState<Palette | null>(null);
  const palette = paletteState[0];
  const setPalette = paletteState[1];
  const simulation = useMemo(() => createGameSimulation(), [roundId]);
  const groupRefs = useRef<Array<THREE.Group | null>>([]);
  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const lastHudAt = useRef(0);
  const lastShotAt = useRef(-Infinity);
  const lastReloadToken = useRef(controlsRef.current.reloadToken);
  const reloadAt = useRef(0);
  const reloadWeaponId = useRef(controlsRef.current.weaponId);
  const flashUntil = useRef<number[]>([]);
  const trails = useRef<SpellTrail[]>([]);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const centerPoint = useMemo(() => new THREE.Vector2(0, 0), []);
  const ready = useRef(false);

  useEffect(() => {
    setPalette(makePalette());
  }, []);

  const wallTexture = useMemo(
    () => (palette ? createStoneTexture(palette.stone, palette.stoneLight, palette.stoneDark) : null),
    [palette],
  );
  const floorTexture = useMemo(
    () => (palette ? createStoneTexture(palette.stoneDark, palette.stone, palette.stoneLight) : null),
    [palette],
  );

  useEffect(
    () => () => {
      wallTexture?.dispose();
      floorTexture?.dispose();
    },
    [floorTexture, wallTexture],
  );

  const pushHud = useCallback(
    (force = false) => {
      const now = performance.now();
      if (!force && now - lastHudAt.current < 120) return;
      lastHudAt.current = now;
      const weapon = getWeapon(controlsRef.current.weaponId);
      const ammo = simulation.ammo[controlsRef.current.weaponId];
      if (!weapon) return;
      onHudUpdate({
        health: simulation.player.health,
        kills: simulation.kills,
        remaining: Math.max(0, (LEVELS[0]?.enemyCount ?? 0) - simulation.kills),
        ammo: ammo.magazine,
        reserve: ammo.reserve,
        weaponId: controlsRef.current.weaponId,
        phase: simulation.phase,
      });
    }, [controlsRef, onHudUpdate, simulation],
  );

  const addSpellTrail = useCallback(
    (destination: THREE.Vector3, color: string) => {
      const origin = perspectiveCamera.position.clone();
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([origin, destination]),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.96 }),
      );
      scene.add(line);
      trails.current.push({ object: line, life: 0.12, duration: 0.12 });
      const spark = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 6, 6),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
      );
      spark.position.copy(destination);
      scene.add(spark);
      trails.current.push({ object: spark, life: 0.16, duration: 0.16 });
    }, [perspectiveCamera, scene],
  );

  const beginReload = useCallback(
    (now: number) => {
      const id = controlsRef.current.weaponId;
      const weapon = getWeapon(id);
      const ammo = simulation.ammo[id];
      if (!weapon || ammo.reserve <= 0 || ammo.magazine >= weapon.magazine || reloadAt.current > now) return;
      reloadAt.current = now + weapon.reloadMs;
      reloadWeaponId.current = id;
      onAudio("reload", id);
    }, [controlsRef, onAudio, simulation],
  );

  useFrame((state, delta) => {
    if (!palette) return;
    const dt = Math.min(delta, 0.05);
    const now = state.clock.elapsedTime * 1000;
    const controls = controlsRef.current;
    const level = LEVELS[0];
    const selectedWeapon = getWeapon(controls.weaponId);
    if (!level || !selectedWeapon) return;

    if (controls.paused && simulation.phase === "running") simulation.phase = "paused";
    if (!controls.paused && simulation.phase === "paused") simulation.phase = "running";
    perspectiveCamera.position.set(simulation.player.x, 1.58, simulation.player.z);
    perspectiveCamera.rotation.order = "YXZ";
    perspectiveCamera.rotation.set(pitchRef.current, yawRef.current, 0, "YXZ");

    if (controls.started && !controls.paused && simulation.phase === "running") {
      simulation.player = {
        ...simulation.player,
        ...movePlayer(
          simulation.player,
          { forward: controls.moveZ, strafe: controls.moveX },
          yawRef.current,
          dt,
        ),
      };

      if (controls.reloadToken !== lastReloadToken.current) {
        lastReloadToken.current = controls.reloadToken;
        beginReload(now);
      }

      if (reloadAt.current > 0 && now >= reloadAt.current) {
        const reloadId = reloadWeaponId.current;
        const weapon = getWeapon(reloadId);
        const ammo = simulation.ammo[reloadId];
        if (weapon) {
          const transfer = Math.min(weapon.magazine - ammo.magazine, ammo.reserve);
          ammo.magazine += transfer;
          ammo.reserve -= transfer;
        }
        reloadAt.current = 0;
        pushHud(true);
      }

      if (controls.fire && now - lastShotAt.current >= selectedWeapon.cooldownMs) {
        const ammo = simulation.ammo[controls.weaponId];
        if (ammo.magazine <= 0) {
          beginReload(now);
        } else {
          ammo.magazine -= 1;
          lastShotAt.current = now;
          perspectiveCamera.updateMatrixWorld();
          raycaster.setFromCamera(centerPoint, perspectiveCamera);
          const activeGroups = simulation.enemies.flatMap((enemy, index) => {
            const group = groupRefs.current[index];
            return enemy.alive && group ? [{ index, group }] : [];
          });
          const intersections = raycaster.intersectObjects(activeGroups.map((entry) => entry.group), true);
          const hit = intersections[0];
          const hitTarget = hit
            ? activeGroups.find((entry) => containsObject(entry.group, hit.object))
            : undefined;
          const weaponColor =
            selectedWeapon.element === "fire"
              ? palette.fire
              : selectedWeapon.element === "storm"
                ? palette.storm
                : palette.soul;
          const end = hit?.point.clone() ?? raycaster.ray.origin.clone().addScaledVector(raycaster.ray.direction, 24);
          addSpellTrail(end, weaponColor);
          onAudio("shot", controls.weaponId);

          if (hitTarget) {
            const enemy = simulation.enemies[hitTarget.index];
            if (enemy) {
              const damaged = damageEnemy(enemy, controls.weaponId);
              simulation.enemies[hitTarget.index] = damaged;
              flashUntil.current[hitTarget.index] = now + 140;
              onAudio("impact", controls.weaponId);
              if (!damaged.alive) {
                simulation.kills += 1;
                onAudio("enemy-down", controls.weaponId);
                if (isLevelComplete(level.enemyCount - simulation.kills)) {
                  simulation.phase = "won";
                  controls.fire = false;
                  onAudio("victory", controls.weaponId);
                }
              }
            }
          }
          pushHud(true);
        }
      }

      for (let index = 0; index < simulation.enemies.length; index += 1) {
        const enemy = simulation.enemies[index];
        const group = groupRefs.current[index];
        if (!enemy || !group) continue;
        if (!enemy.alive) {
          group.visible = false;
          continue;
        }
        simulation.enemies[index] = moveEnemy(enemy, simulation.player, dt);
        const currentEnemy = simulation.enemies[index];
        if (!currentEnemy) continue;
        group.visible = true;
        group.position.set(currentEnemy.x, Math.sin(now * 0.002 + index) * 0.05, currentEnemy.z);
        group.rotation.y = Math.atan2(simulation.player.x - currentEnemy.x, simulation.player.z - currentEnemy.z);
        const body = group.getObjectByName("enemy-body");
        if (body instanceof THREE.Mesh && body.material instanceof THREE.MeshStandardMaterial) {
          body.material.emissiveIntensity = now < (flashUntil.current[index] ?? 0) ? 1.1 : 0.16;
        }
        const distance = Math.hypot(simulation.player.x - currentEnemy.x, simulation.player.z - currentEnemy.z);
        if (distance <= 1.8 && now >= currentEnemy.nextAttackAt) {
          simulation.player.health = damagePlayer(simulation.player.health, 9);
          simulation.enemies[index] = { ...currentEnemy, nextAttackAt: now + 1050 };
          onAudio("player-hit", controls.weaponId);
          if (simulation.player.health <= 0) {
            simulation.phase = "lost";
            controls.fire = false;
            onAudio("defeat", controls.weaponId);
          }
          pushHud(true);
        }
      }
    }

    for (let index = trails.current.length - 1; index >= 0; index -= 1) {
      const trail = trails.current[index];
      if (!trail) continue;
      trail.life -= dt;
      const material = trail.object.material;
      if (!Array.isArray(material) && "opacity" in material) {
        material.opacity = Math.max(0, trail.life / trail.duration);
      }
      if (trail.life <= 0) {
        scene.remove(trail.object);
        trail.object.geometry.dispose();
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material.dispose();
        trails.current.splice(index, 1);
      }
    }

    if (!ready.current) {
      ready.current = true;
      onReady();
    }
    pushHud();
  });

  useEffect(() => {
    const canvas = gl.domElement;
    return () => {
      for (const trail of trails.current) {
        scene.remove(trail.object);
        trail.object.geometry.dispose();
        const material = trail.object.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material.dispose();
      }
      canvas.style.touchAction = "";
    };
  }, [gl, scene]);

  if (!palette) return null;

  const enemies = simulation.enemies;
  const wallMaterial = wallTexture ? { map: wallTexture } : { color: palette.stone };
  const floorMaterial = floorTexture ? { map: floorTexture } : { color: palette.stoneDark };

  return (
    <>
      <LookControls
        controlsRef={controlsRef}
        yawRef={yawRef}
        pitchRef={pitchRef}
        onStart={onStart}
      />
      <color attach="background" args={[palette.sky]} />
      <fog attach="fog" args={[palette.sky, 18, 43]} />
      <ambientLight color={palette.fill} intensity={0.48} />
      <hemisphereLight args={[palette.stoneLight, palette.sky, 0.7]} />
      <directionalLight position={[-6, 11, 5]} color={palette.stoneLight} intensity={0.84} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} receiveShadow>
        <planeGeometry args={[30, 30]} />
        <meshStandardMaterial {...floorMaterial} color={palette.stoneDark} roughness={1} flatShading />
      </mesh>

      <mesh position={[0, 2.2, -15]} receiveShadow>
        <boxGeometry args={[31, 4.4, 0.9]} />
        <meshStandardMaterial {...wallMaterial} color={palette.stone} flatShading />
      </mesh>
      <mesh position={[0, 2.2, 15]} receiveShadow>
        <boxGeometry args={[31, 4.4, 0.9]} />
        <meshStandardMaterial {...wallMaterial} color={palette.stone} flatShading />
      </mesh>
      <mesh position={[-15, 2.2, 0]} receiveShadow>
        <boxGeometry args={[0.9, 4.4, 31]} />
        <meshStandardMaterial {...wallMaterial} color={palette.stone} flatShading />
      </mesh>
      <mesh position={[15, 2.2, 0]} receiveShadow>
        <boxGeometry args={[0.9, 4.4, 31]} />
        <meshStandardMaterial {...wallMaterial} color={palette.stone} flatShading />
      </mesh>

      {[
        [-11, -10],
        [11, -10],
        [-11, 10],
        [11, 10],
        [-7, 0],
        [7, 0],
      ].map(([x, z], index) => (
        <group key={`column-${index}`} position={[x ?? 0, 0, z ?? 0]}>
          <mesh position={[0, 2.1, 0]} castShadow>
            <cylinderGeometry args={[0.52, 0.66, 4.2, 7]} />
            <meshStandardMaterial color={palette.stoneLight} flatShading />
          </mesh>
          <mesh position={[0, 4.2, 0]}>
            <cylinderGeometry args={[0.75, 0.7, 0.34, 7]} />
            <meshStandardMaterial color={palette.gold} flatShading />
          </mesh>
        </group>
      ))}

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, -1.5]}>
        <torusGeometry args={[2.2, 0.045, 5, 48]} />
        <meshBasicMaterial color={palette.rune} />
      </mesh>
      <mesh position={[0, 0.38, -1.5]} castShadow>
        <cylinderGeometry args={[0.7, 0.9, 0.72, 7]} />
        <meshStandardMaterial color={palette.stoneLight} flatShading />
      </mesh>
      <pointLight position={[0, 1.4, -1.5]} color={palette.rune} intensity={1.6} distance={10} />

      <Torch position={[-13.2, 2.45, -8]} palette={palette} />
      <Torch position={[13.2, 2.45, -8]} palette={palette} />
      <Torch position={[-13.2, 2.45, 8]} palette={palette} />
      <Torch position={[13.2, 2.45, 8]} palette={palette} />

      {enemies.map((enemy, index) => (
        <EnemyModel
          key={enemy.id}
          enemy={enemy}
          index={index}
          palette={palette}
          enemyTexture={enemyTexture}
          groupRefs={groupRefs}
        />
      ))}

      <group position={[0.35, -0.34, -0.76]}>
        <mesh position={[0, 0.08, 0]} rotation={[0, 0, -0.25]}>
          <cylinderGeometry args={[0.045, 0.085, 0.72, 7]} />
          <meshStandardMaterial color={palette.stoneLight} metalness={0.15} flatShading />
        </mesh>
        <mesh position={[-0.02, -0.24, 0.04]} scale={[1, 0.8, 1.12]}>
          <sphereGeometry args={[0.17, 7, 5]} />
          <meshStandardMaterial color={palette.skin} flatShading />
        </mesh>
        <mesh position={[0.02, 0.48, 0]} rotation={[0, 0, 0.2]}>
          <octahedronGeometry args={[0.16, 0]} />
          <meshBasicMaterial
            color={
              controlsRef.current.weaponId === "ember-rod"
                ? palette.fire
                : controlsRef.current.weaponId === "storm-staff"
                  ? palette.storm
                  : palette.soul
            }
          />
        </mesh>
      </group>
    </>
  );
}

function GameCanvas(props: GameWorldProps) {
  return (
    <Canvas
      camera={{ position: [0, 1.58, 8.5], fov: 64, near: 0.1, far: 70 }}
      dpr={0.78}
      gl={{ antialias: false, powerPreference: "high-performance" }}
      onCreated={({ gl: renderer }) => {
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.shadowMap.enabled = false;
      }}
    >
      <ArenaScene {...props} />
    </Canvas>
  );
}

export default memo(GameCanvas);
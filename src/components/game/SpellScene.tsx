import { useEffect, useRef } from "react";
import * as THREE from "three";

import { clampHealth, getWeapon, LEVELS, WEAPONS, isLevelComplete } from "@/lib/ash-keep-rules";
import type { GameSceneProps } from "./game-types";

interface Enemy {
  group: THREE.Group;
  targets: THREE.Object3D[];
  bodyMaterial: THREE.MeshStandardMaterial;
  health: number;
  nextAttackAt: number;
  alive: boolean;
}

interface SpellTrail {
  object: THREE.Line | THREE.Mesh;
  life: number;
  duration: number;
}

const readColor = (token: string) => {
  const sample = document.createElement("span");
  sample.style.color = `var(${token})`;
  document.body.appendChild(sample);
  const resolvedColor = getComputedStyle(sample).color;
  sample.remove();
  return new THREE.Color(resolvedColor);
};

function makeEnemy(
  x: number,
  z: number,
  scene: THREE.Scene,
  stoneColor: THREE.Color,
  enemyColor: THREE.Color,
  eyeColor: THREE.Color,
) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const targets: THREE.Object3D[] = [];
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: enemyColor,
    roughness: 0.62,
    emissive: enemyColor,
    emissiveIntensity: 0.12,
  });
  const boneMaterial = new THREE.MeshStandardMaterial({ color: stoneColor, roughness: 0.9 });
  const eyeMaterial = new THREE.MeshStandardMaterial({
    color: eyeColor,
    emissive: eyeColor,
    emissiveIntensity: 2.4,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), bodyMaterial);
  body.position.y = 0.92;
  body.scale.set(0.82, 1.18, 0.68);
  body.castShadow = true;
  group.add(body);
  targets.push(body);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 12), boneMaterial);
  skull.position.y = 1.66;
  skull.scale.set(1, 0.82, 0.92);
  skull.castShadow = true;
  group.add(skull);
  targets.push(skull);

  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.55, 7), boneMaterial);
    horn.position.set(side * 0.27, 2.01, -0.02);
    horn.rotation.z = side * -0.34;
    horn.castShadow = true;
    group.add(horn);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), eyeMaterial);
    eye.position.set(side * 0.15, 1.68, 0.31);
    group.add(eye);
  }

  const shoulder = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.08, 6, 16),
    new THREE.MeshStandardMaterial({ color: stoneColor, metalness: 0.12, roughness: 0.75 }),
  );
  shoulder.position.y = 1.2;
  shoulder.rotation.x = Math.PI / 2;
  group.add(shoulder);
  scene.add(group);

  return { group, targets, bodyMaterial, health: 100, nextAttackAt: 0, alive: true } satisfies Enemy;
}

function addTorch(
  scene: THREE.Scene,
  x: number,
  z: number,
  stoneColor: THREE.Color,
  flameColor: THREE.Color,
) {
  const sconce = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.52, 0.28),
    new THREE.MeshStandardMaterial({ color: stoneColor, roughness: 0.85 }),
  );
  sconce.position.set(x, 2.25, z);
  scene.add(sconce);

  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 8, 8),
    new THREE.MeshBasicMaterial({ color: flameColor }),
  );
  flame.position.set(x, 2.68, z + 0.04);
  scene.add(flame);
  const light = new THREE.PointLight(flameColor, 3.2, 8, 2);
  light.position.copy(flame.position);
  scene.add(light);
}

function buildViewModel(camera: THREE.PerspectiveCamera, colors: Map<string, THREE.Color>) {
  const models = new Map<string, THREE.Group>();
  const handMaterial = new THREE.MeshStandardMaterial({
    color: colors.get("skin") ?? new THREE.Color(),
    roughness: 0.78,
  });

  for (const weapon of WEAPONS) {
    const accent = colors.get(weapon.element) ?? colors.get("gold") ?? new THREE.Color();
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.085, 0.72, 10),
      new THREE.MeshStandardMaterial({ color: colors.get("stone") ?? accent, metalness: 0.24, roughness: 0.55 }),
    );
    shaft.rotation.z = -0.25;
    shaft.position.y = 0.08;
    group.add(shaft);

    const grip = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), handMaterial);
    grip.position.set(-0.02, -0.25, 0.04);
    grip.scale.set(1, 0.78, 1.12);
    group.add(grip);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshStandardMaterial({
        color: accent,
        emissive: accent,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      }),
    );
    crystal.position.set(0.02, 0.48, 0);
    crystal.rotation.z = 0.2;
    group.add(crystal);
    group.position.set(0.34, -0.34, -0.76);
    group.rotation.z = -0.2;
    camera.add(group);
    models.set(weapon.id, group);
  }

  return models;
}

export default function SpellScene({
  controlsRef,
  roundId,
  onHudUpdate,
  onAudio,
}: GameSceneProps) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    const firstWeapon = WEAPONS[0];
    const level = LEVELS[0];
    if (!mount || !firstWeapon || !level) return;

    const sky = readColor("--game-sky");
    const stone = readColor("--game-stone");
    const stoneLight = readColor("--game-stone-light");
    const rune = readColor("--game-rune");
    const fire = readColor("--game-fire");
    const storm = readColor("--game-storm");
    const soul = readColor("--game-soul");
    const enemyGlow = readColor("--game-foe");
    const skin = readColor("--game-skin");
    const gold = readColor("--game-gold");
    const colorByElement = new Map<string, THREE.Color>([
      ["fire", fire],
      ["storm", storm],
      ["soul", soul],
      ["stone", stoneLight],
      ["skin", skin],
      ["gold", gold],
    ]);

    const scene = new THREE.Scene();
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, 18, 42);

    const camera = new THREE.PerspectiveCamera(
      64,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      70,
    );
    camera.position.set(0, 1.58, 8.5);
    camera.rotation.order = "YXZ";
    scene.add(camera);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = "spellgame-canvas";
    renderer.domElement.setAttribute("aria-label", "First-person view of the crypt");
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(stoneLight, sky, 1.55));
    const moonLight = new THREE.DirectionalLight(stoneLight, 1.25);
    moonLight.position.set(-5, 12, 7);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(1024, 1024);
    scene.add(moonLight);

    const floorMaterial = new THREE.MeshStandardMaterial({ color: stone, roughness: 0.94, metalness: 0.06 });
    const wallMaterial = new THREE.MeshStandardMaterial({ color: stone, roughness: 0.93, metalness: 0.04 });
    const trimMaterial = new THREE.MeshStandardMaterial({ color: stoneLight, roughness: 0.74, metalness: 0.18 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.035;
    floor.receiveShadow = true;
    scene.add(floor);

    for (let tile = -14; tile <= 14; tile += 2) {
      const verticalLine = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.015, 28), trimMaterial);
      verticalLine.position.set(tile, 0.01, 0);
      scene.add(verticalLine);
      const horizontalLine = new THREE.Mesh(new THREE.BoxGeometry(28, 0.015, 0.025), trimMaterial);
      horizontalLine.position.set(0, 0.011, tile);
      scene.add(horizontalLine);
    }

    const addWall = (width: number, height: number, depth: number, x: number, z: number) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMaterial);
      wall.position.set(x, height / 2, z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      scene.add(wall);
    };
    addWall(31, 4.5, 0.9, 0, -15);
    addWall(31, 4.5, 0.9, 0, 15);
    addWall(0.9, 4.5, 31, -15, 0);
    addWall(0.9, 4.5, 31, 15, 0);

    const columnMaterial = new THREE.MeshStandardMaterial({ color: stoneLight, roughness: 0.83 });
    for (const [x, z] of [
      [-11, -10],
      [11, -10],
      [-11, 10],
      [11, 10],
      [-7, 0],
      [7, 0],
    ]) {
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 4.4, 9), columnMaterial);
      column.position.set(x, 2.2, z);
      column.castShadow = true;
      column.receiveShadow = true;
      scene.add(column);
      const capital = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.72, 0.34, 9), trimMaterial);
      capital.position.set(x, 4.34, z);
      scene.add(capital);
    }

    const runeRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.2, 0.035, 8, 80),
      new THREE.MeshStandardMaterial({ color: rune, emissive: rune, emissiveIntensity: 0.8 }),
    );
    runeRing.rotation.x = Math.PI / 2;
    runeRing.position.set(0, 0.035, -1.5);
    scene.add(runeRing);
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.35, 0.018, 6, 64),
      new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.76 }),
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.set(0, 0.038, -1.5);
    scene.add(innerRing);
    const altar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.9, 0.72, 8),
      new THREE.MeshStandardMaterial({ color: stoneLight, roughness: 0.62, metalness: 0.12 }),
    );
    altar.position.set(0, 0.33, -1.5);
    altar.castShadow = true;
    scene.add(altar);
    const altarLight = new THREE.PointLight(rune, 2.7, 12, 1.8);
    altarLight.position.set(0, 1.4, -1.5);
    scene.add(altarLight);

    addTorch(scene, -13.1, -8, stoneLight, fire);
    addTorch(scene, 13.1, -8, stoneLight, fire);
    addTorch(scene, -13.1, 8, stoneLight, fire);
    addTorch(scene, 13.1, 8, stoneLight, fire);

    const enemies = [
      [-6, -7],
      [-2, -10],
      [2, -12],
      [6, -8],
      [-10, -1],
      [10, -1],
      [0, -14],
    ].map(([x, z]) => makeEnemy(x ?? 0, z ?? 0, scene, stoneLight, enemyGlow, fire));

    const viewModels = buildViewModel(camera, colorByElement);
    let activeWeaponId = controlsRef.current.weaponId;
    viewModels.forEach((model, id) => {
      model.visible = id === activeWeaponId;
    });

    const ammoByWeapon = new Map(
      WEAPONS.map((weapon) => [weapon.id, { magazine: weapon.magazine, reserve: weapon.reserve }] as const),
    );
    let health = 100;
    let kills = 0;
    let phase: HudSnapshot["phase"] = "running";
    let yaw = 0;
    let pitch = 0;
    let lastShotAt = -Infinity;
    let lastHudAt = 0;
    let lastReloadToken = controlsRef.current.reloadToken;
    let reloadAt = 0;
    let reloadWeaponId = activeWeaponId;
    let lastFrameAt = performance.now();
    const trails: SpellTrail[] = [];
    const raycaster = new THREE.Raycaster();
    const canvas = renderer.domElement;
    let lookPointer: number | null = null;
    let pointerX = 0;
    let pointerY = 0;

    const emitHud = (force = false) => {
      const now = performance.now();
      if (!force && now - lastHudAt < 120) return;
      lastHudAt = now;
      const weapon = getWeapon(activeWeaponId);
      const ammo = ammoByWeapon.get(activeWeaponId);
      if (!weapon || !ammo) return;
      onHudUpdate({
        health,
        kills,
        remaining: Math.max(0, level.enemyCount - kills),
        ammo: ammo.magazine,
        reserve: ammo.reserve,
        weaponId: activeWeaponId,
        phase,
      });
    };

    const addTrail = (destination: THREE.Vector3, color: THREE.Color) => {
      const origin = camera.position.clone().add(new THREE.Vector3(0, -0.04, 0));
      const geometry = new THREE.BufferGeometry().setFromPoints([origin, destination]);
      const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.96 });
      const beam = new THREE.Line(geometry, material);
      scene.add(beam);
      trails.push({ object: beam, life: 0.11, duration: 0.11 });
      const spark = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 8),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }),
      );
      spark.position.copy(destination);
      scene.add(spark);
      trails.push({ object: spark, life: 0.16, duration: 0.16 });
    };

    const shoot = (now: number) => {
      const weapon = getWeapon(activeWeaponId);
      const ammo = ammoByWeapon.get(activeWeaponId);
      if (!weapon || !ammo || ammo.magazine <= 0) return;
      ammo.magazine -= 1;
      lastShotAt = now;
      const spellColor = colorByElement.get(weapon.element) ?? rune;
      raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
      let nearestEnemy: Enemy | null = null;
      let nearestDistance = Infinity;
      let hitPoint = camera.position.clone().addScaledVector(raycaster.ray.direction, 27);

      for (const enemy of enemies) {
        if (!enemy.alive) continue;
        const hit = raycaster.intersectObjects(enemy.targets, false)[0];
        if (hit && hit.distance < nearestDistance) {
          nearestDistance = hit.distance;
          nearestEnemy = enemy;
          hitPoint = hit.point.clone();
        }
      }

      addTrail(hitPoint, spellColor);
      onAudio("shot", activeWeaponId);
      if (nearestEnemy) {
        nearestEnemy.health -= weapon.damage * weapon.pellets;
        nearestEnemy.bodyMaterial.emissiveIntensity = 1.15;
        window.setTimeout(() => {
          if (nearestEnemy?.alive) nearestEnemy.bodyMaterial.emissiveIntensity = 0.12;
        }, 110);
        onAudio("impact", activeWeaponId);
        if (nearestEnemy.health <= 0) {
          nearestEnemy.alive = false;
          scene.remove(nearestEnemy.group);
          kills += 1;
          onAudio("enemy-down", activeWeaponId);
          if (isLevelComplete(level.enemyCount - kills)) {
            phase = "won";
            controlsRef.current.fire = false;
            onAudio("victory", activeWeaponId);
          }
        }
      }
      emitHud(true);
    };

    const startReload = (now: number) => {
      const weapon = getWeapon(activeWeaponId);
      const ammo = ammoByWeapon.get(activeWeaponId);
      if (!weapon || !ammo || ammo.reserve <= 0 || ammo.magazine >= weapon.magazine || reloadAt > now) return;
      reloadAt = now + weapon.reloadMs;
      reloadWeaponId = activeWeaponId;
      onAudio("reload", activeWeaponId);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      lookPointer = event.pointerId;
      pointerX = event.clientX;
      pointerY = event.clientY;
      controlsRef.current.started = true;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // The pointer may already have been released while the scene mounted.
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      if (lookPointer !== event.pointerId) return;
      const deltaX = event.clientX - pointerX;
      const deltaY = event.clientY - pointerY;
      pointerX = event.clientX;
      pointerY = event.clientY;
      yaw -= deltaX * 0.0031;
      pitch = THREE.MathUtils.clamp(pitch - deltaY * 0.0024, -0.76, 0.76);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (lookPointer === event.pointerId) lookPointer = null;
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resizeObserver.observe(mount);

    const animate = (now: number) => {
      const delta = Math.min(0.06, Math.max(0, (now - lastFrameAt) / 1000));
      lastFrameAt = now;
      const controls = controlsRef.current;
      camera.rotation.set(pitch, yaw, 0, "YXZ");
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, -13.2, 13.2);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, -13.2, 13.2);

      if (controls.weaponId !== activeWeaponId) {
        activeWeaponId = controls.weaponId;
        viewModels.forEach((model, id) => {
          model.visible = id === activeWeaponId;
        });
        emitHud(true);
      }

      if (controls.paused && phase === "running") phase = "paused";
      if (!controls.paused && phase === "paused") phase = "running";

      if (controls.started && !controls.paused && phase === "running") {
        const move = new THREE.Vector3(controls.moveX, 0, -controls.moveZ);
        if (move.lengthSq() > 0) {
          move.normalize();
          const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
          const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
          const movement = right.multiplyScalar(move.x).add(forward.multiplyScalar(-move.z));
          const beforeX = camera.position.x;
          const beforeZ = camera.position.z;
          camera.position.addScaledVector(movement, 5.3 * delta);
          camera.position.x = THREE.MathUtils.clamp(camera.position.x, -13.2, 13.2);
          camera.position.z = THREE.MathUtils.clamp(camera.position.z, -13.2, 13.2);
          if (Math.sin(now * 0.012) > 0.9) {
            const activeModel = viewModels.get(activeWeaponId);
            if (activeModel) activeModel.position.y = -0.34 + Math.sin(now * 0.025) * 0.012;
          }
          if (beforeX !== camera.position.x || beforeZ !== camera.position.z) emitHud();
        }

        if (controls.reloadToken !== lastReloadToken) {
          lastReloadToken = controls.reloadToken;
          startReload(now);
        }
        if (reloadAt > 0 && now >= reloadAt) {
          const reloadWeapon = getWeapon(reloadWeaponId);
          const reloadAmmo = ammoByWeapon.get(reloadWeaponId);
          if (reloadWeapon && reloadAmmo) {
            const needed = reloadWeapon.magazine - reloadAmmo.magazine;
            const loaded = Math.min(needed, reloadAmmo.reserve);
            reloadAmmo.magazine += loaded;
            reloadAmmo.reserve -= loaded;
          }
          reloadAt = 0;
          emitHud(true);
        }

        const activeWeapon = getWeapon(activeWeaponId);
        if (controls.fire && activeWeapon && now - lastShotAt >= activeWeapon.cooldownMs) {
          const ammo = ammoByWeapon.get(activeWeaponId);
          if (ammo && ammo.magazine > 0) shoot(now);
          else startReload(now);
        }

        for (const enemy of enemies) {
          if (!enemy.alive) continue;
          const offset = new THREE.Vector3(
            camera.position.x - enemy.group.position.x,
            0,
            camera.position.z - enemy.group.position.z,
          );
          const distance = offset.length();
          if (distance > 1.8) {
            offset.normalize();
            enemy.group.position.addScaledVector(offset, 1.18 * delta);
          } else if (now >= enemy.nextAttackAt) {
            enemy.nextAttackAt = now + 1050;
            health = clampHealth(health - 9);
            onAudio("player-hit", activeWeaponId);
            if (health <= 0) {
              phase = "lost";
              controlsRef.current.fire = false;
              onAudio("defeat", activeWeaponId);
            }
            emitHud(true);
          }
          enemy.group.lookAt(camera.position.x, 0.95, camera.position.z);
          enemy.group.position.y = Math.sin(now * 0.002 + enemy.group.position.x) * 0.055;
        }
      }

      for (let index = trails.length - 1; index >= 0; index -= 1) {
        const trail = trails[index];
        if (!trail) continue;
        trail.life -= delta;
        const material = (trail.object as THREE.Line | THREE.Mesh).material;
        if (Array.isArray(material)) {
          material.forEach((item) => {
            if ("opacity" in item) item.opacity = Math.max(0, trail.life / trail.duration);
          });
        } else if ("opacity" in material) {
          material.opacity = Math.max(0, trail.life / trail.duration);
        }
        if (trail.life <= 0) {
          scene.remove(trail.object);
          trail.object.geometry.dispose();
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose();
          trails.splice(index, 1);
        }
      }

      emitHud();
      renderer.render(scene, camera);
      frameId = window.requestAnimationFrame(animate);
    };
    let frameId = window.requestAnimationFrame(animate);
    emitHud(true);

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      for (const trail of trails) {
        scene.remove(trail.object);
        trail.object.geometry.dispose();
        const trailMaterials = Array.isArray(trail.object.material)
          ? trail.object.material
          : [trail.object.material];
        trailMaterials.forEach((material) => material.dispose());
      }
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      camera.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [controlsRef, onAudio, onHudUpdate, roundId]);

  return <div ref={mountRef} className="spellgame-canvas-mount" aria-hidden="true" />;
}
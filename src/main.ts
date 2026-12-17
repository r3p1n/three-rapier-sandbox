import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  createGhostCrate,
  createGoalOrb,
  createPlatform,
  createPlayer,
  createSpringCrate,
  createStaticFloor,
  createSwitch,
  createTriggerZone,
  findHoveredInteractable,
  getPlacementPoint,
  pushEntity,
  relocateGoalOrb,
  removeEntity,
  setEntityHighlighted,
  spawnCrate,
  syncEntities,
  syncPlayer,
  syncSpringCrate,
  updateGoalOrb,
  updatePlayer,
  type Interactable,
  type PhysicsEntity,
} from './world';

type ToolMode = 'build' | 'push' | 'erase' | 'inspect';

async function bootstrap(): Promise<void> {
  await RAPIER.init();

  const gravity = new RAPIER.Vector3(0, -9.81, 0);
  const world = new RAPIER.World(gravity);
  const eventQueue = new RAPIER.EventQueue(true);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x11131a);

  const camera = new THREE.PerspectiveCamera(
    60,
    window.innerWidth / window.innerHeight,
    0.1,
    200
  );
  camera.position.set(6, 5, 8);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  document.body.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.5, 0);
  controls.update();

  const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
  dirLight.position.set(8, 14, 6);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  scene.add(dirLight);

  const gridHelper = new THREE.GridHelper(40, 40, 0x4a4e69, 0x222436);
  gridHelper.position.y = 0.002;
  scene.add(gridHelper);

  const floorMesh = createStaticFloor(world, RAPIER, scene);
  const placementTargets: THREE.Object3D[] = [floorMesh];

  const entities: PhysicsEntity[] = [];

  const pulseSwitch = createSwitch(
    world,
    RAPIER,
    scene,
    'switch-1',
    2.5,
    1.5,
    (isOn) => {
      if (isOn) {
        for (const item of entities) {
          pushEntity(item, 0, 5.5, 0);
        }
      }
    }
  );
  placementTargets.push(pulseSwitch.mesh);

  const interactables: Interactable[] = [pulseSwitch];

  const triggerZone = createTriggerZone(
    world,
    RAPIER,
    scene,
    'zone-1',
    -2.5,
    -1.5,
    3.0,
    2.0,
    3.0
  );

  const liftPlatform = createPlatform(
    world,
    RAPIER,
    scene,
    'platform-1',
    0,
    -2.5
  );
  placementTargets.push(liftPlatform.mesh);

  const player = createPlayer(world, RAPIER, scene, 'player-1', 0, 4.5);
  const goalOrb = createGoalOrb(world, RAPIER, scene, -3.0, -3.0);
  let collectedCount = 0;

  const halfExtent = 0.5;
  const ghostMesh = createGhostCrate(scene, halfExtent);

  const hudEl = document.createElement('div');
  hudEl.style.position = 'fixed';
  hudEl.style.top = '12px';
  hudEl.style.left = '12px';
  hudEl.style.padding = '10px 14px';
  hudEl.style.borderRadius = '8px';
  hudEl.style.background = 'rgba(17, 19, 26, 0.78)';
  hudEl.style.color = '#f1f5f9';
  hudEl.style.fontFamily = 'monospace';
  hudEl.style.fontSize = '13px';
  hudEl.style.lineHeight = '1.5';
  hudEl.style.pointerEvents = 'none';
  hudEl.style.border = '1px solid rgba(255, 255, 255, 0.12)';
  document.body.appendChild(hudEl);

  let lastHudText = '';

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pressedKeys = new Set<string>();
  let hoveredInteractable: Interactable | null = null;
  let hoveredEntity: PhysicsEntity | null = null;
  let activeMode: ToolMode = 'build';
  let inspectInfo = 'none';
  let downX = 0;
  let downY = 0;
  let crateCounter = 1;

  function renderHud(): void {
    const platformY = liftPlatform.body.translation().y.toFixed(2);
    const parts = [
      `Mode: ${activeMode.toUpperCase()} [1-4]`,
      `Goals: ${collectedCount}`,
      `Crates: ${entities.length}`,
      `In Zone (${triggerZone.id}): ${triggerZone.insideIds.size}`,
      `Switch (${pulseSwitch.id}): ${pulseSwitch.isOn ? 'ON' : 'OFF'}`,
      `Platform Y: ${platformY}m`,
      `[WASD + Space] Move | [R] Reset`,
    ];

    if (activeMode === 'inspect') {
      parts.push(`Inspect: ${inspectInfo}`);
    }

    const nextText = parts.join(' | ');
    if (nextText !== lastHudText) {
      lastHudText = nextText;
      hudEl.textContent = nextText;
    }
  }

  function registerCrate(crate: PhysicsEntity): void {
    entities.push(crate);
    placementTargets.push(crate.mesh);
    interactables.push({
      id: crate.id,
      mesh: crate.mesh,
      setHighlighted: (highlighted) => setEntityHighlighted(crate, highlighted),
      onInteract: () => pushEntity(crate, 1.5, 5.0, -1.0),
    });
  }

  const springCrate = createSpringCrate(
    world,
    RAPIER,
    scene,
    'spring-crate-1',
    new THREE.Vector3(2.0, 5.8, -1.5),
    2.0,
    18.0,
    1.6,
    halfExtent
  );
  registerCrate(springCrate.crate);

  function updateHoverState(shiftPressed: boolean): void {
    const nextInteractable = findHoveredInteractable(
      raycaster,
      pointer,
      camera,
      interactables
    );

    if (nextInteractable !== hoveredInteractable) {
      hoveredInteractable?.setHighlighted?.(false);
      hoveredInteractable = nextInteractable;
    }

    hoveredEntity = hoveredInteractable
      ? entities.find((item) => item.mesh === hoveredInteractable?.mesh) ?? null
      : null;

    const isInteractingWithHovered =
      hoveredInteractable !== null && (activeMode !== 'build' || shiftPressed);

    if (isInteractingWithHovered && hoveredInteractable) {
      hoveredInteractable.setHighlighted?.(true);
      const hoverMat = (hoveredInteractable.mesh as THREE.Mesh).material;
      if (hoverMat instanceof THREE.MeshStandardMaterial) {
        const canEraseHere =
          activeMode === 'erase' &&
          hoveredEntity !== null &&
          hoveredEntity.id !== springCrate.crate.id;
        hoverMat.emissive.setHex(canEraseHere ? 0xef476f : 0xffbe0b);
        hoverMat.emissiveIntensity = canEraseHere ? 0.55 : 0.45;
      }
    } else {
      hoveredInteractable?.setHighlighted?.(false);
    }

    const showGhost = activeMode === 'build' && !shiftPressed;

    if (!showGhost) {
      ghostMesh.visible = false;
      return;
    }

    const point = getPlacementPoint(raycaster, pointer, camera, placementTargets);
    if (!point) {
      ghostMesh.visible = false;
      return;
    }

    ghostMesh.position.set(point.x, point.y + halfExtent, point.z);
    ghostMesh.visible = true;
  }

  function setMode(nextMode: ToolMode): void {
    activeMode = nextMode;
    if (nextMode !== 'inspect') {
      inspectInfo = 'none';
    }
    updateHoverState(false);
    renderHud();
  }

  function removeTargetCrate(
    targetToRemove: PhysicsEntity,
    shiftPressed: boolean
  ): void {
    if (targetToRemove.id === springCrate.crate.id) return;

    if (hoveredEntity === targetToRemove) {
      hoveredEntity = null;
      hoveredInteractable = null;
    }

    const interactableIndex = interactables.findIndex(
      (item) => item.mesh === targetToRemove.mesh
    );
    if (interactableIndex !== -1) {
      interactables.splice(interactableIndex, 1);
    }

    triggerZone.insideIds.delete(targetToRemove.id);
    triggerZone.setActive(triggerZone.insideIds.size > 0);

    removeEntity(world, scene, targetToRemove, entities, placementTargets);
    updateHoverState(shiftPressed);
  }

  function resetDynamicScene(): void {
    hoveredEntity = null;
    hoveredInteractable = null;

    const currentCrates = [...entities];
    for (const crate of currentCrates) {
      if (crate.id === springCrate.crate.id) {
        crate.body.setTranslation(
          {
            x: springCrate.anchorPos.x,
            y: springCrate.anchorPos.y - 2.0 - halfExtent,
            z: springCrate.anchorPos.z,
          },
          true
        );
        crate.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        crate.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        crate.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        continue;
      }

      const idx = interactables.findIndex((item) => item.mesh === crate.mesh);
      if (idx !== -1) {
        interactables.splice(idx, 1);
      }
      removeEntity(world, scene, crate, entities, placementTargets);
    }

    player.body.setNextKinematicTranslation({
      x: player.spawnPos.x,
      y: player.spawnPos.y,
      z: player.spawnPos.z,
    });
    player.body.setTranslation(
      { x: player.spawnPos.x, y: player.spawnPos.y, z: player.spawnPos.z },
      true
    );
    player.vy = 0;

    collectedCount = 0;
    relocateGoalOrb(goalOrb, -3.0, -3.0);

    pulseSwitch.resetState();
    triggerZone.insideIds.clear();
    triggerZone.setActive(false);
    inspectInfo = 'none';

    crateCounter = 1;
    registerCrate(
      spawnCrate(world, RAPIER, scene, `crate-${crateCounter++}`, 0, 3, 0, halfExtent, false)
    );
    registerCrate(
      spawnCrate(world, RAPIER, scene, `crate-${crateCounter++}`, 0.35, 5.5, 0.2, halfExtent, true)
    );
    registerCrate(
      spawnCrate(world, RAPIER, scene, `crate-${crateCounter++}`, -2, 0.6, 1, halfExtent, false)
    );

    syncPlayer(player);
    syncSpringCrate(springCrate);
    renderHud();
  }

  resetDynamicScene();

  function updatePointer(clientX: number, clientY: number): void {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  function findEntityByColliderHandle(handle: number): PhysicsEntity | null {
    return (
      entities.find(
        (item) =>
          item.body.numColliders() > 0 && item.body.collider(0).handle === handle
      ) ?? null
    );
  }

  renderer.domElement.addEventListener('pointermove', (event) => {
    updatePointer(event.clientX, event.clientY);
    updateHoverState(event.shiftKey);
  });

  renderer.domElement.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    downX = event.clientX;
    downY = event.clientY;
  });

  renderer.domElement.addEventListener('pointerup', (event) => {
    if (event.button !== 0) return;

    const movedDistance = Math.hypot(event.clientX - downX, event.clientY - downY);
    if (movedDistance > 5) return;

    updatePointer(event.clientX, event.clientY);

    if (event.shiftKey && hoveredInteractable) {
      hoveredInteractable.onInteract();
      return;
    }

    if (activeMode === 'push') {
      hoveredInteractable?.onInteract();
      return;
    }

    if (activeMode === 'erase') {
      if (hoveredEntity) {
        removeTargetCrate(hoveredEntity, event.shiftKey);
      }
      return;
    }

    if (activeMode === 'inspect') {
      if (!hoveredInteractable) {
        inspectInfo = 'empty space';
      } else if (hoveredEntity) {
        const p = hoveredEntity.body.translation();
        inspectInfo = `${hoveredEntity.id} @ (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
      } else {
        inspectInfo = `${hoveredInteractable.id} (state=${pulseSwitch.isOn ? 'ON' : 'OFF'})`;
      }
      renderHud();
      return;
    }

    const point = getPlacementPoint(raycaster, pointer, camera, placementTargets);
    if (!point) return;

    const isKey = event.altKey || crateCounter % 3 === 0;

    const newCrate = spawnCrate(
      world,
      RAPIER,
      scene,
      `crate-${crateCounter++}`,
      point.x,
      point.y + halfExtent + 0.05,
      point.z,
      halfExtent,
      isKey
    );

    registerCrate(newCrate);
  });

  window.addEventListener('keydown', (event) => {
    const keyLower = event.key.toLowerCase();
    pressedKeys.add(keyLower);

    if (event.code === 'Space') {
      event.preventDefault();
    }

    if (event.key === '1') {
      setMode('build');
      return;
    }
    if (event.key === '2') {
      setMode('push');
      return;
    }
    if (event.key === '3') {
      setMode('erase');
      return;
    }
    if (event.key === '4') {
      setMode('inspect');
      return;
    }

    if (keyLower === 'r' || keyLower === 'к') {
      event.preventDefault();
      resetDynamicScene();
      updateHoverState(event.shiftKey);
      return;
    }

    if (!hoveredEntity) return;

    const isDeleteKey =
      event.key === 'Delete' ||
      event.key === 'Backspace' ||
      keyLower === 'x' ||
      keyLower === 'ч';

    if (!isDeleteKey) return;

    event.preventDefault();
    removeTargetCrate(hoveredEntity, event.shiftKey);
  });

  window.addEventListener('keyup', (event) => {
    pressedKeys.delete(event.key.toLowerCase());
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  let lastTime = performance.now();

  function animate(): void {
    requestAnimationFrame(animate);

    const now = performance.now();
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    const shouldRaise = pulseSwitch.isOn || triggerZone.insideIds.size > 0;
    const targetY = shouldRaise ? liftPlatform.maxY : liftPlatform.minY;
    const current = liftPlatform.body.translation();
    const deltaY = targetY - current.y;
    const maxStep = liftPlatform.speed * dt;
    const nextY =
      Math.abs(deltaY) <= maxStep
        ? targetY
        : current.y + Math.sign(deltaY) * maxStep;

    liftPlatform.body.setNextKinematicTranslation({
      x: liftPlatform.baseX,
      y: nextY,
      z: liftPlatform.baseZ,
    });

    const forward =
      (pressedKeys.has('w') || pressedKeys.has('ц') ? 1 : 0) -
      (pressedKeys.has('s') || pressedKeys.has('і') ? 1 : 0);
    const right =
      (pressedKeys.has('d') || pressedKeys.has('в') ? 1 : 0) -
      (pressedKeys.has('a') || pressedKeys.has('ф') ? 1 : 0);
    const jump = pressedKeys.has(' ');

    updatePlayer(player, { forward, right, jump }, camera, dt);

    eventQueue.clear();
    world.step(eventQueue);

    const actualPos = liftPlatform.body.translation();
    liftPlatform.mesh.position.set(actualPos.x, actualPos.y, actualPos.z);

    eventQueue.drainCollisionEvents((handle1, handle2, started) => {
      if (
        started &&
        ((handle1 === player.collider.handle &&
          handle2 === goalOrb.sensorCollider.handle) ||
          (handle2 === player.collider.handle &&
            handle1 === goalOrb.sensorCollider.handle))
      ) {
        collectedCount += 1;
        const nextX = Number(((Math.random() * 2 - 1) * 7).toFixed(1));
        const nextZ = Number(((Math.random() * 2 - 1) * 7).toFixed(1));
        relocateGoalOrb(goalOrb, nextX, nextZ);
      }

      const zoneHandle = triggerZone.collider.handle;

      let otherHandle: number | null = null;
      if (handle1 === zoneHandle) {
        otherHandle = handle2;
      } else if (handle2 === zoneHandle) {
        otherHandle = handle1;
      }

      if (otherHandle === null) return;

      const entity = findEntityByColliderHandle(otherHandle);
      if (!entity) return;

      if (started) {
        triggerZone.insideIds.add(entity.id);
        console.log(`[Trigger ${triggerZone.id}] увійшов: ${entity.id}`);
      } else {
        triggerZone.insideIds.delete(entity.id);
        console.log(`[Trigger ${triggerZone.id}] вийшов: ${entity.id}`);
      }

      triggerZone.setActive(triggerZone.insideIds.size > 0);
    });

    syncEntities(entities);
    syncPlayer(player);
    syncSpringCrate(springCrate);
    updateGoalOrb(goalOrb, now / 1000);
    controls.update();
    renderHud();

    renderer.render(scene, camera);
  }

  animate();
}

bootstrap();
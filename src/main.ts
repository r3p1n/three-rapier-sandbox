import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  buildLevel,
  createGhostCrate,
  createGoalOrb,
  createPlayer,
  createStaticFloor,
  destroyLevel,
  findHoveredInteractable,
  getPlacementPoint,
  LEVEL_BLUEPRINTS,
  pushEntity,
  relocateGoalOrb,
  removeEntity,
  serializeSceneState,
  setEntityHighlighted,
  spawnCrate,
  syncEntities,
  syncPlayer,
  syncSpringCrate,
  updateGoalOrb,
  updatePlayer,
  type Interactable,
  type LevelBlueprint,
  type LevelRuntime,
  type PhysicsEntity,
  type SerializedSceneState,
} from './world';

type ToolMode = 'build' | 'push' | 'erase' | 'inspect';

interface ExtendedSaveState extends SerializedSceneState {
  levelId?: string;
}

const SAVE_STORAGE_KEY = 'three-rapier-sandbox-save-v1';
const LEVEL_ORDER = Object.keys(LEVEL_BLUEPRINTS);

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

  const player = createPlayer(world, RAPIER, scene, 'player-1', 0, 4.5);
  const goalOrb = createGoalOrb(world, RAPIER, scene, -3.0, -3.0);
  let collectedCount = 0;

  const halfExtent = 0.5;
  const ghostMesh = createGhostCrate(scene, halfExtent);

  const hudContainer = document.createElement('div');
  hudContainer.style.position = 'fixed';
  hudContainer.style.top = '12px';
  hudContainer.style.left = '12px';
  hudContainer.style.padding = '10px 14px';
  hudContainer.style.borderRadius = '8px';
  hudContainer.style.background = 'rgba(17, 19, 26, 0.78)';
  hudContainer.style.color = '#f1f5f9';
  hudContainer.style.fontFamily = 'monospace';
  hudContainer.style.fontSize = '13px';
  hudContainer.style.lineHeight = '1.5';
  hudContainer.style.border = '1px solid rgba(255, 255, 255, 0.12)';
  hudContainer.style.display = 'flex';
  hudContainer.style.flexDirection = 'column';
  hudContainer.style.gap = '6px';
  hudContainer.style.pointerEvents = 'auto';
  document.body.appendChild(hudContainer);

  const hudTextEl = document.createElement('div');
  hudTextEl.style.pointerEvents = 'none';
  hudContainer.appendChild(hudTextEl);

  const hudButtonsRow = document.createElement('div');
  hudButtonsRow.style.display = 'flex';
  hudButtonsRow.style.gap = '8px';
  hudContainer.appendChild(hudButtonsRow);

  const levelBtn = document.createElement('button');
  levelBtn.type = 'button';
  levelBtn.textContent = 'Next Level (Tab)';
  levelBtn.style.cursor = 'pointer';
  hudButtonsRow.appendChild(levelBtn);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.textContent = 'Save (Ctrl+S)';
  saveBtn.style.cursor = 'pointer';
  hudButtonsRow.appendChild(saveBtn);

  const loadBtn = document.createElement('button');
  loadBtn.type = 'button';
  loadBtn.textContent = 'Load (F9)';
  loadBtn.style.cursor = 'pointer';
  hudButtonsRow.appendChild(loadBtn);

  let lastHudText = '';
  let saveStatus = 'none';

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
  let levelIndex = 0;
  let levelRuntime: LevelRuntime;

  function renderHud(): void {
    const platformY = levelRuntime.platform.body.translation().y.toFixed(2);
    const dynamicCount = levelRuntime.crates.filter(
      (c) => c.id !== levelRuntime.springCrate.crate.id
    ).length;

    const parts = [
      `Level: ${levelRuntime.blueprint.id} (${levelRuntime.blueprint.name}) [Tab]`,
      `Mode: ${activeMode.toUpperCase()} [1-4]`,
      `Goals: ${collectedCount}`,
      `Crates: ${dynamicCount}`,
      `In Zone (${levelRuntime.triggerZone.id}): ${levelRuntime.triggerZone.insideIds.size}`,
      `Switch (${levelRuntime.switchEntity.id}): ${levelRuntime.switchEntity.isOn ? 'ON' : 'OFF'}`,
      `Platform Y: ${platformY}m`,
      `Save: ${saveStatus}`,
      `[WASD + Space] Move | [Alt+Click] Key | [R] Reset`,
    ];

    if (activeMode === 'inspect') {
      parts.push(`Inspect: ${inspectInfo}`);
    }

    const nextText = parts.join(' | ');
    if (nextText !== lastHudText) {
      lastHudText = nextText;
      hudTextEl.textContent = nextText;
    }
  }

  function registerCrate(crate: PhysicsEntity): void {
    levelRuntime.crates.push(crate);
    levelRuntime.placementTargets.push(crate.mesh);
    levelRuntime.interactables.push({
      id: crate.id,
      mesh: crate.mesh,
      setHighlighted: (highlighted) => setEntityHighlighted(crate, highlighted),
      onInteract: () => pushEntity(crate, 1.5, 5.0, -1.0),
    });
  }

  function updateHoverState(shiftPressed: boolean): void {
    const nextInteractable = findHoveredInteractable(
      raycaster,
      pointer,
      camera,
      levelRuntime.interactables
    );

    if (nextInteractable !== hoveredInteractable) {
      hoveredInteractable?.setHighlighted?.(false);
      hoveredInteractable = nextInteractable;
    }

    hoveredEntity = hoveredInteractable
      ? levelRuntime.crates.find(
          (item) => item.mesh === hoveredInteractable?.mesh
        ) ?? null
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
          hoveredEntity.id !== levelRuntime.springCrate.crate.id;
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

    const point = getPlacementPoint(
      raycaster,
      pointer,
      camera,
      levelRuntime.placementTargets
    );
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
    if (targetToRemove.id === levelRuntime.springCrate.crate.id) return;

    if (hoveredEntity === targetToRemove) {
      hoveredEntity = null;
      hoveredInteractable = null;
    }

    const interactableIndex = levelRuntime.interactables.findIndex(
      (item) => item.mesh === targetToRemove.mesh
    );
    if (interactableIndex !== -1) {
      levelRuntime.interactables.splice(interactableIndex, 1);
    }

    levelRuntime.triggerZone.insideIds.delete(targetToRemove.id);
    levelRuntime.triggerZone.setActive(
      levelRuntime.triggerZone.insideIds.size > 0
    );

    removeEntity(
      world,
      scene,
      targetToRemove,
      levelRuntime.crates,
      levelRuntime.placementTargets
    );
    updateHoverState(shiftPressed);
  }

  function applyBlueprint(
    blueprint: LevelBlueprint,
    options?: { keepScore?: boolean }
  ): void {
    if (levelRuntime) {
      destroyLevel(world, scene, levelRuntime);
    }

    hoveredEntity = null;
    hoveredInteractable = null;
    inspectInfo = 'none';

    levelRuntime = buildLevel(
      world,
      RAPIER,
      scene,
      floorMesh,
      blueprint,
      (isOn, crates) => {
        if (isOn) {
          for (const item of crates) {
            pushEntity(item, 0, 5.5, 0);
          }
        }
      }
    );

    player.spawnPos.set(
      blueprint.playerSpawn.x,
      blueprint.playerSpawn.y,
      blueprint.playerSpawn.z
    );
    player.body.setNextKinematicTranslation({
      x: blueprint.playerSpawn.x,
      y: blueprint.playerSpawn.y,
      z: blueprint.playerSpawn.z,
    });
    player.body.setTranslation(
      {
        x: blueprint.playerSpawn.x,
        y: blueprint.playerSpawn.y,
        z: blueprint.playerSpawn.z,
      },
      true
    );
    player.vy = 0;

    if (!options?.keepScore) {
      collectedCount = 0;
    }
    relocateGoalOrb(goalOrb, blueprint.goalSpawn.x, blueprint.goalSpawn.z);

    crateCounter = blueprint.crates.length + 1;
    eventQueue.clear();

    syncEntities(levelRuntime.crates);
    syncPlayer(player);
    syncSpringCrate(levelRuntime.springCrate);
    renderHud();
  }

  function switchToNextLevel(): void {
    levelIndex = (levelIndex + 1) % LEVEL_ORDER.length;
    const nextBlueprint = LEVEL_BLUEPRINTS[LEVEL_ORDER[levelIndex]];
    applyBlueprint(nextBlueprint);
    updateHoverState(false);
  }

  function saveSceneToStorage(): void {
    const base = serializeSceneState({
      entities: levelRuntime.crates,
      excludeCrateId: levelRuntime.springCrate.crate.id,
      crateCounter,
      collectedCount,
      switchOn: levelRuntime.switchEntity.isOn,
      player,
      goalOrb,
    });

    const snapshot: ExtendedSaveState = {
      ...base,
      levelId: levelRuntime.blueprint.id,
    };

    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(snapshot));
    saveStatus = `saved ${levelRuntime.blueprint.id} (${snapshot.crates.length})`;
    renderHud();
  }

  function loadSceneFromStorage(): void {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) {
      saveStatus = 'no save';
      renderHud();
      return;
    }

    let snapshot: ExtendedSaveState;
    try {
      snapshot = JSON.parse(raw) as ExtendedSaveState;
    } catch {
      saveStatus = 'invalid JSON';
      renderHud();
      return;
    }

    const targetLevelId = snapshot.levelId ?? LEVEL_ORDER[0];
    const nextIndex = LEVEL_ORDER.indexOf(targetLevelId);
    levelIndex = nextIndex !== -1 ? nextIndex : 0;
    const blueprint = LEVEL_BLUEPRINTS[LEVEL_ORDER[levelIndex]];

    applyBlueprint(blueprint, { keepScore: true });

    const currentCrates = [...levelRuntime.crates];
    for (const crate of currentCrates) {
      if (crate.id === levelRuntime.springCrate.crate.id) continue;
      const idx = levelRuntime.interactables.findIndex(
        (item) => item.mesh === crate.mesh
      );
      if (idx !== -1) {
        levelRuntime.interactables.splice(idx, 1);
      }
      removeEntity(
        world,
        scene,
        crate,
        levelRuntime.crates,
        levelRuntime.placementTargets
      );
    }

    crateCounter = snapshot.crateCounter;
    collectedCount = snapshot.collectedCount;

    if (levelRuntime.switchEntity.isOn !== snapshot.switchOn) {
      levelRuntime.switchEntity.resetState();
      if (snapshot.switchOn) {
        levelRuntime.switchEntity.onInteract();
      }
    }

    player.body.setNextKinematicTranslation({
      x: snapshot.player.x,
      y: snapshot.player.y,
      z: snapshot.player.z,
    });
    player.body.setTranslation(
      { x: snapshot.player.x, y: snapshot.player.y, z: snapshot.player.z },
      true
    );
    player.vy = snapshot.player.vy;

    relocateGoalOrb(goalOrb, snapshot.goal.x, snapshot.goal.z);

    for (const crateState of snapshot.crates) {
      const restored = spawnCrate(
        world,
        RAPIER,
        scene,
        crateState.id,
        crateState.translation.x,
        crateState.translation.y,
        crateState.translation.z,
        crateState.halfExtent,
        crateState.isKey
      );
      restored.body.setRotation(crateState.rotation, true);
      restored.body.setLinvel(crateState.linvel, true);
      restored.body.setAngvel(crateState.angvel, true);
      registerCrate(restored);
    }

    syncEntities(levelRuntime.crates);
    syncPlayer(player);
    syncSpringCrate(levelRuntime.springCrate);
    saveStatus = `loaded ${blueprint.id} (${snapshot.crates.length})`;
    renderHud();
  }

  levelBtn.addEventListener('click', () => {
    switchToNextLevel();
  });

  saveBtn.addEventListener('click', () => {
    saveSceneToStorage();
  });

  loadBtn.addEventListener('click', () => {
    loadSceneFromStorage();
    updateHoverState(false);
  });

  applyBlueprint(LEVEL_BLUEPRINTS[LEVEL_ORDER[levelIndex]]);

  function updatePointer(clientX: number, clientY: number): void {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  function findEntityByColliderHandle(handle: number): PhysicsEntity | null {
    return (
      levelRuntime.crates.find(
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
        const kind = hoveredEntity.isKey ? 'KEY' : 'NORMAL';
        inspectInfo = `${hoveredEntity.id} [${kind}] @ (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
      } else {
        inspectInfo = `${hoveredInteractable.id} (state=${levelRuntime.switchEntity.isOn ? 'ON' : 'OFF'})`;
      }
      renderHud();
      return;
    }

    const point = getPlacementPoint(
      raycaster,
      pointer,
      camera,
      levelRuntime.placementTargets
    );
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

    if (event.code === 'Space' || event.code === 'Tab') {
      event.preventDefault();
    }

    if (event.code === 'Tab') {
      switchToNextLevel();
      return;
    }

    const isSaveShortcut =
      event.key === 'F5' ||
      event.code === 'F5' ||
      ((event.ctrlKey || event.metaKey) && keyLower === 's');

    if (isSaveShortcut) {
      event.preventDefault();
      saveSceneToStorage();
      return;
    }

    const isLoadShortcut = event.key === 'F9' || event.code === 'F9';

    if (isLoadShortcut) {
      event.preventDefault();
      loadSceneFromStorage();
      updateHoverState(event.shiftKey);
      return;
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
      applyBlueprint(levelRuntime.blueprint);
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

    const { platform, switchEntity, triggerZone, springCrate, crates } =
      levelRuntime;

    const shouldRaise = switchEntity.isOn || triggerZone.insideIds.size > 0;
    const targetY = shouldRaise ? platform.maxY : platform.minY;
    const current = platform.body.translation();
    const deltaY = targetY - current.y;
    const maxStep = platform.speed * dt;
    const nextY =
      Math.abs(deltaY) <= maxStep
        ? targetY
        : current.y + Math.sign(deltaY) * maxStep;

    platform.body.setNextKinematicTranslation({
      x: platform.baseX,
      y: nextY,
      z: platform.baseZ,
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

    const actualPos = platform.body.translation();
    platform.mesh.position.set(actualPos.x, actualPos.y, actualPos.z);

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

    syncEntities(crates);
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
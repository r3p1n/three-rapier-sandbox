import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  buildLevel,
  CHUNK_SIZE,
  createGhostCrate,
  createGoalOrb,
  createPlayer,
  createStaticFloor,
  destroyLevel,
  findHoveredInteractable,
  getChunkKey,
  getPlacementPoint,
  LEVEL_BLUEPRINTS,
  pushEntity,
  relocateGoalOrb,
  removeEntity,
  serializeSceneState,
  setEntityHighlighted,
  spawnCrate,
  spawnWorldChunk,
  syncEntities,
  syncPlayer,
  syncSpringCrate,
  unloadWorldChunk,
  updateFollowCamera,
  updateGoalOrb,
  updatePlayer,
  worldToChunkCoord,
  type CameraMode,
  type Interactable,
  type LevelBlueprint,
  type LevelRuntime,
  type PhysicsEntity,
  type SerializedSceneState,
  type WorldChunk,
} from './world';

type ToolMode = 'build' | 'push' | 'erase' | 'inspect';

interface ExtendedSaveState extends SerializedSceneState {
  levelId?: string;
}

const SAVE_STORAGE_KEY = 'three-rapier-sandbox-save-v1';
const LEVEL_ORDER = Object.keys(LEVEL_BLUEPRINTS);
const CHUNK_SEED = 1337;
const CHUNK_VIEW_RADIUS = 1;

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
    250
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

  const gridHelper = new THREE.GridHelper(120, 120, 0x4a4e69, 0x222436);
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

  const cameraBtn = document.createElement('button');
  cameraBtn.type = 'button';
  cameraBtn.textContent = 'Cam: ORBIT (V)';
  cameraBtn.style.cursor = 'pointer';
  hudButtonsRow.appendChild(cameraBtn);

  const levelBtn = document.createElement('button');
  levelBtn.type = 'button';
  levelBtn.textContent = 'Next Level (Tab)';
  levelBtn.style.cursor = 'pointer';
  hudButtonsRow.appendChild(levelBtn);

  const chunkBtn = document.createElement('button');
  chunkBtn.type = 'button';
  chunkBtn.textContent = 'Chunks: ON';
  chunkBtn.style.cursor = 'pointer';
  hudButtonsRow.appendChild(chunkBtn);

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
  let cameraMode: CameraMode = 'orbit';
  const followTarget = controls.target.clone();
  let inspectInfo = 'none';
  let downX = 0;
  let downY = 0;
  let crateCounter = 1;
  let levelIndex = 0;
  let levelRuntime: LevelRuntime;

  const activeChunks = new Map<string, WorldChunk>();
  let chunkStreamingEnabled = true;
  let lastPlayerChunk = { cx: Number.NaN, cz: Number.NaN };

  function getAllEntities(): PhysicsEntity[] {
    const chunkCrates: PhysicsEntity[] = [];
    for (const chunk of activeChunks.values()) {
      chunkCrates.push(...chunk.crates);
    }
    return [...levelRuntime.crates, ...chunkCrates];
  }

  function syncCameraButton(): void {
    cameraBtn.textContent = `Cam: ${cameraMode.toUpperCase()} (V)`;
  }

  function setCameraMode(nextMode: CameraMode): void {
    cameraMode = nextMode;
    if (cameraMode === 'follow') {
      const p = player.body.translation();
      followTarget.set(p.x, p.y + 1.0, p.z);
    }
    syncCameraButton();
    renderHud();
  }

  function renderHud(): void {
    const platformY = levelRuntime.platform.body.translation().y.toFixed(2);
    const dynamicCount = levelRuntime.crates.filter(
      (c) => c.id !== levelRuntime.springCrate.crate.id
    ).length;
    const pPos = player.body.translation();
    const cx = worldToChunkCoord(pPos.x, CHUNK_SIZE);
    const cz = worldToChunkCoord(pPos.z, CHUNK_SIZE);

    const parts = [
      `Cam: ${cameraMode.toUpperCase()} [V]`,
      `Level: ${levelRuntime.blueprint.id} [Tab]`,
      `Chunk: (${cx},${cz}) [${chunkStreamingEnabled ? activeChunks.size : 'OFF'}]`,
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

  function unregisterChunkCrate(crate: PhysicsEntity): void {
    if (hoveredEntity === crate) {
      hoveredEntity = null;
      hoveredInteractable = null;
    }

    const targetIdx = levelRuntime.placementTargets.indexOf(crate.mesh);
    if (targetIdx !== -1) {
      levelRuntime.placementTargets.splice(targetIdx, 1);
    }

    const interactableIdx = levelRuntime.interactables.findIndex(
      (item) => item.mesh === crate.mesh
    );
    if (interactableIdx !== -1) {
      levelRuntime.interactables.splice(interactableIdx, 1);
    }

    levelRuntime.triggerZone.insideIds.delete(crate.id);
    levelRuntime.triggerZone.setActive(
      levelRuntime.triggerZone.insideIds.size > 0
    );
  }

  function clearAllChunks(): void {
    for (const chunk of activeChunks.values()) {
      for (const crate of chunk.crates) {
        unregisterChunkCrate(crate);
      }
      unloadWorldChunk(world, scene, chunk);
    }
    activeChunks.clear();
    lastPlayerChunk = { cx: Number.NaN, cz: Number.NaN };
  }

  function syncChunksAroundPlayer(force = false): void {
    if (!levelRuntime) return;

    if (!chunkStreamingEnabled) {
      if (activeChunks.size > 0) {
        clearAllChunks();
      }
      return;
    }

    const pos = player.body.translation();
    const centerX = worldToChunkCoord(pos.x, CHUNK_SIZE);
    const centerZ = worldToChunkCoord(pos.z, CHUNK_SIZE);

    if (
      !force &&
      centerX === lastPlayerChunk.cx &&
      centerZ === lastPlayerChunk.cz
    ) {
      return;
    }

    lastPlayerChunk = { cx: centerX, cz: centerZ };

    const desiredKeys = new Set<string>();
    for (let dz = -CHUNK_VIEW_RADIUS; dz <= CHUNK_VIEW_RADIUS; dz++) {
      for (let dx = -CHUNK_VIEW_RADIUS; dx <= CHUNK_VIEW_RADIUS; dx++) {
        desiredKeys.add(getChunkKey(centerX + dx, centerZ + dz));
      }
    }

    for (const [key, chunk] of activeChunks.entries()) {
      if (desiredKeys.has(key)) continue;
      for (const crate of chunk.crates) {
        unregisterChunkCrate(crate);
      }
      unloadWorldChunk(world, scene, chunk);
      activeChunks.delete(key);
    }

    for (let dz = -CHUNK_VIEW_RADIUS; dz <= CHUNK_VIEW_RADIUS; dz++) {
      for (let dx = -CHUNK_VIEW_RADIUS; dx <= CHUNK_VIEW_RADIUS; dx++) {
        const cx = centerX + dx;
        const cz = centerZ + dz;
        const key = getChunkKey(cx, cz);
        if (activeChunks.has(key)) continue;

        const chunk = spawnWorldChunk(
          world,
          RAPIER,
          scene,
          cx,
          cz,
          CHUNK_SEED,
          CHUNK_SIZE
        );
        activeChunks.set(key, chunk);

        for (const crate of chunk.crates) {
          levelRuntime.placementTargets.push(crate.mesh);
          levelRuntime.interactables.push({
            id: crate.id,
            mesh: crate.mesh,
            setHighlighted: (highlighted) =>
              setEntityHighlighted(crate, highlighted),
            onInteract: () => pushEntity(crate, 1.5, 5.0, -1.0),
          });
        }
      }
    }
  }

  function updateHoverState(shiftPressed: boolean): void {
    const allEntities = getAllEntities();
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
      ? allEntities.find((item) => item.mesh === hoveredInteractable?.mesh) ??
        null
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

    const isChunkCrate = [...activeChunks.values()].some((chunk) => {
      const idx = chunk.crates.indexOf(targetToRemove);
      if (idx === -1) return false;
      chunk.crates.splice(idx, 1);
      return true;
    });

    if (isChunkCrate) {
      const targetIdx = levelRuntime.placementTargets.indexOf(
        targetToRemove.mesh
      );
      if (targetIdx !== -1) {
        levelRuntime.placementTargets.splice(targetIdx, 1);
      }
      if (world.bodies.contains(targetToRemove.body.handle)) {
        world.removeRigidBody(targetToRemove.body);
      }
      scene.remove(targetToRemove.mesh);
      targetToRemove.mesh.geometry.dispose();
      if (Array.isArray(targetToRemove.mesh.material)) {
        targetToRemove.mesh.material.forEach((m) => m.dispose());
      } else {
        targetToRemove.mesh.material.dispose();
      }
    } else {
      removeEntity(
        world,
        scene,
        targetToRemove,
        levelRuntime.crates,
        levelRuntime.placementTargets
      );
    }

    updateHoverState(shiftPressed);
  }

  function applyBlueprint(
    blueprint: LevelBlueprint,
    options?: { keepScore?: boolean }
  ): void {
    clearAllChunks();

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

    if (cameraMode === 'follow') {
      followTarget.set(
        blueprint.playerSpawn.x,
        blueprint.playerSpawn.y + 1.0,
        blueprint.playerSpawn.z
      );
    }

    if (!options?.keepScore) {
      collectedCount = 0;
    }
    relocateGoalOrb(goalOrb, blueprint.goalSpawn.x, blueprint.goalSpawn.z);

    crateCounter = blueprint.crates.length + 1;
    eventQueue.clear();

    syncChunksAroundPlayer(true);
    syncEntities(getAllEntities());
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

    if (cameraMode === 'follow') {
      followTarget.set(
        snapshot.player.x,
        snapshot.player.y + 1.0,
        snapshot.player.z
      );
    }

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

    syncEntities(getAllEntities());
    syncPlayer(player);
    syncSpringCrate(levelRuntime.springCrate);
    saveStatus = `loaded ${blueprint.id} (${snapshot.crates.length})`;
    renderHud();
  }

  cameraBtn.addEventListener('click', () => {
    setCameraMode(cameraMode === 'orbit' ? 'follow' : 'orbit');
  });

  levelBtn.addEventListener('click', () => {
    switchToNextLevel();
  });

  chunkBtn.addEventListener('click', () => {
    chunkStreamingEnabled = !chunkStreamingEnabled;
    chunkBtn.textContent = `Chunks: ${chunkStreamingEnabled ? 'ON' : 'OFF'}`;
    syncChunksAroundPlayer(true);
    updateHoverState(false);
    renderHud();
  });

  saveBtn.addEventListener('click', () => {
    saveSceneToStorage();
  });

  loadBtn.addEventListener('click', () => {
    loadSceneFromStorage();
    updateHoverState(false);
  });

  syncCameraButton();
  applyBlueprint(LEVEL_BLUEPRINTS[LEVEL_ORDER[levelIndex]]);

  function updatePointer(clientX: number, clientY: number): void {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  function findEntityByColliderHandle(handle: number): PhysicsEntity | null {
    return (
      getAllEntities().find(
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

    if (keyLower === 'v' || keyLower === 'м') {
      event.preventDefault();
      setCameraMode(cameraMode === 'orbit' ? 'follow' : 'orbit');
      return;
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

    const { platform, switchEntity, triggerZone, springCrate } = levelRuntime;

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

    const playerMaxRadius = chunkStreamingEnabled ? CHUNK_SIZE * 6 : 18;
    updatePlayer(player, { forward, right, jump }, camera, dt, playerMaxRadius);

    eventQueue.clear();
    world.step(eventQueue);

    syncChunksAroundPlayer(false);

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

    syncEntities(getAllEntities());
    syncPlayer(player);
    syncSpringCrate(springCrate);
    updateGoalOrb(goalOrb, now / 1000);

    const pPos = player.body.translation();
    gridHelper.position.x =
      Math.floor(pPos.x / CHUNK_SIZE) * CHUNK_SIZE + CHUNK_SIZE * 0.5;
    gridHelper.position.z =
      Math.floor(pPos.z / CHUNK_SIZE) * CHUNK_SIZE + CHUNK_SIZE * 0.5;

    if (cameraMode === 'follow') {
      updateFollowCamera(camera, controls, pPos, followTarget, dt);
    }

    controls.update();
    renderHud();

    renderer.render(scene, camera);
  }

  animate();
}

bootstrap();
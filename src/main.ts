import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  createGhostCrate,
  createPlatform,
  createStaticFloor,
  createSwitch,
  createTriggerZone,
  findHoveredInteractable,
  getPlacementPoint,
  pushEntity,
  removeEntity,
  setEntityHighlighted,
  spawnCrate,
  syncEntities,
  type Interactable,
  type PhysicsEntity,
} from './world';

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
    1.0,
    -1.5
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
  let hoveredInteractable: Interactable | null = null;
  let hoveredEntity: PhysicsEntity | null = null;
  let downX = 0;
  let downY = 0;
  let crateCounter = 1;

  function renderHud(): void {
    const platformY = liftPlatform.body.translation().y.toFixed(2);
    const nextText = [
      `Crates: ${entities.length}`,
      `In Zone (${triggerZone.id}): ${triggerZone.insideIds.size}`,
      `Switch (${pulseSwitch.id}): ${pulseSwitch.isOn ? 'ON' : 'OFF'}`,
      `Platform Y: ${platformY}m`,
      `[R] Reset crates & switch`,
    ].join(' | ');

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

  function resetDynamicScene(): void {
    hoveredEntity = null;
    hoveredInteractable = null;

    const currentCrates = [...entities];
    for (const crate of currentCrates) {
      const idx = interactables.findIndex((item) => item.mesh === crate.mesh);
      if (idx !== -1) {
        interactables.splice(idx, 1);
      }
      removeEntity(world, scene, crate, entities, placementTargets);
    }

    pulseSwitch.resetState();
    triggerZone.insideIds.clear();
    triggerZone.setActive(false);

    crateCounter = 1;
    registerCrate(
      spawnCrate(world, RAPIER, scene, `crate-${crateCounter++}`, 0, 3, 0)
    );
    registerCrate(
      spawnCrate(world, RAPIER, scene, `crate-${crateCounter++}`, 0.35, 5.5, 0.2)
    );
    registerCrate(
      spawnCrate(world, RAPIER, scene, `crate-${crateCounter++}`, -2, 0.6, 1)
    );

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
      hoveredInteractable?.setHighlighted?.(true);
    }

    hoveredEntity = hoveredInteractable
      ? entities.find((item) => item.mesh === hoveredInteractable?.mesh) ?? null
      : null;

    if (hoveredInteractable && shiftPressed) {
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

    const point = getPlacementPoint(raycaster, pointer, camera, placementTargets);
    if (!point) return;

    const newCrate = spawnCrate(
      world,
      RAPIER,
      scene,
      `crate-${crateCounter++}`,
      point.x,
      point.y + halfExtent + 0.05,
      point.z,
      halfExtent
    );

    registerCrate(newCrate);
  });

  window.addEventListener('keydown', (event) => {
    const keyLower = event.key.toLowerCase();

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
    const targetToRemove = hoveredEntity;
    hoveredEntity = null;
    hoveredInteractable = null;

    const interactableIndex = interactables.findIndex(
      (item) => item.mesh === targetToRemove.mesh
    );
    if (interactableIndex !== -1) {
      interactables.splice(interactableIndex, 1);
    }

    triggerZone.insideIds.delete(targetToRemove.id);
    triggerZone.setActive(triggerZone.insideIds.size > 0);

    removeEntity(world, scene, targetToRemove, entities, placementTargets);
    updateHoverState(event.shiftKey);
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

    eventQueue.clear();
    world.step(eventQueue);

    const actualPos = liftPlatform.body.translation();
    liftPlatform.mesh.position.set(actualPos.x, actualPos.y, actualPos.z);

    eventQueue.drainCollisionEvents((handle1, handle2, started) => {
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
    controls.update();
    renderHud();

    renderer.render(scene, camera);
  }

  animate();
}

bootstrap();
import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  createGhostCrate,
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

  const entities: PhysicsEntity[] = [
    spawnCrate(world, RAPIER, scene, 'crate-1', 0, 3, 0),
    spawnCrate(world, RAPIER, scene, 'crate-2', 0.35, 5.5, 0.2),
    spawnCrate(world, RAPIER, scene, 'crate-3', -2, 0.6, 1),
  ];

  for (const entity of entities) {
    placementTargets.push(entity.mesh);
  }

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

  const interactables: Interactable[] = [
    pulseSwitch,
    ...entities.map((entity): Interactable => ({
      id: entity.id,
      mesh: entity.mesh,
      setHighlighted: (highlighted) => setEntityHighlighted(entity, highlighted),
      onInteract: () => pushEntity(entity, 1.5, 5.0, -1.0),
    })),
  ];

  const triggerZone = createTriggerZone(
    world,
    RAPIER,
    scene,
    'zone-1',
    -2.5,
    1.0,
    -1.5
  );

  const halfExtent = 0.5;
  const ghostMesh = createGhostCrate(scene, halfExtent);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let hoveredInteractable: Interactable | null = null;
  let hoveredEntity: PhysicsEntity | null = null;
  let downX = 0;
  let downY = 0;
  let crateCounter = entities.length + 1;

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

    entities.push(newCrate);
    placementTargets.push(newCrate.mesh);
    interactables.push({
      id: newCrate.id,
      mesh: newCrate.mesh,
      setHighlighted: (highlighted) => setEntityHighlighted(newCrate, highlighted),
      onInteract: () => pushEntity(newCrate, 1.5, 5.0, -1.0),
    });
  });

  window.addEventListener('keydown', (event) => {
    if (!hoveredEntity) return;

    const isDeleteKey =
      event.key === 'Delete' ||
      event.key === 'Backspace' ||
      event.key.toLowerCase() === 'x';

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

  function animate(): void {
    requestAnimationFrame(animate);

    eventQueue.clear();
    world.step(eventQueue);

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

    renderer.render(scene, camera);
  }

  animate();
}

bootstrap();
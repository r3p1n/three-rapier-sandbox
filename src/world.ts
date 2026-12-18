import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const CHUNK_SIZE = 12;
export type CameraMode = 'orbit' | 'follow';

export const COLLISION_GROUPS = {
  FLOOR: 1 << 0,
  PLAYER: 1 << 1,
  KEY_CRATE: 1 << 2,
  NORMAL_CRATE: 1 << 3,
  SENSOR: 1 << 4,
} as const;

export interface Interactable {
  id: string;
  mesh: THREE.Object3D;
  onInteract: () => void;
  setHighlighted?: (highlighted: boolean) => void;
}

export interface PhysicsEntity {
  id: string;
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
  isKey: boolean;
  halfExtent: number;
}

export interface SwitchEntity extends Interactable {
  isOn: boolean;
  body: RAPIER.RigidBody;
  resetState: () => void;
}

export interface TriggerZone {
  id: string;
  mesh: THREE.Mesh;
  collider: RAPIER.Collider;
  insideIds: Set<string>;
  setActive: (active: boolean) => void;
}

export interface PlatformEntity {
  id: string;
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
  baseX: number;
  baseZ: number;
  minY: number;
  maxY: number;
  speed: number;
}

export interface SpringCrate {
  anchorPos: THREE.Vector3;
  crate: PhysicsEntity;
  joint: RAPIER.ImpulseJoint;
  line: THREE.Line;
}

export interface PlayerEntity {
  id: string;
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  speed: number;
  jumpSpeed: number;
  vy: number;
  halfHeight: number;
  spawnPos: THREE.Vector3;
}

export interface GoalOrb {
  mesh: THREE.Mesh;
  sensorCollider: RAPIER.Collider;
  baseY: number;
}

export interface SerializedCrateState {
  id: string;
  isKey: boolean;
  halfExtent: number;
  translation: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number; w: number };
  linvel: { x: number; y: number; z: number };
  angvel: { x: number; y: number; z: number };
}

export interface SerializedSceneState {
  version: 1;
  savedAt: string;
  crateCounter: number;
  collectedCount: number;
  switchOn: boolean;
  player: {
    x: number;
    y: number;
    z: number;
    vy: number;
  };
  goal: {
    x: number;
    z: number;
  };
  crates: SerializedCrateState[];
}

export interface LevelCrateSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  halfExtent?: number;
  isKey?: boolean;
}

export interface LevelBlueprint {
  id: string;
  name: string;
  playerSpawn: { x: number; y: number; z: number };
  goalSpawn: { x: number; z: number };
  switchSpec: { id: string; x: number; z: number };
  triggerSpec: {
    id: string;
    x: number;
    z: number;
    width: number;
    height: number;
    depth: number;
  };
  platformSpec: { id: string; x: number; z: number };
  springSpec: {
    id: string;
    anchor: { x: number; y: number; z: number };
    restLength: number;
    stiffness: number;
    damping: number;
    halfExtent: number;
  };
  crates: LevelCrateSpec[];
}

export interface LevelRuntime {
  blueprint: LevelBlueprint;
  switchEntity: SwitchEntity;
  triggerZone: TriggerZone;
  platform: PlatformEntity;
  springCrate: SpringCrate;
  crates: PhysicsEntity[];
  placementTargets: THREE.Object3D[];
  interactables: Interactable[];
}

export interface ChunkCrateSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  halfExtent: number;
  isKey: boolean;
}

export interface WorldChunk {
  key: string;
  cx: number;
  cz: number;
  crates: PhysicsEntity[];
  markers: THREE.Object3D[];
}

export interface PlayerInput {
  forward: number;
  right: number;
  jump: boolean;
}

export const LEVEL_BLUEPRINTS: Record<string, LevelBlueprint> = {
  'arena-1': {
    id: 'arena-1',
    name: 'Sandbox Arena',
    playerSpawn: { x: 0, y: 4.5, z: 0 },
    goalSpawn: { x: -3.0, z: -3.0 },
    switchSpec: { id: 'switch-1', x: 2.5, z: 1.5 },
    triggerSpec: {
      id: 'zone-1',
      x: -2.5,
      z: -1.5,
      width: 3.0,
      height: 2.0,
      depth: 3.0,
    },
    platformSpec: { id: 'platform-1', x: 0, z: -2.5 },
    springSpec: {
      id: 'spring-crate-1',
      anchor: { x: 2.0, y: 5.8, z: -1.5 },
      restLength: 2.0,
      stiffness: 18.0,
      damping: 1.6,
      halfExtent: 0.5,
    },
    crates: [
      { id: 'crate-1', x: 0, y: 3, z: 0, isKey: false },
      { id: 'crate-2', x: 0.35, y: 5.5, z: 0.2, isKey: true },
      { id: 'crate-3', x: -2, y: 0.6, z: 1, isKey: false },
    ],
  },
  'courtyard-2': {
    id: 'courtyard-2',
    name: 'Twin Key Courtyard',
    playerSpawn: { x: 1.5, y: 4.5, z: 3.5 },
    goalSpawn: { x: 4.5, z: -4.0 },
    switchSpec: { id: 'switch-2', x: -4.0, z: 2.5 },
    triggerSpec: {
      id: 'zone-2',
      x: 0.0,
      z: -3.5,
      width: 4.0,
      height: 2.4,
      depth: 4.0,
    },
    platformSpec: { id: 'platform-2', x: 3.5, z: -1.0 },
    springSpec: {
      id: 'spring-crate-2',
      anchor: { x: -3.0, y: 6.2, z: -2.0 },
      restLength: 2.2,
      stiffness: 20.0,
      damping: 1.8,
      halfExtent: 0.5,
    },
    crates: [
      { id: 'crate-1', x: -1.2, y: 2.5, z: -2.8, isKey: true },
      { id: 'crate-2', x: 1.2, y: 2.5, z: -4.0, isKey: true },
      { id: 'crate-3', x: 0, y: 4.0, z: 0.5, isKey: false },
    ],
  },
};

function disposeObject3D(object: THREE.Object3D, scene: THREE.Scene): void {
  scene.remove(object);
  object.traverse((node) => {
    if (node instanceof THREE.Mesh || node instanceof THREE.Line) {
      node.geometry.dispose();
      if (Array.isArray(node.material)) {
        for (const mat of node.material) mat.dispose();
      } else {
        node.material.dispose();
      }
    }
  });
}

function hashChunkSeed(cx: number, cz: number, seed: number): number {
  let h = (cx * 374761393 + cz * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

export function createStaticFloor(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  scene: THREE.Scene,
  size = 40
): THREE.Mesh {
  const halfSize = size / 2;
  const thickness = 1;

  const bodyDesc = rapier.RigidBodyDesc.fixed().setTranslation(0, -thickness / 2, 0);
  const body = world.createRigidBody(bodyDesc);
  const colliderDesc = rapier.ColliderDesc.cuboid(halfSize, thickness / 2, halfSize);
  world.createCollider(colliderDesc, body);

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size, thickness, size),
    new THREE.MeshStandardMaterial({ color: 0x2b2d42 })
  );
  mesh.position.set(0, -thickness / 2, 0);
  mesh.receiveShadow = true;
  scene.add(mesh);

  return mesh;
}

export function spawnCrate(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  scene: THREE.Scene,
  id: string,
  x: number,
  y: number,
  z: number,
  halfExtent = 0.5,
  isKey = false
): PhysicsEntity {
  const safeY = Math.max(y, halfExtent + 0.05);

  const bodyDesc = rapier.RigidBodyDesc.dynamic().setTranslation(x, safeY, z);
  const body = world.createRigidBody(bodyDesc);

  const membership = isKey
    ? COLLISION_GROUPS.KEY_CRATE
    : COLLISION_GROUPS.NORMAL_CRATE;

  const filter =
    COLLISION_GROUPS.FLOOR |
    COLLISION_GROUPS.PLAYER |
    COLLISION_GROUPS.KEY_CRATE |
    COLLISION_GROUPS.NORMAL_CRATE |
    COLLISION_GROUPS.SENSOR;

  const colliderDesc = rapier.ColliderDesc.cuboid(
    halfExtent,
    halfExtent,
    halfExtent
  )
    .setDensity(1.0)
    .setRestitution(0.2)
    .setFriction(0.7)
    .setCollisionGroups(packCollisionGroups(membership, filter))
    .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);

  world.createCollider(colliderDesc, body);

  const geometry = new THREE.BoxGeometry(
    halfExtent * 2,
    halfExtent * 2,
    halfExtent * 2
  );
  const material = new THREE.MeshStandardMaterial({
    color: isKey ? 0xff9f1c : 0x4ea8de,
    roughness: 0.45,
    metalness: 0.1,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, safeY, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  return { id, mesh, body, isKey, halfExtent };
}

export function syncEntities(entities: PhysicsEntity[]): void {
  for (const entity of entities) {
    const pos = entity.body.translation();
    const rot = entity.body.rotation();

    entity.mesh.position.set(pos.x, pos.y, pos.z);
    entity.mesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);
  }
}

export function getPlacementPoint(
  raycaster: THREE.Raycaster,
  pointer: THREE.Vector2,
  camera: THREE.Camera,
  targets: THREE.Object3D[]
): THREE.Vector3 | null {
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(targets, false);

  if (hits.length === 0) {
    return null;
  }

  return hits[0].point.clone();
}

export function createGhostCrate(
  scene: THREE.Scene,
  halfExtent = 0.5
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(halfExtent * 2, halfExtent * 2, halfExtent * 2),
    new THREE.MeshStandardMaterial({
      color: 0x90e0ef,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    })
  );
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
}

export function findHoveredEntity(
  raycaster: THREE.Raycaster,
  pointer: THREE.Vector2,
  camera: THREE.Camera,
  entities: PhysicsEntity[]
): PhysicsEntity | null {
  raycaster.setFromCamera(pointer, camera);
  const meshes = entities.map((item) => item.mesh);
  const hits = raycaster.intersectObjects(meshes, false);

  if (hits.length === 0) {
    return null;
  }

  const hitMesh = hits[0].object;
  return entities.find((item) => item.mesh === hitMesh) ?? null;
}

export function setEntityHighlighted(
  entity: PhysicsEntity | null,
  highlighted: boolean
): void {
  if (!entity) return;

  const material = entity.mesh.material;
  if (material instanceof THREE.MeshStandardMaterial) {
    material.emissive.setHex(highlighted ? 0x2b59c3 : 0x000000);
    material.emissiveIntensity = highlighted ? 0.55 : 0;
  }
}

export function pushEntity(
  entity: PhysicsEntity,
  impulseX = 0,
  impulseY = 4.5,
  impulseZ = 0
): void {
  entity.body.wakeUp();
  entity.body.applyImpulse({ x: impulseX, y: impulseY, z: impulseZ }, true);
}

export function removeEntity(
  world: RAPIER.World,
  scene: THREE.Scene,
  entity: PhysicsEntity,
  entities: PhysicsEntity[],
  placementTargets: THREE.Object3D[]
): void {
  // 1. Видаляємо фізичне тіло (і його коллайдери) зі світу Rapier
  if (world.bodies.contains(entity.body.handle)) {
    world.removeRigidBody(entity.body);
  }

  // 2. Видаляємо меш зі сцени та звільняємо GPU-ресурси
  scene.remove(entity.mesh);
  entity.mesh.geometry.dispose();
  if (Array.isArray(entity.mesh.material)) {
    for (const mat of entity.mesh.material) {
      mat.dispose();
    }
  } else {
    entity.mesh.material.dispose();
  }

  // 3. Прибираємо з масивів стану
  const entityIndex = entities.indexOf(entity);
  if (entityIndex !== -1) {
    entities.splice(entityIndex, 1);
  }

  const targetIndex = placementTargets.indexOf(entity.mesh);
  if (targetIndex !== -1) {
    placementTargets.splice(targetIndex, 1);
  }
}

export function createSwitch(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  scene: THREE.Scene,
  id: string,
  x: number,
  z: number,
  onToggle?: (isOn: boolean) => void
): SwitchEntity {
  const width = 1.1;
  const height = 0.35;
  const depth = 1.1;

  const bodyDesc = rapier.RigidBodyDesc.fixed().setTranslation(x, height / 2, z);
  const body = world.createRigidBody(bodyDesc);
  const colliderDesc = rapier.ColliderDesc.cuboid(width / 2, height / 2, depth / 2);
  world.createCollider(colliderDesc, body);

  const material = new THREE.MeshStandardMaterial({
    color: 0xe63946,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    material
  );
  mesh.position.set(x, height / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  const switchEntity: SwitchEntity = {
    id,
    mesh,
    body,
    isOn: false,
    setHighlighted(highlighted: boolean) {
      material.emissive.setHex(highlighted ? 0xffbe0b : 0x000000);
      material.emissiveIntensity = highlighted ? 0.45 : 0;
    },
    onInteract() {
      switchEntity.isOn = !switchEntity.isOn;
      material.color.setHex(switchEntity.isOn ? 0x2a9d8f : 0xe63946);
      mesh.scale.y = switchEntity.isOn ? 0.75 : 1.0;
      mesh.position.y = (height * mesh.scale.y) / 2;
      onToggle?.(switchEntity.isOn);
    },
    resetState() {
      switchEntity.isOn = false;
      material.color.setHex(0xe63946);
      mesh.scale.y = 1.0;
      mesh.position.y = height / 2;
    },
  };

  return switchEntity;
}

export function findHoveredInteractable(
  raycaster: THREE.Raycaster,
  pointer: THREE.Vector2,
  camera: THREE.Camera,
  interactables: Interactable[]
): Interactable | null {
  raycaster.setFromCamera(pointer, camera);
  const meshes = interactables.map((item) => item.mesh);
  const hits = raycaster.intersectObjects(meshes, false);

  if (hits.length === 0) {
    return null;
  }

  const hitMesh = hits[0].object;
  return interactables.find((item) => item.mesh === hitMesh) ?? null;
}

export function createTriggerZone(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  scene: THREE.Scene,
  id: string,
  x: number,
  z: number,
  width = 3.0,
  height = 2.0,
  depth = 3.0
): TriggerZone {
  const safeWidth = Math.max(0.2, Math.abs(width));
  const safeHeight = Math.max(0.2, Math.abs(height));
  const safeDepth = Math.max(0.2, Math.abs(depth));

  const geometry = new THREE.BoxGeometry(safeWidth, safeHeight, safeDepth);
  const material = new THREE.MeshStandardMaterial({
    color: 0x3a86ff,
    transparent: true,
    opacity: 0.22,
    roughness: 0.3,
    metalness: 0.05,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, safeHeight / 2, z);
  scene.add(mesh);

  const sensorDesc = rapier.ColliderDesc.cuboid(
    safeWidth / 2,
    safeHeight / 2,
    safeDepth / 2
  )
    .setTranslation(x, safeHeight / 2, z)
    .setSensor(true)
    .setCollisionGroups(
      packCollisionGroups(COLLISION_GROUPS.SENSOR, COLLISION_GROUPS.KEY_CRATE)
    )
    .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);

  const collider = world.createCollider(sensorDesc);
  const insideIds = new Set<string>();

  const setActive = (active: boolean): void => {
    material.color.setHex(active ? 0x06d6a0 : 0x3a86ff);
    material.opacity = active ? 0.36 : 0.22;
  };

  return { id, mesh, collider, insideIds, setActive };
}

export function createPlatform(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  scene: THREE.Scene,
  id: string,
  x: number,
  z: number,
  minY = 0.25,
  maxY = 2.2,
  speed = 3.0
): PlatformEntity {
  const width = 2.4;
  const height = 0.5;
  const depth = 2.4;

  const bodyDesc = rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(
    x,
    minY,
    z
  );
  const body = world.createRigidBody(bodyDesc);
  const colliderDesc = rapier.ColliderDesc.cuboid(
    width / 2,
    height / 2,
    depth / 2
  );
  world.createCollider(colliderDesc, body);

  const material = new THREE.MeshStandardMaterial({
    color: 0x8338ec,
  });

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    material
  );
  mesh.position.set(x, minY, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  return {
    id,
    mesh,
    body,
    baseX: x,
    baseZ: z,
    minY,
    maxY,
    speed,
  };
}

export function updatePlatform(
  platform: PlatformEntity,
  raised: boolean,
  dt: number
): void {
  const targetY = raised ? platform.maxY : platform.minY;
  const current = platform.body.translation();
  const deltaY = targetY - current.y;
  const maxStep = platform.speed * dt;

  let nextY = current.y;
  if (Math.abs(deltaY) <= maxStep) {
    nextY = targetY;
  } else {
    nextY = current.y + Math.sign(deltaY) * maxStep;
  }

  platform.body.setNextKinematicTranslation({
    x: platform.baseX,
    y: nextY,
    z: platform.baseZ,
  });

  const actual = platform.body.translation();
  platform.mesh.position.set(actual.x, actual.y, actual.z);
}

export function createSpringCrate(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  scene: THREE.Scene,
  id: string,
  anchorPos: THREE.Vector3,
  restLength = 2.0,
  stiffness = 18.0,
  damping = 1.6,
  halfExtent = 0.5
): SpringCrate {
  // Нерухомий якір у повітрі, до якого кріпиться пружина
  const anchorBody = world.createRigidBody(
    rapier.RigidBodyDesc.fixed().setTranslation(
      anchorPos.x,
      anchorPos.y,
      anchorPos.z
    )
  );

  // Динамічний ящик під якорем
  const crate = spawnCrate(
    world,
    rapier,
    scene,
    id,
    anchorPos.x,
    anchorPos.y - restLength - halfExtent,
    anchorPos.z,
    halfExtent
  );

  // Локальні точки кріплення: центр якоря та верхня грань ящика
  const anchor1 = { x: 0, y: 0, z: 0 };
  const anchor2 = { x: 0, y: halfExtent, z: 0 };

  const springParams = rapier.JointData.spring(
    restLength,
    stiffness,
    damping,
    anchor1,
    anchor2
  );

  const joint = world.createImpulseJoint(springParams, anchorBody, crate.body, true);

  // Візуальна лінія між якорем і точкою кріплення на ящику
  const geometry = new THREE.BufferGeometry().setFromPoints([
    anchorPos.clone(),
    new THREE.Vector3(anchorPos.x, anchorPos.y - restLength, anchorPos.z),
  ]);
  const material = new THREE.LineBasicMaterial({ color: 0xffbe0b });
  const line = new THREE.Line(geometry, material);
  scene.add(line);

  return { anchorPos, crate, joint, line };
}

export function syncSpringCrate(springCrate: SpringCrate): void {
  const pos = springCrate.crate.body.translation();
  const quat = springCrate.crate.body.rotation();

  const topAnchorWorld = new THREE.Vector3(0, 0.5, 0)
    .applyQuaternion(new THREE.Quaternion(quat.x, quat.y, quat.z, quat.w))
    .add(new THREE.Vector3(pos.x, pos.y, pos.z));

  const positions = springCrate.line.geometry.attributes
    .position as THREE.BufferAttribute;
  positions.setXYZ(0, springCrate.anchorPos.x, springCrate.anchorPos.y, springCrate.anchorPos.z);
  positions.setXYZ(1, topAnchorWorld.x, topAnchorWorld.y, topAnchorWorld.z);
  positions.needsUpdate = true;
}

export function createPlayer(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  scene: THREE.Scene,
  id: string,
  x: number,
  z: number,
  speed = 5.5,
  jumpSpeed = 6.5
): PlayerEntity {
  const radius = 0.4;
  const height = 1.0;
  const halfHeight = height / 2;
  const startY = halfHeight;

  const body = world.createRigidBody(
    rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(x, startY, z)
  );
  const colliderDesc = rapier.ColliderDesc.cuboid(radius, halfHeight, radius)
    .setActiveCollisionTypes(
      rapier.ActiveCollisionTypes.DEFAULT |
        rapier.ActiveCollisionTypes.KINEMATIC_FIXED
    )
    .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);
  const collider = world.createCollider(colliderDesc, body);

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 2, height, radius * 2),
    new THREE.MeshStandardMaterial({ color: 0x06d6a0 })
  );
  mesh.position.set(x, startY, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  return {
    id,
    mesh,
    body,
    collider,
    speed,
    jumpSpeed,
    vy: 0,
    halfHeight,
    spawnPos: new THREE.Vector3(x, startY, z),
  };
}

export function updatePlayer(
  player: PlayerEntity,
  input: PlayerInput,
  camera: THREE.PerspectiveCamera,
  dt: number,
  maxRadius = 18
): void {
  const current = player.body.translation();

  const forwardVec = new THREE.Vector3();
  camera.getWorldDirection(forwardVec);
  forwardVec.y = 0;
  if (forwardVec.lengthSq() > 1e-6) {
    forwardVec.normalize();
  } else {
    forwardVec.set(0, 0, -1);
  }

  const rightVec = new THREE.Vector3()
    .crossVectors(forwardVec, THREE.Object3D.DEFAULT_UP)
    .normalize();

  const moveDir = new THREE.Vector3()
    .addScaledVector(forwardVec, input.forward)
    .addScaledVector(rightVec, input.right);

  if (moveDir.lengthSq() > 1e-6) {
    moveDir.normalize();
  }

  const speed = 6.5;
  const floorY = player.halfHeight + 0.05;
  const isGrounded = current.y <= floorY + 0.06 && player.vy <= 0.01;

  if (input.jump && isGrounded) {
    player.vy = 7.2;
  }

  const gravityAccel = player.vy < 0 ? -24.0 : -14.0;
  player.vy += gravityAccel * dt;

  let nextX = current.x + moveDir.x * speed * dt;
  let nextY = current.y + player.vy * dt;
  let nextZ = current.z + moveDir.z * speed * dt;

  if (nextY < floorY) {
    nextY = floorY;
    player.vy = 0;
  }

  if (Number.isFinite(maxRadius)) {
    nextX = THREE.MathUtils.clamp(nextX, -maxRadius, maxRadius);
    nextZ = THREE.MathUtils.clamp(nextZ, -maxRadius, maxRadius);
  }

  player.body.setNextKinematicTranslation({
    x: nextX,
    y: nextY,
    z: nextZ,
  });

  if (moveDir.lengthSq() > 1e-6) {
    const yaw = Math.atan2(moveDir.x, moveDir.z);
    const quat = new THREE.Quaternion().setFromAxisAngle(
      THREE.Object3D.DEFAULT_UP,
      yaw
    );
    player.body.setNextKinematicRotation({
      x: quat.x,
      y: quat.y,
      z: quat.z,
      w: quat.w,
    });
  }
}

export function syncPlayer(player: PlayerEntity): void {
  const pos = player.body.translation();
  player.mesh.position.set(pos.x, pos.y, pos.z);
}

export function createGoalOrb(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  scene: THREE.Scene,
  x: number,
  z: number
): GoalOrb {
  const baseY = 0.85;
  const mesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffb703,
      emissiveIntensity: 0.35,
    })
  );
  mesh.position.set(x, baseY, z);
  mesh.castShadow = true;
  scene.add(mesh);

  const sensorCollider = world.createCollider(
    rapier.ColliderDesc.ball(0.65)
      .setTranslation(x, baseY, z)
      .setSensor(true)
      .setActiveCollisionTypes(
        rapier.ActiveCollisionTypes.DEFAULT |
          rapier.ActiveCollisionTypes.KINEMATIC_FIXED
      )
      .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS)
  );

  return { mesh, sensorCollider, baseY };
}

export function relocateGoalOrb(
  orb: GoalOrb,
  x: number,
  z: number
): void {
  orb.mesh.position.set(x, orb.baseY, z);
  orb.sensorCollider.setTranslation({ x, y: orb.baseY, z });
}

export function updateGoalOrb(orb: GoalOrb, elapsedSec: number): void {
  orb.mesh.rotation.y = elapsedSec * 2.2;
  orb.mesh.position.y = orb.baseY + Math.sin(elapsedSec * 3.5) * 0.12;
}

export function packCollisionGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export function serializeSceneState(params: {
  entities: PhysicsEntity[];
  excludeCrateId: string;
  crateCounter: number;
  collectedCount: number;
  switchOn: boolean;
  player: PlayerEntity;
  goalOrb: GoalOrb;
}): SerializedSceneState {
  const playerPos = params.player.body.translation();
  const goalPos = params.goalOrb.mesh.position;

  const crates: SerializedCrateState[] = params.entities
    .filter((item) => item.id !== params.excludeCrateId)
    .map((item) => {
      const t = item.body.translation();
      const r = item.body.rotation();
      const lv = item.body.linvel();
      const av = item.body.angvel();
      return {
        id: item.id,
        isKey: item.isKey,
        halfExtent: item.halfExtent,
        translation: { x: t.x, y: t.y, z: t.z },
        rotation: { x: r.x, y: r.y, z: r.z, w: r.w },
        linvel: { x: lv.x, y: lv.y, z: lv.z },
        angvel: { x: av.x, y: av.y, z: av.z },
      };
    });

  return {
    version: 1,
    savedAt: new Date().toISOString(),
    crateCounter: params.crateCounter,
    collectedCount: params.collectedCount,
    switchOn: params.switchOn,
    player: {
      x: playerPos.x,
      y: playerPos.y,
      z: playerPos.z,
      vy: params.player.vy,
    },
    goal: {
      x: goalPos.x,
      z: goalPos.z,
    },
    crates,
  };
}

export function destroyLevel(
  world: RAPIER.World,
  scene: THREE.Scene,
  runtime: LevelRuntime
): void {
  for (const crate of runtime.crates) {
    if (world.bodies.contains(crate.body.handle)) {
      world.removeRigidBody(crate.body);
    }
    disposeObject3D(crate.mesh, scene);
  }

  if (runtime.springCrate.joint) {
    world.removeImpulseJoint(runtime.springCrate.joint, true);
  }
  if (world.bodies.contains(runtime.springCrate.crate.body.handle)) {
    world.removeRigidBody(runtime.springCrate.crate.body);
  }
  disposeObject3D(runtime.springCrate.line, scene);
  disposeObject3D(runtime.springCrate.crate.mesh, scene);

  if (world.bodies.contains(runtime.switchEntity.body.handle)) {
    world.removeRigidBody(runtime.switchEntity.body);
  }
  disposeObject3D(runtime.switchEntity.mesh, scene);

  if (world.colliders.contains(runtime.triggerZone.collider.handle)) {
    world.removeCollider(runtime.triggerZone.collider, true);
  }
  disposeObject3D(runtime.triggerZone.mesh, scene);

  if (world.bodies.contains(runtime.platform.body.handle)) {
    world.removeRigidBody(runtime.platform.body);
  }
  disposeObject3D(runtime.platform.mesh, scene);
}

export function buildLevel(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  scene: THREE.Scene,
  floorMesh: THREE.Object3D,
  blueprint: LevelBlueprint,
  onSwitchToggle: (isOn: boolean, crates: PhysicsEntity[]) => void
): LevelRuntime {
  const crates: PhysicsEntity[] = [];
  const placementTargets: THREE.Object3D[] = [floorMesh];
  const interactables: Interactable[] = [];

  const switchEntity = createSwitch(
    world,
    rapier,
    scene,
    blueprint.switchSpec.id,
    blueprint.switchSpec.x,
    blueprint.switchSpec.z,
    (isOn) => onSwitchToggle(isOn, crates)
  );
  placementTargets.push(switchEntity.mesh);
  interactables.push(switchEntity);

  const triggerZone = createTriggerZone(
    world,
    rapier,
    scene,
    blueprint.triggerSpec.id,
    blueprint.triggerSpec.x,
    blueprint.triggerSpec.z,
    blueprint.triggerSpec.width,
    blueprint.triggerSpec.height,
    blueprint.triggerSpec.depth
  );

  const platform = createPlatform(
    world,
    rapier,
    scene,
    blueprint.platformSpec.id,
    blueprint.platformSpec.x,
    blueprint.platformSpec.z
  );
  placementTargets.push(platform.mesh);

  const springCrate = createSpringCrate(
    world,
    rapier,
    scene,
    blueprint.springSpec.id,
    new THREE.Vector3(
      blueprint.springSpec.anchor.x,
      blueprint.springSpec.anchor.y,
      blueprint.springSpec.anchor.z
    ),
    blueprint.springSpec.restLength,
    blueprint.springSpec.stiffness,
    blueprint.springSpec.damping,
    blueprint.springSpec.halfExtent
  );

  const registerCrate = (crate: PhysicsEntity): void => {
    crates.push(crate);
    placementTargets.push(crate.mesh);
    interactables.push({
      id: crate.id,
      mesh: crate.mesh,
      setHighlighted: (highlighted) => setEntityHighlighted(crate, highlighted),
      onInteract: () => pushEntity(crate, 1.5, 5.0, -1.0),
    });
  };

  registerCrate(springCrate.crate);

  for (const spec of blueprint.crates) {
    const crate = spawnCrate(
      world,
      rapier,
      scene,
      spec.id,
      spec.x,
      spec.y,
      spec.z,
      spec.halfExtent ?? blueprint.springSpec.halfExtent,
      spec.isKey ?? false
    );
    registerCrate(crate);
  }

  return {
    blueprint,
    switchEntity,
    triggerZone,
    platform,
    springCrate,
    crates,
    placementTargets,
    interactables,
  };
}

export function getChunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function worldToChunkCoord(value: number, chunkSize = CHUNK_SIZE): number {
  return Math.floor(value / chunkSize);
}

export function generateChunkSpecs(
  cx: number,
  cz: number,
  seed = 1337,
  chunkSize = CHUNK_SIZE
): ChunkCrateSpec[] {
  const rngState = hashChunkSeed(cx, cz, seed);
  const count = (rngState % 3) + 1; // 1..3 ящики на чанк
  const baseX = cx * chunkSize + chunkSize * 0.5;
  const baseZ = cz * chunkSize + chunkSize * 0.5;

  const specs: ChunkCrateSpec[] = [];
  for (let i = 0; i < count; i++) {
    const localSeed = hashChunkSeed(cx + i * 17, cz - i * 31, seed);
    const offsetX = (((localSeed % 1000) / 1000) - 0.5) * (chunkSize * 0.55);
    const offsetZ = ((((localSeed >>> 10) % 1000) / 1000) - 0.5) * (chunkSize * 0.55);
    const isKey = i === 0 && (localSeed % 4 === 0);

    specs.push({
      id: `chunk-${cx}_${cz}-crate-${i}`,
      x: baseX + offsetX,
      y: 1.2 + i * 1.1,
      z: baseZ + offsetZ,
      halfExtent: 0.5,
      isKey,
    });
  }

  return specs;
}

export function spawnWorldChunk(
  world: RAPIER.World,
  rapier: typeof RAPIER,
  scene: THREE.Scene,
  cx: number,
  cz: number,
  seed = 1337,
  chunkSize = CHUNK_SIZE
): WorldChunk {
  const key = getChunkKey(cx, cz);
  const specs = generateChunkSpecs(cx, cz, seed, chunkSize);
  const crates: PhysicsEntity[] = [];
  const markers: THREE.Object3D[] = [];

  // Тонка рамка межі чанка на підлозі для орієнтації
  const borderGeo = new THREE.EdgesGeometry(
    new THREE.BoxGeometry(chunkSize, 0.04, chunkSize)
  );
  const borderMat = new THREE.LineBasicMaterial({
    color: 0x3a86ff,
    transparent: true,
    opacity: 0.25,
  });
  const border = new THREE.LineSegments(borderGeo, borderMat);
  border.position.set(
    cx * chunkSize + chunkSize * 0.5,
    0.02,
    cz * chunkSize + chunkSize * 0.5
  );
  scene.add(border);
  markers.push(border);

  for (const spec of specs) {
    const crate = spawnCrate(
      world,
      rapier,
      scene,
      spec.id,
      spec.x,
      spec.y,
      spec.z,
      spec.halfExtent,
      spec.isKey
    );
    crates.push(crate);
  }

  return { key, cx, cz, crates, markers };
}

export function unloadWorldChunk(
  world: RAPIER.World,
  scene: THREE.Scene,
  chunk: WorldChunk
): void {
  for (const crate of chunk.crates) {
    if (world.bodies.contains(crate.body.handle)) {
      world.removeRigidBody(crate.body);
    }
    scene.remove(crate.mesh);
    crate.mesh.geometry.dispose();
    if (Array.isArray(crate.mesh.material)) {
      crate.mesh.material.forEach((m) => m.dispose());
    } else {
      crate.mesh.material.dispose();
    }
  }

  for (const marker of chunk.markers) {
    scene.remove(marker);
    marker.traverse((obj) => {
      if (obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  }
}

export function updateFollowCamera(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  playerPos: { x: number; y: number; z: number },
  prevTarget: THREE.Vector3,
  dt: number,
  smoothness = 6
): void {
  const desiredTarget = new THREE.Vector3(
    playerPos.x,
    playerPos.y + 1.0,
    playerPos.z
  );
  const alpha = 1 - Math.exp(-smoothness * dt);
  const nextTarget = prevTarget.clone().lerp(desiredTarget, alpha);
  const delta = nextTarget.clone().sub(controls.target);

  controls.target.copy(nextTarget);
  camera.position.add(delta);
  prevTarget.copy(nextTarget);
}
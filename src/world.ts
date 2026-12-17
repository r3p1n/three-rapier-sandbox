import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';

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
  halfExtent = 0.5
): PhysicsEntity {
  const safeY = Math.max(y, halfExtent + 0.05);

  const bodyDesc = rapier.RigidBodyDesc.dynamic()
    .setTranslation(x, safeY, z)
    .setCanSleep(true);
  const body = world.createRigidBody(bodyDesc);

  const colliderDesc = rapier.ColliderDesc.cuboid(halfExtent, halfExtent, halfExtent)
    .setDensity(1.0)
    .setFriction(0.7)
    .setRestitution(0.15);
  world.createCollider(colliderDesc, body);

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(halfExtent * 2, halfExtent * 2, halfExtent * 2),
    new THREE.MeshStandardMaterial({ color: 0xf4a261 })
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  return { id, mesh, body };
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
  y: number,
  z: number,
  sizeX = 2.4,
  sizeY = 2.0,
  sizeZ = 2.4
): TriggerZone {
  const bodyDesc = rapier.RigidBodyDesc.fixed().setTranslation(x, y, z);
  const body = world.createRigidBody(bodyDesc);

  const colliderDesc = rapier.ColliderDesc.cuboid(
    sizeX / 2,
    sizeY / 2,
    sizeZ / 2
  )
    .setSensor(true)
    .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);

  const collider = world.createCollider(colliderDesc, body);

  const material = new THREE.MeshStandardMaterial({
    color: 0x4cc9f0,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(sizeX, sizeY, sizeZ),
    material
  );
  mesh.position.set(x, y, z);
  scene.add(mesh);

  return {
    id,
    mesh,
    collider,
    insideIds: new Set<string>(),
    setActive(active: boolean) {
      material.color.setHex(active ? 0x06d6a0 : 0x4cc9f0);
      material.opacity = active ? 0.35 : 0.2;
    },
  };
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
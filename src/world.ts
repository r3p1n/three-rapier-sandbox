import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';

export interface PhysicsEntity {
  id: string;
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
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
import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  createStaticFloor,
  spawnCrate,
  syncEntities,
  type PhysicsEntity,
} from './world';

async function bootstrap(): Promise<void> {
  // 1. Обов'язкова ініціалізація WASM-модуля Rapier
  await RAPIER.init();

  // 2. Створення фізичного світу з гравітацією вниз по осі Y
  const gravity = new RAPIER.Vector3(0, -9.81, 0);
  const world = new RAPIER.World(gravity);

  // 3. Сцена, камера, рендерер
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

  // 4. Освітлення та сітка для орієнтації в просторі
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

  // 5. Підлога та тестові ящики (Крок 1)
  createStaticFloor(world, RAPIER, scene);

  const entities: PhysicsEntity[] = [
    spawnCrate(world, RAPIER, scene, 'crate-1', 0, 3, 0),
    spawnCrate(world, RAPIER, scene, 'crate-2', 0.35, 5.5, 0.2),
    spawnCrate(world, RAPIER, scene, 'crate-3', -2, 0.6, 1),
  ];

  // 6. Адаптація під зміну розміру вікна
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // 7. Головний цикл
  function animate(): void {
    requestAnimationFrame(animate);

    world.step();
    syncEntities(entities);
    controls.update();

    renderer.render(scene, camera);
  }

  animate();
}

bootstrap();
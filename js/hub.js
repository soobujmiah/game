import * as THREE from "three";
import { rand, choice, NEON, makeGridTexture, makeGlowTexture } from "./core/utils.js";

// Animated 3D backdrop behind the arcade menu: floating neon cubes, a
// scrolling grid floor and a slow camera drift.
export function createHub(engine) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060f);
  scene.fog = new THREE.Fog(0x05060f, 18, 70);

  scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  const dir = new THREE.DirectionalLight(0xffffff, 1.1);
  dir.position.set(6, 14, 8);
  scene.add(dir);

  // Floor grid
  const tex = makeGridTexture({ cells: 26, size: 512, line: "rgba(34,211,238,0.35)", bg: "rgba(5,6,15,1)" });
  tex.repeat.set(10, 10);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 90),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0.3, emissive: 0x081226, emissiveIntensity: 0.6 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4;
  scene.add(floor);

  // Floating cubes
  const cubes = [];
  const geo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 46; i++) {
    const color = choice(NEON);
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: rand(0.25, 0.7),
      roughness: 0.3,
      metalness: 0.5,
    });
    const m = new THREE.Mesh(geo, mat);
    const s = rand(0.4, 1.8);
    m.scale.setScalar(s);
    m.position.set(rand(-22, 22), rand(-3, 12), rand(-30, 6));
    m.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    scene.add(m);
    cubes.push({
      mesh: m,
      rot: new THREE.Vector3(rand(-0.6, 0.6), rand(-0.6, 0.6), rand(-0.6, 0.6)),
      bobPhase: rand(0, Math.PI * 2),
      bobAmp: rand(0.2, 0.8),
      baseY: m.position.y,
    });
  }

  // Wireframe glow spheres for depth
  const glowTex = makeGlowTexture(128, "rgba(139,92,246,0.5)", "rgba(139,92,246,0)");
  for (let i = 0; i < 8; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: rand(0.2, 0.45) }));
    const sc = rand(14, 30);
    s.scale.set(sc, sc, 1);
    s.position.set(rand(-26, 26), rand(-2, 12), rand(-34, -10));
    scene.add(s);
  }

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(0, 2, 16);

  function update(dt, t) {
    tex.offset.y = (t * 0.03) % 1;
    for (const c of cubes) {
      c.mesh.rotation.x += c.rot.x * dt;
      c.mesh.rotation.y += c.rot.y * dt;
      c.mesh.rotation.z += c.rot.z * dt;
      c.mesh.position.y = c.baseY + Math.sin(t * 0.6 + c.bobPhase) * c.bobAmp;
    }
    camera.position.x = Math.sin(t * 0.12) * 3.5;
    camera.position.y = 2 + Math.sin(t * 0.2) * 0.6;
    camera.lookAt(0, 1, -6);
  }

  return { scene, camera, update };
}

const W = 540;
const H = 960;
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.174.0/build/three.module.js';

let THREE = null;
let GLTFLoader = null;
let engineLoadError = null;
let characterLoadError = null;
const characterAssets = new Map();

async function loadThreeCore() {
  const sources = [
    THREE_URL,
    'https://unpkg.com/three@0.174.0/build/three.module.js',
    'https://esm.sh/three@0.174.0/build/three.module.js'
  ];
  let lastError = null;
  for (const source of sources) {
    try {
      return await import(source);
    } catch (error) {
      lastError = error;
      console.warn('ShortsForge could not load Three.js from', source, error);
    }
  }
  throw lastError || new Error('No Three.js CDN could be reached.');
}

try {
  THREE = await loadThreeCore();
  THREE.Cache.enabled = true;
  const loaderModule = await import('https://cdn.jsdelivr.net/npm/three@0.174.0/examples/jsm/loaders/GLTFLoader.js');
  GLTFLoader = loaderModule.GLTFLoader;
} catch (error) {
  engineLoadError = error;
  console.error('ShortsForge 3D engine could not load.', error);
}
const runtimes = new WeakMap();

const LIGHTING = {
  mystery: { sky: 0x8fc7ee, ground: 0x3e7541, fog: 0xa7cbd7, sun: 0xfff0d5, fill: 0x83c9ff, rim: 0xb8a4ff, sunPower: 2.9, fillPower: 1.25 },
  horror: { sky: 0x252b48, ground: 0x202b31, fog: 0x35344d, sun: 0xb6b3d0, fill: 0x7775c9, rim: 0xd44e83, sunPower: 1.35, fillPower: 1.05 },
  friendship: { sky: 0x91d4f6, ground: 0x54a94e, fog: 0xc0e2da, sun: 0xfff3d8, fill: 0x8af0db, rim: 0xffcc82, sunPower: 3.2, fillPower: 1.35 },
  betrayal: { sky: 0x7988b7, ground: 0x3e654c, fog: 0x9294b4, sun: 0xffd5b0, fill: 0x8195ff, rim: 0xf07862, sunPower: 2.0, fillPower: 1.1 }
};

function seeded(value) {
  let hash = 2166136261;
  for (const char of String(value || 'shortsforge')) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  // Stable small integer seed for deterministic environment details.
  return (hash >>> 0) % 1_000_000_001;
}
function choose(list, seed) { return list[seed % list.length]; }
function material(color, roughness = 0.78, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}
function addBox(parent, size, position, color, options = {}) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size[0], size[1], size[2]),
    typeof color === 'number' || typeof color === 'string' ? material(color, options.roughness ?? 0.78, options.metalness ?? 0) : color
  );
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = options.receiveShadow !== false;
  if (options.rotation) mesh.rotation.set(...options.rotation);
  parent.add(mesh);
  return mesh;
}
function addSphere(parent, radius, position, color, scale = [1, 1, 1], segments = 14) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, segments, Math.max(8, Math.round(segments * 0.65))),
    typeof color === 'number' || typeof color === 'string' ? material(color) : color
  );
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function addCylinder(parent, radiusTop, radiusBottom, height, position, color, segments = 10) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments),
    material(color)
  );
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function disposeGroup(group) {
  const generatedAccessories = [];
  group.traverse((object) => {
    if (object.userData?.generatedAccessory) {
      generatedAccessories.push(object);
      return;
    }
    if (!object.isMesh || object.userData.sharedAsset) return;
    object.geometry?.dispose();
    if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose());
    else object.material?.dispose();
  });
  // The GLB scene roots are cached and reused; detach generated add-ons before
  // disposing them so they do not accumulate or remain attached to old bones.
  for (const object of generatedAccessories) {
    object.parent?.remove(object);
    object.geometry?.dispose();
    if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose());
    else object.material?.dispose();
  }
}

function addTree(parent, x, z, size = 1, seed = 0) {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  tree.scale.setScalar(size);
  parent.add(tree);
  const trunkHeight = 2.0 + (seed % 3) * 0.35;
  addCylinder(tree, 0.18, 0.27, trunkHeight, [0, trunkHeight / 2, 0], 0x69452b, 8);
  const green = [0x2d9a35, 0x38aa3b, 0x4bbd3e, 0x26872d][seed % 4];
  addSphere(tree, 1.1, [0, trunkHeight + 0.25, 0], green, [1.15, 0.92, 1.05], 12);
  addSphere(tree, 0.86, [-0.55, trunkHeight + 0.05, 0.12], 0x39a936, [1, 0.9, 0.95], 10);
  addSphere(tree, 0.82, [0.55, trunkHeight + 0.08, -0.08], 0x50bb3f, [1.05, 0.92, 1], 10);
  addSphere(tree, 0.74, [0.05, trunkHeight + 0.78, -0.04], 0x48b63c, [1, 0.88, 0.96], 10);
  return tree;
}
function addPine(parent, x, z, size = 1) {
  const pine = new THREE.Group();
  pine.position.set(x, 0, z);
  pine.scale.setScalar(size);
  parent.add(pine);
  addCylinder(pine, 0.13, 0.19, 2.1, [0, 1.05, 0], 0x69452b, 7);
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.05 - i * 0.16, 1.55, 7), material(i % 2 ? 0x218d37 : 0x2fa641));
    cone.position.set(0, 2.05 + i * 0.72, 0);
    cone.castShadow = true; pine.add(cone);
  }
}
function addFlower(parent, x, z, color = 0xffdf32) {
  const flower = new THREE.Group();
  flower.position.set(x, 0, z);
  parent.add(flower);
  addCylinder(flower, 0.035, 0.045, 0.62, [0, 0.31, 0], 0x2f9c3c, 7);
  addSphere(flower, 0.13, [0, 0.65, 0], 0xffa928, [0.85, 0.65, 0.85], 10);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    addSphere(flower, 0.14, [Math.cos(a) * 0.17, 0.67, Math.sin(a) * 0.17], color, [1, 0.7, 0.85], 10);
  }
}
function addCloud(parent, x, y, z, scale = 1) {
  const cloud = new THREE.Group();
  cloud.position.set(x, y, z);
  cloud.scale.setScalar(scale);
  parent.add(cloud);
  const cloudMat = material(0xf5fbff, 1);
  addSphere(cloud, 0.65, [0, 0, 0], cloudMat, [1.5, 0.7, 0.8], 10);
  addSphere(cloud, 0.52, [-0.55, -0.08, 0], cloudMat, [1.05, 0.8, 0.85], 10);
  addSphere(cloud, 0.52, [0.55, -0.03, 0], cloudMat, [1.1, 0.72, 0.85], 10);
}

function buildForest(stage, horror = false) {
  const grass = horror ? 0x344e3b : 0x4cae3f;
  addBox(stage, [70, 0.2, 70], [0, -0.18, -12], grass, { castShadow: false });
  addBox(stage, [2.0, 0.04, 24], [0, -0.06, -8], horror ? 0x5a594c : 0x9e9c68, { castShadow: false });
  addTree(stage, -4.4, -3.5, 1.75, 2);
  addTree(stage, 4.3, -4.4, 1.8, 1);
  addTree(stage, -5.3, -8, 1.45, 3);
  addTree(stage, 5.6, -8.5, 1.5, 0);
  addPine(stage, 2.8, -7.5, 1.1);
  addPine(stage, -3.1, -6.6, 0.9);
  addPine(stage, 0.2, -10, 1.35);
  if (!horror) {
    addCloud(stage, -3.5, 7, -15, 1.5);
    addCloud(stage, 4.2, 7.8, -18, 1.2);
    addFlower(stage, -2.7, 1.4, 0xffdf36);
    addFlower(stage, 2.8, 1.1, 0xffdf36);
  }
}

function buildSchool(stage, dark = false) {
  const floor = dark ? 0x34394a : 0xb7a58b;
  const wall = dark ? 0x3c4054 : 0xbcc8d1;
  addBox(stage, [18, 0.2, 25], [0, -0.16, -7], floor, { castShadow: false });
  addBox(stage, [18, 6.5, 0.25], [0, 3.1, -5.8], wall);
  addBox(stage, [0.25, 6.5, 18], [-8.6, 3.1, -6], wall);
  addBox(stage, [0.25, 6.5, 18], [8.6, 3.1, -6], wall);
  for (let i = -4; i <= 4; i++) {
    const x = i * 1.72;
    const color = i % 2 ? 0x416b91 : 0x8a5366;
    addBox(stage, [1.35, 2.5, 0.33], [x, 1.28, -5.55], color);
    addBox(stage, [1.24, 0.045, 0.025], [x, 2.12, -5.36], 0xb5c4cf);
    for (let v = 0; v < 3; v++) addBox(stage, [0.48, 0.035, 0.025], [x, 2.0 - v * 0.1, -5.34], 0x202b39, { castShadow: false });
    addBox(stage, [0.08, 0.27, 0.045], [x + 0.45, 1.1, -5.3], 0xd2d5d7, { metalness: 0.55 });
    addBox(stage, [1.35, 0.1, 0.38], [x, 2.55, -5.55], 0x343b4b);
  }
  // Ceiling lights and windows give the hallway depth.
  for (let i = -2; i <= 2; i++) {
    addBox(stage, [1.2, 0.08, 0.55], [i * 2.7, 5.4, -2.6], 0xfff0c4, { castShadow: false });
  }
  addBox(stage, [0.06, 3.8, 1.8], [-8.42, 3.0, -1.5], 0x89b7d1);
  addBox(stage, [0.06, 3.8, 1.8], [8.42, 3.0, -1.5], 0x89b7d1);
}

function buildRoom(stage, dark = false) {
  addBox(stage, [18, 0.2, 18], [0, -0.16, -4], dark ? 0x302c3d : 0x9b7655, { castShadow: false });
  addBox(stage, [18, 6.2, 0.22], [0, 3, -7.1], dark ? 0x282b41 : 0x9aaab6);
  addBox(stage, [0.22, 6.2, 14], [-8.7, 3, -4.5], dark ? 0x282b41 : 0xa9b6c0);
  addBox(stage, [0.22, 6.2, 14], [8.7, 3, -4.5], dark ? 0x282b41 : 0xa9b6c0);
  // Window with a thick frame.
  addBox(stage, [3.1, 2.2, 0.12], [-3.9, 3.55, -6.9], 0x6f91ad);
  addBox(stage, [0.12, 2.45, 0.18], [-3.9, 3.55, -6.78], 0xe0e7eb);
  addBox(stage, [3.25, 0.12, 0.18], [-3.9, 3.55, -6.78], 0xe0e7eb);
  addBox(stage, [0.1, 2.2, 0.2], [-3.9, 3.55, -6.73], 0xe0e7eb);
  addBox(stage, [3.3, 0.1, 0.2], [-3.9, 3.55, -6.73], 0xe0e7eb);
  // Desk, book stack and lamp.
  addBox(stage, [2.5, 0.16, 1.25], [3.8, 1.12, -3.7], 0x80583d);
  addBox(stage, [0.15, 1.0, 0.15], [2.85, 0.55, -3.7], 0x62452f);
  addBox(stage, [0.15, 1.0, 0.15], [4.72, 0.55, -3.7], 0x62452f);
  addBox(stage, [0.65, 0.09, 0.5], [3.4, 1.26, -3.7], 0x4d83a0);
  addBox(stage, [0.5, 0.12, 0.4], [3.9, 1.37, -3.7], 0x9b6ac4);
  addBox(stage, [0.08, 0.5, 0.08], [4.7, 1.42, -3.7], 0xd0b06d);
  addSphere(stage, 0.22, [4.7, 1.7, -3.7], 0xffdc8a, [1, 0.65, 1], 10);
  // Bed / sofa.
  addBox(stage, [2.6, 0.35, 1.35], [-3.7, 0.42, -4.4], dark ? 0x44445e : 0x6a88a1);
  addBox(stage, [2.5, 0.18, 1.22], [-3.7, 0.68, -4.4], dark ? 0x77718b : 0xd4d9db);
  addBox(stage, [0.75, 0.25, 0.85], [-4.35, 0.84, -4.4], 0xe5d7c8);
}

function buildCity(stage, night = false) {
  addBox(stage, [70, 0.2, 55], [0, -0.16, -10], night ? 0x323747 : 0x596c57, { castShadow: false });
  addBox(stage, [7.5, 0.08, 32], [0, -0.04, -8], night ? 0x30333f : 0x64696d, { castShadow: false });
  addBox(stage, [1.4, 0.12, 32], [-4.5, 0, -8], 0xb2a98a, { castShadow: false });
  addBox(stage, [1.4, 0.12, 32], [4.5, 0, -8], 0xb2a98a, { castShadow: false });
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 4; i++) {
      const x = side * (6.8 + (i % 2) * 1.2);
      const z = -2 - i * 5.5;
      const height = 4.6 + (i % 3) * 1.25;
      addBox(stage, [2.3, height, 2.4], [x, height / 2, z], [0x58667a, 0x786276, 0x526c76][i % 3]);
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 2; col++) {
          addBox(stage, [0.42, 0.48, 0.035], [x - 0.55 + col * 1.05, 0.9 + row * 1.1, z + 1.22], night ? 0xffd78a : 0x9ccde5, { castShadow: false });
        }
      }
    }
  }
  addBox(stage, [70, 0.06, 0.07], [0, 0.03, -1], 0xe7e3c8, { castShadow: false });
}

const CHARACTER_ASSETS = {
  hero: 'https://raw.githubusercontent.com/Vuena/free-low-poly-characters-cc0/main/GLB/blocky_01_hero.glb',
  knight: 'https://raw.githubusercontent.com/Vuena/free-low-poly-characters-cc0/main/GLB/blocky_03_knight.glb',
  wizard: 'https://raw.githubusercontent.com/Vuena/free-low-poly-characters-cc0/main/GLB/blocky_05_wizard.glb',
  pirate: 'https://raw.githubusercontent.com/Vuena/free-low-poly-characters-cc0/main/GLB/blocky_06_pirate.glb',
  astronaut: 'https://raw.githubusercontent.com/Vuena/free-low-poly-characters-cc0/main/GLB/blocky_07_astronaut.glb',
  robot: 'https://raw.githubusercontent.com/Vuena/free-low-poly-characters-cc0/main/GLB/blocky_08_robot.glb',
  zombie: 'https://raw.githubusercontent.com/Vuena/free-low-poly-characters-cc0/main/GLB/blocky_09_zombie.glb',
  princess: 'https://raw.githubusercontent.com/Vuena/free-low-poly-characters-cc0/main/GLB/blocky_19_princess.glb'
};

function loadCharacterAsset(id) {
  if (characterAssets.has(id)) return characterAssets.get(id);
  if (!GLTFLoader) return Promise.reject(engineLoadError || new Error('3D model loader is unavailable.'));
  const url = CHARACTER_ASSETS[id];
  const mirrors = [
    url,
    url.replace('https://raw.githubusercontent.com/', 'https://cdn.jsdelivr.net/gh/')
      .replace('/main/', '@main/')
  ];
  const promise = (async () => {
    let lastError = null;
    for (const source of mirrors) {
      try {
        return await new GLTFLoader().loadAsync(source);
      } catch (error) {
        lastError = error;
        console.warn('Could not load character asset from', source, error);
      }
    }
    characterAssets.delete(id);
    characterLoadError = lastError;
    throw new Error('Could not download the free 3D character model. Check your connection and retry.');
  })();
  characterAssets.set(id, promise);
  return promise;
}

function makeBlockyAvatar(parent, id, gltf, name, x, z, scale = 1.55) {
  if (!gltf || !gltf.scene) throw new Error('3D character asset is not ready.');
  const root = gltf.scene;
  root.name = 'ShortsForge_' + id + '_' + String(name).replace(/[^a-z0-9_-]/gi, '_');
  root.position.set(x, 0, z);
  root.scale.setScalar(scale);
  root.rotation.y = x < 0 ? 0.06 : -0.06;
  root.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
      object.userData.sharedAsset = true;
    }
  });
  parent.add(root);

  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const clipName of ['idle', 'walk', 'run', 'jump', 'fall', 'wave', 'cheer', 'dance', 'punch', 'death']) {
    const clip = THREE.AnimationClip.findByName(gltf.animations || [], clipName);
    if (clip) actions[clipName] = mixer.clipAction(clip);
  }
  const initial = actions.idle || Object.values(actions)[0];
  if (initial) initial.play();

  // Small, bone-attached finishing details make stock blocky models feel
  // closer to polished story avatars without changing their rig or skin mesh.
  const spine = root.getObjectByName('mixamorig:Spine2');
  const head = root.getObjectByName('mixamorig:Head');
  const detailMaterial = new THREE.MeshStandardMaterial({ color: 0xd7dce5, roughness: 0.62, metalness: 0.12 });
  const darkDetail = new THREE.MeshStandardMaterial({ color: 0x202a3b, roughness: 0.86 });
  const accentDetail = new THREE.MeshStandardMaterial({ color: id === 'princess' ? 0xf0c45c : 0x9fc4de, roughness: 0.5, metalness: 0.08 });
  const addDetailBox = (bone, size, position, mat, rotation = [0, 0, 0]) => {
    if (!bone) return null;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    mesh.position.set(...position);
    mesh.rotation.set(...rotation);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.generatedAccessory = true;
    bone.add(mesh);
    return mesh;
  };
  const addDetailSphere = (bone, radius, position, mat, scale = [1, 1, 1]) => {
    if (!bone) return null;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), mat);
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    mesh.castShadow = true;
    mesh.userData.generatedAccessory = true;
    bone.add(mesh);
    return mesh;
  };

  if (id === 'hero') {
    // A jacket placket, collar accents, buttons and pockets follow the upper torso.
    addDetailBox(spine, [0.022, 0.31, 0.018], [0, -0.005, 0.235], detailMaterial);
    for (let i = 0; i < 3; i++) {
      addDetailSphere(spine, 0.012, [0.025, 0.095 - i * 0.095, 0.249], accentDetail, [1, 1, 0.55]);
    }
    addDetailBox(spine, [0.115, 0.025, 0.018], [0, 0.135, 0.232], accentDetail);
    for (const side of [-1, 1]) {
      addDetailBox(spine, [0.09, 0.055, 0.016], [side * 0.145, -0.065, 0.232], darkDetail);
      addDetailBox(spine, [0.094, 0.012, 0.02], [side * 0.145, -0.032, 0.24], detailMaterial);
    }
  }
  if (id === 'hero' && head) {
    // Short layered fringe locks add a small highlight to the existing hair.
    const hairMaterial = new THREE.MeshStandardMaterial({ color: 0x4c2c20, roughness: 0.9 });
    for (let i = 0; i < 7; i++) {
      const lock = new THREE.Mesh(new THREE.SphereGeometry(0.062, 9, 7), hairMaterial);
      lock.scale.set(0.72, 1.35, 0.72);
      lock.position.set(-0.22 + i * 0.073, 0.47 + (i % 2) * 0.012, 0.432);
      lock.rotation.z = (i - 3) * -0.085;
      lock.castShadow = true;
      lock.userData.generatedAccessory = true;
      head.add(lock);
    }
  }
  if (id === 'princess' && spine) {
    // A small waist ribbon complements the dress without covering its texture.
    addDetailBox(spine, [0.16, 0.035, 0.026], [0, -0.205, 0.235], accentDetail);
    addDetailSphere(spine, 0.035, [0, -0.205, 0.255], detailMaterial, [1, 0.8, 0.55]);
  }

  return {
    name, root, mixer, actions, activeAction: initial,
    lastTime: 0, action: 'idle',
    setAction(next) {
      const target = actions[next] || actions.idle || initial;
      if (!target || target === this.activeAction) return;
      target.reset().fadeIn(0.24).play();
      this.activeAction?.fadeOut(0.24);
      this.activeAction = target;
      this.action = next;
    }
  };
}

function chooseCharacterPair(setting, mood, actionText) {
  const context = (setting + ' ' + mood + ' ' + actionText).toLowerCase();
  if (/space|astronaut|alien|galaxy|rocket|robot|sci[- ]?fi/.test(context)) return ['astronaut', 'robot'];
  if (/medieval|castle|kingdom|wizard|magic|fantasy|dragon/.test(context)) return ['knight', 'wizard'];
  if (/pirate|ship|ocean|treasure|sailor/.test(context)) return ['pirate', 'hero'];
  if (/zombie|undead|haunted|monster|horror/.test(context) || mood === 'horror') return ['zombie', 'hero'];
  return ['hero', 'princess'];
}

function addAtmosphere(stage, mood, seed) {
  const palette = mood === 'horror' ? [0xd95b8d, 0x8374e8] : mood === 'friendship' ? [0xffd27d, 0x8debd1] : mood === 'betrayal' ? [0xf28a69, 0x8e9cff] : [0x9fe8ff, 0xb9a5ff];
  const particles = [];
  const count = 14;
  for (let i = 0; i < count; i++) {
    const random = (offset) => {
      let value = (seed + offset * 374761393 + i * 668265263) >>> 0;
      value = Math.imul(value ^ (value >>> 13), 1274126177);
      return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
    };
    const color = palette[i % palette.length];
    const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: mood === 'horror' ? 0.34 : 0.42, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.035 + random(1) * 0.035, 8, 6), glow);
    const x = (random(2) - 0.5) * 8.5;
    const y = 0.9 + random(3) * 5.5;
    const z = -2.8 - random(4) * 8;
    mesh.position.set(x, y, z);
    mesh.userData.atmosphere = { x, y, phase: random(5) * Math.PI * 2, speed: 0.55 + random(6) * 0.7 };
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    stage.add(mesh);
    particles.push(mesh);
  }
  return particles;
}

async function buildWorld(runtime, data) {
  const setting = String(data.setting || 'spawn plaza').toLowerCase();
  const mood = data.mood || 'mystery';
  const lighting = LIGHTING[mood] || LIGHTING.mystery;
  runtime.scene.background = new THREE.Color(lighting.sky);
  runtime.scene.fog = new THREE.Fog(lighting.fog, mood === 'horror' ? 12 : 18, mood === 'horror' ? 34 : 43);
  runtime.hemi.color.setHex(lighting.fill);
  runtime.sun.color.setHex(lighting.sun);
  runtime.sun.intensity = lighting.sunPower;
  runtime.fill.color.setHex(lighting.fill);
  runtime.fill.intensity = lighting.fillPower;
  runtime.rim.color.setHex(lighting.rim);
  runtime.renderer.toneMappingExposure = mood === 'horror' ? 1.08 : mood === 'friendship' ? 1.22 : 1.16;

  const stage = new THREE.Group();
  if (setting.includes('school') || setting.includes('hall') || setting.includes('corridor')) {
    buildSchool(stage, mood === 'horror' || setting.includes('dark'));
  } else if (setting.includes('room') || setting.includes('bedroom') || setting.includes('house')) {
    buildRoom(stage, mood === 'horror');
  } else if (setting.includes('street') || setting.includes('city') || setting.includes('neon')) {
    buildCity(stage, mood === 'horror');
  } else {
    buildForest(stage, mood === 'horror');
  }
  runtime.scene.add(stage);
  runtime.stage = stage;
  runtime.atmosphere = addAtmosphere(stage, mood, seeded([data.id, setting, mood].join('|')));
  runtime.avatars = [];

  // Download each small CC0 GLB once. The browser reuses the cached models
  // for later scenes instead of regenerating a new human for every render.
  const [heroAsset, princessAsset] = await Promise.all([loadCharacterAsset('hero'), loadCharacterAsset('princess')]);
  const lead = String(data.lead || 'Alex');
  const partner = String(data.partner || 'Mia');
  const actionText = String(data.caption || '') + ' ' + String(data.narration || '') + ' ' + String(data.title || '');
  const pair = chooseCharacterPair(setting, mood, actionText);
  const [leadAsset, partnerAsset] = await Promise.all([
    loadCharacterAsset(pair[0]),
    loadCharacterAsset(pair[1])
  ]);
  const avatars = [
    makeBlockyAvatar(stage, pair[0], leadAsset, lead, -0.83, 0.55, pair[0] === 'princess' ? 1.45 : 1.55),
    makeBlockyAvatar(stage, pair[1], partnerAsset, partner, 0.83, 0.3, pair[1] === 'princess' ? 1.32 : 1.55)
  ];
  runtime.avatars = avatars;

  const action = /fight|punch|attack|hit|slap|angry|furious|furious/i.test(actionText) ? 'punch'
    : /run|chase|escape|rush/i.test(actionText) ? 'run'
    : /jump|shock|surpris|scream|impossible|what happened/i.test(actionText) ? 'jump'
    : /wave|hello|hi there|welcome/i.test(actionText) ? 'wave'
    : /cheer|victory|win|success|congrat|happy|excited|celebrate/i.test(actionText) ? 'cheer'
    : /dance|party/i.test(actionText) ? 'dance'
    : /fall|slip|trip/i.test(actionText) ? 'fall'
    : /die|death|dead/i.test(actionText) ? 'death'
    : /walk|leave|approach|follow/i.test(actionText) ? 'walk' : 'idle';
  avatars[0].setAction(mood === 'friendship' && action === 'idle' ? 'wave' : action);
  avatars[1].setAction(action === 'punch' ? 'run' : action === 'run' ? 'walk' : action === 'jump' ? 'wave' : mood === 'friendship' && action === 'idle' ? 'cheer' : 'idle');
  runtime.cameraTargetY = setting.includes('room') ? 1.62 : 1.72;
  runtime.sceneKey = [data.id, setting, mood, lead, partner, data.accent, pair.join('-')].join('|');
}

function makeHud(runtime) {
  const hudCanvas = document.createElement('canvas');
  hudCanvas.width = W * 2;
  hudCanvas.height = H * 2;
  const hudContext = hudCanvas.getContext('2d');
  const texture = new THREE.CanvasTexture(hudCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  const hudScene = new THREE.Scene();
  const hudCamera = new THREE.OrthographicCamera(0, W, H, 0, 0.1, 20);
  hudCamera.position.set(W / 2, H / 2, 5);
  hudCamera.lookAt(W / 2, H / 2, 0);
  const hudMaterial = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
  const hud = new THREE.Mesh(new THREE.PlaneGeometry(W, H), hudMaterial);
  hud.position.set(W / 2, H / 2, 0);
  hud.renderOrder = 1000;
  hudScene.add(hud);
  return { hudCanvas, hudContext, hudTexture: texture, hudScene, hudCamera };
}
function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}
function updateHud(runtime, caption, progress) {
  const ctx = runtime.hudContext;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.clearRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(8,12,18,.64)';
  roundedRect(ctx, 22, 22, W - 44, 5, 3);
  ctx.fill();
  ctx.fillStyle = '#f4dd42';
  roundedRect(ctx, 22, 22, (W - 44) * Math.max(0, Math.min(1, progress)), 5, 3);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.font = '700 10px Arial, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,.7)';
  ctx.fillText('SHORTSFORGE  •  ORIGINAL 3D STORY', W / 2, 52);

  const text = String(caption || '').toUpperCase();
  if (text) {
    ctx.font = '900 29px Arial, sans-serif';
    const words = text.split(/\s+/);
    const lines = [];
    let line = '';
    for (const word of words) {
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width > W - 76 && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    const fontSize = lines.length > 2 ? 23 : lines.length === 2 ? 26 : 29;
    ctx.font = '900 ' + fontSize + 'px Arial, sans-serif';
    const baseY = 780 - (lines.length - 1) * (fontSize + 8);
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#121018';
    ctx.fillStyle = '#ffe82e';
    ctx.shadowColor = 'rgba(0,0,0,.48)';
    ctx.shadowBlur = 12;
    lines.slice(0, 3).forEach((item, index) => {
      const y = baseY + index * (fontSize + 8);
      ctx.strokeText(item, W / 2, y);
      ctx.fillText(item, W / 2, y);
    });
    ctx.shadowBlur = 0;
  }
  runtime.hudTexture.needsUpdate = true;
}

function createRuntime(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(1);
  renderer.autoClear = false;
  renderer.setSize(canvas.width || W, canvas.height || H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(29, (canvas.width || W) / (canvas.height || H), 0.1, 100);
  camera.position.set(0, 4.05, 10.5);
  camera.lookAt(0, 1.8, 0);
  const hemi = new THREE.HemisphereLight(0xc8e7ff, 0x5a6646, 2.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d9, 3.1);
  sun.position.set(-4.8, 9, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -8;
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x9bcaff, 1.0);
  fill.position.set(5, 5, 4);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xb8a4ff, 1.35);
  rim.position.set(0, 7, -6);
  scene.add(rim);

  const hud = makeHud(null);
  const runtime = {
    renderer, scene, camera, hemi, sun, fill, rim, sceneKey: '', pendingKey: '', pendingBuild: null, stage: null, avatars: [], atmosphere: [],
    cameraTargetY: 1.8, ...hud, width: canvas.width || W, height: canvas.height || H
  };
  return runtime;
}

function updateAvatar(avatar, time) {
  const now = Math.max(0, Number(time) || 0);
  const delta = avatar.lastTime > now ? 1 / 30 : Math.min(0.1, Math.max(0, now - avatar.lastTime));
  avatar.lastTime = now;
  avatar.mixer.update(delta);
}

function drawFallback(canvas, caption) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#141a27';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px Arial';
  ctx.fillText('3D ENGINE UNAVAILABLE', canvas.width / 2, canvas.height * 0.46);
  ctx.font = '14px Arial';
  ctx.fillStyle = '#b5c1d5';
  ctx.fillText('Connect to the internet and reload ShortsForge.', canvas.width / 2, canvas.height * 0.5);
  if (caption) ctx.fillText(String(caption).slice(0, 54), canvas.width / 2, canvas.height * 0.56);
}

export async function prepareScene(canvas, data, sceneIndex = 0) {
  return drawScene(canvas, data, sceneIndex, 0, 0);
}

export async function drawScene(canvas, data, sceneIndex = 0, time = 0, totalProgress = 0) {
  if (!THREE) {
    drawFallback(canvas, data?.caption);
    throw engineLoadError || new Error('Three.js could not be loaded.');
  }
  if (!GLTFLoader) {
    drawFallback(canvas, data?.caption);
    throw engineLoadError || new Error('3D model loader could not be loaded.');
  }

  let runtime = runtimes.get(canvas);
  if (!runtime) {
    runtime = createRuntime(canvas);
    runtimes.set(canvas, runtime);
  }

  const width = canvas.width || W;
  const height = canvas.height || H;
  if (runtime.width !== width || runtime.height !== height) {
    runtime.renderer.setSize(width, height, false);
    runtime.camera.aspect = width / height;
    runtime.camera.updateProjectionMatrix();
    runtime.width = width;
    runtime.height = height;
  }

  const current = data || {};
  const key = [current.id, current.setting, current.mood, current.lead, current.partner, current.accent].join('|');
  if (runtime.sceneKey !== key) {
    if (runtime.pendingBuild && runtime.pendingKey === key) {
      await runtime.pendingBuild;
    } else {
      if (runtime.stage) {
        runtime.scene.remove(runtime.stage);
        disposeGroup(runtime.stage);
        runtime.stage = null;
        runtime.avatars = [];
      }
      runtime.pendingKey = key;
      runtime.pendingBuild = buildWorld(runtime, current).catch((error) => {
        if (runtime.stage) {
          runtime.scene.remove(runtime.stage);
          disposeGroup(runtime.stage);
          runtime.stage = null;
        }
        runtime.avatars = [];
        runtime.sceneKey = '';
        throw error;
      });
      try {
        await runtime.pendingBuild;
      } finally {
        runtime.pendingBuild = null;
        runtime.pendingKey = '';
      }
    }
  }

  runtime.avatars.forEach((avatar) => updateAvatar(avatar, Number(time) || 0));
  const t = Number(time) || 0;
  runtime.atmosphere.forEach((particle) => {
    const detail = particle.userData.atmosphere;
    particle.position.y = detail.y + Math.sin(t * detail.speed + detail.phase) * 0.16;
    particle.position.x = detail.x + Math.cos(t * detail.speed * 0.45 + detail.phase) * 0.10;
  });
  // Rotate through story-friendly cinematic framings while keeping both
  // characters inside the 9:16 frame.
  const shot = ['medium', 'close', 'two-shot', 'wide'][Math.abs(Number(sceneIndex) || 0) % 4];
  const closeTargetX = sceneIndex % 2 === 0 ? -0.83 : 0.83;
  const shotSettings = {
    medium: { x: 0, y: 3.65, z: 8.9, target: 1.55, targetX: 0 },
    close: { x: closeTargetX * 0.72, y: 3.25, z: 4.8, target: 1.48, targetX: closeTargetX },
    'two-shot': { x: 0.35, y: 3.9, z: 9.6, target: 1.62, targetX: 0 },
    wide: { x: 0, y: 4.6, z: 12.2, target: 1.78, targetX: 0 }
  }[shot];
  const drift = Math.sin(t * 0.38 + sceneIndex * 0.55);
  runtime.camera.position.x = shotSettings.x + drift * (shot === 'close' ? 0.045 : 0.18);
  runtime.camera.position.y = shotSettings.y + Math.sin(t * 0.55) * 0.045;
  runtime.camera.position.z = shotSettings.z - Math.sin(t * 0.3) * 0.16;
  runtime.camera.lookAt(shotSettings.targetX + Math.sin(t * 0.16) * 0.055, shotSettings.target, 0);

  updateHud(runtime, current.caption || '', totalProgress);
  runtime.renderer.clear(true, true, true);
  runtime.renderer.render(runtime.scene, runtime.camera);
  runtime.renderer.clearDepth();
  runtime.renderer.render(runtime.hudScene, runtime.hudCamera);
}

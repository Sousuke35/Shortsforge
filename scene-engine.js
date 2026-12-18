const W = 540;
const H = 960;
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.174.0/build/three.module.js';

let THREE = null;
let engineLoadError = null;
try {
  THREE = await import(THREE_URL);
} catch (error) {
  engineLoadError = error;
  console.error('ShortsForge 3D engine could not load. Check the internet connection and reload.', error);
}

const runtimes = new WeakMap();

const LIGHTING = {
  mystery: { sky: 0x8fc7ee, ground: 0x3e7541, fog: 0xa7cbd7, sun: 0xfff0d5 },
  horror: { sky: 0x252b48, ground: 0x202b31, fog: 0x35344d, sun: 0xb6b3d0 },
  friendship: { sky: 0x91d4f6, ground: 0x54a94e, fog: 0xc0e2da, sun: 0xfff3d8 },
  betrayal: { sky: 0x7988b7, ground: 0x3e654c, fog: 0x9294b4, sun: 0xffd5b0 }
};
const HAIR_COLORS = [0x38251d, 0x211c1b, 0x70452b, 0x9b6040, 0x302c48, 0xc3a16e];
const JACKET_COLORS = [0x202b3d, 0x303744, 0x3b2630, 0x253c43, 0x383044];
const PANTS_COLORS = [0x202b3d, 0x30394b, 0x29343a, 0x34313e];

function seeded(value) {
  let hash = 2166136261;
  for (const char of String(value || 'shortsforge')) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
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
  group.traverse((object) => {
    if (!object.isMesh) return;
    object.geometry?.dispose();
    if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose());
    else object.material?.dispose();
  });
}

function makeAvatar(parent, name, shirtColor, jacketColor, x, z, phase, expression = 'neutral') {
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  parent.add(root);

  const skin = material(0xf1c49c, 0.68);
  const hair = material(choose(HAIR_COLORS, seeded(name)), 0.82);
  const jacket = material(jacketColor);
  const shirt = material(shirtColor);
  const pants = material(choose(PANTS_COLORS, seeded(name + '-pants')));
  const shoe = material(0x171c26, 0.65);
  const dark = material(0x171820, 0.6);
  const white = material(0xf4f1e8, 0.46);
  const limbs = { arms: [], legs: [], head: null };

  // Legs and chunky shoes.
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.235, 0.91, 0);
    root.add(leg);
    addBox(leg, [0.39, 0.94, 0.43], [0, -0.45, 0], pants);
    addBox(leg, [0.42, 0.22, 0.56], [0, -0.94, 0.075], shoe);
    limbs.legs.push(leg);
  }

  // Torso, shirt and open jacket panels.
  addBox(root, [0.99, 1.08, 0.5], [0, 1.51, 0], shirt);
  addBox(root, [0.34, 0.93, 0.075], [0, 1.53, 0.291], shirt);
  addBox(root, [0.34, 0.23, 0.09], [0, 2.0, 0.29], skin);
  addBox(root, [0.32, 0.12, 0.08], [0, 2.13, 0.25], jacket);
  addBox(root, [0.3, 0.94, 0.085], [-0.335, 1.52, 0.292], jacket);
  addBox(root, [0.3, 0.94, 0.085], [0.335, 1.52, 0.292], jacket);
  addBox(root, [0.06, 0.72, 0.025], [0, 1.55, 0.343], material(0xc3c5c8, 0.45));
  for (let i = 0; i < 3; i++) addSphere(root, 0.025, [0.055, 1.78 - i * 0.19, 0.37], 0xd6dbe1, [1, 1, 0.35], 8);

  // Shoulders, sleeves and hands are separate pivot groups for animation.
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.64, 1.94, 0);
    root.add(arm);
    addBox(arm, [0.34, 0.82, 0.4], [0, -0.4, 0], jacket);
    addBox(arm, [0.31, 0.28, 0.35], [0, -0.84, 0.015], skin);
    addBox(arm, [0.35, 0.13, 0.42], [0, -0.77, 0.01], jacket);
    limbs.arms.push(arm);
  }

  // Square head with ears, face and a sculpted blocky hair silhouette.
  const head = new THREE.Group();
  head.position.set(0, 2.55, 0.015);
  root.add(head);
  limbs.head = head;
  addBox(head, [0.91, 0.87, 0.79], [0, 0, 0], skin);
  addBox(head, [0.12, 0.22, 0.08], [-0.49, -0.02, 0], skin);
  addBox(head, [0.12, 0.22, 0.08], [0.49, -0.02, 0], skin);

  // Eyes and brows face the camera (+Z).
  for (const side of [-1, 1]) {
    addSphere(head, 0.075, [side * 0.19, 0.075, 0.407], dark, [0.7, 1.3, 0.24], 12);
    addSphere(head, 0.022, [side * 0.19 - 0.012, 0.1, 0.426], white, [0.8, 1, 0.3], 8);
    addBox(head, [0.19, 0.045, 0.045], [side * 0.19, 0.22, 0.405], hair, { rotation: [0, 0, side * -0.08] });
  }
  if (expression === 'worried' || expression === 'sad') {
    addBox(head, [0.24, 0.045, 0.035], [0, -0.22, 0.408], dark, { rotation: [0, 0, 0.12] });
  } else if (expression === 'shocked') {
    addSphere(head, 0.065, [0, -0.22, 0.42], dark, [0.7, 1.1, 0.22], 12);
  } else {
    addBox(head, [0.23, 0.035, 0.03], [0, -0.22, 0.409], dark);
  }
  // Volumetric hair cap, side locks and a jagged front fringe.
  addSphere(head, 0.53, [0, 0.42, -0.045], hair, [1.02, 0.56, 0.95], 16);
  addBox(head, [0.94, 0.16, 0.66], [0, 0.34, -0.01], hair);
  addBox(head, [0.21, 0.28, 0.16], [-0.34, 0.22, 0.35], hair, { rotation: [0.02, 0, -0.1] });
  addBox(head, [0.23, 0.25, 0.16], [-0.12, 0.27, 0.37], hair, { rotation: [0, 0, 0.04] });
  addBox(head, [0.22, 0.23, 0.16], [0.13, 0.26, 0.37], hair, { rotation: [0, 0, -0.04] });
  addBox(head, [0.2, 0.19, 0.15], [0.34, 0.2, 0.35], hair, { rotation: [0, 0, 0.12] });

  return { root, limbs, phase, x, z };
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

function buildWorld(runtime, data) {
  const setting = String(data.setting || 'spawn plaza').toLowerCase();
  const mood = data.mood || 'mystery';
  const lighting = LIGHTING[mood] || LIGHTING.mystery;
  runtime.scene.background = new THREE.Color(lighting.sky);
  runtime.scene.fog = new THREE.Fog(lighting.fog, 18, 43);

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

  const lead = String(data.lead || 'Alex');
  const partner = String(data.partner || 'Mia');
  const baseShirt = Number.parseInt(String(data.accent || '#3b9b68').replace('#', ''), 16);
  const partnerShirt = mood === 'horror' ? 0x9c314d : mood === 'friendship' ? 0x4d9fae : mood === 'betrayal' ? 0xb96a40 : 0x426ca8;
  const actionText = String(data.caption || '') + ' ' + String(data.narration || '');
  const expression = /shock|surpris|what|impossible|scream|wrong|found/i.test(actionText) ? 'shocked'
    : /sad|alone|sorry|lost|cry|wait/i.test(actionText) ? 'sad' : 'neutral';
  const left = makeAvatar(stage, lead, baseShirt, 0x202b3d, -0.83, 0.55, 0.2, expression);
  const right = makeAvatar(stage, partner, partnerShirt, 0x30303b, 0.83, 0.3, 1.8, expression);
  if (/fight|run|chase|attack|escape/i.test(actionText)) {
    left.action = 'run'; right.action = 'run';
  } else if (/shock|surpris|what|impossible/i.test(actionText)) {
    left.action = 'shock'; right.action = 'shock';
  }
  runtime.scene.add(stage);
  runtime.stage = stage;
  runtime.avatars = [left, right];
  runtime.cameraTargetY = setting.includes('room') ? 1.72 : 1.82;
  runtime.sceneKey = [data.id, setting, mood, lead, partner, data.accent].join('|');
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
  scene.add(new THREE.HemisphereLight(0xc8e7ff, 0x5a6646, 2.15));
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

  const hud = makeHud(null);
  const runtime = {
    renderer, scene, camera, sceneKey: '', stage: null, avatars: [],
    cameraTargetY: 1.8, ...hud, width: canvas.width || W, height: canvas.height || H
  };
  return runtime;
}

function updateAvatar(avatar, time, sceneIndex) {
  const wave = time * 3 + avatar.phase + sceneIndex * 0.35;
  avatar.root.position.y = Math.sin(time * 2.25 + avatar.phase) * 0.025;
  avatar.root.rotation.y = (avatar.x < 0 ? 0.08 : -0.08) + Math.sin(time * 0.7 + avatar.phase) * 0.045;
  avatar.limbs.head.rotation.y = Math.sin(time * 1.45 + avatar.phase) * 0.09;
  avatar.limbs.head.rotation.z = Math.sin(time * 1.15 + avatar.phase) * 0.025;
  const gesture = avatar.action === 'shock' ? Math.max(0, Math.sin(time * 1.7 + avatar.phase)) * 0.85 : 0;
  const running = avatar.action === 'run' ? 0.55 : 0.12;
  avatar.limbs.arms[0].rotation.x = Math.sin(wave) * running - gesture;
  avatar.limbs.arms[1].rotation.x = -Math.sin(wave) * running - gesture;
  avatar.limbs.arms[0].rotation.z = -0.05 - gesture * 0.45;
  avatar.limbs.arms[1].rotation.z = 0.05 + gesture * 0.45;
  avatar.limbs.legs[0].rotation.x = Math.sin(wave) * (avatar.action === 'run' ? 0.6 : 0.045);
  avatar.limbs.legs[1].rotation.x = -Math.sin(wave) * (avatar.action === 'run' ? 0.6 : 0.045);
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

export function drawScene(canvas, data, sceneIndex = 0, time = 0, totalProgress = 0) {
  if (!THREE) {
    drawFallback(canvas, data?.caption);
    return;
  }

  let runtime = runtimes.get(canvas);
  if (!runtime) {
    try {
      runtime = createRuntime(canvas);
      runtimes.set(canvas, runtime);
    } catch (error) {
      console.error('Could not initialize the ShortsForge WebGL renderer.', error);
      drawFallback(canvas, data?.caption);
      return;
    }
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
    if (runtime.stage) {
      runtime.scene.remove(runtime.stage);
      disposeGroup(runtime.stage);
    }
    buildWorld(runtime, current);
  }

  runtime.avatars.forEach((avatar) => updateAvatar(avatar, Number(time) || 0, sceneIndex));
  const t = Number(time) || 0;
  runtime.camera.position.x = Math.sin(t * 0.18 + sceneIndex * 0.12) * 0.12;
  runtime.camera.position.y = 4.05 + Math.sin(t * 0.24) * 0.035;
  runtime.camera.position.z = 10.5 - Math.sin(t * 0.16) * 0.12;
  runtime.camera.lookAt(Math.sin(t * 0.12) * 0.08, runtime.cameraTargetY, 0);

  updateHud(runtime, current.caption || '', totalProgress);
  runtime.renderer.clear(true, true, true);
  runtime.renderer.render(runtime.scene, runtime.camera);
  runtime.renderer.clearDepth();
  runtime.renderer.render(runtime.hudScene, runtime.hudCamera);
}

// ============================================================
//  DEPTH CHARGE — Destroyer vs Battleships (3D)
//  Same gameplay as the 2D original, rendered with Three.js.
// ============================================================

// ---- Constants (gameplay) ----
const WORLD_W = 4000;
const WORLD_H = 2400;
const WATER_LINE = 400;
const SEA_FLOOR = WORLD_H - 100;
const MISSILE_SPEED = 9;
const MISSILE_LIFE = 140;
const SHELL_SPEED = 5;
const SHELL_LIFE = 160;
const MAX_UPGRADE_LEVEL = 5;
const WAVE_REST_FRAMES = 120;

// ---- Three.js setup ----
const minimapCanvas = document.getElementById('minimap');
const mctx = minimapCanvas.getContext('2d');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const container = document.getElementById('game-container');
const oldCanvas = document.getElementById('game-canvas');
oldCanvas.style.display = 'none';
container.insertBefore(renderer.domElement, container.firstChild);
renderer.domElement.style.position = 'absolute';
renderer.domElement.style.top = '0';
renderer.domElement.style.left = '0';
renderer.domElement.style.zIndex = '0';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070d20);
scene.fog = new THREE.Fog(0x0a1830, 600, 2400);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 1, 5000);
camera.position.set(0, 110, 320);
camera.lookAt(0, 20, 0);

window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
});

// Lights
scene.add(new THREE.AmbientLight(0x6678a0, 0.55));
const sun = new THREE.DirectionalLight(0xffe4b8, 0.95);
sun.position.set(300, 500, 200);
scene.add(sun);
const moonLight = new THREE.DirectionalLight(0x6080ff, 0.25);
moonLight.position.set(-200, 300, -100);
scene.add(moonLight);

// Stars
(function buildStars() {
    const count = 600;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        positions[i * 3]     = (Math.random() - 0.5) * 8000;
        positions[i * 3 + 1] = 200 + Math.random() * 1200;
        positions[i * 3 + 2] = -1500 - Math.random() * 800;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
        color: 0xffffff, size: 2, sizeAttenuation: false,
        transparent: true, opacity: 0.85
    });
    scene.add(new THREE.Points(geom, mat));
})();

// Moon
(function buildMoon() {
    const moon = new THREE.Mesh(
        new THREE.SphereGeometry(60, 24, 16),
        new THREE.MeshBasicMaterial({ color: 0xeeeec8 })
    );
    moon.position.set(-1200, 700, -1600);
    scene.add(moon);
})();

// Water plane
const waterSegX = 120, waterSegZ = 30;
const waterGeom = new THREE.PlaneGeometry(WORLD_W * 1.5, 2200, waterSegX, waterSegZ);
const waterMat = new THREE.MeshPhongMaterial({
    color: 0x143356, shininess: 80, specular: 0x6699cc,
    transparent: true, opacity: 0.95
});
const water = new THREE.Mesh(waterGeom, waterMat);
water.rotation.x = -Math.PI / 2;
water.position.y = 0;
scene.add(water);
const waterBaseZ = water.geometry.attributes.position.array.slice();

// Sea floor (visual, behind fog)
(function buildFloor() {
    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(WORLD_W * 1.5, 2200),
        new THREE.MeshPhongMaterial({ color: 0x030610 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -500;
    scene.add(floor);
})();

// World coordinate helpers
//   game.x  →  3D x  (centered at WORLD_W/2)
//   game.y  →  3D y  (WATER_LINE - game.y, so surface = 0, up = +Y)
const X_OF = gx => gx - WORLD_W / 2;
const Y_OF = gy => WATER_LINE - gy;

// ---- Materials (shared) ----
const M = {
    enemyHull:    new THREE.MeshPhongMaterial({ color: 0x4a4a4a }),
    enemyDeck:    new THREE.MeshPhongMaterial({ color: 0x555555 }),
    enemySuper:   new THREE.MeshPhongMaterial({ color: 0x5a5a5a }),
    enemyTurret:  new THREE.MeshPhongMaterial({ color: 0x6a6a6a }),
    enemyBarrel:  new THREE.MeshPhongMaterial({ color: 0x808080 }),
    enemyStack:   new THREE.MeshPhongMaterial({ color: 0x363636 }),
    playerHull:   new THREE.MeshPhongMaterial({ color: 0x3a6b4a }),
    playerSuper:  new THREE.MeshPhongMaterial({ color: 0x4a7a5a }),
    playerTurret: new THREE.MeshPhongMaterial({ color: 0x5a8a6a }),
    jetBody:      new THREE.MeshPhongMaterial({ color: 0x9fb3c2 }),
    jetWing:      new THREE.MeshPhongMaterial({ color: 0x6b8290 }),
    jetCockpit:   new THREE.MeshPhongMaterial({ color: 0x3498db, shininess: 200 }),
    missileBody:  new THREE.MeshPhongMaterial({ color: 0xf39c12 }),
    missileNose:  new THREE.MeshPhongMaterial({ color: 0xe67e22 }),
    shell:        new THREE.MeshBasicMaterial({ color: 0xf1c40f }),
    bullet:       new THREE.MeshBasicMaterial({ color: 0xffff66 }),
    hpBg:         new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false }),
    hpFillG:      new THREE.MeshBasicMaterial({ color: 0x2ecc71, depthWrite: false, depthTest: false }),
    hpFillY:      new THREE.MeshBasicMaterial({ color: 0xf39c12, depthWrite: false, depthTest: false }),
    hpFillR:      new THREE.MeshBasicMaterial({ color: 0xe74c3c, depthWrite: false, depthTest: false }),
};

// ---- Mesh builders ----
function buildHpBar(width = 60) {
    const group = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(width, 4), M.hpBg);
    bg.renderOrder = 999;
    group.add(bg);
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(width, 4), M.hpFillG);
    fill.renderOrder = 1000;
    fill.position.z = 0.05;
    group.add(fill);
    group.userData.fill = fill;
    group.userData.baseWidth = width;
    return group;
}

function setHp(group, pct) {
    const f = group.userData.fill;
    f.scale.x = Math.max(0.0001, pct);
    f.position.x = -(1 - pct) * group.userData.baseWidth / 2;
    f.material = pct > 0.5 ? M.hpFillG : pct > 0.25 ? M.hpFillY : M.hpFillR;
}

function buildBattleship() {
    const g = new THREE.Group();

    // Hull
    const hull = new THREE.Mesh(new THREE.BoxGeometry(80, 12, 22), M.enemyHull);
    hull.position.y = 4;
    g.add(hull);

    // Bow
    const bow = new THREE.Mesh(new THREE.ConeGeometry(11, 18, 4), M.enemyHull);
    bow.rotation.z = -Math.PI / 2;
    bow.rotation.x = Math.PI / 4;
    bow.position.set(48, 4, 0);
    g.add(bow);

    // Deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(78, 1, 18), M.enemyDeck);
    deck.position.y = 10.5;
    g.add(deck);

    // Superstructure (stepped)
    const sup1 = new THREE.Mesh(new THREE.BoxGeometry(32, 14, 14), M.enemySuper);
    sup1.position.y = 18;
    g.add(sup1);
    const sup2 = new THREE.Mesh(new THREE.BoxGeometry(20, 8, 10), M.enemyTurret);
    sup2.position.y = 29;
    g.add(sup2);

    // Smokestack
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.5, 12, 10), M.enemyStack);
    stack.position.set(-4, 28, 0);
    g.add(stack);

    // Mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 22, 6), M.enemyTurret);
    mast.position.set(2, 40, 0);
    g.add(mast);

    // Forward turret
    const tFore = new THREE.Group();
    const tForeBase = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 12), M.enemyTurret);
    tForeBase.position.y = 13;
    tFore.add(tForeBase);
    const tForeBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 14, 8), M.enemyBarrel);
    tForeBarrel.rotation.z = Math.PI / 2;
    tForeBarrel.position.set(11, 14, 0);
    tFore.add(tForeBarrel);
    tFore.position.x = 26;
    g.add(tFore);

    // Aft turret
    const tAft = new THREE.Group();
    const tAftBase = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 12), M.enemyTurret);
    tAftBase.position.y = 13;
    tAft.add(tAftBase);
    const tAftBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 14, 8), M.enemyBarrel);
    tAftBarrel.rotation.z = Math.PI / 2;
    tAftBarrel.position.set(-11, 14, 0);
    tAft.add(tAftBarrel);
    tAft.position.x = -26;
    g.add(tAft);

    // HP bar
    const hp = buildHpBar(60);
    hp.position.y = 56;
    g.add(hp);
    g.userData.hpBar = hp;

    return g;
}

function buildDestroyer() {
    const g = new THREE.Group();

    const hull = new THREE.Mesh(new THREE.BoxGeometry(60, 10, 16), M.playerHull);
    hull.position.y = 3;
    g.add(hull);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(8, 14, 4), M.playerHull);
    bow.rotation.z = -Math.PI / 2;
    bow.rotation.x = Math.PI / 4;
    bow.position.set(37, 3, 0);
    g.add(bow);

    const sup = new THREE.Mesh(new THREE.BoxGeometry(28, 10, 12), M.playerSuper);
    sup.position.y = 13;
    g.add(sup);
    const sup2 = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 8), M.playerSuper);
    sup2.position.y = 21;
    g.add(sup2);

    // Turrets
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 8), M.playerTurret);
    t1.position.set(20, 10, 0);
    g.add(t1);
    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 8, 6), M.playerTurret);
    b1.rotation.z = Math.PI / 2;
    b1.position.set(26, 11, 0);
    g.add(b1);
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 8), M.playerTurret);
    t2.position.set(-20, 10, 0);
    g.add(t2);
    const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 8, 6), M.playerTurret);
    b2.rotation.z = Math.PI / 2;
    b2.position.set(-26, 11, 0);
    g.add(b2);

    // Mast + radar
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 18, 6), M.playerSuper);
    mast.position.set(0, 30, 0);
    g.add(mast);
    const radar = new THREE.Mesh(new THREE.BoxGeometry(8, 0.5, 0.5), M.playerTurret);
    radar.position.set(0, 39, 0);
    g.add(radar);
    g.userData.radar = radar;

    return g;
}

function buildJet() {
    const g = new THREE.Group();
    const fus = new THREE.Mesh(new THREE.BoxGeometry(22, 3, 3), M.jetBody);
    g.add(fus);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4, 6), M.jetBody);
    nose.rotation.z = -Math.PI / 2;
    nose.position.x = 13;
    g.add(nose);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(5, 0.6, 18), M.jetWing);
    g.add(wing);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(2.5, 4.5, 0.5), M.jetWing);
    tail.position.set(-9, 2.5, 0);
    g.add(tail);
    const stabH = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.4, 7), M.jetWing);
    stabH.position.set(-9, 1, 0);
    g.add(stabH);
    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8), M.jetCockpit);
    cockpit.scale.set(1.4, 0.7, 0.8);
    cockpit.position.set(2, 2, 0);
    g.add(cockpit);

    const flame = new THREE.Mesh(
        new THREE.ConeGeometry(1.4, 4, 6),
        new THREE.MeshBasicMaterial({ color: 0xf39c12, transparent: true, opacity: 0.7 })
    );
    flame.rotation.z = Math.PI / 2;
    flame.position.x = -13;
    g.add(flame);
    g.userData.flame = flame;

    const hp = buildHpBar(28);
    hp.scale.set(1, 1, 1);
    hp.position.y = 9;
    g.add(hp);
    g.userData.hpBar = hp;

    return g;
}

// ---- Island / buoy / lighthouse builders ----
const M_ISLAND = {
    base:  new THREE.MeshPhongMaterial({ color: 0x3a2a1d }),
    sand:  new THREE.MeshPhongMaterial({ color: 0xc6a87a }),
    grass: new THREE.MeshPhongMaterial({ color: 0x4a6b3e }),
    rock:  new THREE.MeshPhongMaterial({ color: 0x575048 }),
    palmTrunk: new THREE.MeshPhongMaterial({ color: 0x5a3820 }),
    palmLeaf:  new THREE.MeshPhongMaterial({ color: 0x3e8e3e }),
    lhWhite: new THREE.MeshPhongMaterial({ color: 0xeeeeee }),
    lhRed:   new THREE.MeshPhongMaterial({ color: 0xb33024 }),
    buoyRed:   new THREE.MeshPhongMaterial({ color: 0xc0392b }),
    buoyWhite: new THREE.MeshPhongMaterial({ color: 0xeeeeee }),
};

function buildPalm() {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.7, 1.2, 14, 6),
        M_ISLAND.palmTrunk
    );
    trunk.position.y = 7;
    trunk.rotation.z = (Math.random() - 0.5) * 0.15;
    g.add(trunk);
    const leaves = new THREE.Mesh(
        new THREE.ConeGeometry(6, 5, 6),
        M_ISLAND.palmLeaf
    );
    leaves.position.y = 14;
    g.add(leaves);
    const leaves2 = new THREE.Mesh(
        new THREE.ConeGeometry(4, 4, 6),
        M_ISLAND.palmLeaf
    );
    leaves2.position.y = 17;
    g.add(leaves2);
    return g;
}

function buildLighthouse() {
    const g = new THREE.Group();
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.4, 18, 12), M_ISLAND.lhWhite);
    tower.position.y = 9;
    g.add(tower);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.9, 3, 12), M_ISLAND.lhRed);
    stripe.position.y = 6;
    g.add(stripe);
    const stripe2 = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 3, 12), M_ISLAND.lhRed);
    stripe2.position.y = 13;
    g.add(stripe2);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 1.5, 12), M_ISLAND.lhRed);
    cap.position.y = 18.75;
    g.add(cap);
    const lampHouse = new THREE.Mesh(
        new THREE.CylinderGeometry(1.8, 2.2, 3, 8),
        new THREE.MeshPhongMaterial({ color: 0x222a35 })
    );
    lampHouse.position.y = 21;
    g.add(lampHouse);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.5, 2.5, 8), M_ISLAND.lhRed);
    roof.position.y = 23.75;
    g.add(roof);
    // The light bulb itself
    const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(1.0, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xfff4b8 })
    );
    bulb.position.y = 21;
    g.add(bulb);
    g.userData.bulb = bulb;
    // Rotating beam (long thin cone)
    const beam = new THREE.Mesh(
        new THREE.ConeGeometry(14, 220, 14, 1, true),
        new THREE.MeshBasicMaterial({
            color: 0xfff0a8, transparent: true, opacity: 0.18,
            side: THREE.DoubleSide, depthWrite: false
        })
    );
    beam.rotation.z = -Math.PI / 2;
    beam.position.set(110, 21, 0);
    const beamPivot = new THREE.Group();
    beamPivot.position.y = 0;
    beamPivot.add(beam);
    g.add(beamPivot);
    g.userData.beam = beamPivot;
    return g;
}

function buildIsland(r, type) {
    const g = new THREE.Group();
    // Underwater pedestal
    const base = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 1.05, r * 1.5, 60, 18),
        M_ISLAND.base
    );
    base.position.y = -28;
    g.add(base);
    // Beach ring
    const beach = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r * 1.1, 4, 24),
        M_ISLAND.sand
    );
    beach.position.y = 1.5;
    g.add(beach);
    // Land mound
    const landH = type === 1 ? 30 : 16;
    const land = new THREE.Mesh(
        new THREE.ConeGeometry(r * 0.85, landH, 14),
        M_ISLAND.grass
    );
    land.position.y = landH / 2 + 3;
    g.add(land);
    // A few rocks scattered
    for (let i = 0; i < 3; i++) {
        const rock = new THREE.Mesh(
            new THREE.DodecahedronGeometry(2 + Math.random() * 2),
            M_ISLAND.rock
        );
        const ang = Math.random() * Math.PI * 2;
        const d = r * (0.55 + Math.random() * 0.3);
        rock.position.set(Math.cos(ang) * d, 2 + Math.random() * 2, Math.sin(ang) * d);
        rock.rotation.set(Math.random(), Math.random(), Math.random());
        g.add(rock);
    }
    // Palm trees
    const trees = type === 1 ? 4 : 2;
    for (let i = 0; i < trees; i++) {
        const ang = Math.random() * Math.PI * 2;
        const d = r * (0.25 + Math.random() * 0.35);
        const palm = buildPalm();
        palm.position.set(Math.cos(ang) * d, 3, Math.sin(ang) * d);
        g.add(palm);
    }
    // Lighthouse on big islands
    if (type === 1) {
        const lh = buildLighthouse();
        lh.position.y = landH + 3;
        g.add(lh);
        g.userData.lighthouse = lh;
    }
    return g;
}

function buildBuoy() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.6, 5, 10), M_ISLAND.buoyRed);
    body.position.y = 1;
    g.add(body);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.05, 1, 10), M_ISLAND.buoyWhite);
    stripe.position.y = 3;
    g.add(stripe);
    const cage = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.4, 5, 5, 1, true),
        new THREE.MeshPhongMaterial({ color: 0x222222 })
    );
    cage.position.y = 6;
    g.add(cage);
    const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.9, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xff5040 })
    );
    lamp.position.y = 9;
    g.add(lamp);
    g.userData.lamp = lamp;
    return g;
}

function buildMissile() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 7, 8), M.missileBody);
    body.rotation.z = Math.PI / 2;
    g.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2, 8), M.missileNose);
    nose.rotation.z = -Math.PI / 2;
    nose.position.x = 4.5;
    g.add(nose);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2, 0.4), M.missileNose);
    fin.position.x = -3;
    g.add(fin);
    return g;
}

function buildShell() {
    return new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), M.shell);
}

function buildBullet() {
    return new THREE.Mesh(new THREE.SphereGeometry(0.7, 6, 4), M.bullet);
}

// ---- Mesh registries ----
const enemyMeshes  = new Map();
const missileMeshes = new Map();
const shellMeshes  = new Map();
const bulletMeshes = new Map();
const jetMeshes    = new Map();

const playerMesh = buildDestroyer();
scene.add(playerMesh);

// ---- Static world: islands and buoys ----
const ISLANDS = [
    { x: 700,  z: -700, r: 95, type: 1 },
    { x: 1300, z:  800, r: 60, type: 0 },
    { x: 2200, z: -950, r: 75, type: 0 },
    { x: 3000, z:  650, r: 85, type: 1 },
    { x: 3500, z: -450, r: 55, type: 0 },
    { x: 1700, z:  450, r: 50, type: 0 },
];
const BUOYS = [
    { x: 1500, z:    0 },
    { x: 2500, z:    0 },
    { x: 2000, z: -400 },
    { x: 2000, z:  400 },
    { x: 1200, z: -200 },
    { x: 2800, z:  300 },
];
const islandMeshes = [];
const buoyMeshes = [];
for (const I of ISLANDS) {
    const m = buildIsland(I.r, I.type);
    m.position.set(X_OF(I.x), 0, I.z);
    scene.add(m);
    islandMeshes.push({ data: I, mesh: m });
}
for (const B of BUOYS) {
    const m = buildBuoy();
    m.position.set(X_OF(B.x), 0, B.z);
    scene.add(m);
    buoyMeshes.push({ data: B, mesh: m });
}

// ---- Particles (single Points buffer) ----
const PARTICLE_MAX = 1500;
const particlePositions = new Float32Array(PARTICLE_MAX * 3);
const particleColors    = new Float32Array(PARTICLE_MAX * 3);
const particleGeom = new THREE.BufferGeometry();
particleGeom.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
particleGeom.setAttribute('color',    new THREE.BufferAttribute(particleColors,    3));
particleGeom.setDrawRange(0, 0);
const particlesMesh = new THREE.Points(particleGeom, new THREE.PointsMaterial({
    size: 5, sizeAttenuation: true, vertexColors: true,
    transparent: true, opacity: 0.9, depthWrite: false
}));
scene.add(particlesMesh);

const _color = new THREE.Color();
function colorRGB(c) {
    if (typeof c === 'string' && c.startsWith('rgba')) {
        const m = c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/);
        if (m) return [+m[1] / 255, +m[2] / 255, +m[3] / 255];
    }
    _color.set(c);
    return [_color.r, _color.g, _color.b];
}

// ============================================================
//  Game state (unchanged from 2D)
// ============================================================
let state = 'title';
let keys = {};
let score = 0;
let wave = 0;
let waveTimer = 0;
let upgradePoints = 0;
let particles = [];
let explosions = [];
let notifications = [];
let frameCount = 0;

window.addEventListener('keydown', e => {
    keys[e.key.toLowerCase()] = true;
    if (e.key === ' ') e.preventDefault();
});
window.addEventListener('keyup', e => {
    keys[e.key.toLowerCase()] = false;
});

// Movement tuning (heading-based ship steering)
const TURN_RATE = 0.04;     // radians per frame
const THRUST    = 0.08;     // forward acceleration per frame
const SHIP_FRICTION = 0.97; // per-frame velocity decay
const WORLD_Z_HALF = 1200;  // half-extent of the playable area in Z

function findNearestEnemy(maxRange) {
    let nearest = null;
    let nearestDist = maxRange || Infinity;
    for (const e of enemies) {
        const d = Math.hypot(e.x - player.x, e.z - player.z);
        if (d < nearestDist) {
            nearestDist = d;
            nearest = e;
        }
    }
    return nearest;
}

const player = {
    x: WORLD_W / 2, y: WATER_LINE - 14, z: 0,
    vx: 0, vz: 0,
    heading: 0,           // radians; 0 = facing +X
    width: 70, height: 18,
    hp: 100, maxHp: 100,
    armor: 0,
    missiles: [],
    missileCount: 15,
    missileDamage: 30,
    missileBonus: 5,
    speed: 3,
    alive: true,
    reloadTimer: 0,
    reloadRate: 15,
    bullets: [],
    gunCooldown: 0,
    gunRate: 12,
    gunDamage: 5,
    gunRange: 400,
    jets: [],
    jetLaunches: 1,
    maxJetLaunches: 1,
    upgrades: {
        hull:    { level: 0, name: 'Hull HP',        desc: '+25 max HP',           apply: () => { player.maxHp = 100 + player.upgrades.hull.level * 25; player.hp = player.maxHp; } },
        armor:   { level: 0, name: 'Armor',          desc: '-15% incoming damage',  apply: () => { player.armor = player.upgrades.armor.level * 0.15; } },
        speed:   { level: 0, name: 'Speed',          desc: '+0.5 max speed',        apply: () => { player.speed = 3 + player.upgrades.speed.level * 0.5; } },
        mDmg:    { level: 0, name: 'Missile Damage', desc: '+8 missile damage',     apply: () => { player.missileDamage = 30 + player.upgrades.mDmg.level * 8; } },
        mCount:  { level: 0, name: 'Missile Bonus',  desc: '+2 missiles per wave',  apply: () => { player.missileBonus = 5 + player.upgrades.mCount.level * 2; } },
        reload:  { level: 0, name: 'Reload Speed',   desc: 'Faster fire rate',      apply: () => { player.reloadRate = Math.max(5, 15 - player.upgrades.reload.level * 2); } },
    }
};

function resetPlayer() {
    player.x = WORLD_W / 2;
    player.y = WATER_LINE - 14;
    player.z = 0;
    player.vx = 0;
    player.vz = 0;
    player.heading = 0;
    player.hp = 100; player.maxHp = 100;
    player.armor = 0;
    player.missiles = [];
    player.missileCount = 15;
    player.missileDamage = 30;
    player.missileBonus = 5;
    player.speed = 3;
    player.reloadTimer = 0;
    player.reloadRate = 15;
    player.bullets = [];
    player.gunCooldown = 0;
    player.gunRate = 12;
    player.gunDamage = 5;
    player.gunRange = 400;
    player.jets = [];
    player.jetLaunches = 1;
    player.maxJetLaunches = 1;
    player.alive = true;
    for (const key of Object.keys(player.upgrades)) {
        player.upgrades[key].level = 0;
    }
}

let enemies = [];

function isPositionBlocked(x, z, pad) {
    for (const I of ISLANDS) {
        if (Math.hypot(x - I.x, z - I.z) < I.r + pad) return true;
    }
    return false;
}

function spawnWave() {
    wave++;
    const count = 2 + Math.floor(wave * 1.1);
    enemies = [];
    for (let i = 0; i < count; i++) {
        // Try a few positions — re-roll if it would land inside an island.
        let ex, ez;
        for (let tries = 0; tries < 12; tries++) {
            ex = Math.random() * (WORLD_W - 600) + 300;
            const dx = ex - player.x;
            if (Math.abs(dx) < 500) ex += (dx > 0 ? 600 : -600);
            ex = Math.max(100, Math.min(WORLD_W - 100, ex));
            ez = (Math.random() - 0.5) * 600;
            if (!isPositionBlocked(ex, ez, 80)) break;
        }
        const ship = createBattleship(ex);
        ship.z = ez;
        enemies.push(ship);
    }
    notify(`Wave ${wave} — ${count} battleship${count > 1 ? 's' : ''} approaching!`);
}

function createBattleship(x) {
    const patrolDir = Math.random() < 0.5 ? 1 : -1;
    return {
        x: x,
        y: WATER_LINE - 16,
        z: (Math.random() - 0.5) * 600,
        vx: patrolDir * (0.5 + Math.random() * 0.5 + wave * 0.08),
        vz: 0,
        heading: patrolDir > 0 ? 0 : Math.PI,
        width: 90, height: 22,
        hp: 60 + wave * 15,
        maxHp: 60 + wave * 15,
        shootCooldown: 0,
        shootRate: Math.max(40, 100 - wave * 5),
        shells: [],
        patrolDir,
        aggroRange: 500 + wave * 20,
        alertTimer: 0,
    };
}

// 3D aim helper — returns a velocity vector toward target with given speed.
function aimAt(fromX, fromY, fromZ, toX, toY, toZ, speed, spread) {
    const dx = toX - fromX, dy = toY - fromY, dz = toZ - fromZ;
    const dist = Math.hypot(dx, dy, dz) || 1;
    let vx = dx / dist * speed;
    let vy = dy / dist * speed;
    let vz = dz / dist * speed;
    if (spread) {
        // Rotate slightly around the vertical axis.
        const ang = (Math.random() - 0.5) * spread;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const nx = vx * cs - vz * sn;
        const nz = vx * sn + vz * cs;
        vx = nx; vz = nz;
    }
    return { vx, vy, vz };
}

function fireMissile() {
    if (player.missileCount <= 0 || player.reloadTimer > 0) return;
    const target = findNearestEnemy();
    if (!target) return;

    const v = aimAt(player.x, player.y, player.z, target.x, target.y, target.z, MISSILE_SPEED);
    player.missiles.push({
        x: player.x, y: player.y - 8, z: player.z,
        vx: v.vx, vy: v.vy, vz: v.vz,
        life: MISSILE_LIFE,
        damage: player.missileDamage,
        target: target,
    });
    player.missileCount--;
    player.reloadTimer = player.reloadRate;
}

function fireGun() {
    if (player.gunCooldown > 0) return;

    // Fire straight ahead along the ship's heading — no auto-target.
    const spread = (Math.random() - 0.5) * 0.05;
    const ang = player.heading + spread;
    const cs = Math.cos(ang), sn = Math.sin(ang);
    const muzzleX = player.x + Math.cos(player.heading) * 22;
    const muzzleZ = player.z + Math.sin(player.heading) * 22;
    player.bullets.push({
        x: muzzleX, y: player.y - 10, z: muzzleZ,
        vx: cs * 10, vy: 0, vz: sn * 10,
        life: 60,
        damage: player.gunDamage,
    });
    player.gunCooldown = player.gunRate;
}

function launchJet() {
    if (player.jetLaunches <= 0) return;
    if (player.jets.length >= 1) return;
    player.jetLaunches--;
    const cs = Math.cos(player.heading), sn = Math.sin(player.heading);
    player.jets.push({
        x: player.x, y: player.y - 30, z: player.z,
        vx: cs * 3, vy: -1, vz: sn * 3,
        heading: player.heading,
        width: 24, height: 10,
        hp: 30, maxHp: 30,
        life: 900,
        gunCooldown: 0,
        gunRate: 10,
        gunDamage: 4,
        missiles: 3,
        missileCooldown: 0,
        missileRate: 90,
        state: 'climbing',
        stateTimer: 60,
    });
    notify('Fighter jet launched!');
}

function spawnExplosion(x, y, z, count, color) {
    for (let i = 0; i < count; i++) {
        // Random unit vector in 3D
        const theta = Math.random() * Math.PI * 2;
        const phi = (Math.random() - 0.5) * Math.PI;
        const speed = 1 + Math.random() * 3;
        particles.push({
            x, y, z,
            vx: Math.cos(theta) * Math.cos(phi) * speed,
            vy: Math.sin(phi) * speed,
            vz: Math.sin(theta) * Math.cos(phi) * speed,
            life: 30 + Math.random() * 30,
            maxLife: 60,
            color,
            size: 2 + Math.random() * 3,
        });
    }
}

// Big multi-layer explosion: fireball + shockwave + colored debris + smoke.
function bigExplosion(x, y, z, scale = 1) {
    // Fireball — bright sphere that expands and fades from yellow → red.
    explosions.push({
        type: 'fireball',
        x, y, z,
        startSize: 6 * scale,
        maxSize: 70 * scale,
        life: 0,
        maxLife: 32,
    });
    // Inner core — small bright flash.
    explosions.push({
        type: 'core',
        x, y, z,
        startSize: 4 * scale,
        maxSize: 38 * scale,
        life: 0,
        maxLife: 14,
    });
    // Shockwave ring on the water surface.
    explosions.push({
        type: 'shockwave',
        x, y: WATER_LINE - 1, z,
        startSize: 6 * scale,
        maxSize: 220 * scale,
        life: 0,
        maxLife: 55,
    });

    // Hot debris (gravity-affected, fire colors).
    const debrisCount = Math.floor(80 * scale);
    const debrisColors = ['#ffeb6e', '#f39c12', '#e74c3c', '#c0392b', '#e67e22'];
    for (let i = 0; i < debrisCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * 0.9 + 0.05;          // mostly upward
        const speed = (3 + Math.random() * 6) * scale;
        particles.push({
            x: x + (Math.random() - 0.5) * 4,
            y: y - Math.random() * 6,
            z: z + (Math.random() - 0.5) * 4,
            vx: Math.cos(theta) * Math.cos(phi) * speed,
            vy: -Math.sin(phi) * speed * 1.4,             // game Y inverted
            vz: Math.sin(theta) * Math.cos(phi) * speed,
            life: 50 + Math.random() * 50,
            maxLife: 100,
            color: debrisColors[Math.floor(Math.random() * debrisColors.length)],
            size: 3 + Math.random() * 3,
            gravity: true,
        });
    }
    // Rising smoke plume that lingers.
    const smokeCount = Math.floor(35 * scale);
    for (let i = 0; i < smokeCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        particles.push({
            x: x + (Math.random() - 0.5) * 14,
            y: y - 4 - Math.random() * 6,
            z: z + (Math.random() - 0.5) * 14,
            vx: Math.cos(theta) * (0.4 + Math.random() * 0.6),
            vy: -1.2 - Math.random() * 1.5,
            vz: Math.sin(theta) * (0.4 + Math.random() * 0.6),
            life: 100 + Math.random() * 60,
            maxLife: 160,
            color: 'rgba(70,70,75,0.7)',
            size: 5 + Math.random() * 6,
        });
    }
}

function spawnSplash(x, y, z, count) {
    for (let i = 0; i < count; i++) {
        particles.push({
            x: x + (Math.random() - 0.5) * 20,
            y,
            z: z + (Math.random() - 0.5) * 20,
            vx: (Math.random() - 0.5) * 2,
            vy: -1 - Math.random() * 3,
            vz: (Math.random() - 0.5) * 2,
            life: 20 + Math.random() * 20,
            maxLife: 40,
            color: 'rgba(100,180,255,0.6)',
            size: 1.5 + Math.random() * 2,
        });
    }
}

function notify(text) {
    notifications.push({ text, timer: 120 });
}

// ============================================================
//  Update — identical logic to the 2D version
// ============================================================
function update() {
    frameCount++;
    if (state !== 'playing') return;

    // -- Steering: A/D rotate heading, W/S throttle along heading --
    if (keys['a'] || keys['arrowleft'])  player.heading -= TURN_RATE;
    if (keys['d'] || keys['arrowright']) player.heading += TURN_RATE;

    const cs = Math.cos(player.heading);
    const sn = Math.sin(player.heading);
    if (keys['w'] || keys['arrowup'])    { player.vx += cs * THRUST; player.vz += sn * THRUST; }
    if (keys['s'] || keys['arrowdown'])  { player.vx -= cs * THRUST; player.vz -= sn * THRUST; }

    // Clamp speed magnitude to player.speed
    const sp = Math.hypot(player.vx, player.vz);
    if (sp > player.speed) {
        const k = player.speed / sp;
        player.vx *= k;
        player.vz *= k;
    }
    player.vx *= SHIP_FRICTION;
    player.vz *= SHIP_FRICTION;
    player.x += player.vx;
    player.z += player.vz;
    player.x = Math.max(40, Math.min(WORLD_W - 40, player.x));
    player.z = Math.max(-WORLD_Z_HALF, Math.min(WORLD_Z_HALF, player.z));
    player.y = WATER_LINE - 14;
    // Island collision — push the ship out to the boundary.
    for (const I of ISLANDS) {
        const dx = player.x - I.x;
        const dz = player.z - I.z;
        const dist = Math.hypot(dx, dz);
        const minDist = I.r + 30;
        if (dist < minDist && dist > 0.001) {
            const k = (minDist - dist) / dist;
            player.x += dx * k;
            player.z += dz * k;
            player.vx *= 0.4;
            player.vz *= 0.4;
        }
    }

    player.reloadTimer = Math.max(0, player.reloadTimer - 1);
    player.gunCooldown = Math.max(0, player.gunCooldown - 1);

    // Fire while the key is held; per-weapon cooldowns rate-limit them.
    if (keys[' ']) fireMissile();
    if (keys['q'])  fireGun();
    if (keys['f']) { launchJet(); keys['f'] = false; }

    // Jets (3D)
    for (let ji = player.jets.length - 1; ji >= 0; ji--) {
        const j = player.jets[ji];
        j.life--;
        j.stateTimer--;
        j.gunCooldown = Math.max(0, j.gunCooldown - 1);
        j.missileCooldown = Math.max(0, j.missileCooldown - 1);

        if (j.state === 'climbing' && j.stateTimer <= 0) j.state = 'hunting';
        if (j.life <= 0 || enemies.length === 0) j.state = 'returning';

        if (j.state === 'climbing') {
            j.vy = -2;
            j.y += j.vy;
            j.x += j.vx;
            j.z += j.vz;
        } else if (j.state === 'hunting') {
            let nearest = null, nd = Infinity;
            for (const e of enemies) {
                const d = Math.hypot(e.x - j.x, e.z - j.z);
                if (d < nd) { nd = d; nearest = e; }
            }
            if (nearest) {
                const targetY = Math.max(80, WATER_LINE - 120);
                const dx = nearest.x - j.x;
                const dz = nearest.z - j.z;
                const dy = targetY - j.y;
                const horiz = Math.hypot(dx, dz) || 1;
                j.vx = dx / horiz * 5;
                j.vz = dz / horiz * 5;
                j.vy = Math.max(-3, Math.min(3, dy * 0.05));
                j.x += j.vx;
                j.y += j.vy;
                j.z += j.vz;
                j.heading = Math.atan2(j.vz, j.vx);

                const distToEnemy = Math.hypot(nearest.x - j.x, nearest.z - j.z);
                if (j.gunCooldown <= 0 && distToEnemy < 400) {
                    const v = aimAt(j.x, j.y + 2, j.z, nearest.x, nearest.y, nearest.z, 10, 0.12);
                    player.bullets.push({
                        x: j.x, y: j.y + 2, z: j.z,
                        vx: v.vx, vy: v.vy, vz: v.vz,
                        life: 60, damage: j.gunDamage,
                    });
                    j.gunCooldown = j.gunRate;
                }

                if (j.missileCooldown <= 0 && j.missiles > 0 && distToEnemy < 500) {
                    const v = aimAt(j.x, j.y + 2, j.z, nearest.x, nearest.y, nearest.z, MISSILE_SPEED);
                    player.missiles.push({
                        x: j.x, y: j.y + 2, z: j.z,
                        vx: v.vx, vy: v.vy, vz: v.vz,
                        life: MISSILE_LIFE,
                        damage: player.missileDamage * 0.8,
                    });
                    j.missiles--;
                    j.missileCooldown = j.missileRate;
                }
            }
        } else if (j.state === 'returning') {
            const dx = player.x - j.x;
            const dz = player.z - j.z;
            const dy = (player.y - 20) - j.y;
            const dist = Math.hypot(dx, dy, dz) || 1;
            j.vx = dx / dist * 5;
            j.vy = dy / dist * 5;
            j.vz = dz / dist * 5;
            j.x += j.vx;
            j.y += j.vy;
            j.z += j.vz;
            j.heading = Math.atan2(j.vz, j.vx);
            if (Math.hypot(dx, dy, dz) < 20) {
                disposeJet(j);
                player.jets.splice(ji, 1);
                notify('Jet recovered');
                continue;
            }
        }

        if (j.hp <= 0) {
            spawnExplosion(j.x, j.y, j.z, 30, '#e74c3c');
            spawnExplosion(j.x, j.y, j.z, 15, '#e67e22');
            disposeJet(j);
            player.jets.splice(ji, 1);
            notify('Jet shot down!');
            continue;
        }
        if (j.x < 0 || j.x > WORLD_W || j.y > WATER_LINE + 40
            || Math.abs(j.z) > WORLD_Z_HALF + 200) {
            spawnExplosion(j.x, j.y, j.z, 20, '#e67e22');
            disposeJet(j);
            player.jets.splice(ji, 1);
            continue;
        }
    }

    // Player bullets (3D)
    for (let i = player.bullets.length - 1; i >= 0; i--) {
        const b = player.bullets[i];
        b.x += b.vx;
        b.y += b.vy;
        b.z += b.vz;
        b.life--;
        if (b.life <= 0 || b.x < 0 || b.x > WORLD_W || Math.abs(b.z) > WORLD_Z_HALF + 200) {
            disposeBullet(b);
            player.bullets.splice(i, 1);
            continue;
        }
        for (let j = enemies.length - 1; j >= 0; j--) {
            const e = enemies[j];
            const horiz = Math.hypot(b.x - e.x, b.z - e.z);
            if (horiz < e.width / 2 + 5 && Math.abs(b.y - e.y) < e.height / 2 + 5) {
                e.hp -= b.damage;
                spawnExplosion(b.x, b.y, b.z, 5, '#f1c40f');
                disposeBullet(b);
                player.bullets.splice(i, 1);
                if (e.hp <= 0) destroyEnemy(e, j);
                break;
            }
        }
    }

    // Player missiles (3D)
    for (let i = player.missiles.length - 1; i >= 0; i--) {
        const m = player.missiles[i];
        m.x += m.vx;
        m.y += m.vy;
        m.z += m.vz;
        m.life--;

        if (frameCount % 3 === 0) {
            particles.push({
                x: m.x - m.vx * 0.5,
                y: m.y - m.vy * 0.5,
                z: m.z - m.vz * 0.5,
                vx: (Math.random() - 0.5) * 0.5,
                vy: (Math.random() - 0.5) * 0.5,
                vz: (Math.random() - 0.5) * 0.5,
                life: 15 + Math.random() * 10,
                maxLife: 25,
                color: 'rgba(200,200,200,0.4)',
                size: 2 + Math.random() * 2,
            });
        }

        if (m.life <= 0 || m.x < 0 || m.x > WORLD_W || m.y > WATER_LINE + 40 || m.y < -100
            || Math.abs(m.z) > WORLD_Z_HALF + 200) {
            if (m.y >= WATER_LINE) spawnSplash(m.x, WATER_LINE, m.z, 8);
            disposeMissile(m);
            player.missiles.splice(i, 1);
            continue;
        }

        for (let j = enemies.length - 1; j >= 0; j--) {
            const e = enemies[j];
            const horiz = Math.hypot(m.x - e.x, m.z - e.z);
            if (horiz < e.width / 2 + 8 && Math.abs(m.y - e.y) < e.height / 2 + 10) {
                e.hp -= m.damage;
                spawnExplosion(m.x, m.y, m.z, 20, '#e74c3c');
                disposeMissile(m);
                player.missiles.splice(i, 1);
                if (e.hp <= 0) destroyEnemy(e, j);
                break;
            }
        }
    }

    // Enemies (3D — patrol along X, chase player on the X-Z plane)
    for (const e of enemies) {
        const dx = player.x - e.x;
        const dz = player.z - e.z;
        const dist = Math.hypot(dx, dz);

        if (dist < e.aggroRange) e.alertTimer = 200;
        else e.alertTimer = Math.max(0, e.alertTimer - 1);
        const isAlert = e.alertTimer > 0;

        const speed = 0.5 + wave * 0.04;
        const chaseSpeed = 1.0 + wave * 0.08;

        if (isAlert) {
            const idealDist = 280 + Math.random() * 50;
            const ang = Math.atan2(dz, dx);
            if (dist > idealDist) {
                e.vx = Math.cos(ang) * chaseSpeed;
                e.vz = Math.sin(ang) * chaseSpeed;
            } else {
                e.vx *= 0.94;
                e.vz *= 0.94;
            }
            e.heading = ang;
        } else {
            if (e.x < 100 || e.x > WORLD_W - 100) e.patrolDir *= -1;
            e.vx = e.patrolDir * speed;
            e.vz *= 0.94;
            e.heading = e.patrolDir > 0 ? 0 : Math.PI;
        }

        e.x += e.vx;
        e.z += e.vz;
        e.x = Math.max(60, Math.min(WORLD_W - 60, e.x));
        e.z = Math.max(-WORLD_Z_HALF, Math.min(WORLD_Z_HALF, e.z));
        e.y = WATER_LINE - 16;
        // Island collision for enemies — push out and reverse patrol.
        for (const I of ISLANDS) {
            const dx = e.x - I.x;
            const dz = e.z - I.z;
            const dist = Math.hypot(dx, dz);
            const minDist = I.r + 35;
            if (dist < minDist && dist > 0.001) {
                const k = (minDist - dist) / dist;
                e.x += dx * k;
                e.z += dz * k;
                e.vx *= 0.4;
                e.vz *= 0.4;
                e.patrolDir *= -1;
            }
        }

        e.shootCooldown = Math.max(0, e.shootCooldown - 1);
        if (isAlert && e.shootCooldown <= 0 && dist < 600) {
            // Aim horizontally toward the player; arc upward (game Y inverted, so -2 is up).
            const ang = Math.atan2(dz, dx);
            const spread = (Math.random() - 0.5) * 0.15;
            e.shells.push({
                x: e.x, y: e.y - 10, z: e.z,
                vx: Math.cos(ang + spread) * SHELL_SPEED,
                vy: -2,
                vz: Math.sin(ang + spread) * SHELL_SPEED,
                life: SHELL_LIFE,
            });
            e.shootCooldown = e.shootRate;
        }

        for (let i = e.shells.length - 1; i >= 0; i--) {
            const s = e.shells[i];
            s.x += s.vx;
            s.y += s.vy;
            s.z += s.vz;
            s.vy += 0.06; // gravity (game Y points down, so positive = falling)
            s.life--;

            if (s.life <= 0 || s.x < 0 || s.x > WORLD_W || s.y > WATER_LINE + 30
                || Math.abs(s.z) > WORLD_Z_HALF + 200) {
                if (s.y >= WATER_LINE - 5) spawnSplash(s.x, WATER_LINE, s.z, 5);
                disposeShell(s);
                e.shells.splice(i, 1);
                continue;
            }

            const dxp = s.x - player.x;
            const dzp = s.z - player.z;
            const horiz = Math.hypot(dxp, dzp);
            if (horiz < player.width / 2 + 5 && Math.abs(s.y - player.y) < player.height / 2 + 8) {
                const dmg = (10 + wave * 2) * (1 - player.armor);
                player.hp -= dmg;
                spawnExplosion(s.x, s.y, s.z, 12, '#e74c3c');
                disposeShell(s);
                e.shells.splice(i, 1);
                continue;
            }
            let jetHit = false;
            for (const j of player.jets) {
                const jh = Math.hypot(s.x - j.x, s.z - j.z);
                if (jh < j.width / 2 + 4 && Math.abs(s.y - j.y) < j.height / 2 + 4) {
                    j.hp -= 15;
                    spawnExplosion(s.x, s.y, s.z, 10, '#e74c3c');
                    jetHit = true;
                    break;
                }
            }
            if (jetHit) { disposeShell(s); e.shells.splice(i, 1); continue; }
        }
    }

    if (player.hp <= 0 && player.alive) {
        player.alive = false;
        player.hp = 0;
        bigExplosion(player.x, player.y - 6, player.z, 1.4);
        state = 'dead';
    }

    if (enemies.length === 0 && state === 'playing') {
        waveTimer++;
        if (waveTimer > WAVE_REST_FRAMES) {
            waveTimer = 0;
            upgradePoints++;
            state = 'upgrading';
            showUpgradeScreen();
        }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.z += (p.vz || 0);
        p.life--;
        p.vx *= 0.97;
        p.vy *= 0.97;
        if (p.vz !== undefined) p.vz *= 0.97;
        if (p.gravity) p.vy += 0.12; // game Y points down → +vy = falling
        if (p.life <= 0) particles.splice(i, 1);
    }

    // Explosion meshes (fireball/core/shockwave) — life-tracked elsewhere.
    for (let i = explosions.length - 1; i >= 0; i--) {
        const e = explosions[i];
        e.life++;
        if (e.life >= e.maxLife) {
            if (e.mesh) {
                scene.remove(e.mesh);
                if (e.mesh.geometry) e.mesh.geometry.dispose();
                if (e.mesh.material) e.mesh.material.dispose();
            }
            explosions.splice(i, 1);
        }
    }

    for (let i = notifications.length - 1; i >= 0; i--) {
        notifications[i].timer--;
        if (notifications[i].timer <= 0) notifications.splice(i, 1);
    }
}

function destroyEnemy(e, idx) {
    bigExplosion(e.x, e.y - 6, e.z, 1.2);
    // dispose any pending shells
    for (const s of e.shells) disposeShell(s);
    disposeEnemy(e);
    enemies.splice(idx, 1);
    score += 100 + wave * 25;
    notify(`Battleship destroyed! +${100 + wave * 25} pts`);
}

// ---- Mesh disposal helpers ----
function disposeEnemy(e) {
    const m = enemyMeshes.get(e);
    if (m) { scene.remove(m); enemyMeshes.delete(e); }
}
function disposeMissile(m) {
    const mesh = missileMeshes.get(m);
    if (mesh) { scene.remove(mesh); missileMeshes.delete(m); }
}
function disposeShell(s) {
    const mesh = shellMeshes.get(s);
    if (mesh) { scene.remove(mesh); shellMeshes.delete(s); }
}
function disposeBullet(b) {
    const mesh = bulletMeshes.get(b);
    if (mesh) { scene.remove(mesh); bulletMeshes.delete(b); }
}
function disposeJet(j) {
    const mesh = jetMeshes.get(j);
    if (mesh) { scene.remove(mesh); jetMeshes.delete(j); }
}
function clearAllMeshes() {
    for (const m of enemyMeshes.values())   scene.remove(m);
    for (const m of missileMeshes.values()) scene.remove(m);
    for (const m of shellMeshes.values())   scene.remove(m);
    for (const m of bulletMeshes.values())  scene.remove(m);
    for (const m of jetMeshes.values())     scene.remove(m);
    enemyMeshes.clear(); missileMeshes.clear(); shellMeshes.clear();
    bulletMeshes.clear(); jetMeshes.clear();
    for (const e of explosions) {
        if (e.mesh) {
            scene.remove(e.mesh);
            if (e.mesh.geometry) e.mesh.geometry.dispose();
            if (e.mesh.material) e.mesh.material.dispose();
        }
    }
    explosions = [];
}

// ============================================================
//  Sync game state -> Three.js scene
// ============================================================
function syncScene() {
    // Player — position on X-Z plane, rotate by heading.
    playerMesh.visible = player.alive;
    if (player.alive) {
        playerMesh.position.set(X_OF(player.x), 0, player.z);
        playerMesh.rotation.y = -player.heading;
        if (playerMesh.userData.radar) {
            playerMesh.userData.radar.rotation.y = frameCount * 0.05;
        }
    }

    // Enemies
    for (const e of enemies) {
        let m = enemyMeshes.get(e);
        if (!m) {
            m = buildBattleship();
            scene.add(m);
            enemyMeshes.set(e, m);
        }
        m.position.set(X_OF(e.x), 0, e.z);
        m.rotation.y = -(e.heading ?? (e.vx >= 0 ? 0 : Math.PI));
        setHp(m.userData.hpBar, Math.max(0, e.hp / e.maxHp));

        for (const s of e.shells) {
            let sm = shellMeshes.get(s);
            if (!sm) {
                sm = buildShell();
                scene.add(sm);
                shellMeshes.set(s, sm);
            }
            sm.position.set(X_OF(s.x), Y_OF(s.y), s.z);
        }
    }

    // Missiles — orient along velocity (yaw + pitch).
    for (const m of player.missiles) {
        let mesh = missileMeshes.get(m);
        if (!mesh) {
            mesh = buildMissile();
            scene.add(mesh);
            missileMeshes.set(m, mesh);
        }
        mesh.position.set(X_OF(m.x), Y_OF(m.y), m.z);
        const yaw = Math.atan2(m.vz, m.vx);
        const horiz = Math.hypot(m.vx, m.vz) || 1e-3;
        const pitch = Math.atan2(-m.vy, horiz); // game vy down → flip for 3D
        mesh.rotation.set(0, -yaw, 0);
        mesh.rotateZ(pitch);
    }

    // Bullets
    for (const b of player.bullets) {
        let mesh = bulletMeshes.get(b);
        if (!mesh) {
            mesh = buildBullet();
            scene.add(mesh);
            bulletMeshes.set(b, mesh);
        }
        mesh.position.set(X_OF(b.x), Y_OF(b.y), b.z);
    }

    // Jets — yaw + pitch from velocity.
    for (const j of player.jets) {
        let mesh = jetMeshes.get(j);
        if (!mesh) {
            mesh = buildJet();
            scene.add(mesh);
            jetMeshes.set(j, mesh);
        }
        mesh.position.set(X_OF(j.x), Y_OF(j.y), j.z);
        const yaw = j.heading ?? Math.atan2(j.vz || 0, j.vx || 1);
        const horiz = Math.hypot(j.vx, j.vz) || 1e-3;
        const pitch = Math.atan2(-j.vy, horiz);
        mesh.rotation.set(0, -yaw, 0);
        mesh.rotateZ(pitch);
        setHp(mesh.userData.hpBar, Math.max(0, j.hp / j.maxHp));
        if (mesh.userData.flame) {
            const s = 0.7 + Math.random() * 0.6;
            mesh.userData.flame.scale.set(s, 1, 1);
        }
    }

    // Explosion meshes — fireball, core flash, shockwave ring.
    for (const e of explosions) {
        if (!e.mesh) {
            if (e.type === 'shockwave') {
                const geom = new THREE.RingGeometry(0.92, 1.0, 48);
                const mat = new THREE.MeshBasicMaterial({
                    color: 0xffb060, transparent: true, opacity: 0.85,
                    side: THREE.DoubleSide, depthWrite: false
                });
                e.mesh = new THREE.Mesh(geom, mat);
                e.mesh.rotation.x = -Math.PI / 2;
            } else if (e.type === 'core') {
                const geom = new THREE.SphereGeometry(1, 12, 8);
                const mat = new THREE.MeshBasicMaterial({
                    color: 0xfff4c0, transparent: true, opacity: 1,
                    depthWrite: false
                });
                e.mesh = new THREE.Mesh(geom, mat);
            } else { // fireball
                const geom = new THREE.SphereGeometry(1, 16, 12);
                const mat = new THREE.MeshBasicMaterial({
                    color: 0xff8a30, transparent: true, opacity: 1,
                    depthWrite: false
                });
                e.mesh = new THREE.Mesh(geom, mat);
            }
            scene.add(e.mesh);
        }
        const t = e.life / e.maxLife;
        const ease = 1 - Math.pow(1 - t, 2);
        const size = e.startSize + (e.maxSize - e.startSize) * ease;
        e.mesh.position.set(X_OF(e.x), Y_OF(e.y), e.z);
        if (e.type === 'shockwave') {
            e.mesh.scale.set(size, size, 1);
            e.mesh.material.opacity = (1 - t) * 0.8;
        } else if (e.type === 'core') {
            e.mesh.scale.setScalar(size);
            e.mesh.material.opacity = (1 - t);
            e.mesh.material.color.setHSL(0.13 - t * 0.05, 0.9, 0.85 - t * 0.4);
        } else {
            e.mesh.scale.setScalar(size);
            e.mesh.material.opacity = (1 - t) * (1 - t * 0.3);
            e.mesh.material.color.setHSL(0.10 - t * 0.10, 0.95, 0.55 - t * 0.35);
        }
    }

    // Particles -> Points buffer (3D positions)
    const n = Math.min(particles.length, PARTICLE_MAX);
    for (let i = 0; i < n; i++) {
        const p = particles[i];
        particlePositions[i*3]     = X_OF(p.x);
        particlePositions[i*3 + 1] = Y_OF(p.y);
        particlePositions[i*3 + 2] = p.z || 0;
        const [r, g, b] = colorRGB(p.color);
        const a = Math.max(0, Math.min(1, p.life / p.maxLife));
        particleColors[i*3]     = r * a;
        particleColors[i*3 + 1] = g * a;
        particleColors[i*3 + 2] = b * a;
    }
    particleGeom.setDrawRange(0, n);
    particleGeom.attributes.position.needsUpdate = true;
    particleGeom.attributes.color.needsUpdate = true;

    // Buoys — gentle bob + blinking lamp.
    for (let i = 0; i < buoyMeshes.length; i++) {
        const { mesh } = buoyMeshes[i];
        mesh.position.y = Math.sin(frameCount * 0.05 + i * 1.3) * 1.2;
        mesh.rotation.z = Math.sin(frameCount * 0.04 + i) * 0.06;
        if (mesh.userData.lamp) {
            // Each buoy blinks at its own phase.
            mesh.userData.lamp.visible = (Math.floor(frameCount / 30 + i) % 2) === 0;
        }
    }
    // Lighthouses — sweeping beam + steady pulsing bulb.
    for (const { mesh } of islandMeshes) {
        const lh = mesh.userData.lighthouse;
        if (!lh) continue;
        if (lh.userData.beam) lh.userData.beam.rotation.y += 0.02;
        if (lh.userData.bulb) {
            const pulse = 0.7 + 0.3 * Math.abs(Math.sin(frameCount * 0.04));
            lh.userData.bulb.scale.setScalar(pulse);
        }
    }

    // Animate water (vertex displacement)
    const pos = water.geometry.attributes.position.array;
    const t = frameCount * 0.03;
    for (let i = 0; i < pos.length; i += 3) {
        const wx = waterBaseZ[i];
        const wz = waterBaseZ[i + 1];
        // The plane is rotated; its local Z becomes world Y after rotation.
        pos[i + 2] = Math.sin(wx * 0.012 + t) * 2.5
                   + Math.sin(wz * 0.02 + t * 1.3) * 1.5;
    }
    water.geometry.attributes.position.needsUpdate = true;
    water.geometry.computeVertexNormals();

    // 3rd-person camera — sits behind the destroyer along its heading.
    const aspect = Math.max(0.45, camera.aspect);
    const camDist   = 200 + 80 / aspect;
    const camHeight = 75;
    const lookAhead = 240;
    const lookHigh  = 20;

    const ch = Math.cos(player.heading);
    const sh = Math.sin(player.heading);
    const px = X_OF(player.x);
    const pz = player.z;

    const targetX = px - ch * camDist;
    const targetY = camHeight;
    const targetZ = pz - sh * camDist;

    const camLerp = 0.09;
    camera.position.x += (targetX - camera.position.x) * camLerp;
    camera.position.y += (targetY - camera.position.y) * camLerp;
    camera.position.z += (targetZ - camera.position.z) * camLerp;
    camera.lookAt(px + ch * lookAhead, lookHigh, pz + sh * lookAhead);
}

// ============================================================
//  Render
// ============================================================
function draw() {
    syncScene();
    renderer.render(scene, camera);
    updateHUD();
    drawMinimap();
    drawNotifications();
}

// HUD HTML overlay for notifications (re-use existing div patterns)
function drawNotifications() {
    let host = document.getElementById('notif-host');
    if (!host) {
        host = document.createElement('div');
        host.id = 'notif-host';
        host.style.cssText = 'position:absolute;top:80px;left:0;right:0;text-align:center;z-index:25;pointer-events:none;font-family:Courier New,monospace;color:#f1c40f;text-shadow:0 0 6px rgba(0,0,0,0.9);font-size:14px;';
        container.appendChild(host);
    }
    host.innerHTML = '';
    for (let i = 0; i < notifications.length; i++) {
        const n = notifications[i];
        const div = document.createElement('div');
        div.textContent = n.text;
        div.style.opacity = Math.min(1, n.timer / 30);
        div.style.marginBottom = '6px';
        host.appendChild(div);
    }
}

function updateHUD() {
    document.getElementById('hp-bar').style.width = (player.hp / player.maxHp * 100) + '%';
    const reloadPct = player.reloadTimer > 0
        ? ((player.reloadRate - player.reloadTimer) / player.reloadRate * 100)
        : 100;
    document.getElementById('o2-bar').style.width = reloadPct + '%';
    document.getElementById('torpedo-count').textContent = `Missiles: ${player.missileCount} | Jets: ${player.jetLaunches}`;
    document.getElementById('score-display').textContent = `Score: ${score}`;
    document.getElementById('wave-display').textContent = `Wave: ${wave}`;
    const detectEl = document.getElementById('detect-status');
    detectEl.textContent = `Enemies: ${enemies.length}`;
    detectEl.style.color = enemies.length > 0 ? '#e74c3c' : '#2ecc71';
}

function drawMinimap() {
    const mw = minimapCanvas.width = 160;
    const mh = minimapCanvas.height = 120;
    mctx.clearRect(0, 0, mw, mh);
    mctx.fillStyle = 'rgba(8,18,40,0.7)';
    mctx.fillRect(0, 0, mw, mh);

    // Top-down view: world X across, world Z down.
    const xToMm = x => (x / WORLD_W) * mw;
    const zToMm = z => ((z + WORLD_Z_HALF) / (WORLD_Z_HALF * 2)) * mh;

    // Islands as filled circles
    for (const I of ISLANDS) {
        mctx.fillStyle = 'rgba(110,150,90,0.85)';
        mctx.beginPath();
        mctx.arc(xToMm(I.x), zToMm(I.z), Math.max(2, (I.r / WORLD_W) * mw), 0, Math.PI * 2);
        mctx.fill();
    }
    // Buoys as tiny red dots
    mctx.fillStyle = '#ff4040';
    for (const B of BUOYS) {
        mctx.fillRect(xToMm(B.x) - 1, zToMm(B.z) - 1, 2, 2);
    }

    // Player heading triangle
    const pmx = xToMm(player.x);
    const pmz = zToMm(player.z);
    mctx.save();
    mctx.translate(pmx, pmz);
    mctx.rotate(player.heading);
    mctx.fillStyle = '#2ecc71';
    mctx.beginPath();
    mctx.moveTo(5, 0);
    mctx.lineTo(-3, 3);
    mctx.lineTo(-3, -3);
    mctx.closePath();
    mctx.fill();
    mctx.restore();

    // Enemies
    for (const e of enemies) {
        mctx.fillStyle = e.alertTimer > 0 ? '#e74c3c' : '#e67e22';
        mctx.fillRect(xToMm(e.x) - 2, zToMm(e.z) - 2, 4, 4);
    }
}

// ============================================================
//  Upgrade screen
// ============================================================
function showUpgradeScreen() {
    const screen = document.getElementById('upgrade-screen');
    screen.classList.remove('hidden');
    document.getElementById('upgrade-points').textContent = `Upgrade Points: ${upgradePoints}`;

    const grid = document.getElementById('upgrade-grid');
    grid.innerHTML = '';

    for (const [key, u] of Object.entries(player.upgrades)) {
        const card = document.createElement('div');
        card.className = 'upgrade-card';
        const maxed = u.level >= MAX_UPGRADE_LEVEL;
        if (maxed) card.classList.add('maxed');

        card.innerHTML = `
            <div class="name">${u.name}</div>
            <div class="level">Level ${u.level}/${MAX_UPGRADE_LEVEL}</div>
            <div class="desc">${u.desc}</div>
            <div class="cost">${maxed ? 'MAXED' : 'Cost: 1 pt'}</div>
        `;

        if (!maxed && upgradePoints > 0) {
            card.addEventListener('click', () => {
                u.level++;
                u.apply();
                upgradePoints--;
                showUpgradeScreen();
            });
        }
        grid.appendChild(card);
    }
}

function closeUpgradeScreen() {
    document.getElementById('upgrade-screen').classList.add('hidden');
    state = 'playing';
    let resupply;
    if (wave <= 1) resupply = 15;
    else if (wave <= 4) resupply = 20;
    else resupply = 45;
    resupply += player.upgrades.mCount.level * 2;
    player.missileCount += resupply;
    player.jetLaunches = player.maxJetLaunches;
    player.hp = Math.min(player.maxHp, player.hp + player.maxHp * 0.3);
    notify(`+${resupply} missiles restocked`);
    spawnWave();
}

document.getElementById('skip-btn').addEventListener('click', closeUpgradeScreen);

// ============================================================
//  Background music picker
// ============================================================
// Drop your audio files at these paths and the picker will play them.
// Common formats (.mp3 / .ogg / .m4a) are all supported by the <audio> tag.
const MUSIC_TRACKS = {
    astrobot: 'audio/astrobot-remix.mp3',
    spectre:  'audio/the-spectre.mp3',
};
const bgMusic = document.getElementById('bg-music');
bgMusic.volume = 0.5;
let selectedTrack = 'off';

// Probe each track once so we can grey out unavailable ones.
function probeTrack(key, url) {
    return fetch(url, { method: 'HEAD' })
        .then(r => r.ok)
        .catch(() => false);
}
(async () => {
    for (const key of Object.keys(MUSIC_TRACKS)) {
        const ok = await probeTrack(key, MUSIC_TRACKS[key]);
        if (!ok) {
            const btn = document.querySelector(`.music-btn[data-track="${key}"]`);
            if (btn) {
                btn.classList.add('unavailable');
                btn.title = `Place the audio file at ${MUSIC_TRACKS[key]} to enable this track.`;
            }
        }
    }
})();

document.querySelectorAll('.music-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
        const track = btn.dataset.track;
        document.querySelectorAll('.music-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedTrack = track;

        if (track === 'off') {
            bgMusic.pause();
            return;
        }
        const url = MUSIC_TRACKS[track];
        if (!url) return;
        if (bgMusic.src !== new URL(url, location.href).href) {
            bgMusic.src = url;
        }
        try {
            await bgMusic.play();
        } catch (err) {
            // Autoplay policies require a user gesture — the click counts.
            // If something else is wrong, fall back gracefully.
            console.warn('Could not start music:', err);
        }
    });
});

// ============================================================
//  Title / Dead screens
// ============================================================
document.getElementById('start-btn').addEventListener('click', () => {
    document.getElementById('title-screen').classList.add('hidden');
    resetPlayer();
    score = 0;
    wave = 0;
    waveTimer = 0;
    upgradePoints = 0;
    enemies = [];
    particles = [];
    notifications = [];
    clearAllMeshes();
    state = 'playing';
    spawnWave();
});

function drawDeadScreen() {
    const overlay = document.getElementById('message-overlay');
    overlay.innerHTML = `
        <h1>SUNK</h1>
        <p>Score: ${score} &bull; Waves Survived: ${wave}</p>
        <p style="margin-top:20px;color:#666;font-size:14px;">Press ENTER to try again</p>
    `;
    overlay.style.display = 'block';
}

window.addEventListener('keydown', e => {
    if (state === 'dead' && e.key === 'Enter') {
        document.getElementById('message-overlay').style.display = 'none';
        document.getElementById('title-screen').classList.remove('hidden');
        state = 'title';
    }
});

document.getElementById('message-overlay').style.display = 'none';

// ============================================================
//  Game loop
// ============================================================
function gameLoop() {
    update();
    draw();
    if (state === 'dead') drawDeadScreen();
    requestAnimationFrame(gameLoop);
}
gameLoop();

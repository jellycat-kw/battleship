// ============================================================
//  DEPTH CHARGE — Destroyer vs Battleships
// ============================================================

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const minimapCanvas = document.getElementById('minimap');
const mctx = minimapCanvas.getContext('2d');

// ---- Constants ----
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

// ---- Resize ----
function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// ---- Game State ----
let state = 'title';
let keys = {};
let camera = { x: 0, y: 0 };
let score = 0;
let wave = 0;
let waveTimer = 0;
let upgradePoints = 0;
let particles = [];
let notifications = [];
let frameCount = 0;

// ---- Input ----
window.addEventListener('keydown', e => {
    keys[e.key.toLowerCase()] = true;
    if (e.key === ' ') e.preventDefault();
});
window.addEventListener('keyup', e => {
    keys[e.key.toLowerCase()] = false;
});

// ---- Helper: find nearest enemy ----
function findNearestEnemy(maxRange) {
    let nearest = null;
    let nearestDist = maxRange || Infinity;
    for (const e of enemies) {
        const d = Math.hypot(e.x - player.x, e.y - player.y);
        if (d < nearestDist) {
            nearestDist = d;
            nearest = e;
        }
    }
    return nearest;
}

// ---- Player (Destroyer) ----
const player = {
    x: WORLD_W / 2, y: WATER_LINE - 14,
    vx: 0,
    width: 70, height: 18,
    hp: 100, maxHp: 100,
    armor: 0,
    missiles: [],
    missileCount: 15,
    missileDamage: 30,
    missileBonus: 5,
    speed: 3,
    facingRight: true,
    alive: true,
    reloadTimer: 0,
    reloadRate: 15,       // frames between missile shots
    bullets: [],
    gunCooldown: 0,
    gunRate: 12,          // frames between gun shots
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
    player.vx = 0;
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
    player.facingRight = true;
    player.alive = true;
    for (const key of Object.keys(player.upgrades)) {
        player.upgrades[key].level = 0;
    }
}

// ---- Enemies (Battleships) ----
let enemies = [];

function spawnWave() {
    wave++;
    const count = 2 + Math.floor(wave * 1.1);
    enemies = [];
    for (let i = 0; i < count; i++) {
        let ex = Math.random() * (WORLD_W - 600) + 300;
        const dx = ex - player.x;
        if (Math.abs(dx) < 500) ex += (dx > 0 ? 600 : -600);
        enemies.push(createBattleship(Math.max(100, Math.min(WORLD_W - 100, ex))));
    }
    notify(`Wave ${wave} — ${count} battleship${count > 1 ? 's' : ''} approaching!`);
}

function createBattleship(x) {
    return {
        x: x,
        y: WATER_LINE - 16,
        vx: (Math.random() < 0.5 ? 1 : -1) * (0.5 + Math.random() * 0.5 + wave * 0.08),
        width: 90, height: 22,
        hp: 60 + wave * 15,
        maxHp: 60 + wave * 15,
        shootCooldown: 0,
        shootRate: Math.max(40, 100 - wave * 5),
        shells: [],
        patrolDir: Math.random() < 0.5 ? 1 : -1,
        aggroRange: 500 + wave * 20,
        alertTimer: 0,
    };
}

// ---- Fire Missile (auto-targets nearest enemy) ----
function fireMissile() {
    if (player.missileCount <= 0 || player.reloadTimer > 0) return;
    const target = findNearestEnemy();
    if (!target) return;

    const angle = Math.atan2(target.y - player.y, target.x - player.x);
    player.missiles.push({
        x: player.x,
        y: player.y - 8,
        vx: Math.cos(angle) * MISSILE_SPEED,
        vy: Math.sin(angle) * MISSILE_SPEED,
        life: MISSILE_LIFE,
        damage: player.missileDamage,
        target: target,
    });
    player.missileCount--;
    player.reloadTimer = player.reloadRate;
}

// ---- Gun (auto-fires at nearest enemy in range) ----
function fireGun() {
    if (player.gunCooldown > 0) return;
    const target = findNearestEnemy(player.gunRange);
    if (!target) return;

    const angle = Math.atan2(target.y - player.y, target.x - player.x);
    const spread = (Math.random() - 0.5) * 0.1;
    player.bullets.push({
        x: player.x + (player.facingRight ? 20 : -20),
        y: player.y - 10,
        vx: Math.cos(angle + spread) * 10,
        vy: Math.sin(angle + spread) * 10,
        life: 60,
        damage: player.gunDamage,
    });
    player.gunCooldown = player.gunRate;
}

// ---- Launch Fighter Jet ----
function launchJet() {
    if (player.jetLaunches <= 0) return;
    if (player.jets.length >= 1) return; // only 1 at a time
    player.jetLaunches--;
    player.jets.push({
        x: player.x,
        y: player.y - 30,
        vx: player.facingRight ? 3 : -3,
        vy: -1,
        width: 24, height: 10,
        hp: 30,
        maxHp: 30,
        life: 900,              // ~15 seconds
        gunCooldown: 0,
        gunRate: 10,
        gunDamage: 4,
        missiles: 3,
        missileCooldown: 0,
        missileRate: 90,
        facingRight: player.facingRight,
        state: 'climbing',      // climbing -> hunting -> returning
        stateTimer: 60,
    });
    notify('Fighter jet launched!');
}

// ---- Particles ----
function spawnExplosion(x, y, count, color) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1 + Math.random() * 3;
        particles.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 30 + Math.random() * 30,
            maxLife: 60,
            color,
            size: 2 + Math.random() * 3,
        });
    }
}

function spawnSplash(x, y, count) {
    for (let i = 0; i < count; i++) {
        particles.push({
            x: x + (Math.random() - 0.5) * 20, y,
            vx: (Math.random() - 0.5) * 2,
            vy: -1 - Math.random() * 3,
            life: 20 + Math.random() * 20,
            maxLife: 40,
            color: 'rgba(100,180,255,0.6)',
            size: 1.5 + Math.random() * 2,
            bubble: false,
        });
    }
}

function notify(text) {
    notifications.push({ text, timer: 120 });
}

// ---- Update ----
function update() {
    frameCount++;
    if (state !== 'playing') return;

    // -- Player movement --
    const accel = 0.15;
    const friction = 0.95;

    if (keys['a'] || keys['arrowleft'])  { player.vx -= accel; player.facingRight = false; }
    if (keys['d'] || keys['arrowright']) { player.vx += accel; player.facingRight = true; }

    const maxV = player.speed;
    player.vx = Math.max(-maxV, Math.min(maxV, player.vx));
    player.vx *= friction;
    player.x += player.vx;
    player.x = Math.max(40, Math.min(WORLD_W - 40, player.x));
    player.y = WATER_LINE - 14;

    player.reloadTimer = Math.max(0, player.reloadTimer - 1);
    player.gunCooldown = Math.max(0, player.gunCooldown - 1);

    // Fire missile with SPACE
    if (keys[' ']) {
        fireMissile();
        keys[' '] = false;
    }

    // Auto-fire gun at nearest enemy in range
    fireGun();

    // Launch jet with F
    if (keys['f']) {
        launchJet();
        keys['f'] = false;
    }

    // -- Jets update --
    for (let ji = player.jets.length - 1; ji >= 0; ji--) {
        const j = player.jets[ji];
        j.life--;
        j.stateTimer--;
        j.gunCooldown = Math.max(0, j.gunCooldown - 1);
        j.missileCooldown = Math.max(0, j.missileCooldown - 1);

        // State transitions
        if (j.state === 'climbing' && j.stateTimer <= 0) {
            j.state = 'hunting';
        }
        if (j.life <= 0 || enemies.length === 0) {
            j.state = 'returning';
        }

        // Movement
        if (j.state === 'climbing') {
            j.vy = -2;
            j.y += j.vy;
            j.x += j.vx;
        } else if (j.state === 'hunting') {
            const target = findNearestEnemy.call(null);
            // Find nearest enemy to jet
            let nearest = null, nd = Infinity;
            for (const e of enemies) {
                const d = Math.hypot(e.x - j.x, e.y - j.y);
                if (d < nd) { nd = d; nearest = e; }
            }
            if (nearest) {
                // Fly toward enemy but keep altitude above water
                const targetY = Math.max(80, WATER_LINE - 120);
                const dx = nearest.x - j.x;
                const dy = targetY - j.y;
                const angle = Math.atan2(dy, dx);
                j.vx = Math.cos(angle) * 5;
                j.vy = Math.sin(angle) * 3;
                j.x += j.vx;
                j.y += j.vy;
                j.facingRight = j.vx > 0;

                // Fire gun at enemy
                if (j.gunCooldown <= 0 && Math.hypot(nearest.x - j.x, nearest.y - j.y) < 400) {
                    const ga = Math.atan2(nearest.y - j.y, nearest.x - j.x);
                    const spread = (Math.random() - 0.5) * 0.12;
                    player.bullets.push({
                        x: j.x, y: j.y + 2,
                        vx: Math.cos(ga + spread) * 10,
                        vy: Math.sin(ga + spread) * 10,
                        life: 60,
                        damage: j.gunDamage,
                    });
                    j.gunCooldown = j.gunRate;
                }

                // Fire missile at enemy
                if (j.missileCooldown <= 0 && j.missiles > 0 && Math.hypot(nearest.x - j.x, nearest.y - j.y) < 500) {
                    const ma = Math.atan2(nearest.y - j.y, nearest.x - j.x);
                    player.missiles.push({
                        x: j.x, y: j.y + 2,
                        vx: Math.cos(ma) * MISSILE_SPEED,
                        vy: Math.sin(ma) * MISSILE_SPEED,
                        life: MISSILE_LIFE,
                        damage: player.missileDamage * 0.8,
                    });
                    j.missiles--;
                    j.missileCooldown = j.missileRate;
                }
            }
        } else if (j.state === 'returning') {
            const dx = player.x - j.x;
            const dy = (player.y - 20) - j.y;
            const angle = Math.atan2(dy, dx);
            j.vx = Math.cos(angle) * 5;
            j.vy = Math.sin(angle) * 5;
            j.x += j.vx;
            j.y += j.vy;
            j.facingRight = j.vx > 0;
            // Landed
            if (Math.hypot(dx, dy) < 20) {
                player.jets.splice(ji, 1);
                notify('Jet recovered');
                continue;
            }
        }

        // Out of bounds or destroyed
        if (j.hp <= 0) {
            spawnExplosion(j.x, j.y, 30, '#e74c3c');
            spawnExplosion(j.x, j.y, 15, '#e67e22');
            player.jets.splice(ji, 1);
            notify('Jet shot down!');
            continue;
        }
        if (j.x < 0 || j.x > WORLD_W || j.y > WATER_LINE + 40) {
            spawnExplosion(j.x, j.y, 20, '#e67e22');
            player.jets.splice(ji, 1);
            continue;
        }
    }

    // -- Player bullets update --
    for (let i = player.bullets.length - 1; i >= 0; i--) {
        const b = player.bullets[i];
        b.x += b.vx;
        b.y += b.vy;
        b.life--;
        if (b.life <= 0 || b.x < 0 || b.x > WORLD_W) {
            player.bullets.splice(i, 1);
            continue;
        }
        for (let j = enemies.length - 1; j >= 0; j--) {
            const e = enemies[j];
            if (Math.abs(b.x - e.x) < (e.width / 2 + 5) && Math.abs(b.y - e.y) < (e.height / 2 + 5)) {
                e.hp -= b.damage;
                spawnExplosion(b.x, b.y, 5, '#f1c40f');
                player.bullets.splice(i, 1);
                if (e.hp <= 0) destroyEnemy(e, j);
                break;
            }
        }
    }

    // -- Player missiles update --
    for (let i = player.missiles.length - 1; i >= 0; i--) {
        const m = player.missiles[i];
        m.x += m.vx;
        m.y += m.vy;
        m.life--;

        // Smoke trail
        if (frameCount % 3 === 0) {
            particles.push({
                x: m.x - m.vx * 0.5, y: m.y - m.vy * 0.5,
                vx: (Math.random() - 0.5) * 0.5,
                vy: (Math.random() - 0.5) * 0.5,
                life: 15 + Math.random() * 10,
                maxLife: 25,
                color: 'rgba(200,200,200,0.4)',
                size: 2 + Math.random() * 2,
            });
        }

        if (m.life <= 0 || m.x < 0 || m.x > WORLD_W || m.y > WATER_LINE + 40 || m.y < -100) {
            if (m.y >= WATER_LINE) spawnSplash(m.x, WATER_LINE, 8);
            player.missiles.splice(i, 1);
            continue;
        }

        // Hit enemies
        for (let j = enemies.length - 1; j >= 0; j--) {
            const e = enemies[j];
            if (Math.abs(m.x - e.x) < (e.width / 2 + 8) && Math.abs(m.y - e.y) < (e.height / 2 + 10)) {
                e.hp -= m.damage;
                spawnExplosion(m.x, m.y, 20, '#e74c3c');
                player.missiles.splice(i, 1);
                if (e.hp <= 0) {
                    destroyEnemy(e, j);
                }
                break;
            }
        }
    }

    // -- Enemies (Battleships) update --
    for (const e of enemies) {
        const dist = Math.hypot(e.x - player.x, e.y - player.y);

        // Aggro
        if (dist < e.aggroRange) {
            e.alertTimer = 200;
        } else {
            e.alertTimer = Math.max(0, e.alertTimer - 1);
        }
        const isAlert = e.alertTimer > 0;

        // Movement
        if (isAlert) {
            // Move toward player but keep some distance
            const dx = player.x - e.x;
            const idealDist = 250 + Math.random() * 50;
            if (Math.abs(dx) > idealDist) {
                e.vx = (dx > 0 ? 1 : -1) * (1.0 + wave * 0.08);
            } else {
                e.vx *= 0.95; // slow down at fighting range
            }
        } else {
            // Patrol
            if (e.x < 100 || e.x > WORLD_W - 100) e.patrolDir *= -1;
            e.vx = e.patrolDir * (0.5 + wave * 0.04);
        }

        e.x += e.vx;
        e.x = Math.max(60, Math.min(WORLD_W - 60, e.x));
        e.y = WATER_LINE - 16;

        // Fire shells at player
        e.shootCooldown = Math.max(0, e.shootCooldown - 1);
        if (isAlert && e.shootCooldown <= 0 && dist < 600) {
            const angle = Math.atan2(player.y - e.y, player.x - e.x);
            // Add some inaccuracy
            const spread = (Math.random() - 0.5) * 0.15;
            e.shells.push({
                x: e.x, y: e.y - 10,
                vx: Math.cos(angle + spread) * SHELL_SPEED,
                vy: Math.sin(angle + spread) * SHELL_SPEED - 2, // arc upward
                life: SHELL_LIFE,
            });
            e.shootCooldown = e.shootRate;
        }

        // Update shells
        for (let i = e.shells.length - 1; i >= 0; i--) {
            const s = e.shells[i];
            s.x += s.vx;
            s.y += s.vy;
            s.vy += 0.06; // gravity arc
            s.life--;

            if (s.life <= 0 || s.x < 0 || s.x > WORLD_W || s.y > WATER_LINE + 30) {
                if (s.y >= WATER_LINE - 5) spawnSplash(s.x, WATER_LINE, 5);
                e.shells.splice(i, 1);
                continue;
            }

            // Hit player
            if (Math.abs(s.x - player.x) < player.width / 2 + 5 && Math.abs(s.y - player.y) < player.height / 2 + 8) {
                const dmg = (10 + wave * 2) * (1 - player.armor);
                player.hp -= dmg;
                spawnExplosion(s.x, s.y, 12, '#e74c3c');
                e.shells.splice(i, 1);
                continue;
            }
            // Hit jet
            let jetHit = false;
            for (const j of player.jets) {
                if (Math.abs(s.x - j.x) < j.width / 2 + 4 && Math.abs(s.y - j.y) < j.height / 2 + 4) {
                    j.hp -= 15;
                    spawnExplosion(s.x, s.y, 10, '#e74c3c');
                    jetHit = true;
                    break;
                }
            }
            if (jetHit) { e.shells.splice(i, 1); continue; }
        }
    }

    // Player death
    if (player.hp <= 0 && player.alive) {
        player.alive = false;
        player.hp = 0;
        spawnExplosion(player.x, player.y, 50, '#e74c3c');
        spawnExplosion(player.x, player.y, 30, '#e67e22');
        state = 'dead';
    }

    // Wave cleared
    if (enemies.length === 0 && state === 'playing') {
        waveTimer++;
        if (waveTimer > WAVE_REST_FRAMES) {
            waveTimer = 0;
            upgradePoints++;
            state = 'upgrading';
            showUpgradeScreen();
        }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life--;
        p.vx *= 0.97;
        p.vy *= 0.97;
        if (p.life <= 0) particles.splice(i, 1);
    }

    // Notifications
    for (let i = notifications.length - 1; i >= 0; i--) {
        notifications[i].timer--;
        if (notifications[i].timer <= 0) notifications.splice(i, 1);
    }

    // Camera — center on player, allow negative y so surface is visible
    camera.x = player.x - canvas.width / 2;
    camera.y = player.y - canvas.height / 2;
    camera.x = Math.max(0, Math.min(WORLD_W - canvas.width, camera.x));
    // Allow camera to go above world so surface ships are visible
    camera.y = Math.max(-canvas.height / 3, Math.min(WORLD_H - canvas.height, camera.y));
}

function destroyEnemy(e, idx) {
    spawnExplosion(e.x, e.y, 50, '#e67e22');
    spawnExplosion(e.x, e.y - 10, 30, '#c0392b');
    spawnExplosion(e.x, e.y, 15, '#f1c40f');
    enemies.splice(idx, 1);
    score += 100 + wave * 25;
    notify(`Battleship destroyed! +${100 + wave * 25} pts`);
}

// ---- Draw ----
function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cx = camera.x;
    const cy = camera.y;

    // Sky
    const skyGrad = ctx.createLinearGradient(0, -cy, 0, WATER_LINE - cy);
    skyGrad.addColorStop(0, '#0a0a2e');
    skyGrad.addColorStop(1, '#1a1a4e');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, canvas.width, Math.max(0, WATER_LINE - cy));

    // Stars
    if (cy < WATER_LINE) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        for (let i = 0; i < 80; i++) {
            const sx = ((42 * (i + 1) * 7) % WORLD_W) - cx;
            const sy = ((42 * (i + 1) * 13) % (WATER_LINE - 50)) - cy;
            if (sx > 0 && sx < canvas.width && sy > 0 && sy < canvas.height) {
                ctx.globalAlpha = (0.3 + 0.7 * Math.abs(Math.sin(frameCount * 0.02 + i))) * 0.6;
                ctx.fillRect(sx, sy, 1.5, 1.5);
            }
        }
        ctx.globalAlpha = 1;
    }

    // Water surface
    ctx.strokeStyle = 'rgba(52,152,219,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let wx = -10; wx < canvas.width + 10; wx += 5) {
        const worldX = wx + cx;
        const waveY = WATER_LINE + Math.sin(worldX * 0.02 + frameCount * 0.03) * 3
                     + Math.sin(worldX * 0.005 + frameCount * 0.01) * 5;
        if (wx === -10) ctx.moveTo(wx, waveY - cy);
        else ctx.lineTo(wx, waveY - cy);
    }
    ctx.stroke();

    // Water body
    const waterGrad = ctx.createLinearGradient(0, WATER_LINE - cy, 0, WORLD_H - cy);
    waterGrad.addColorStop(0, 'rgba(10,30,60,0.85)');
    waterGrad.addColorStop(0.5, 'rgba(5,15,35,0.92)');
    waterGrad.addColorStop(1, 'rgba(2,5,15,0.98)');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, WATER_LINE - cy, canvas.width, WORLD_H - WATER_LINE);

    // Particles
    for (const p of particles) {
        ctx.globalAlpha = p.life / p.maxLife;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - cx - p.size / 2, p.y - cy - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // Enemies (Battleships)
    for (const e of enemies) {
        const ex = e.x - cx;
        const ey = e.y - cy;

        // Large hull
        ctx.fillStyle = '#4a4a4a';
        ctx.beginPath();
        ctx.moveTo(ex - e.width / 2, ey + 2);
        ctx.lineTo(ex - e.width / 2 + 15, ey + e.height / 2);
        ctx.lineTo(ex + e.width / 2 - 15, ey + e.height / 2);
        ctx.lineTo(ex + e.width / 2, ey + 2);
        ctx.lineTo(ex + e.width / 2 - 8, ey - e.height / 3);
        ctx.lineTo(ex - e.width / 2 + 8, ey - e.height / 3);
        ctx.closePath();
        ctx.fill();

        // Deck
        ctx.fillStyle = '#555';
        ctx.fillRect(ex - e.width / 2 + 10, ey - e.height / 3 - 1, e.width - 20, 4);

        // Superstructure (taller for battleship)
        ctx.fillStyle = '#5a5a5a';
        ctx.fillRect(ex - 16, ey - e.height / 2 - 12, 32, 16);
        ctx.fillStyle = '#636363';
        ctx.fillRect(ex - 10, ey - e.height / 2 - 20, 20, 10);

        // Main gun turrets (fore and aft)
        ctx.fillStyle = '#6a6a6a';
        // Forward turret
        ctx.fillRect(ex + 18, ey - e.height / 3 - 6, 14, 7);
        ctx.fillStyle = '#777';
        ctx.fillRect(ex + 30, ey - e.height / 3 - 4, 10, 3); // barrel
        // Aft turret
        ctx.fillStyle = '#6a6a6a';
        ctx.fillRect(ex - 32, ey - e.height / 3 - 6, 14, 7);
        ctx.fillStyle = '#777';
        ctx.fillRect(ex - 42, ey - e.height / 3 - 4, 10, 3); // barrel

        // Smokestack
        ctx.fillStyle = '#4a4a4a';
        ctx.fillRect(ex - 4, ey - e.height / 2 - 28, 8, 10);
        // Smoke
        if (Math.abs(e.vx) > 0.3) {
            ctx.globalAlpha = 0.2;
            ctx.fillStyle = '#888';
            for (let s = 0; s < 3; s++) {
                const smokeX = ex - e.vx * (s * 8 + 5) + (Math.sin(frameCount * 0.1 + s) * 3);
                const smokeY = ey - e.height / 2 - 30 - s * 6;
                ctx.beginPath();
                ctx.arc(smokeX, smokeY, 4 + s * 2, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1;
        }

        // HP bar
        const hpPct = e.hp / e.maxHp;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(ex - 30, ey - e.height / 2 - 36, 60, 5);
        ctx.fillStyle = hpPct > 0.5 ? '#2ecc71' : hpPct > 0.25 ? '#f39c12' : '#e74c3c';
        ctx.fillRect(ex - 30, ey - e.height / 2 - 36, 60 * hpPct, 5);

        // Alert indicator
        if (e.alertTimer > 0) {
            ctx.fillStyle = '#e74c3c';
            ctx.globalAlpha = Math.sin(frameCount * 0.15) > 0 ? 1 : 0.3;
            ctx.font = '12px Courier New';
            ctx.textAlign = 'center';
            ctx.fillText('!', ex, ey - e.height / 2 - 40);
            ctx.globalAlpha = 1;
        }

        // Shells
        for (const s of e.shells) {
            ctx.fillStyle = '#f1c40f';
            ctx.beginPath();
            ctx.arc(s.x - cx, s.y - cy, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(241,196,15,0.2)';
            ctx.beginPath();
            ctx.arc(s.x - cx, s.y - cy, 6, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Player missiles
    for (const m of player.missiles) {
        ctx.save();
        ctx.translate(m.x - cx, m.y - cy);
        ctx.rotate(Math.atan2(m.vy, m.vx));
        ctx.fillStyle = '#f39c12';
        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(243,156,18,0.3)';
        ctx.beginPath();
        ctx.arc(-5, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // Player destroyer
    if (player.alive) {
        const px = player.x - cx;
        const py = player.y - cy;
        const dir = player.facingRight ? 1 : -1;

        ctx.save();
        ctx.translate(px, py);
        ctx.scale(dir, 1);

        // Hull (green-tinted to differentiate from enemies)
        ctx.fillStyle = '#3a6b4a';
        ctx.beginPath();
        ctx.moveTo(-player.width / 2, 0);
        ctx.lineTo(-player.width / 2 + 10, player.height / 2);
        ctx.lineTo(player.width / 2 - 10, player.height / 2);
        ctx.lineTo(player.width / 2, 0);
        ctx.lineTo(player.width / 2 - 5, -player.height / 3);
        ctx.lineTo(-player.width / 2 + 5, -player.height / 3);
        ctx.closePath();
        ctx.fill();

        // Superstructure
        ctx.fillStyle = '#4a7a5a';
        ctx.fillRect(-14, -player.height / 2 - 8, 28, 10);

        // Gun turrets
        ctx.fillStyle = '#5a8a6a';
        ctx.fillRect(-20, -player.height / 2 - 12, 8, 5);
        ctx.fillRect(12, -player.height / 2 - 12, 8, 5);

        // Radar mast
        ctx.strokeStyle = '#6a9a7a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, -player.height / 2 - 8);
        ctx.lineTo(0, -player.height / 2 - 22);
        ctx.stroke();
        const radarAngle = frameCount * 0.05;
        ctx.beginPath();
        ctx.moveTo(Math.cos(radarAngle) * -8, -player.height / 2 - 22);
        ctx.lineTo(Math.cos(radarAngle) * 8, -player.height / 2 - 22);
        ctx.stroke();

        ctx.restore();
    }

    // Player bullets (gun)
    ctx.fillStyle = '#ff0';
    for (const b of player.bullets) {
        ctx.fillRect(b.x - cx - 2, b.y - cy - 1, 4, 2);
    }

    // Fighter jets
    for (const j of player.jets) {
        const jx = j.x - cx;
        const jy = j.y - cy;
        const dir = j.facingRight ? 1 : -1;

        ctx.save();
        ctx.translate(jx, jy);
        ctx.scale(dir, 1);

        // Fuselage
        ctx.fillStyle = '#8fa8b8';
        ctx.beginPath();
        ctx.moveTo(-j.width / 2, 0);
        ctx.lineTo(j.width / 2, -2);
        ctx.lineTo(j.width / 2 - 2, 2);
        ctx.lineTo(-j.width / 2 + 2, 3);
        ctx.closePath();
        ctx.fill();

        // Wings
        ctx.fillStyle = '#6b8290';
        ctx.beginPath();
        ctx.moveTo(-2, 0);
        ctx.lineTo(-8, 6);
        ctx.lineTo(4, 3);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-2, 0);
        ctx.lineTo(-8, -6);
        ctx.lineTo(4, -2);
        ctx.closePath();
        ctx.fill();

        // Tail
        ctx.fillStyle = '#6b8290';
        ctx.beginPath();
        ctx.moveTo(-j.width / 2 + 2, 0);
        ctx.lineTo(-j.width / 2 + 6, -5);
        ctx.lineTo(-j.width / 2 + 4, 1);
        ctx.closePath();
        ctx.fill();

        // Cockpit
        ctx.fillStyle = '#3498db';
        ctx.beginPath();
        ctx.ellipse(2, -1, 3, 2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Engine flame
        ctx.fillStyle = 'rgba(243,156,18,0.7)';
        ctx.beginPath();
        ctx.moveTo(-j.width / 2, 0);
        ctx.lineTo(-j.width / 2 - 5 - Math.random() * 3, -1);
        ctx.lineTo(-j.width / 2 - 5 - Math.random() * 3, 2);
        ctx.closePath();
        ctx.fill();

        ctx.restore();

        // HP bar
        const hpPct = j.hp / j.maxHp;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(jx - 15, jy - 14, 30, 3);
        ctx.fillStyle = hpPct > 0.5 ? '#2ecc71' : hpPct > 0.25 ? '#f39c12' : '#e74c3c';
        ctx.fillRect(jx - 15, jy - 14, 30 * hpPct, 3);
    }

    // HUD
    updateHUD();
    drawMinimap();

    // Notifications
    ctx.textAlign = 'center';
    ctx.font = '14px Courier New';
    for (let i = 0; i < notifications.length; i++) {
        const n = notifications[i];
        ctx.globalAlpha = Math.min(1, n.timer / 30);
        ctx.fillStyle = '#f1c40f';
        ctx.fillText(n.text, canvas.width / 2, 80 + i * 22);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
}

function updateHUD() {
    document.getElementById('hp-bar').style.width = (player.hp / player.maxHp * 100) + '%';

    // Reload bar
    const reloadPct = player.reloadTimer > 0 ? ((player.reloadRate - player.reloadTimer) / player.reloadRate * 100) : 100;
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

    mctx.fillStyle = 'rgba(0,0,0,0.6)';
    mctx.fillRect(0, 0, mw, mh);

    const waterY = (WATER_LINE / WORLD_H) * mh;
    mctx.fillStyle = 'rgba(10,30,60,0.5)';
    mctx.fillRect(0, waterY, mw, mh - waterY);

    // Player
    const pmx = (player.x / WORLD_W) * mw;
    const pmy = (player.y / WORLD_H) * mh;
    mctx.fillStyle = '#2ecc71';
    mctx.fillRect(pmx - 3, pmy - 1, 6, 3);

    // Enemies
    for (const e of enemies) {
        const emx = (e.x / WORLD_W) * mw;
        const emy = (e.y / WORLD_H) * mh;
        mctx.fillStyle = e.alertTimer > 0 ? '#e74c3c' : '#e67e22';
        mctx.fillRect(emx - 2, emy - 1, 5, 3);
    }

    // Viewport
    mctx.strokeStyle = 'rgba(255,255,255,0.3)';
    mctx.lineWidth = 1;
    mctx.strokeRect(
        (camera.x / WORLD_W) * mw, (camera.y / WORLD_H) * mh,
        (canvas.width / WORLD_W) * mw, (canvas.height / WORLD_H) * mh
    );
}

// ---- Upgrade Screen ----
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

// ---- Title / Start ----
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
    state = 'playing';
    spawnWave();
});

// ---- Dead Screen ----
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

// ---- Game Loop ----
function gameLoop() {
    update();
    draw();
    if (state === 'dead') drawDeadScreen();
    requestAnimationFrame(gameLoop);
}

document.getElementById('message-overlay').style.display = 'none';
gameLoop();

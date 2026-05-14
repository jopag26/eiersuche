const TILE = 40;
const COLS = 24;
const ROWS = 16;
const TOTAL_EGGS = 10;
const PLAYER_SPEED = 3;
const GAME_DURATION = 30;
const CHICKEN_DURATION = 30;
const CHICKEN_SPEED = 2.2;

const COLORS = {
  grass:      '#4a8c2a',
  grassDark:  '#3d7520',
  path:       '#c8a55a',
  tree:       '#2d5a1b',
  treeTrunk:  '#6b3d12',
  flower:     '#ff69b4',
  flowerYel:  '#ffe44d',
  bush:       '#2a6e14',
  egg:        '#fff8e1',
  eggSpot:    '#f0c040',
  p1:         '#e74c3c',
  p2:         '#3498db',
  shadow:     'rgba(0,0,0,0.18)',
};

let canvas, ctx, animId;
let playerCount = 1;
let keys = {};
let players = [];
let eggs = [];
let gardenObjects = [];
let gameRunning = false;
let timeLeft = GAME_DURATION;
let lastTimestamp = null;

// Phase: 'eggs' oder 'chicken'
let gamePhase = 'eggs';
let chicken = null;
let chickenCaught = false; // bei 2 Spielern: welcher hat gefangen
let chickenCaughtBy = -1;

// --- Layout ---
const GARDEN = [];
for (let r = 0; r < ROWS; r++) {
  GARDEN.push(new Array(COLS).fill('g'));
}
// Wege
for (let c = 0; c < COLS; c++) { GARDEN[7][c] = 'p'; GARDEN[8][c] = 'p'; }
for (let r = 0; r < ROWS; r++) { GARDEN[r][11] = 'p'; GARDEN[r][12] = 'p'; }

function buildGardenObjects() {
  gardenObjects = [];
  const treePositions = [
    [1,1],[1,3],[2,5],[3,1],[4,3],
    [1,14],[2,16],[3,18],[1,20],[3,22],
    [10,1],[11,3],[12,5],[13,1],[14,3],
    [10,14],[11,16],[12,18],[13,20],[14,22],
  ];
  for (const [r, c] of treePositions) {
    if (GARDEN[r] && GARDEN[r][c] === 'g') gardenObjects.push({ type: 'tree', r, c });
  }
  const bushPos = [
    [5,2],[6,4],[5,6],[9,2],[9,4],[9,6],
    [5,15],[6,17],[5,19],[9,15],[9,17],[9,19],
    [11,2],[12,4],[11,6],[14,2],[14,4],[14,6],
    [11,15],[12,17],[11,19],[14,15],[14,17],[14,19],
  ];
  for (const [r, c] of bushPos) {
    if (GARDEN[r] && GARDEN[r][c] === 'g') gardenObjects.push({ type: 'bush', r, c });
  }
}

function spawnEggs() {
  eggs = [];
  const freeCells = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (GARDEN[r][c] === 'g') {
        const blocked = gardenObjects.some(o => o.r === r && o.c === c);
        if (!blocked) freeCells.push({ r, c });
      }
    }
  }
  shuffle(freeCells);
  for (let i = 0; i < Math.min(TOTAL_EGGS, freeCells.length); i++) {
    const { r, c } = freeCells[i];
    eggs.push({
      x: c * TILE + TILE / 2,
      y: r * TILE + TILE / 2,
      collected: false,
      bob: Math.random() * Math.PI * 2,
    });
  }
}

function spawnChicken() {
  // Spawn auf einem freien Grasfeld, weit von Spielern
  const freeCells = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (GARDEN[r][c] === 'g') {
        const blocked = gardenObjects.some(o => o.r === r && o.c === c);
        if (!blocked) freeCells.push({ r, c });
      }
    }
  }
  shuffle(freeCells);
  const cell = freeCells[0];
  chicken = {
    x: cell.c * TILE + TILE / 2,
    y: cell.r * TILE + TILE / 2,
    dx: (Math.random() - 0.5) * 2,
    dy: (Math.random() - 0.5) * 2,
    dirTimer: 0,
    dirInterval: 1.2 + Math.random(),
    wingAnim: 0,
    scared: false,
  };
  // Normalise direction
  const len = Math.hypot(chicken.dx, chicken.dy) || 1;
  chicken.dx = (chicken.dx / len) * CHICKEN_SPEED;
  chicken.dy = (chicken.dy / len) * CHICKEN_SPEED;
}

function updateChicken(dt, players) {
  if (!chicken) return;
  chicken.wingAnim += dt * 8;
  chicken.dirTimer += dt;

  // Neue Richtung wenn Zeit abgelaufen oder Wand in Sicht
  const margin = 20;
  const nearWall = chicken.x < margin || chicken.x > COLS * TILE - margin ||
                   chicken.y < margin || chicken.y > ROWS * TILE - margin;

  if (chicken.dirTimer > chicken.dirInterval || nearWall) {
    chicken.dirTimer = 0;
    chicken.dirInterval = 0.8 + Math.random() * 1.5;

    // Weg von Spielern fliehen
    let fx = 0, fy = 0;
    for (const p of players) {
      const dx = chicken.x - p.x;
      const dy = chicken.y - p.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 120) {
        fx += dx / dist;
        fy += dy / dist;
        chicken.scared = true;
      }
    }
    if (fx === 0 && fy === 0) {
      chicken.scared = false;
      // Zufällige Richtung
      const angle = Math.random() * Math.PI * 2;
      fx = Math.cos(angle);
      fy = Math.sin(angle);
    }
    const len = Math.hypot(fx, fy) || 1;
    const speed = chicken.scared ? CHICKEN_SPEED * 1.6 : CHICKEN_SPEED;
    chicken.dx = (fx / len) * speed;
    chicken.dy = (fy / len) * speed;
  }

  let nx = chicken.x + chicken.dx;
  let ny = chicken.y + chicken.dy;
  const pad = 18;
  if (nx < pad || nx > COLS * TILE - pad) { chicken.dx *= -1; nx = chicken.x + chicken.dx; }
  if (ny < pad || ny > ROWS * TILE - pad) { chicken.dy *= -1; ny = chicken.y + chicken.dy; }

  // Hindernisse ausweichen
  const blocked = gardenObjects.some(o => {
    const ox = o.c * TILE + TILE / 2;
    const oy = o.r * TILE + TILE / 2;
    return Math.abs(nx - ox) < 22 && Math.abs(ny - oy) < 22;
  });
  if (!blocked) {
    chicken.x = nx;
    chicken.y = ny;
  } else {
    chicken.dx *= -1;
    chicken.dy *= -1;
  }
}

function drawChicken(t) {
  if (!chicken) return;
  const x = chicken.x;
  const y = chicken.y;
  const wing = Math.sin(chicken.wingAnim) * 5;
  const facing = chicken.dx >= 0 ? 1 : -1;

  // Schatten
  ctx.fillStyle = COLORS.shadow;
  ctx.beginPath();
  ctx.ellipse(x + 2, y + 16, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Flügel
  ctx.fillStyle = '#e8c87a';
  ctx.beginPath();
  ctx.ellipse(x - facing * 6, y + 2 + wing, 10, 6, facing * 0.4, 0, Math.PI * 2);
  ctx.fill();

  // Körper
  ctx.fillStyle = '#f5e0a0';
  ctx.beginPath();
  ctx.ellipse(x, y + 4, 14, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Kopf
  ctx.fillStyle = '#f5e0a0';
  ctx.beginPath();
  ctx.arc(x + facing * 10, y - 6, 9, 0, Math.PI * 2);
  ctx.fill();

  // Kamm
  ctx.fillStyle = '#e74c3c';
  ctx.beginPath();
  ctx.arc(x + facing * 10, y - 14, 4, 0, Math.PI * 2);
  ctx.fill();

  // Schnabel
  ctx.fillStyle = '#f39c12';
  ctx.beginPath();
  ctx.moveTo(x + facing * 18, y - 6);
  ctx.lineTo(x + facing * 14, y - 4);
  ctx.lineTo(x + facing * 14, y - 8);
  ctx.closePath();
  ctx.fill();

  // Auge
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(x + facing * 12, y - 8, 2, 0, Math.PI * 2);
  ctx.fill();

  // Beine
  ctx.strokeStyle = '#f39c12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 4, y + 14); ctx.lineTo(x - 4, y + 20);
  ctx.moveTo(x + 4, y + 14); ctx.lineTo(x + 4, y + 20);
  ctx.stroke();
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

function makePlayers(count) {
  players = [
    {
      x: 6 * TILE + TILE / 2,
      y: 7 * TILE + TILE / 2,
      color: COLORS.p1,
      score: 0,
      dx: 0, dy: 0,
      face: 1,
    }
  ];
  if (count === 2) {
    players.push({
      x: 17 * TILE + TILE / 2,
      y: 7 * TILE + TILE / 2,
      color: COLORS.p2,
      score: 0,
      dx: 0, dy: 0,
      face: -1,
    });
  }
}

// --- Drawing ---
function drawTile(r, c) {
  const type = GARDEN[r][c];
  const x = c * TILE, y = r * TILE;
  if (type === 'g') {
    ctx.fillStyle = (r + c) % 2 === 0 ? COLORS.grass : COLORS.grassDark;
  } else {
    ctx.fillStyle = COLORS.path;
  }
  ctx.fillRect(x, y, TILE, TILE);
}

function drawGarden() {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      drawTile(r, c);
    }
  }
}

function drawTree(r, c) {
  const x = c * TILE + TILE / 2;
  const y = r * TILE + TILE / 2;
  // Schatten
  ctx.fillStyle = COLORS.shadow;
  ctx.beginPath();
  ctx.ellipse(x + 4, y + 6, 16, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Stamm
  ctx.fillStyle = COLORS.treeTrunk;
  ctx.fillRect(x - 4, y, 8, 18);
  // Krone
  ctx.fillStyle = COLORS.tree;
  ctx.beginPath();
  ctx.arc(x, y - 8, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a7a22';
  ctx.beginPath();
  ctx.arc(x - 6, y - 4, 12, 0, Math.PI * 2);
  ctx.fill();
}

function drawBush(r, c) {
  const x = c * TILE + TILE / 2;
  const y = r * TILE + TILE / 2;
  ctx.fillStyle = COLORS.shadow;
  ctx.beginPath();
  ctx.ellipse(x + 2, y + 8, 14, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.bush;
  ctx.beginPath();
  ctx.arc(x, y, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.arc(x - 8, y + 4, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.arc(x + 8, y + 4, 10, 0, Math.PI * 2);
  ctx.fill();
}

function drawObjects() {
  for (const obj of gardenObjects) {
    if (obj.type === 'tree') drawTree(obj.r, obj.c);
    else if (obj.type === 'bush') drawBush(obj.r, obj.c);
  }
}

function drawEgg(egg, t) {
  if (egg.collected) return;
  const bob = Math.sin(t * 2 + egg.bob) * 3;
  const x = egg.x, y = egg.y + bob;

  ctx.fillStyle = COLORS.shadow;
  ctx.beginPath();
  ctx.ellipse(x + 2, egg.y + 14, 10, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = COLORS.egg;
  ctx.beginPath();
  ctx.ellipse(x, y, 11, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = COLORS.eggSpot;
  ctx.beginPath();
  ctx.ellipse(x - 2, y - 3, 5, 4, -0.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#d4a800';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(x, y, 11, 14, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawPlayer(p, idx) {
  const x = p.x, y = p.y;
  const label = idx === 0 ? '1' : '2';

  ctx.fillStyle = COLORS.shadow;
  ctx.beginPath();
  ctx.ellipse(x + 3, y + 18, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Körper
  ctx.fillStyle = p.color;
  ctx.beginPath();
  ctx.roundRect(x - 10, y - 4, 20, 22, 6);
  ctx.fill();

  // Kopf
  ctx.fillStyle = '#f5c5a0';
  ctx.beginPath();
  ctx.arc(x, y - 14, 11, 0, Math.PI * 2);
  ctx.fill();

  // Augen
  const eyeX = p.face > 0 ? x + 4 : x - 4;
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(eyeX, y - 15, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Etikett
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + 10);

  // Korb
  ctx.fillStyle = '#c8a55a';
  ctx.fillRect(x + (p.face > 0 ? 8 : -16), y - 2, 10, 12);
  ctx.strokeStyle = '#7a5a20';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + (p.face > 0 ? 8 : -16), y - 2, 10, 12);
}

// --- Game logic ---
function handleInput() {
  // Spieler 1: WASD
  const p1 = players[0];
  p1.dx = 0; p1.dy = 0;
  if (keys['w'] || keys['W']) p1.dy = -PLAYER_SPEED;
  if (keys['s'] || keys['S']) p1.dy = PLAYER_SPEED;
  if (keys['a'] || keys['A']) { p1.dx = -PLAYER_SPEED; p1.face = -1; }
  if (keys['d'] || keys['D']) { p1.dx = PLAYER_SPEED; p1.face = 1; }

  if (players.length > 1) {
    const p2 = players[1];
    p2.dx = 0; p2.dy = 0;
    if (keys['ArrowUp'])    p2.dy = -PLAYER_SPEED;
    if (keys['ArrowDown'])  p2.dy = PLAYER_SPEED;
    if (keys['ArrowLeft'])  { p2.dx = -PLAYER_SPEED; p2.face = -1; }
    if (keys['ArrowRight']) { p2.dx = PLAYER_SPEED; p2.face = 1; }
  }
}

function movePlayer(p) {
  const nx = p.x + p.dx;
  const ny = p.y + p.dy;
  const margin = 14;

  const cx = Math.floor(nx / TILE);
  const cy = Math.floor(ny / TILE);
  if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS) return;

  const blocked = gardenObjects.some(o => {
    const ox = o.c * TILE + TILE / 2;
    const oy = o.r * TILE + TILE / 2;
    return Math.abs(nx - ox) < margin + 8 && Math.abs(ny - oy) < margin + 8;
  });
  if (blocked) return;

  p.x = Math.max(margin, Math.min(COLS * TILE - margin, nx));
  p.y = Math.max(margin, Math.min(ROWS * TILE - margin, ny));
}

function checkEggPickup(p) {
  for (const egg of eggs) {
    if (egg.collected) continue;
    const dist = Math.hypot(p.x - egg.x, p.y - egg.y);
    if (dist < 22) {
      egg.collected = true;
      p.score++;
    }
  }
}

function updateHUD() {
  document.getElementById('p1-score').textContent = players[0].score;
  if (players.length > 1) {
    document.getElementById('p2-score').textContent = players[1].score;
  }

  if (gamePhase === 'eggs') {
    const remaining = eggs.filter(e => !e.collected).length;
    document.getElementById('egg-count').textContent = remaining;
    document.getElementById('eggs-left').style.display = '';
    document.getElementById('phase-label').textContent = '🥚 Eiersuche';
  } else {
    document.getElementById('eggs-left').style.display = 'none';
    document.getElementById('phase-label').textContent = '🐔 Huhn fangen!';
  }

  const secs = Math.ceil(timeLeft);
  document.getElementById('timer-count').textContent = secs;
  const timerEl = document.getElementById('timer-display');
  if (secs <= 10) timerEl.classList.add('urgent');
  else timerEl.classList.remove('urgent');
}

function startChickenPhase() {
  gamePhase = 'chicken';
  timeLeft = CHICKEN_DURATION;
  lastTimestamp = null;
  chickenCaught = false;
  chickenCaughtBy = -1;
  spawnChicken();
}

function checkChickenCatch() {
  if (!chicken || chickenCaught) return;
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    const dist = Math.hypot(p.x - chicken.x, p.y - chicken.y);
    if (dist < 26) {
      chickenCaught = true;
      chickenCaughtBy = i;
      if (players.length > 1) players[i].score += 3; // Bonuspunkte im 2-Spieler-Modus
    }
  }
}

function showEndScreen() {
  gameRunning = false;
  cancelAnimationFrame(animId);
  document.getElementById('game-screen').classList.add('hidden');
  const end = document.getElementById('end-screen');
  end.classList.remove('hidden');

  const result = document.getElementById('result-text');
  if (players.length === 1) {
    const caught = chickenCaught ? ' + Huhn gefangen! 🐔' : ' Huhn entkommen... 🐔';
    result.innerHTML = `Du hast <strong>${players[0].score}</strong> Eier gesammelt!${caught}`;
  } else {
    const s1 = players[0].score, s2 = players[1].score;
    let chickenLine = '';
    if (chickenCaught) {
      chickenLine = `<br>🐔 Huhn gefangen von <strong>Spieler ${chickenCaughtBy + 1}</strong>! (+3 Punkte)`;
    } else {
      chickenLine = `<br>🐔 Das Huhn ist entkommen!`;
    }
    let winner;
    if (s1 > s2) winner = `<strong>Spieler 1</strong> gewinnt! 🎉`;
    else if (s2 > s1) winner = `<strong>Spieler 2</strong> gewinnt! 🎉`;
    else winner = `Unentschieden! 🤝`;
    result.innerHTML = `Spieler 1: <strong>${s1}</strong> &nbsp;|&nbsp; Spieler 2: <strong>${s2}</strong>${chickenLine}<br>${winner}`;
  }
}

// --- Main loop ---
function loop(ts) {
  if (!gameRunning) return;
  const t = ts / 1000;
  let dt = 0;

  if (lastTimestamp !== null) {
    dt = (ts - lastTimestamp) / 1000;
    timeLeft -= dt;
    if (timeLeft < 0) timeLeft = 0;
  }
  lastTimestamp = ts;

  handleInput();
  for (const p of players) {
    movePlayer(p);
    if (gamePhase === 'eggs') checkEggPickup(p);
  }

  if (gamePhase === 'eggs') {
    const allCollected = eggs.every(e => e.collected);
    if (allCollected || timeLeft <= 0) {
      startChickenPhase();
    }
  } else if (gamePhase === 'chicken') {
    updateChicken(dt, players);
    checkChickenCatch();
    if (chickenCaught || timeLeft <= 0) {
      showEndScreen();
      return;
    }
  }

  updateHUD();

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGarden();
  drawObjects();
  if (gamePhase === 'eggs') {
    for (const egg of eggs) drawEgg(egg, t);
  } else {
    drawChicken(t);
  }
  for (let i = 0; i < players.length; i++) drawPlayer(players[i], i);

  animId = requestAnimationFrame(loop);
}

function scaleCanvas() {
  if (!canvas) return;
  const wrapper = document.getElementById('canvas-wrapper');
  const scaleX = wrapper.clientWidth / (COLS * TILE);
  const scaleY = wrapper.clientHeight / (ROWS * TILE);
  const scale = Math.min(scaleX, scaleY);
  const offsetX = (wrapper.clientWidth - COLS * TILE * scale) / 2;
  canvas.style.transform = `translate(${offsetX}px, 0px) scale(${scale})`;
}

function startGame(count) {
  playerCount = count;
  document.getElementById('menu-screen').classList.add('hidden');
  document.getElementById('end-screen').classList.add('hidden');
  const gameScreen = document.getElementById('game-screen');
  gameScreen.classList.remove('hidden');

  canvas = document.getElementById('game-canvas');
  canvas.width = COLS * TILE;
  canvas.height = ROWS * TILE;
  ctx = canvas.getContext('2d');
  scaleCanvas();

  const p2hud = document.getElementById('p2-hud');
  if (count === 2) p2hud.classList.remove('hidden');
  else p2hud.classList.add('hidden');

  buildGardenObjects();
  spawnEggs();
  makePlayers(count);
  document.getElementById('p1-score').textContent = 0;
  document.getElementById('p2-score').textContent = 0;
  document.getElementById('egg-count').textContent = TOTAL_EGGS;

  gamePhase = 'eggs';
  chicken = null;
  chickenCaught = false;
  chickenCaughtBy = -1;
  timeLeft = GAME_DURATION;
  lastTimestamp = null;
  gameRunning = true;
  animId = requestAnimationFrame(loop);
}

// --- Events ---
document.addEventListener('keydown', e => {
  keys[e.key] = true;
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) e.preventDefault();
});
document.addEventListener('keyup', e => { keys[e.key] = false; });

document.getElementById('btn-1player').addEventListener('click', () => startGame(1));
document.getElementById('btn-2player').addEventListener('click', () => startGame(2));
document.getElementById('btn-restart').addEventListener('click', () => {
  document.getElementById('end-screen').classList.add('hidden');
  document.getElementById('menu-screen').classList.remove('hidden');
});
window.addEventListener('resize', scaleCanvas);

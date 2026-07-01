const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width;
const H = canvas.height;
const GRAVITY = 2200;
const MAX_FALL = 1250;
const GROUND_ACCEL = 4300;
const AIR_ACCEL = 2500;
const MAX_SPEED = 260;
const DASH_SPEED = 390;
const JUMP_SPEED = 710;
const hud = {
  score: document.getElementById("score"),
  coins: document.getElementById("coins"),
  lives: document.getElementById("lives"),
  time: document.getElementById("time")
};
const input = { left: false, right: false, jump: false, dash: false, jumpPressed: false };
const keys = new Map([
  ["ArrowLeft", "left"], ["KeyA", "left"], ["ArrowRight", "right"], ["KeyD", "right"],
  ["Space", "jump"], ["ArrowUp", "jump"], ["KeyW", "jump"],
  ["ShiftLeft", "dash"], ["ShiftRight", "dash"], ["KeyK", "dash"]
]);
let audio;
let state = "title";
let cameraX = 0;
let elapsed = 0;
let lastTime = 0;
let checkpoint = { x: 96, y: 220 };
let particles = [];
let floaters = [];
const player = {
  x: 96, y: 220, w: 24, h: 30, vx: 0, vy: 0, facing: 1,
  grounded: false, coyote: 0, jumpBuffer: 0, invincible: 0, bounceLock: 0,
  score: 0, coins: 0, lives: 3, time: 300, won: false
};
function rect(x, y, w, h, type) { return { x, y, w, h, type: type || "grass" }; }
function coin(x, y) { return { x, y, r: 9, taken: false, spin: Math.random() * Math.PI * 2 }; }
function coinArc(x, y, count) {
  return Array.from({ length: count }, function(_, i) {
    return coin(x + i * 32, y - Math.sin(i / Math.max(1, count - 1) * Math.PI) * 34);
  });
}
function enemy(x, y, min, max) { return { x, y, w: 30, h: 24, vx: -72, min, max, alive: true, squish: 0 }; }
function spring(x, y) { return { x, y, w: 32, h: 30, pulse: 0 }; }
function crate(x, y, prize) { return { x, y, w: 32, h: 32, prize, used: false, bump: 0 }; }
const solids = [
  rect(0,420,672,120), rect(768,420,416,120), rect(1280,420,512,120), rect(1888,420,704,120),
  rect(2720,420,480,120), rect(3296,420,672,120), rect(4160,420,832,120),
  rect(520,330,128,22,"stone"), rect(830,324,124,22,"stone"), rect(1088,286,96,22,"stone"),
  rect(1390,345,128,22,"stone"), rect(1608,304,160,22,"stone"), rect(1980,330,128,22,"stone"),
  rect(2248,280,160,22,"stone"), rect(2520,346,96,22,"stone"), rect(2850,318,160,22,"stone"),
  rect(3220,348,128,22,"stone"), rect(3544,302,192,22,"stone"), rect(3872,260,96,22,"stone"),
  rect(4290,348,128,22,"stone"), rect(4546,300,96,22,"stone"), rect(4800,250,128,22,"stone"),
  rect(1260,388,96,32,"block"), rect(1792,356,96,64,"block"), rect(2656,356,96,64,"block"), rect(4064,356,128,64,"block")
];
const coins = [
  ...coinArc(570,280,5), ...coinArc(900,274,4), ...coinArc(1125,238,3), ...coinArc(1450,296,5),
  ...coinArc(1685,255,5), ...coinArc(2045,280,4), ...coinArc(2330,230,6), ...coinArc(2895,270,6),
  ...coinArc(3290,300,4), ...coinArc(3640,252,6), ...coinArc(3920,210,3), ...coinArc(4335,298,4),
  ...coinArc(4590,252,3), ...coinArc(4860,200,5), coin(730,360), coin(1210,360), coin(1860,316), coin(3100,360), coin(3998,360)
];
const enemies = [enemy(690,388,620,760), enemy(1198,388,1040,1230), enemy(1540,388,1390,1760), enemy(2130,388,1900,2210), enemy(3030,388,2780,3190), enemy(3430,388,3320,3520), enemy(4450,388,4200,4540)];
const springs = [spring(1015,390), spring(2460,390), spring(3740,390)];
const crates = [crate(1495,292,"coin"), crate(2295,228,"heart"), crate(4568,248,"coin")];
const flag = { x: 5010, y: 244, w: 34, h: 176 };
const levelEnd = 5100;
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function intersects(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
function resetRun(full) {
  player.x = full ? 96 : checkpoint.x;
  player.y = full ? 220 : checkpoint.y;
  player.vx = 0; player.vy = 0; player.grounded = false; player.coyote = 0; player.jumpBuffer = 0;
  player.invincible = 1.2; player.bounceLock = 0; player.won = false;
  if (full) {
    player.score = 0; player.coins = 0; player.lives = 3; player.time = 300; checkpoint = { x: 96, y: 220 };
    coins.forEach(function(c) { c.taken = false; });
    enemies.forEach(function(e) { e.alive = true; e.squish = 0; });
    crates.forEach(function(c) { c.used = false; c.bump = 0; });
  }
  state = "playing";
}
function startAudio() {
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === "suspended") audio.resume();
}
function tone(freq, dur, type, gain) {
  if (!audio) return;
  const osc = audio.createOscillator();
  const amp = audio.createGain();
  osc.type = type || "square"; osc.frequency.value = freq;
  amp.gain.setValueAtTime(gain || 0.035, audio.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + (dur || 0.08));
  osc.connect(amp).connect(audio.destination); osc.start(); osc.stop(audio.currentTime + (dur || 0.08));
}
function play(name) {
  const n = { coin:[950,0.05,"triangle",0.035], jump:[420,0.08,"square",0.03], stomp:[180,0.09,"sawtooth",0.04], hurt:[95,0.18,"sawtooth",0.05], spring:[680,0.13,"triangle",0.04], win:[720,0.22,"triangle",0.05], power:[540,0.12,"triangle",0.04] }[name];
  if (n) tone(n[0], n[1], n[2], n[3]);
}
function addFloater(text, x, y, color) { floaters.push({ text, x, y, color: color || "#ffffff", life: 0.8 }); }
function burst(x, y, color, amount) {
  amount = amount || 12;
  for (let i = 0; i < amount; i++) particles.push({ x, y, vx: Math.cos(i / amount * Math.PI * 2) * (90 + Math.random() * 80), vy: Math.sin(i / amount * Math.PI * 2) * (70 + Math.random() * 90) - 40, r: 2 + Math.random() * 3, color, life: 0.5 + Math.random() * 0.3 });
}
function handleKey(event, down) {
  const action = keys.get(event.code);
  if (!action) return;
  event.preventDefault();
  if (action === "jump" && down && !input.jump) input.jumpPressed = true;
  input[action] = down;
  if (down && (state === "title" || state === "gameover" || state === "win")) { startAudio(); resetRun(state !== "win"); }
}
window.addEventListener("keydown", function(e) { handleKey(e, true); });
window.addEventListener("keyup", function(e) { handleKey(e, false); });
document.querySelectorAll("[data-hold]").forEach(function(button) {
  const action = button.dataset.hold;
  function set(value) { startAudio(); input[action] = value; if (value && (state === "title" || state === "gameover" || state === "win")) resetRun(state !== "win"); }
  button.addEventListener("pointerdown", function(event) { event.preventDefault(); set(true); button.setPointerCapture(event.pointerId); });
  button.addEventListener("pointerup", function() { set(false); });
  button.addEventListener("pointercancel", function() { set(false); });
});
document.querySelectorAll("[data-tap='jump']").forEach(function(button) {
  button.addEventListener("pointerdown", function(event) { event.preventDefault(); startAudio(); input.jump = true; input.jumpPressed = true; if (state !== "playing") resetRun(state !== "win"); });
  button.addEventListener("pointerup", function() { input.jump = false; });
  button.addEventListener("pointercancel", function() { input.jump = false; });
});
canvas.addEventListener("pointerdown", function() { startAudio(); if (state !== "playing") resetRun(state !== "win"); });
function update(dt) {
  elapsed += dt;
  particles = particles.filter(function(p) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 620 * dt; return p.life > 0; });
  floaters = floaters.filter(function(f) { f.life -= dt; f.y -= 38 * dt; return f.life > 0; });
  if (state !== "playing") return;
  player.time -= dt; player.invincible = Math.max(0, player.invincible - dt); player.bounceLock = Math.max(0, player.bounceLock - dt);
  player.jumpBuffer = input.jumpPressed ? 0.12 : Math.max(0, player.jumpBuffer - dt); input.jumpPressed = false;
  const accel = player.grounded ? GROUND_ACCEL : AIR_ACCEL;
  const topSpeed = input.dash ? DASH_SPEED : MAX_SPEED;
  if (input.left) { player.vx -= accel * dt; player.facing = -1; }
  if (input.right) { player.vx += accel * dt; player.facing = 1; }
  if (!input.left && !input.right && player.grounded) { player.vx *= Math.pow(0.82, dt * 60); if (Math.abs(player.vx) < 5) player.vx = 0; }
  player.vx = clamp(player.vx, -topSpeed, topSpeed);
  if (player.grounded) player.coyote = 0.1; else player.coyote = Math.max(0, player.coyote - dt);
  if (player.jumpBuffer > 0 && player.coyote > 0) { player.vy = -JUMP_SPEED; player.grounded = false; player.coyote = 0; player.jumpBuffer = 0; play("jump"); burst(player.x + player.w / 2, player.y + player.h, "#ffffff", 7); }
  if (!input.jump && player.vy < -250) player.vy += 1850 * dt;
  player.vy = Math.min(MAX_FALL, player.vy + GRAVITY * dt);
  movePlayer(dt); updateObjects(dt);
  cameraX = clamp(player.x - 330, 0, levelEnd - W + 140);
  if (player.x > 2650) checkpoint = { x: 2760, y: 220 };
  if (player.y > H + 160 || player.time <= 0) loseLife();
  if (intersects(player, flag) || player.x > levelEnd) winGame();
  updateHud();
}
function movePlayer(dt) {
  player.x += player.vx * dt;
  let hitX = solids.find(function(s) { return intersects(player, s); });
  if (hitX) { if (player.vx > 0) player.x = hitX.x - player.w; if (player.vx < 0) player.x = hitX.x + hitX.w; player.vx = 0; }
  player.y += player.vy * dt; player.grounded = false;
  let hitY = solids.find(function(s) { return intersects(player, s); });
  if (hitY) { if (player.vy > 0) { player.y = hitY.y - player.h; player.vy = 0; player.grounded = true; } else if (player.vy < 0) { player.y = hitY.y + hitY.h; player.vy = 90; } }
  crates.forEach(function(c) {
    if (!intersects(player, c)) return;
    if (player.vy < 0 && player.y > c.y + c.h - 18) { player.y = c.y + c.h; player.vy = 120; bumpCrate(c); }
    else if (player.vy > 0 && player.y + player.h - c.y < 18) { player.y = c.y - player.h; player.vy = 0; player.grounded = true; }
    else if (player.x + player.w / 2 < c.x + c.w / 2) { player.x = c.x - player.w; player.vx = 0; }
    else { player.x = c.x + c.w; player.vx = 0; }
  });
  player.x = clamp(player.x, 0, levelEnd + 120);
}
function bumpCrate(c) {
  c.bump = 0.2;
  if (c.used) { play("stomp"); return; }
  c.used = true;
  if (c.prize === "heart") { player.lives = Math.min(5, player.lives + 1); player.score += 500; addFloater("+1 Leben", c.x, c.y - 10, "#ff6f91"); burst(c.x + 16, c.y, "#ff6f91", 14); play("power"); }
  else { for (let i = 0; i < 5; i++) coins.push(coin(c.x + 16 + (i - 2) * 14, c.y - 26 - Math.abs(i - 2) * 5)); player.score += 150; play("coin"); }
}
function updateObjects(dt) {
  coins.forEach(function(c) {
    if (c.taken) return;
    c.spin += dt * 8;
    if (intersects(player, { x: c.x - c.r, y: c.y - c.r, w: c.r * 2, h: c.r * 2 })) { c.taken = true; player.coins++; player.score += 100; addFloater("+100", c.x, c.y, "#fff59f"); burst(c.x, c.y, "#ffd34d", 8); play("coin"); if (player.coins % 20 === 0) { player.lives++; addFloater("+1 Leben", player.x, player.y - 20, "#ff6f91"); } }
  });
  enemies.forEach(function(e) {
    if (!e.alive) { e.squish -= dt; return; }
    e.x += e.vx * dt;
    if (e.x < e.min || e.x + e.w > e.max) { e.vx *= -1; e.x = clamp(e.x, e.min, e.max - e.w); }
    if (intersects(player, e)) {
      const stomping = player.vy > 120 && player.y + player.h - e.y < 17 && player.bounceLock <= 0;
      if (stomping) { e.alive = false; e.squish = 0.28; player.vy = -470; player.bounceLock = 0.12; player.score += 250; addFloater("+250", e.x, e.y - 10); burst(e.x + e.w / 2, e.y + e.h / 2, "#68d391", 14); play("stomp"); }
      else if (player.invincible <= 0) hurtPlayer();
    }
  });
  springs.forEach(function(s) { s.pulse = Math.max(0, s.pulse - dt); if (intersects(player, s) && player.vy > 0 && player.y + player.h - s.y < 18) { player.y = s.y - player.h; player.vy = -900; player.grounded = false; s.pulse = 0.2; burst(s.x + 16, s.y, "#7ee3f4", 12); play("spring"); } });
  crates.forEach(function(c) { c.bump = Math.max(0, c.bump - dt); });
}
function hurtPlayer() {
  player.lives--; player.invincible = 1.6; player.vx = -player.facing * 230; player.vy = -330; burst(player.x + player.w / 2, player.y + player.h / 2, "#ff8066", 18); play("hurt"); if (player.lives <= 0) state = "gameover";
}
function loseLife() { player.lives--; play("hurt"); if (player.lives <= 0) { state = "gameover"; return; } resetRun(false); }
function winGame() { if (player.won) return; player.won = true; player.score += Math.floor(player.time) * 8 + player.coins * 20; state = "win"; play("win"); burst(flag.x + 18, flag.y + 18, "#ffffff", 30); updateHud(); }
function updateHud() { hud.score.textContent = String(player.score).padStart(6, "0"); hud.coins.textContent = String(player.coins); hud.lives.textContent = String(Math.max(0, player.lives)); hud.time.textContent = String(Math.max(0, Math.ceil(player.time))); }
function draw() { drawBackground(); ctx.save(); ctx.translate(-Math.round(cameraX), 0); drawWorld(); drawParticles(); drawPlayer(); drawFloaters(); ctx.restore(); drawOverlay(); }
function drawBackground() {
  const sky = ctx.createLinearGradient(0,0,0,H); sky.addColorStop(0,"#75c9f3"); sky.addColorStop(0.54,"#c0eef8"); sky.addColorStop(0.55,"#f7cf70"); sky.addColorStop(1,"#df9b55"); ctx.fillStyle = sky; ctx.fillRect(0,0,W,H);
  drawSun(790 - cameraX * 0.04, 88);
  for (let i = 0; i < 9; i++) drawCloud(((i * 310 - cameraX * 0.18) % (W + 220)) - 120, 82 + (i % 3) * 48, 0.8 + (i % 4) * 0.08);
  for (let i = 0; i < 8; i++) drawHill(((i * 420 - cameraX * 0.35) % (W + 360)) - 180, 420, 180 + (i % 3) * 50, ["#68b46d", "#53a670", "#78bd66"][i % 3]);
}
function drawSun(x,y) { ctx.fillStyle="#ffe17a"; ctx.beginPath(); ctx.arc(x,y,38,0,Math.PI*2); ctx.fill(); ctx.fillStyle="rgba(255,255,255,0.24)"; ctx.beginPath(); ctx.arc(x-12,y-13,12,0,Math.PI*2); ctx.fill(); }
function drawCloud(x,y,scale) { ctx.fillStyle="rgba(255,255,255,0.88)"; ctx.beginPath(); ctx.ellipse(x,y+16,48*scale,20*scale,0,0,Math.PI*2); ctx.ellipse(x+36*scale,y+10,32*scale,25*scale,0,0,Math.PI*2); ctx.ellipse(x-34*scale,y+13,30*scale,22*scale,0,0,Math.PI*2); ctx.ellipse(x+4*scale,y,38*scale,28*scale,0,0,Math.PI*2); ctx.fill(); }
function drawHill(x,base,width,color) { ctx.fillStyle=color; ctx.beginPath(); ctx.moveTo(x-40,base); ctx.quadraticCurveTo(x+width*0.45,base-width*0.72,x+width+40,base); ctx.closePath(); ctx.fill(); ctx.fillStyle="rgba(255,255,255,0.18)"; ctx.beginPath(); ctx.arc(x+width*0.42,base-width*0.42,20,0,Math.PI*2); ctx.fill(); }
function drawWorld() { solids.forEach(drawSolid); crates.forEach(drawCrate); springs.forEach(drawSpring); coins.forEach(drawCoin); enemies.forEach(drawEnemy); drawFlag(); }
function drawSolid(s) {
  if (s.x + s.w < cameraX - 80 || s.x > cameraX + W + 80) return;
  if (s.type === "grass") { ctx.fillStyle="#3a8c5b"; ctx.fillRect(s.x,s.y,s.w,s.h); ctx.fillStyle="#6ed45e"; ctx.fillRect(s.x,s.y,s.w,12); ctx.fillStyle="#2c6748"; for (let x=s.x; x<s.x+s.w; x+=32) { ctx.fillRect(x+4,s.y+30,18,8); ctx.fillRect(x+15,s.y+66,12,7); } }
  else if (s.type === "block") { ctx.fillStyle="#b96f48"; ctx.fillRect(s.x,s.y,s.w,s.h); ctx.strokeStyle="rgba(80,37,24,0.38)"; for (let x=s.x; x<s.x+s.w; x+=32) for (let y=s.y; y<s.y+s.h; y+=32) ctx.strokeRect(x+0.5,y+0.5,31,31); }
  else { ctx.fillStyle="#7b89a6"; roundRect(s.x,s.y,s.w,s.h,5); ctx.fill(); ctx.fillStyle="#aebbd2"; ctx.fillRect(s.x+5,s.y+4,s.w-10,4); }
}
function drawCrate(c) { if (c.x + c.w < cameraX - 80 || c.x > cameraX + W + 80) return; const y = c.y - Math.sin((c.bump / 0.2) * Math.PI) * 10; ctx.fillStyle = c.used ? "#83796f" : "#f0aa3e"; roundRect(c.x,y,c.w,c.h,5); ctx.fill(); ctx.strokeStyle="rgba(74,44,21,0.45)"; ctx.lineWidth=2; ctx.strokeRect(c.x+4,y+4,c.w-8,c.h-8); ctx.fillStyle=c.used?"#b7b0a7":"#fff1a3"; ctx.font="900 19px system-ui"; ctx.textAlign="center"; ctx.fillText(c.used ? "x" : "?", c.x+16, y+23); }
function drawSpring(s) { const squash = s.pulse > 0 ? 8 * Math.sin((s.pulse / 0.2) * Math.PI) : 0; ctx.fillStyle="#4f5d75"; ctx.fillRect(s.x+2,s.y+22+squash,28,8); ctx.strokeStyle="#e9fbff"; ctx.lineWidth=4; ctx.beginPath(); ctx.moveTo(s.x+7,s.y+22+squash); ctx.lineTo(s.x+14,s.y+10+squash/2); ctx.lineTo(s.x+21,s.y+22+squash); ctx.lineTo(s.x+28,s.y+10+squash/2); ctx.stroke(); ctx.fillStyle="#16b6ce"; roundRect(s.x,s.y+squash,32,9,4); ctx.fill(); }
function drawCoin(c) { if (c.taken || c.x < cameraX - 40 || c.x > cameraX + W + 40) return; const w = Math.max(4, Math.abs(Math.cos(c.spin)) * c.r * 1.8); ctx.fillStyle="#ffd34d"; ctx.beginPath(); ctx.ellipse(c.x,c.y,w,c.r+2,0,0,Math.PI*2); ctx.fill(); ctx.fillStyle="#fff5a3"; ctx.beginPath(); ctx.ellipse(c.x-2,c.y-3,Math.max(2,w*0.35),4,0,0,Math.PI*2); ctx.fill(); }
function drawEnemy(e) { if (!e.alive && e.squish <= 0) return; if (e.x + e.w < cameraX - 80 || e.x > cameraX + W + 80) return; const h = e.alive ? e.h : e.h * 0.38; const y = e.y + (e.h - h); ctx.fillStyle="#497d55"; roundRect(e.x,y,e.w,h,8); ctx.fill(); ctx.fillStyle="#8ee07d"; ctx.fillRect(e.x+4,y+4,e.w-8,5); if (e.alive) { ctx.fillStyle="#f7fbff"; ctx.beginPath(); ctx.arc(e.x+9,y+10,4,0,Math.PI*2); ctx.arc(e.x+21,y+10,4,0,Math.PI*2); ctx.fill(); ctx.fillStyle="#111822"; ctx.fillRect(e.x+8,y+10,3,3); ctx.fillRect(e.x+20,y+10,3,3); } }
function drawFlag() { ctx.fillStyle="#f8f8ff"; ctx.fillRect(flag.x+4,flag.y,6,flag.h); ctx.fillStyle="#ff6f91"; ctx.beginPath(); ctx.moveTo(flag.x+10,flag.y+10); ctx.lineTo(flag.x+84,flag.y+34); ctx.lineTo(flag.x+10,flag.y+58); ctx.closePath(); ctx.fill(); ctx.fillStyle="#403b8f"; ctx.fillRect(flag.x-6,flag.y+flag.h-8,32,8); }
function drawPlayer() {
  if (player.invincible > 0 && Math.floor(elapsed * 18) % 2 === 0) return;
  ctx.save(); ctx.translate(player.x + player.w / 2, player.y + player.h / 2); ctx.scale(player.facing, 1); ctx.translate(-player.w / 2, -player.h / 2);
  ctx.fillStyle="#264653"; roundRect(3,8,18,20,7); ctx.fill(); ctx.fillStyle="#2ec4b6"; roundRect(1,14,22,14,5); ctx.fill(); ctx.fillStyle="#ffe08a"; ctx.fillRect(2,9,20,5); ctx.fillStyle="#f6b26b"; roundRect(5,1,15,15,7); ctx.fill(); ctx.fillStyle="#67442e"; ctx.fillRect(5,1,15,5); ctx.fillStyle="#ffffff"; ctx.beginPath(); ctx.arc(16,8,3,0,Math.PI*2); ctx.fill(); ctx.fillStyle="#111822"; ctx.fillRect(17,8,2,2); ctx.fillStyle="#ffcf56"; ctx.fillRect(0,27,10,4); ctx.fillRect(14,27,10,4); ctx.restore();
}
function drawParticles() { particles.forEach(function(p) { ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2); ctx.fill(); ctx.globalAlpha = 1; }); }
function drawFloaters() { ctx.textAlign="center"; ctx.font="800 16px system-ui"; floaters.forEach(function(f) { ctx.globalAlpha = clamp(f.life / 0.8, 0, 1); ctx.fillStyle="rgba(0,0,0,0.28)"; ctx.fillText(f.text,f.x+1,f.y+1); ctx.fillStyle=f.color; ctx.fillText(f.text,f.x,f.y); ctx.globalAlpha = 1; }); }
function drawOverlay() {
  if (state === "playing") return;
  ctx.fillStyle="rgba(8,12,20,0.42)"; ctx.fillRect(0,0,W,H); ctx.textAlign="center"; ctx.fillStyle="#ffffff"; ctx.font="900 66px system-ui";
  const title = state === "win" ? "Geschafft!" : state === "gameover" ? "Game Over" : "Cloud Hop";
  ctx.fillText(title, W / 2, 190); ctx.font="700 22px system-ui";
  const subtitle = state === "win" ? "Punkte: " + String(player.score).padStart(6, "0") : "Pfeile oder A/D bewegen, Space springt, Shift rennt";
  ctx.fillText(subtitle, W / 2, 236); ctx.font="800 19px system-ui"; ctx.fillStyle="#fff5a3"; ctx.fillText("Enter, Space oder Tippen zum Starten", W / 2, 284); ctx.font="650 15px system-ui"; ctx.fillStyle="rgba(255,255,255,0.78)"; ctx.fillText("Sammle Kristalle, springe auf Gegner und erreiche die Fahne.", W / 2, 316);
}
function roundRect(x, y, w, h, r) { const radius = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x+radius,y); ctx.arcTo(x+w,y,x+w,y+h,radius); ctx.arcTo(x+w,y+h,x,y+h,radius); ctx.arcTo(x,y+h,x,y,radius); ctx.arcTo(x,y,x+w,y,radius); ctx.closePath(); }
function loop(time) { const dt = Math.min(0.033, (time - lastTime) / 1000 || 0); lastTime = time; update(dt); draw(); requestAnimationFrame(loop); }
updateHud();
requestAnimationFrame(loop);

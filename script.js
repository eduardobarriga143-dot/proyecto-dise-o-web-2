'use strict';

/* ============ Configuración ============ */
const OLLAMA = '/ollama';
const MUNDO = 3000;
const $ = id => document.getElementById(id);
const cv = $('juego'), ctx = cv.getContext('2d');
const luzCv = document.createElement('canvas'), lctx = luzCv.getContext('2d');

const ARMAS = [
  { nombre: 'Fusil',    carga: 90, cadencia: 0.10, perd: 1, disp: 0.04, vel: 9000, recarga: 1.6 },
  { nombre: 'Escopeta', carga: 6,  cadencia: 0.40, perd: 7, disp: 0.22, vel: 900,  recarga: 2.4 }
];
const CAMINANTE = { r: 15, hp: 2,  v: 82,  dano: 14, color: '#6f8451' };
const CORREDOR  = { r: 12, hp: 1,  v: 150, dano: 10,  color: '#93a05f' };
const BRUTO     = { r: 24, hp: 12, v: 78,  dano: 32, color: '#4d5a3c' };

/* ============ Estado ============ */
let W = 0, H = 0, CX = 0, CY = 0;
let estado = 'inicio';
let jugador, zombis, balas, parts, decals, items, obst;
let tiempo, bajas, oleada, spawnT, suministroCd, shake, flash, dano;
const teclas = {};
const raton = { x: 0, y: 0, abajo: false };

function ajustar() {
  W = cv.width = luzCv.width = innerWidth;
  H = cv.height = luzCv.height = innerHeight;
  const movil = innerWidth < 760;
  const r = $('radio');
  CX = (W - (movil ? 0 : r.offsetWidth)) / 2;
  CY = (H - (movil ? r.offsetHeight : 0)) / 2;
}
addEventListener('resize', ajustar);

/* ============ Suelo (textura generada) ============ */
const suelo = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#262320';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.18)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  g.strokeStyle = 'rgba(0,0,0,.35)';
  for (let i = 0; i < 5; i++) {
    let x = Math.random() * 256, y = Math.random() * 256;
    g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 5; j++) { x += Math.random() * 40 - 20; y += Math.random() * 40 - 20; g.lineTo(x, y); }
    g.stroke();
  }
  return ctx.createPattern(c, 'repeat');
})();

/* ============ Sonido sintetizado ============ */
let ac;
function ruido(dur, vol, freq) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const n = Math.floor(ac.sampleRate * dur);
    const b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = ac.createBufferSource(); s.buffer = b;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = ac.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(ac.destination); s.start();
  } catch (e) { /* sin audio */ }
}

/* ============ Partida ============ */
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const limitar = e => { e.x = Math.max(e.r, Math.min(MUNDO - e.r, e.x)); e.y = Math.max(e.r, Math.min(MUNDO - e.r, e.y)); };

function nuevaPartida() {
  jugador = { x: MUNDO / 2, y: MUNDO / 2 + 120, r: 14, vida: 200, ang: 0, arma: 0, cd: 0, rec: 0,
              mun: [{ c: 90, r: 90 }, { c: 6, r: 24 }] };
  zombis = []; balas = []; parts = []; decals = []; items = []; obst = [];
  const colores = ['#5a3a2e', '#3d4448', '#4b4a3a', '#59402a'];
  while (obst.length < 46) {
    const h = Math.random() < 0.5, w = h ? 96 : 48, l = h ? 48 : 96;
    const x = Math.random() * (MUNDO - 200) + 100, y = Math.random() * (MUNDO - 200) + 100;
    if (Math.hypot(x - jugador.x, y - jugador.y) < 260) continue;
    obst.push({ x, y, w, h: l, c: colores[Math.floor(Math.random() * colores.length)] });
  }
  tiempo = 0; bajas = 0; oleada = 1; spawnT = 1; suministroCd = 0; shake = 0; flash = 0; dano = 0;
  estado = 'jugando';
}

function empujar(e) {
  for (const o of obst) {
    const cx = Math.max(o.x, Math.min(e.x, o.x + o.w)), cy = Math.max(o.y, Math.min(e.y, o.y + o.h));
    let dx = e.x - cx, dy = e.y - cy, d = Math.hypot(dx, dy);
    if (d < e.r) {
      if (d === 0) { dx = 1; dy = 0; d = 1; }
      const p = e.r - d; e.x += dx / d * p; e.y += dy / d * p;
    }
  }
}

function crearZombi() {
  for (let i = 0; i < 6; i++) {
    const ang = Math.random() * Math.PI * 2, d = Math.max(W, H) * 0.6 + 80;
    const x = Math.max(20, Math.min(MUNDO - 20, jugador.x + Math.cos(ang) * d));
    const y = Math.max(20, Math.min(MUNDO - 20, jugador.y + Math.sin(ang) * d));
    if (Math.hypot(x - jugador.x, y - jugador.y) < 450) continue;
    const s = Math.random();
    const tipo = oleada >= 3 && s < 0.12 ? BRUTO : (oleada >= 2 && s < 0.4 ? CORREDOR : CAMINANTE);
    zombis.push({ x, y, r: tipo.r, hp: tipo.hp, tipo, v: tipo.v * (0.85 + Math.random() * 0.3) + oleada * 3,
                  ang: 0, ataque: 0, fase: Math.random() * 9, golpe: 0 });
    return;
  }
}

function sangre(x, y, n, vel) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, v = Math.random() * vel;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vida: 0.4 + Math.random() * 0.4, c: Math.random() < 0.7 ? '#7a1712' : '#4a6a2a' });
  }
}

function herir(n) {
  jugador.vida -= n; dano = 0.5; shake += 6; ruido(0.15, 0.2, 500);
  if (jugador.vida <= 0) terminar();
}

function terminar() {
  estado = 'fin';
  const t = `${Math.floor(tiempo / 60)} min ${Math.floor(tiempo % 60)} s`;
  $('resumen').textContent = `Resististe ${t}, abatiste a ${bajas} muertos y llegaste a la oleada ${oleada}.`;
  $('fin').classList.remove('oculta');
}

function recargar() {
  const a = ARMAS[jugador.arma], m = jugador.mun[jugador.arma];
  if (jugador.rec > 0 || m.c >= a.carga || m.r <= 0) return;
  jugador.rec = a.recarga; ruido(0.12, 0.1, 1200);
}

function cambiar(i) {
  if (jugador.arma === i) return;
  jugador.arma = i; jugador.rec = 0; jugador.cd = 0.25;
}

function disparar() {
  const a = ARMAS[jugador.arma], m = jugador.mun[jugador.arma];
  m.c--; jugador.cd = a.cadencia;
  for (let i = 0; i < a.perd; i++) {
    const ang = jugador.ang + (Math.random() - 0.5) * a.disp * 2;
    balas.push({ x: jugador.x + Math.cos(jugador.ang) * 26, y: jugador.y + Math.sin(jugador.ang) * 26,
                 vx: Math.cos(ang) * a.vel, vy: Math.sin(ang) * a.vel, vida: 0.7 });
  }
  flash = 0.06; shake = Math.min(9, shake + (a.perd > 1 ? 7 : 2));
  ruido(a.perd > 1 ? 0.22 : 0.1, a.perd > 1 ? 0.35 : 0.22, a.perd > 1 ? 1800 : 3000);
}

function soltar(z) {
  if (Math.random() > 0.14) return;
  items.push({ tipo: Math.random() < 0.65 ? 'municion' : 'botiquin', x: z.x, y: z.y });
}

function recoger(it) {
  if (it.tipo === 'municion') { jugador.mun[0].r += 30; jugador.mun[1].r += 12; }
  else jugador.vida = Math.min(100, jugador.vida + 40);
  ruido(0.08, 0.12, 2500);
}

/* ============ Actualización ============ */
function actualizar(dt) {
  tiempo += dt; oleada = 1 + Math.floor(tiempo / 30);
  suministroCd = Math.max(0, suministroCd - dt);
  flash -= dt; dano -= dt; shake *= 0.85;

  const mx = (teclas.KeyD || teclas.ArrowRight ? 1 : 0) - (teclas.KeyA || teclas.ArrowLeft ? 1 : 0);
  const my = (teclas.KeyS || teclas.ArrowDown ? 1 : 0) - (teclas.KeyW || teclas.ArrowUp ? 1 : 0);
  if (mx || my) { const l = Math.hypot(mx, my); jugador.x += mx / l * 190 * dt; jugador.y += my / l * 190 * dt; }
  limitar(jugador); empujar(jugador);
  jugador.ang = Math.atan2(raton.y - CY, raton.x - CX);

  const a = ARMAS[jugador.arma], m = jugador.mun[jugador.arma];
  jugador.cd -= dt;
  if (jugador.rec > 0) {
    jugador.rec -= dt;
    if (jugador.rec <= 0) { const n = Math.min(a.carga - m.c, m.r); m.c += n; m.r -= n; }
  } else if (raton.abajo && jugador.cd <= 0) {
    if (m.c > 0) disparar(); else recargar();
  }

  spawnT -= dt;
  if (spawnT <= 0 && zombis.length < 330) { spawnT = Math.max(0.22, 1.5 - oleada * 0.13); crearZombi(); }

  for (const z of zombis) {
    const dx = jugador.x - z.x, dy = jugador.y - z.y, d = Math.hypot(dx, dy) || 1;
    z.ang = Math.atan2(dy, dx); z.golpe -= dt;
    const rumbo = z.ang + Math.sin(tiempo * 3 + z.fase) * 0.35;
    z.x += Math.cos(rumbo) * z.v * dt; z.y += Math.sin(rumbo) * z.v * dt;
    if (d < z.r + jugador.r + 4) {
      z.ataque -= dt;
      if (z.ataque <= 0) { z.ataque = 0.7; herir(z.tipo.dano); }
    }
  }
  for (let i = 0; i < zombis.length; i++) {
    for (let j = i + 1; j < zombis.length; j++) {
      const p = zombis[i], q = zombis[j], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy), min = p.r + q.r;
      if (d > 0 && d < min) { const k = (min - d) / 2 / d; p.x -= dx * k; p.y -= dy * k; q.x += dx * k; q.y += dy * k; }
    }
  }
  for (const z of zombis) { limitar(z); empujar(z); }

  for (const b of balas) {
    for (let s = 0; s < 3 && b.vida > 0; s++) {
      b.x += b.vx * dt / 3; b.y += b.vy * dt / 3;
      if (obst.some(o => b.x > o.x && b.x < o.x + o.w && b.y > o.y && b.y < o.y + o.h)) { b.vida = 0; break; }
      for (const z of zombis) {
        if (z.hp > 0 && Math.hypot(b.x - z.x, b.y - z.y) < z.r) {
          z.hp--; z.golpe = 0.08; b.vida = 0; sangre(b.x, b.y, 5, 140);
          z.x += Math.cos(Math.atan2(b.vy, b.vx)) * 5; z.y += Math.sin(Math.atan2(b.vy, b.vx)) * 5;
          if (z.hp <= 0) {
            bajas++; sangre(z.x, z.y, 16, 220); soltar(z);
            decals.push({ x: z.x, y: z.y, r: z.r * (0.8 + Math.random() * 0.6) });
            if (decals.length > 150) decals.shift();
          }
          break;
        }
      }
    }
    b.vida -= dt;
  }
  balas = balas.filter(b => b.vida > 0);
  zombis = zombis.filter(z => z.hp > 0);

  for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.vida -= dt; }
  parts = parts.filter(p => p.vida > 0);

  items = items.filter(it => {
    if (dist(it, jugador) < 30) { recoger(it); return false; }
    return true;
  });
}

/* ============ Dibujo ============ */
function dibujar() {
  const ox = (Math.random() - 0.5) * shake, oy = (Math.random() - 0.5) * shake;
  const camX = jugador.x - CX + ox * -1, camY = jugador.y - CY + oy * -1;
  const mundo = fn => { ctx.save(); ctx.translate(-camX, -camY); fn(); ctx.restore(); };

  ctx.fillStyle = '#0d0c0b'; ctx.fillRect(0, 0, W, H);

  mundo(() => {
    ctx.fillStyle = suelo; ctx.fillRect(0, 0, MUNDO, MUNDO);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(MUNDO / 2 - 110, 0, 220, MUNDO); ctx.fillRect(0, MUNDO / 2 - 110, MUNDO, 220);
    ctx.strokeStyle = 'rgba(176,140,40,.45)'; ctx.lineWidth = 4; ctx.setLineDash([46, 40]);
    ctx.beginPath(); ctx.moveTo(MUNDO / 2, 0); ctx.lineTo(MUNDO / 2, MUNDO); ctx.moveTo(0, MUNDO / 2); ctx.lineTo(MUNDO, MUNDO / 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#3a1512'; ctx.lineWidth = 10; ctx.strokeRect(0, 0, MUNDO, MUNDO);

    for (const d of decals) { ctx.fillStyle = 'rgba(70,12,10,.55)'; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 7); ctx.fill(); }
    for (const o of obst) {
      ctx.fillStyle = '#0a0908'; ctx.fillRect(o.x + 4, o.y + 4, o.w, o.h);
      ctx.fillStyle = o.c; ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(o.x + 9, o.y + 9, o.w - 18, o.h - 18);
    }
    for (const z of zombis) dibujarZombi(z);
    dibujarJugador();
    ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 2;
    for (const b of balas) { ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.02, b.y - b.vy * 0.02); ctx.stroke(); }
    for (const p of parts) { ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, 3, 3); }
  });

  oscuridad(camX, camY);

  // Cosas que se ven aun en la oscuridad: ojos y suministros
  mundo(() => {
    const pulso = 0.6 + Math.sin(tiempo * 6) * 0.4;
    for (const it of items) {
      const col = it.tipo === 'municion' ? '#e3a72f' : '#8aa352';
      ctx.globalAlpha = 0.25 * pulso; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(it.x, it.y, 22, 0, 7); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.fillRect(it.x - 7, it.y - 7, 14, 14);
      ctx.fillStyle = '#15130f';
      if (it.tipo === 'municion') ctx.fillRect(it.x - 2, it.y - 5, 4, 10);
      else { ctx.fillRect(it.x - 5, it.y - 1.5, 10, 3); ctx.fillRect(it.x - 1.5, it.y - 5, 3, 10); }
    }
    ctx.fillStyle = '#ff3b2a';
    for (const z of zombis) {
      if (dist(z, jugador) > 700) continue;
      const nx = Math.cos(z.ang + 1.57), ny = Math.sin(z.ang + 1.57), f = z.r * 0.6;
      for (const s of [-1, 1]) ctx.fillRect(z.x + Math.cos(z.ang) * f + nx * s * z.r * 0.3 - 1, z.y + Math.sin(z.ang) * f + ny * s * z.r * 0.3 - 1, 2.5, 2.5);
    }
  });

  if (dano > 0) {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, 'rgba(143,29,29,0)'); g.addColorStop(1, `rgba(143,29,29,${Math.min(0.7, dano)})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  actualizarHud();
}

function dibujarZombi(z) {
  ctx.save(); ctx.translate(z.x, z.y); ctx.rotate(z.ang);
  const col = z.golpe > 0 ? '#e8e2cf' : z.tipo.color;
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(z.r * 0.9, z.r * 0.7, z.r * 0.3, 0, 7); ctx.arc(z.r * 0.9, -z.r * 0.7, z.r * 0.3, 0, 7); ctx.fill();
  ctx.fillStyle = z.golpe > 0 ? '#fff' : '#3a2f27';
  ctx.beginPath(); ctx.arc(0, 0, z.r, 0, 7); ctx.fill();
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(z.r * 0.12, 0, z.r * 0.58, 0, 7); ctx.fill();
  ctx.restore();
}

function dibujarJugador() {
  const j = jugador;
  ctx.save(); ctx.translate(j.x, j.y); ctx.rotate(j.ang);
  const larga = j.arma === 0;
  ctx.fillStyle = '#c9a27e';
  ctx.beginPath(); ctx.arc(14, 8, 4.5, 0, 7); ctx.arc(22, -3, 4.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#17150f'; ctx.fillRect(8, -3, larga ? 30 : 26, larga ? 6 : 8);
  ctx.fillStyle = '#6b5d3f'; ctx.beginPath(); ctx.arc(0, 0, j.r, 0, 7); ctx.fill();
  ctx.fillStyle = '#2c2a26'; ctx.beginPath(); ctx.arc(1, 0, 8, 0, 7); ctx.fill();
  if (flash > 0) {
    ctx.fillStyle = '#ffd98a'; ctx.beginPath(); ctx.moveTo(38, 0); ctx.lineTo(54, -7); ctx.lineTo(50, 0); ctx.lineTo(54, 7); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function oscuridad(camX, camY) {
  const px = jugador.x - camX, py = jugador.y - camY;
  lctx.globalCompositeOperation = 'source-over';
  lctx.clearRect(0, 0, W, H);
  lctx.fillStyle = 'rgba(5,5,6,.88)'; lctx.fillRect(0, 0, W, H);
  lctx.globalCompositeOperation = 'destination-out';
  const luz = (radio, alpha, cono) => {
    const g = lctx.createRadialGradient(px, py, 10, px, py, radio);
    g.addColorStop(0, `rgba(0,0,0,${alpha})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = g; lctx.beginPath();
    if (cono) { lctx.moveTo(px, py); lctx.arc(px, py, radio, jugador.ang - cono, jugador.ang + cono); lctx.closePath(); }
    else lctx.arc(px, py, radio, 0, 7);
    lctx.fill();
  };
  luz(170, 0.95); luz(580, 0.45, 0.42); luz(580, 0.5, 0.22);
  if (flash > 0) luz(320, 0.8);
  ctx.drawImage(luzCv, 0, 0);
}

function actualizarHud() {
  const m = jugador.mun[jugador.arma];
  $('vida').style.width = Math.max(0, jugador.vida) + '%';
  $('arma').textContent = ARMAS[jugador.arma].nombre;
  $('mun').textContent = `${m.c} / ${m.r}` + (jugador.rec > 0 ? '  recargando' : '');
  $('oleada').textContent = oleada; $('bajas').textContent = bajas;
  $('suministro').textContent = suministroCd > 0 ? `Suministros en ${Math.ceil(suministroCd)} s` : 'Suministros listos';
}

/* ============ Controles ============ */
addEventListener('keydown', e => {
  const entrada = $('entrada');
  if (document.activeElement === entrada) { if (e.code === 'Escape') entrada.blur(); return; }
  if (e.code === 'Enter' || e.code === 'KeyT') { e.preventDefault(); entrada.focus(); return; }
  teclas[e.code] = true;
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (estado !== 'jugando') return;
  if (e.code === 'KeyR') recargar();
  if (e.code === 'Digit1') cambiar(0);
  if (e.code === 'Digit2') cambiar(1);
});
addEventListener('keyup', e => { teclas[e.code] = false; });
addEventListener('mousemove', e => { raton.x = e.clientX; raton.y = e.clientY; });
addEventListener('mouseup', () => { raton.abajo = false; });
cv.addEventListener('mousedown', e => { if (e.button === 0) { raton.abajo = true; $('entrada').blur(); } });
cv.addEventListener('contextmenu', e => e.preventDefault());
$('entrada').addEventListener('focus', () => { for (const k in teclas) teclas[k] = false; raton.abajo = false; });

$('comenzar').addEventListener('click', () => { $('inicio').classList.add('oculta'); nuevaPartida(); ruido(0.05, 0, 1000); });
$('reintentar').addEventListener('click', () => { $('fin').classList.add('oculta'); nuevaPartida(); });

/* ============ Radio con Ollama ============ */
const historial = [];
let ocupado = false;

const SISTEMA = 'Eres Base Alfa, el operador de radio de un campamento de supervivientes durante un apocalipsis zombi. ' +
  'Hablas por radio con un superviviente que está solo en el campo. Responde SIEMPRE en español, en un máximo de 2 o 3 frases cortas, ' +
  'con jerga de radio (copiado, cambio, cambio y fuera). Da consejos tácticos concretos usando el estado que recibes: munición, vida, ' +
  'y de dónde vienen los muertos. No inventes datos que no estén en el estado. Si el superviviente está en apuros o pide munición o ' +
  'botiquín, puedes enviarle suministros añadiendo al final, exactamente, la etiqueta [SUMINISTROS], pero solo si el estado dice ' +
  'que están disponibles. Nunca salgas del personaje.';

function burbuja(clase, texto) {
  const p = document.createElement('p');
  p.className = clase; p.textContent = texto;
  $('mensajes').append(p); $('mensajes').scrollTop = 1e9;
  return p;
}

function rumbo(ang) {
  const pts = ['este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste', 'norte', 'noreste'];
  const t = Math.PI * 2;
  return pts[Math.round((((ang % t) + t) % t) / (Math.PI / 4)) % 8];
}

function estadoActual() {
  const a = ARMAS[jugador.arma], m = jugador.mun[jugador.arma];
  const cerca = zombis.filter(z => dist(z, jugador) < 450);
  let masCercano = null;
  for (const z of zombis) if (!masCercano || dist(z, jugador) < dist(masCercano, jugador)) masCercano = z;
  const dir = masCercano ? `el más cercano viene del ${rumbo(Math.atan2(masCercano.y - jugador.y, masCercano.x - jugador.x))}` : 'no se ve ninguno';
  return `Estado del superviviente: vida ${Math.max(0, Math.round(jugador.vida))} de 100; arma ${a.nombre} con ${m.c} balas en el cargador y ${m.r} de reserva; ` +
    `oleada ${oleada}; muertos a menos de 450 pasos: ${cerca.length} (${dir}). ` +
    (suministroCd > 0 ? `Suministros NO disponibles (faltan ${Math.ceil(suministroCd)} s).` : 'Suministros disponibles.');
}

function enviarSuministros() {
  if (estado !== 'jugando') return;
  if (suministroCd > 0) { burbuja('sistema', `Base Alfa no puede enviar otro paquete todavía (${Math.ceil(suministroCd)} s).`); return; }
  suministroCd = 45;
  for (let i = 0; i < 3; i++) {
    const a = Math.random() * 6.283;
    items.push({ tipo: i < 2 ? 'municion' : 'botiquin', x: jugador.x + Math.cos(a) * 70, y: jugador.y + Math.sin(a) * 70 });
  }
  burbuja('sistema', 'Paquete de suministros lanzado junto a tu posición.');
}

function limpiar(t) {
  return t.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/\[SUMINISTROS\]/g, '').replace(/\[[A-Z]*$/, '').trim();
}

async function cargarModelos() {
  const sel = $('modelo');
  try {
    const r = await fetch(OLLAMA + '/api/tags');
    const d = await r.json();
    sel.innerHTML = '';
    for (const m of d.models) sel.append(new Option(m.name, m.name));
    if (!d.models.length) { sel.append(new Option('sin modelos', '')); throw new Error('sin modelos'); }
    $('luz').className = '';
  } catch (e) {
    $('luz').className = 'apagada';
    if (!sel.options.length) sel.append(new Option('sin modelos', ''));
  }
}

async function transmitir(texto) {
  ocupado = true;
  burbuja('yo', texto); ruido(0.25, 0.1, 3500);
  const modelo = $('modelo').value;
  if (!modelo) {
    burbuja('sistema', 'Sin señal. Abre Ollama (ollama serve), descarga un modelo y vuelve a intentarlo.');
    await cargarModelos(); ocupado = false; return;
  }
  historial.push({ role: 'user', content: texto });
  const mensajes = [{ role: 'system', content: SISTEMA + '\n\n' + estadoActual() }, ...historial.slice(-8)];
  const b = burbuja('base', '…');
  $('luz').className = 'recibiendo';
  let acum = '';
  try {
    const r = await fetch(OLLAMA + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelo, messages: mensajes, stream: true, think: false, options: { temperature: 0.8, num_predict: 140 } })
    });
    if (!r.ok) throw new Error(await r.text());
    const rd = r.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lineas = buf.split('\n'); buf = lineas.pop();
      for (const l of lineas) {
        if (!l.trim()) continue;
        const j = JSON.parse(l);
        if (j.message && j.message.content) { acum += j.message.content; b.textContent = limpiar(acum) || '…'; }
      }
      $('mensajes').scrollTop = 1e9;
    }
    historial.push({ role: 'assistant', content: limpiar(acum) });
    ruido(0.2, 0.08, 3000);
    if (acum.includes('[SUMINISTROS]')) enviarSuministros();
    $('luz').className = '';
  } catch (e) {
    b.remove();
    burbuja('sistema', 'Se perdió la señal con Ollama. Comprueba que esté abierto en localhost:11434 y que acepte este origen (variable OLLAMA_ORIGINS).');
    historial.pop();
    $('luz').className = 'apagada';
    cargarModelos();
  }
  ocupado = false;
}

$('radio-form').addEventListener('submit', e => {
  e.preventDefault();
  const t = $('entrada').value.trim();
  if (!t || ocupado) return;
  $('entrada').value = '';
  $('entrada').blur();
  transmitir(t);
});

/* ============ Arranque ============ */
ajustar();
nuevaPartida();
estado = 'inicio';
burbuja('sistema', 'Canal abierto. Habla con Base Alfa cuando necesites ayuda.');
cargarModelos();
let ultimo = performance.now();
function bucle(t) {
  const dt = Math.min(0.05, (t - ultimo) / 1000); ultimo = t;
  if (estado === 'jugando') actualizar(dt);
  dibujar();
  requestAnimationFrame(bucle);
}
requestAnimationFrame(bucle);

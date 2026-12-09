'use strict';
/*
 * TRIVIA TÉCNICA AMMANN — servidor en tiempo real
 * Express sirve las pantallas; Socket.IO (WebSockets) sincroniza la partida.
 * Toda la lógica del juego (timer, respuestas, puntajes, ranking) vive acá:
 * los celulares sólo envían su elección y nunca reciben la respuesta correcta
 * antes de que termine el tiempo.
 */
const path = require('path');
const http = require('http');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const QUESTIONS = require('./questions');

// ---------- Configuración ----------
const PORT = Number(process.env.PORT) || 3000;
// URL pública fija (opcional). En Render se completa sola con RENDER_EXTERNAL_URL.
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
// PIN opcional para que sólo el presentador pueda crear partidas.
const HOST_PIN = (process.env.HOST_PIN || '').trim();

const QUESTION_MS = 20000;   // tiempo para responder
const INTRO_MS = 4000;       // "Pregunta X de 10" antes de mostrar las opciones
const MAX_POINTS = 1000;     // puntaje máximo por respuesta correcta
const ANSWER_GRACE_MS = 400; // tolerancia de red al cierre
const MAX_PLAYERS = 300;
const GAME_TTL_MS = 8 * 60 * 60 * 1000;

/**
 * Puntaje: proporcional al tiempo restante.
 *   puntos = 1000 × (tiempo restante / 20 s)   si la respuesta es correcta
 *   puntos = 0                                  si es incorrecta o no responde
 * El tiempo se mide en el servidor desde que se habilitan las opciones.
 */
function calcPoints(correct, elapsedMs) {
  if (!correct) return 0;
  const remaining = Math.max(0, QUESTION_MS - elapsedMs);
  return Math.round(MAX_POINTS * (remaining / QUESTION_MS));
}

// ---------- HTTP ----------
const app = express();
app.disable('x-powered-by');
const PUB = path.join(__dirname, 'public');
app.get('/', (req, res) => res.sendFile(path.join(PUB, 'host.html')));
app.get(['/jugar', '/j'], (req, res) => res.sendFile(path.join(PUB, 'play.html')));
app.get('/api/config', (req, res) =>
  res.json({ pinRequired: !!HOST_PIN, questionCount: QUESTIONS.length, questionSeconds: QUESTION_MS / 1000 })
);
app.get('/health', (req, res) => res.send('ok'));
app.use(express.static(PUB, { maxAge: '1h' }));

const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });

// ---------- Utilidades ----------
function lanIp() {
  const cands = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if ((a.family !== 'IPv4' && a.family !== 4) || a.internal) continue;
      let score = 0;
      if (/^192\.168\./.test(a.address)) score += 3;
      else if (/^10\./.test(a.address)) score += 2;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(a.address)) score += 1;
      if (/vethernet|virtual|vmware|vbox|hyper-v|wsl|docker|tailscale|zerotier|loopback/i.test(name)) score -= 5;
      cands.push({ address: a.address, score });
    }
  }
  cands.sort((x, y) => y.score - x.score);
  return cands.length ? cands[0].address : null;
}

// Dirección que van a usar los celulares (la del QR).
function baseUrlFor(socket) {
  if (PUBLIC_URL) return PUBLIC_URL;
  const h = socket.handshake.headers;
  const proto = (h['x-forwarded-proto'] || '').split(',')[0].trim() || (socket.handshake.secure ? 'https' : 'http');
  let host = (h['x-forwarded-host'] || h.host || `localhost:${PORT}`).split(',')[0].trim();
  const hostname = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  if (['localhost', '127.0.0.1', '::1'].includes(hostname)) {
    // El presentador abrió desde esta PC: el QR tiene que apuntar a la IP de la red local.
    const ip = lanIp();
    const port = (host.match(/:(\d+)$/) || [])[1];
    if (ip) host = ip + (port ? ':' + port : '');
  }
  return `${proto}://${host}`;
}

const games = new Map(); // code -> game
const newToken = () => crypto.randomBytes(16).toString('hex');
function newCode() {
  let c;
  do c = String(crypto.randomInt(100000, 1000000));
  while (games.has(c));
  return c;
}
const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40);
const connectedPlayers = (g) => [...g.players.values()].filter((p) => p.connected);

function ranking(g) {
  return [...g.players.values()]
    .sort((a, b) => b.score - a.score || a.timeSum - b.timeSum || a.joinedAt - b.joinedAt)
    .map((p, i) => ({
      id: p.id,
      name: p.name,
      score: p.score,
      rank: i + 1,
      prevRank: p.prevRank,
      lastPoints: p.lastPoints,
      lastCorrect: p.lastCorrect,
      connected: p.connected,
    }));
}

function clearTimer(g) {
  if (g.timer) clearTimeout(g.timer);
  g.timer = null;
}

// ---------- Estado que ve cada pantalla ----------
function hostState(g, rank) {
  const now = Date.now();
  const q = QUESTIONS[g.qIndex];
  const s = {
    phase: g.phase,
    code: g.code,
    joinUrl: g.joinUrl,
    baseUrl: g.baseUrl,
    qrSvg: g.qrSvg,
    total: QUESTIONS.length,
    qIndex: g.qIndex,
    players: [...g.players.values()].map((p) => ({ id: p.id, name: p.name, connected: p.connected })),
    playerCount: connectedPlayers(g).length,
    answeredCount: g.answers.size,
  };
  if (q && ['intro', 'question', 'reveal'].includes(g.phase)) s.question = { text: q.text, options: q.options };
  if (g.phase === 'intro') s.remainingMs = Math.max(0, g.phaseEndsAt - now);
  if (g.phase === 'question') {
    s.remainingMs = Math.max(0, g.qEnd - now);
    s.durationMs = QUESTION_MS;
  }
  if (g.phase === 'reveal') s.reveal = g.reveal;
  if (['reveal', 'leaderboard', 'final'].includes(g.phase)) s.ranking = rank;
  return s;
}

function playerState(g, p, rank) {
  const now = Date.now();
  const q = QUESTIONS[g.qIndex];
  const s = { phase: g.phase, name: p.name, code: g.code, total: QUESTIONS.length, qIndex: g.qIndex, score: p.score };
  const me = rank.find((r) => r.id === p.id);
  s.rank = me ? me.rank : null;
  s.totalPlayers = rank.length;
  if (g.phase === 'intro') s.remainingMs = Math.max(0, g.phaseEndsAt - now);
  if (g.phase === 'question') {
    // Sin el campo "correct".
    s.question = { text: q.text, options: q.options };
    s.remainingMs = Math.max(0, g.qEnd - now);
    s.durationMs = QUESTION_MS;
    const a = g.answers.get(p.id);
    s.myAnswer = a ? a.choice : null;
  }
  if (g.phase === 'reveal' || g.phase === 'leaderboard') {
    const a = g.answers.get(p.id);
    s.result = {
      answered: !!a,
      choice: a ? a.choice : null,
      correct: !!(a && a.correct),
      points: a ? a.points : 0,
      correctIndex: q.correct,
      correctText: q.options[q.correct],
    };
  }
  if (g.phase === 'final') s.podium = rank.slice(0, 3).map((r) => ({ name: r.name, score: r.score }));
  return s;
}

function broadcast(g) {
  g.touched = Date.now();
  const rank = ranking(g);
  io.to(`host:${g.code}`).emit('host:state', hostState(g, rank));
  for (const p of g.players.values()) {
    if (p.connected && p.socketId) io.to(p.socketId).emit('player:state', playerState(g, p, rank));
  }
}

function sendAnswerCount(g) {
  io.to(`host:${g.code}`).emit('host:answers', {
    answeredCount: g.answers.size,
    playerCount: connectedPlayers(g).length,
  });
}

// ---------- Flujo del juego ----------
function startQuestion(g, idx) {
  clearTimer(g);
  g.qIndex = idx;
  g.answers = new Map();
  g.reveal = null;
  g.phase = 'intro';
  g.phaseEndsAt = Date.now() + INTRO_MS;
  g.timer = setTimeout(() => openAnswers(g), INTRO_MS);
  broadcast(g);
}

function openAnswers(g) {
  clearTimer(g);
  g.phase = 'question';
  g.qStart = Date.now();
  g.qEnd = g.qStart + QUESTION_MS;
  g.timer = setTimeout(() => endQuestion(g, 'time'), QUESTION_MS + ANSWER_GRACE_MS);
  broadcast(g);
}

function endQuestion(g, reason) {
  if (g.phase !== 'question') return;
  clearTimer(g);
  const q = QUESTIONS[g.qIndex];

  // Guardar el puesto anterior para mostrar quién sube/baja.
  ranking(g).forEach((r) => {
    g.players.get(r.id).prevRank = g.qIndex === 0 ? null : r.rank;
  });

  const counts = [0, 0, 0, 0];
  let correctCount = 0;
  let wrongCount = 0;
  for (const p of g.players.values()) {
    const a = g.answers.get(p.id);
    p.lastPoints = a ? a.points : 0;
    p.lastCorrect = !!(a && a.correct);
    if (a) {
      counts[a.choice]++;
      if (a.correct) {
        correctCount++;
        p.score += a.points;
        p.timeSum += a.elapsed;
      } else wrongCount++;
    }
  }
  const noAnswer = [...g.players.values()].filter((p) => !g.answers.has(p.id)).length;
  g.reveal = { correctIndex: q.correct, counts, correctCount, wrongCount, noAnswer, reason };
  g.phase = 'reveal';
  broadcast(g);
}

function maybeEndEarly(g) {
  if (g.phase !== 'question') return;
  const conn = connectedPlayers(g);
  if (conn.length > 0 && conn.every((p) => g.answers.has(p.id))) {
    clearTimer(g);
    g.timer = setTimeout(() => endQuestion(g, 'all'), 700);
  }
}

function resetGame(g) {
  clearTimer(g);
  for (const [id, p] of g.players) {
    if (!p.connected) {
      g.players.delete(id);
      continue;
    }
    Object.assign(p, { score: 0, timeSum: 0, prevRank: null, lastPoints: 0, lastCorrect: false });
  }
  g.phase = 'lobby';
  g.qIndex = -1;
  g.answers = new Map();
  g.reveal = null;
  broadcast(g);
}

// ---------- Sockets ----------
io.on('connection', (socket) => {
  const ack = (cb, data) => typeof cb === 'function' && cb(data);
  const hostGame = () => {
    const g = games.get(socket.data.hostOf);
    return g || null;
  };

  // ===== Presentador =====
  socket.on('host:create', async (payload, cb) => {
    try {
      if (HOST_PIN && String((payload && payload.pin) || '').trim() !== HOST_PIN) {
        return ack(cb, { ok: false, error: 'PIN incorrecto.' });
      }
      const code = newCode();
      const baseUrl = baseUrlFor(socket);
      const joinUrl = `${baseUrl}/jugar?code=${code}`;
      const qrSvg = await QRCode.toString(joinUrl, {
        type: 'svg',
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#111111', light: '#ffffff' },
      });
      const g = {
        code,
        hostToken: newToken(),
        baseUrl,
        joinUrl,
        qrSvg,
        players: new Map(),
        phase: 'lobby',
        qIndex: -1,
        answers: new Map(),
        reveal: null,
        timer: null,
        qStart: 0,
        qEnd: 0,
        phaseEndsAt: 0,
        touched: Date.now(),
      };
      games.set(code, g);
      socket.data.hostOf = code;
      socket.join(`host:${code}`);
      console.log(`[partida ${code}] creada · ingreso: ${joinUrl}`);
      ack(cb, { ok: true, code, hostToken: g.hostToken });
      broadcast(g);
    } catch (err) {
      console.error(err);
      ack(cb, { ok: false, error: 'No se pudo crear la partida.' });
    }
  });

  socket.on('host:resume', (payload, cb) => {
    const g = games.get(String((payload && payload.code) || ''));
    if (!g || g.hostToken !== (payload && payload.hostToken)) return ack(cb, { ok: false });
    socket.data.hostOf = g.code;
    socket.join(`host:${g.code}`);
    ack(cb, { ok: true });
    io.to(socket.id).emit('host:state', hostState(g, ranking(g)));
  });

  socket.on('host:start', (_, cb) => {
    const g = hostGame();
    if (!g || g.phase !== 'lobby') return ack(cb, { ok: false });
    if (connectedPlayers(g).length === 0) return ack(cb, { ok: false, error: 'Todavía no hay participantes conectados.' });
    startQuestion(g, 0);
    ack(cb, { ok: true });
  });

  socket.on('host:next', (_, cb) => {
    const g = hostGame();
    if (!g) return ack(cb, { ok: false });
    if (g.phase === 'question') endQuestion(g, 'skip');
    else if (g.phase === 'reveal') {
      g.phase = 'leaderboard';
      broadcast(g);
    } else if (g.phase === 'leaderboard') {
      if (g.qIndex + 1 < QUESTIONS.length) startQuestion(g, g.qIndex + 1);
      else {
        g.phase = 'final';
        broadcast(g);
        const top = ranking(g)[0];
        console.log(`[partida ${g.code}] finalizada · ganador: ${top ? top.name + ' (' + top.score + ')' : '-'}`);
      }
    }
    ack(cb, { ok: true });
  });

  socket.on('host:restart', (_, cb) => {
    const g = hostGame();
    if (!g) return ack(cb, { ok: false });
    resetGame(g);
    ack(cb, { ok: true });
  });

  socket.on('host:end', (_, cb) => {
    const g = hostGame();
    if (g) {
      clearTimer(g);
      for (const p of g.players.values()) if (p.socketId) io.to(p.socketId).emit('player:ended');
      games.delete(g.code);
    }
    socket.data.hostOf = null;
    ack(cb, { ok: true });
  });

  socket.on('host:kick', (payload, cb) => {
    const g = hostGame();
    const p = g && g.players.get(payload && payload.playerId);
    if (!p) return ack(cb, { ok: false });
    g.players.delete(p.id);
    g.answers.delete(p.id);
    if (p.socketId) {
      io.to(p.socketId).emit('player:kicked');
      const s = io.sockets.sockets.get(p.socketId);
      if (s) s.data.player = null;
    }
    broadcast(g);
    maybeEndEarly(g);
    ack(cb, { ok: true });
  });

  // ===== Participantes =====
  socket.on('player:join', (payload, cb) => {
    const code = String((payload && payload.code) || '').replace(/\D/g, '');
    const g = games.get(code);
    if (!g) return ack(cb, { ok: false, error: 'No existe una partida con ese código.' });
    if (g.phase === 'final') return ack(cb, { ok: false, error: 'Esta partida ya terminó.' });
    const name = cleanName(payload && payload.name);
    if (name.length < 3) return ack(cb, { ok: false, error: 'Ingresá tu nombre y apellido.' });
    if (g.players.size >= MAX_PLAYERS) return ack(cb, { ok: false, error: 'La partida está completa.' });
    const lower = name.toLocaleLowerCase('es');
    if ([...g.players.values()].some((p) => p.name.toLocaleLowerCase('es') === lower)) {
      return ack(cb, { ok: false, error: 'Ya hay alguien con ese nombre. Agregá una inicial o tu segundo nombre.' });
    }
    // Si este socket ya tenía un jugador en la partida, se reemplaza (no se duplica).
    const prev = socket.data.player;
    if (prev && prev.code === code) g.players.delete(prev.id);

    const p = {
      id: newToken().slice(0, 12),
      token: newToken(),
      name,
      score: 0,
      timeSum: 0,
      prevRank: null,
      lastPoints: 0,
      lastCorrect: false,
      socketId: socket.id,
      connected: true,
      joinedAt: Date.now(),
    };
    g.players.set(p.id, p);
    socket.data.player = { code, id: p.id };
    ack(cb, { ok: true, playerId: p.id, token: p.token, name: p.name, code });
    broadcast(g);
  });

  socket.on('player:resume', (payload, cb) => {
    const g = games.get(String((payload && payload.code) || ''));
    const p = g && g.players.get(payload && payload.playerId);
    if (!p || p.token !== (payload && payload.token)) return ack(cb, { ok: false });
    // Si estaba abierto en otra pestaña, la vieja deja de controlar al jugador.
    if (p.socketId && p.socketId !== socket.id) {
      const old = io.sockets.sockets.get(p.socketId);
      if (old) old.data.player = null;
    }
    p.socketId = socket.id;
    p.connected = true;
    socket.data.player = { code: g.code, id: p.id };
    ack(cb, { ok: true, name: p.name });
    broadcast(g);
  });

  socket.on('player:answer', (payload, cb) => {
    const ref = socket.data.player;
    const g = ref && games.get(ref.code);
    const p = g && g.players.get(ref.id);
    if (!p || p.socketId !== socket.id) return ack(cb, { ok: false, error: 'Sesión no válida.' });
    if (g.phase !== 'question') return ack(cb, { ok: false, error: 'La pregunta no está abierta.' });
    const now = Date.now();
    if (now > g.qEnd + ANSWER_GRACE_MS) return ack(cb, { ok: false, error: 'Se terminó el tiempo.' });
    if (g.answers.has(p.id)) return ack(cb, { ok: false, error: 'Ya respondiste esta pregunta.', choice: g.answers.get(p.id).choice });
    const choice = Number(payload && payload.choice);
    if (!Number.isInteger(choice) || choice < 0 || choice > 3) return ack(cb, { ok: false, error: 'Opción inválida.' });

    const elapsed = Math.min(QUESTION_MS, Math.max(0, now - g.qStart));
    const correct = choice === QUESTIONS[g.qIndex].correct;
    g.answers.set(p.id, { choice, elapsed, correct, points: calcPoints(correct, elapsed) });
    // No se informa si es correcta hasta el final del tiempo.
    ack(cb, { ok: true, choice });
    sendAnswerCount(g);
    maybeEndEarly(g);
  });

  socket.on('player:leave', (_, cb) => {
    const ref = socket.data.player;
    const g = ref && games.get(ref.code);
    if (g && g.players.has(ref.id)) {
      g.players.delete(ref.id);
      g.answers.delete(ref.id);
      broadcast(g);
      maybeEndEarly(g);
    }
    socket.data.player = null;
    ack(cb, { ok: true });
  });

  socket.on('disconnect', () => {
    const ref = socket.data.player;
    const g = ref && games.get(ref.code);
    const p = g && g.players.get(ref.id);
    if (p && p.socketId === socket.id) {
      p.connected = false;
      broadcast(g);
      maybeEndEarly(g);
    }
  });
});

// Limpieza de partidas viejas.
setInterval(() => {
  const now = Date.now();
  for (const [code, g] of games) {
    if (now - g.touched > GAME_TTL_MS) {
      clearTimer(g);
      games.delete(code);
    }
  }
}, 10 * 60 * 1000).unref();

server.listen(PORT, () => {
  const ip = lanIp();
  console.log('\n  ================================================');
  console.log('   TRIVIA TÉCNICA AMMANN · servidor en marcha');
  console.log('  ================================================');
  console.log(`   Pantalla del presentador:  http://localhost:${PORT}`);
  if (PUBLIC_URL) console.log(`   URL pública:               ${PUBLIC_URL}`);
  else if (ip) console.log(`   Celulares (misma Wi-Fi):   http://${ip}:${PORT}/jugar`);
  console.log('  ================================================\n');
});

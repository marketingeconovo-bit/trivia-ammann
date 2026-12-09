// Prueba automática del servidor (sólo para verificar antes de la capacitación).
// Levanta el servidor en el puerto 3999, conecta un presentador y 3 celulares de prueba
// y comprueba puntajes, bloqueo de respuestas dobles y que la correcta no se filtre.
// Uso: npm test
const { spawn } = require('child_process');
const path = require('path');
const { io } = require('socket.io-client');
const QUESTIONS = require('../questions');

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const emit = (s, ev, data) => new Promise((r) => s.emit(ev, data, r));
let fails = 0;
const check = (cond, msg) => { console.log(`${cond ? '  OK ' : '  XX '} ${msg}`); if (!cond) fails++; };

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, PUBLIC_URL: '' }, stdio: 'ignore' });
  await wait(1200);
  try {
    const host = io(URL, { transports: ['websocket'] });
    let hs = null;
    host.on('host:state', (s) => (hs = s));
    const created = await emit(host, 'host:create', {});
    check(created.ok && /^\d{6}$/.test(created.code), `partida creada con código ${created.code}`);
    await wait(200);
    check(hs && hs.qrSvg.startsWith('<svg') && hs.joinUrl.includes(`/jugar?code=${created.code}`), `QR generado → ${hs.joinUrl}`);

    const names = ['Ana Gómez', 'Bruno Díaz', 'Carla Ruiz'];
    const players = [];
    for (const name of names) {
      const s = io(URL, { transports: ['websocket'] });
      const p = { s, name, states: [] };
      s.on('player:state', (st) => p.states.push(st));
      p.join = await emit(s, 'player:join', { code: created.code, name });
      players.push(p);
    }
    check(players.every((p) => p.join.ok), '3 participantes ingresaron');
    const dup = await emit(io(URL, { transports: ['websocket'] }), 'player:join', { code: created.code, name: 'ana gómez' });
    check(!dup.ok, 'nombre duplicado rechazado: ' + dup.error);
    const bad = await emit(io(URL, { transports: ['websocket'] }), 'player:join', { code: '000000', name: 'Pepe Pérez' });
    check(!bad.ok, 'código inexistente rechazado');
    await wait(200);
    check(hs.playerCount === 3, 'el presentador ve 3 conectados');

    const early = await emit(players[0].s, 'player:answer', { choice: 0 });
    check(!early.ok, 'no se puede responder antes de empezar');

    await emit(host, 'host:start', {});
    await wait(4300); // intro
    const qs = players[0].states.at(-1);
    check(qs.phase === 'question' && !('correct' in qs.question) && !JSON.stringify(qs).includes('"correct"'), 'el celular recibe la pregunta SIN la respuesta correcta');
    check(hs.phase === 'question' && !JSON.stringify(hs.question).includes('correct'), 'la pantalla del presentador tampoco la recibe durante la pregunta');

    // P1: correcta = C (2). Ana responde rápido bien, Bruno tarde bien, Carla mal.
    const c = QUESTIONS[0].correct;
    const a1 = await emit(players[0].s, 'player:answer', { choice: c });
    check(a1.ok && a1.correct === undefined && a1.points === undefined, 'el acuse de respuesta no revela si es correcta');
    const again = await emit(players[0].s, 'player:answer', { choice: (c + 1) % 4 });
    check(!again.ok, 'no se puede cambiar la respuesta: ' + again.error);
    await wait(5000);
    await emit(players[1].s, 'player:answer', { choice: c });
    await emit(players[2].s, 'player:answer', { choice: (c + 1) % 4 });
    await wait(1000); // todos respondieron → cierre anticipado
    check(hs.phase === 'reveal' && hs.reveal.reason === 'all', 'cierre automático cuando todos respondieron');
    check(hs.reveal.correctCount === 2 && hs.reveal.wrongCount === 1, `aciertos ${hs.reveal.correctCount} / errores ${hs.reveal.wrongCount}`);
    const r = Object.fromEntries(hs.ranking.map((x) => [x.name, x]));
    console.log('     puntajes P1:', hs.ranking.map((x) => `${x.name}=${x.score}`).join(', '));
    check(r['Ana Gómez'].score >= 970, 'respuesta correcta a los ~0,3 s ≈ 985 pts');
    check(r['Bruno Díaz'].score > 700 && r['Bruno Díaz'].score < 760, 'correcta a los ~5 s ≈ 750 pts (proporcional al tiempo restante)');
    check(r['Carla Ruiz'].score === 0, 'incorrecta = 0 pts');
    const pr = players[2].states.at(-1);
    check(pr.phase === 'reveal' && pr.result.correct === false && pr.result.correctIndex === c, 'el celular recibe el resultado recién al terminar');

    // P2: nadie responde → cierre por tiempo
    await emit(host, 'host:next', {}); // ranking
    await emit(host, 'host:next', {}); // pregunta 2
    await wait(4000 + 20000 + 900);
    check(hs.phase === 'reveal' && hs.reveal.reason === 'time' && hs.reveal.noAnswer === 3, 'cierre por tiempo a los 20 s');
    const late = await emit(players[0].s, 'player:answer', { choice: 1 });
    check(!late.ok, 'respuesta fuera de tiempo rechazada');

    // Resto: avanzar rápido hasta el final
    for (let q = 2; q < QUESTIONS.length; q++) {
      await emit(host, 'host:next', {});
      await emit(host, 'host:next', {});
      await wait(4100);
      for (const p of players) await emit(p.s, 'player:answer', { choice: QUESTIONS[q].correct });
      await wait(900);
    }
    await emit(host, 'host:next', {});
    await emit(host, 'host:next', {});
    await wait(300);
    check(hs.phase === 'final' && hs.ranking.length === 3, 'final con ranking completo');
    check(hs.ranking[0].name === 'Ana Gómez', `ganadora: ${hs.ranking[0].name} (${hs.ranking[0].score})`);
    const sorted = hs.ranking.every((x, i, a) => i === 0 || a[i - 1].score >= x.score);
    check(sorted, 'ranking ordenado de mayor a menor');
    console.log('     final:', hs.ranking.map((x) => `${x.rank}. ${x.name} ${x.score}`).join(' | '));

    await emit(host, 'host:restart', {});
    await wait(200);
    check(hs.phase === 'lobby' && hs.players.length === 3, 'reiniciar vuelve a la sala con los mismos participantes');
    process.exitCode = fails ? 1 : 0;
    console.log(fails ? `\n${fails} verificación(es) fallaron` : '\nTodo OK');
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    srv.kill();
    setTimeout(() => process.exit(), 100);
  }
})();

// Pantalla del PARTICIPANTE (celular).
(() => {
  const { esc, fmt, confetti, toast } = FX;
  const socket = io();
  const app = document.getElementById('app');
  const net = document.getElementById('netBanner');
  const LS = 'trivia-ammann-player';
  const SHAPES = ['▲', '◆', '●', '■'];
  const LETTERS = ['A', 'B', 'C', 'D'];
  const MEDALS = ['🥇', '🥈', '🥉'];

  const urlCode = (new URLSearchParams(location.search).get('code') || '').replace(/\D/g, '').slice(0, 6);
  let sess = read();
  if (sess && urlCode && sess.code !== urlCode) sess = null; // QR de otra partida
  let screenKey = null;
  let currentQ = null;
  let raf = null;
  let locked = false;
  let wakeLock = null;
  let finalTimer = null;

  function read() {
    try { return JSON.parse(localStorage.getItem(LS)); } catch (e) { return null; }
  }
  function save(s) {
    sess = s;
    try { s ? localStorage.setItem(LS, JSON.stringify(s)) : localStorage.removeItem(LS); } catch (e) {}
  }
  const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };

  async function keepAwake() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => (wakeLock = null));
      }
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && sess) keepAwake(); });

  function show(key, html) {
    screenKey = key;
    cancelAnimationFrame(raf);
    clearTimeout(finalTimer);
    app.innerHTML = html;
    window.scrollTo(0, 0);
  }

  // ---------- Conexión ----------
  socket.on('connect', () => {
    net.hidden = true;
    if (sess) {
      socket.emit('player:resume', sess, (res) => {
        if (!res || !res.ok) {
          save(null);
          renderJoin(urlCode ? '' : 'La partida anterior ya no está disponible.');
        }
      });
    } else if (screenKey !== 'join') renderJoin();
  });
  socket.on('disconnect', () => { net.hidden = false; });
  socket.on('player:state', onState);
  socket.on('player:kicked', () => {
    save(null);
    renderMsg('🚫', 'Saliste de la partida', 'El presentador te quitó de la partida.', true);
  });
  socket.on('player:ended', () => {
    save(null);
    renderMsg('🏁', 'La partida terminó', '¡Gracias por participar!', true);
  });

  function onState(s) {
    const key = s.phase + ':' + s.qIndex;
    if (s.phase === 'question') {
      currentQ = s.question;
      if (s.myAnswer !== null && s.myAnswer !== undefined) {
        if (screenKey !== 'sent:' + s.qIndex) renderSent(s.myAnswer, s);
        return;
      }
      if (screenKey === key || screenKey === 'timeup:' + s.qIndex) return;
      return renderQuestion(s);
    }
    if (key === screenKey) {
      if (s.phase === 'lobby') { const n = document.getElementById('meName'); if (n) n.textContent = s.name; }
      return;
    }
    switch (s.phase) {
      case 'lobby': return renderWait(s);
      case 'intro': return renderIntro(s);
      case 'reveal': return renderResult(s, true);
      case 'leaderboard': return renderResult(s, screenKey !== 'reveal:' + s.qIndex);
      case 'final': return renderFinal(s);
    }
  }

  // ---------- Ingreso ----------
  function renderJoin(err) {
    show('join', `
      <section class="p-screen join">
        <img class="p-logo" src="/img/ammann-logo.svg" alt="AMMANN">
        <h1 class="p-title">TRIVIA TÉCNICA <span>AMMANN</span></h1>
        <p class="p-sub">¿Cuánto sabés sobre nuestras plantas?</p>
        <form id="joinForm" class="p-form" autocomplete="off" novalidate>
          <label>Código de la partida
            <input id="code" class="field code-field" inputmode="numeric" maxlength="6" placeholder="000000" value="${esc(urlCode || (sess && sess.code) || '')}">
          </label>
          <label>Nombre y apellido
            <input id="name" class="field" maxlength="40" placeholder="Ej: Juan Pérez" autocapitalize="words" enterkeyhint="go">
          </label>
          <div class="p-error" id="err">${esc(err || '')}</div>
          <button id="joinBtn" class="btn btn-yellow btn-xl btn-block" type="submit">ENTRAR ▶</button>
        </form>
        <p class="p-hint">No hace falta registrarse ni descargar nada.</p>
      </section>`);
    const codeEl = document.getElementById('code');
    const nameEl = document.getElementById('name');
    const errEl = document.getElementById('err');
    (urlCode ? nameEl : codeEl).focus();
    codeEl.addEventListener('input', () => { codeEl.value = codeEl.value.replace(/\D/g, '').slice(0, 6); });
    document.getElementById('joinForm').onsubmit = (e) => {
      e.preventDefault();
      Sound.unlock();
      const code = codeEl.value.trim();
      const name = nameEl.value.replace(/\s+/g, ' ').trim();
      if (!/^\d{6}$/.test(code)) return (errEl.textContent = 'El código tiene 6 números. Lo ves en la pantalla principal.');
      if (name.length < 3 || !name.includes(' ')) return (errEl.textContent = 'Escribí tu nombre y apellido.');
      errEl.textContent = '';
      const btn = document.getElementById('joinBtn');
      btn.disabled = true;
      socket.emit('player:join', { code, name }, (res) => {
        btn.disabled = false;
        if (!res || !res.ok) return (errEl.textContent = (res && res.error) || 'No se pudo ingresar. Probá de nuevo.');
        save({ code: res.code, playerId: res.playerId, token: res.token, name: res.name });
        Sound.sent();
        vibrate(40);
        keepAwake();
        history.replaceState(null, '', '/jugar?code=' + res.code);
      });
    };
  }

  // ---------- Sala de espera ----------
  function renderWait(s) {
    show(s.phase + ':' + s.qIndex, `
      <section class="p-screen wait">
        <div class="p-check">✔</div>
        <h2>¡Ya estás adentro!</h2>
        <div class="p-name" id="meName">${esc(s.name)}</div>
        <p>Mirá la pantalla principal.<br>La trivia empieza en breve.</p>
        <div class="loader"><i></i><i></i><i></i></div>
        <button id="leaveBtn" class="link-btn">¿No sos vos? Cambiar nombre</button>
      </section>`);
    document.getElementById('leaveBtn').onclick = () => {
      socket.emit('player:leave', {}, () => { save(null); renderJoin(); });
    };
  }

  // ---------- Intro ----------
  function renderIntro(s) {
    show(s.phase + ':' + s.qIndex, `
      <section class="p-screen pintro">
        <div class="pintro-num">PREGUNTA <b>${s.qIndex + 1}</b><span>de ${s.total}</span></div>
        <p class="pintro-ready">¡Preparate!</p>
        <div class="intro-bar"><i style="animation-duration:${s.remainingMs}ms"></i></div>
      </section>`);
    Sound.whoosh();
  }

  // ---------- Pregunta ----------
  function renderQuestion(s) {
    locked = false;
    show(s.phase + ':' + s.qIndex, `
      <section class="p-screen pq">
        <div class="pq-top"><span>Pregunta <b>${s.qIndex + 1}</b>/${s.total}</span><span class="pq-sec" id="psec">${Math.ceil(s.remainingMs / 1000)}</span></div>
        <div class="pq-bar"><i id="pbar"></i></div>
        <div class="pq-text">${esc(s.question.text)}</div>
        <div class="pq-grid" id="pgrid">
          ${s.question.options.map((t, i) => `
            <button class="pbtn opt-${i}" data-i="${i}">
              <span class="opt-shape">${SHAPES[i]}</span>
              <span class="pbtn-letter">${LETTERS[i]}</span>
              <span class="pbtn-text">${esc(t)}</span>
            </button>`).join('')}
        </div>
      </section>`);
    const qIndex = s.qIndex;
    document.querySelectorAll('.pbtn').forEach((b) => {
      b.onclick = () => {
        if (locked) return;
        locked = true;
        const choice = Number(b.dataset.i);
        document.getElementById('pgrid').classList.add('locked');
        b.classList.add('chosen');
        Sound.tap();
        vibrate(35);
        socket.emit('player:answer', { choice }, (res) => {
          if (res && res.ok) return setTimeout(() => renderSent(choice, s), 220);
          if (res && res.choice !== undefined) return renderSent(res.choice, s);
          if (res && /tiempo/i.test(res.error || '')) return renderTimeUp(qIndex);
          toast((res && res.error) || 'No se pudo enviar la respuesta.');
        });
      };
    });
    // Temporizador local (el cierre real lo decide el servidor).
    const sec = document.getElementById('psec');
    const bar = document.getElementById('pbar');
    const endAt = performance.now() + s.remainingMs;
    let last = null;
    const loop = () => {
      const left = Math.max(0, endAt - performance.now());
      bar.style.transform = `scaleX(${left / s.durationMs})`;
      const n = Math.ceil(left / 1000);
      if (n !== last) {
        last = n;
        sec.textContent = n;
        sec.classList.toggle('urgent', n <= 5);
        bar.classList.toggle('urgent', n <= 5);
      }
      if (left > 0) raf = requestAnimationFrame(loop);
      else if (!locked) {
        locked = true;
        renderTimeUp(qIndex);
      }
    };
    loop();
  }

  function renderSent(choice, s) {
    const q = currentQ || (s && s.question);
    show('sent:' + s.qIndex, `
      <section class="p-screen sent">
        <div class="sent-chip opt-${choice}"><span>${SHAPES[choice]}</span></div>
        <h2>¡Respuesta enviada!</h2>
        <p>Elegiste <b>${LETTERS[choice]}${q ? '. ' + esc(q.options[choice]) : ''}</b></p>
        <p class="muted">Ya no se puede cambiar. Esperá a que termine el tiempo…</p>
        <div class="loader"><i></i><i></i><i></i></div>
      </section>`);
    Sound.sent();
  }

  function renderTimeUp(qIndex) {
    show('timeup:' + qIndex, `
      <section class="p-screen timeup">
        <div class="res-icon">⏱</div>
        <h2>¡Se terminó el tiempo!</h2>
        <p class="muted">No llegaste a responder esta pregunta.</p>
      </section>`);
    Sound.timeUp();
    vibrate([60, 40, 60]);
  }

  // ---------- Resultado ----------
  function renderResult(s, withFx) {
    const r = s.result;
    const cls = r.correct ? 'ok' : r.answered ? 'bad' : 'none';
    show(s.phase + ':' + s.qIndex, `
      <section class="p-screen result ${cls}">
        <div class="res-icon">${r.correct ? '✔' : r.answered ? '✖' : '⏱'}</div>
        <h2>${r.correct ? '¡CORRECTA!' : r.answered ? 'INCORRECTA' : 'SIN RESPUESTA'}</h2>
        <div class="res-points">+${fmt(r.points)} <small>pts</small></div>
        ${r.correct ? '' : `<div class="res-correct"><small>La respuesta correcta era</small><b>${LETTERS[r.correctIndex]}. ${esc(r.correctText)}</b></div>`}
        <div class="res-foot">
          <div><small>Puntaje total</small><b>${fmt(s.score)}</b></div>
          <div><small>Puesto</small><b>${s.rank}°<span> de ${s.totalPlayers}</span></b></div>
        </div>
        ${s.phase === 'leaderboard' ? '<p class="muted">Mirá el ranking en la pantalla principal 👀</p>' : ''}
      </section>`);
    if (!withFx) return;
    if (r.correct) {
      Sound.correct();
      vibrate(80);
      confetti(70, { colors: ['#FFC20E', '#FFFFFF', '#1FA35B'] });
    } else {
      Sound.wrong();
      vibrate([90, 60, 90]);
    }
  }

  // ---------- Final ----------
  function renderFinal(s) {
    // Primero se deja ver el podio en la pantalla grande, después se muestra el resultado propio.
    show(s.phase + ':' + s.qIndex, `
      <section class="p-screen pwait-podium">
        <div class="res-icon">🏆</div>
        <h2>¡Trivia terminada!</h2>
        <p>Mirá la pantalla principal:<br>se revela el podio…</p>
        <div class="loader"><i></i><i></i><i></i></div>
      </section>`);
    finalTimer = setTimeout(() => {
      const top = s.rank <= 3;
      app.innerHTML = `
        <section class="p-screen pfinal ${top ? 'is-top' : ''} ${s.rank === 1 ? 'is-winner' : ''}">
          <div class="pf-medal">${top ? MEDALS[s.rank - 1] : '🏁'}</div>
          <h2>${s.rank === 1 ? '¡GANASTE!' : top ? '¡Estás en el podio!' : '¡Buen trabajo!'}</h2>
          <div class="pf-rank">Puesto <b>${s.rank}°</b> de ${s.totalPlayers}</div>
          <div class="pf-score"><b>${fmt(s.score)}</b> puntos</div>
          <ol class="pf-podium">
            ${(s.podium || []).map((p, i) => `<li><span>${MEDALS[i]}</span><span class="name">${esc(p.name)}</span><span>${fmt(p.score)}</span></li>`).join('')}
          </ol>
          <p class="muted">¡Gracias por participar de la capacitación!</p>
        </section>`;
      if (top) {
        Sound.fanfare();
        confetti(s.rank === 1 ? 200 : 110);
        vibrate([100, 50, 100, 50, 200]);
      } else Sound.rankUp();
    }, 4600);
  }

  function renderMsg(icon, title, text, rejoin) {
    show('msg', `
      <section class="p-screen msg">
        <div class="res-icon">${icon}</div>
        <h2>${esc(title)}</h2>
        <p class="muted">${esc(text)}</p>
        ${rejoin ? '<button id="againBtn" class="btn btn-yellow btn-lg">Volver a ingresar</button>' : ''}
      </section>`);
    const b = document.getElementById('againBtn');
    if (b) b.onclick = () => renderJoin();
  }
})();

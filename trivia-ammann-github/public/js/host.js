// Pantalla del PRESENTADOR (TV / proyector / computadora).
(() => {
  const { esc, fmt, countUp, confetti, toast, initials } = FX;
  const socket = io();
  const app = document.getElementById('app');
  const overlay = document.getElementById('overlay');
  const LS = 'trivia-ammann-host';
  const SHAPES = ['▲', '◆', '●', '■'];
  const LETTERS = ['A', 'B', 'C', 'D'];

  let session = readSession(); // { code, hostToken }
  let config = null;
  let state = null;
  let screenKey = null;
  let raf = null;
  let pendingTimer = null;
  let finalTimers = [];

  function readSession() {
    try { return JSON.parse(localStorage.getItem(LS)); } catch (e) { return null; }
  }
  function saveSession(s) {
    session = s;
    try { s ? localStorage.setItem(LS, JSON.stringify(s)) : localStorage.removeItem(LS); } catch (e) {}
  }
  const codeFmt = (c) => String(c).replace(/^(\d{3})(\d{3})$/, '$1 $2');

  // ---------- Barra superior ----------
  const muteBtn = document.getElementById('muteBtn');
  const paintMute = () => (muteBtn.textContent = Sound.isMuted() ? '🔇' : '🔊');
  paintMute();
  muteBtn.onclick = () => { Sound.setMuted(!Sound.isMuted()); paintMute(); };
  document.getElementById('fsBtn').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
  };
  const codePill = document.getElementById('codePill');
  const connDot = document.getElementById('connDot');

  // Control remoto / teclado: Espacio, Enter, → o AvPág activan el botón principal.
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea')) return;
    if ([' ', 'Enter', 'ArrowRight', 'PageDown'].includes(e.key)) {
      const b = app.querySelector('[data-primary]:not(:disabled)');
      if (b) { e.preventDefault(); b.click(); }
    }
  });

  // ---------- Conexión ----------
  fetch('/api/config')
    .then((r) => r.json())
    .catch(() => ({}))
    .then((c) => {
      config = c;
      if (!session && !state) renderHome();
    });

  socket.on('connect', () => {
    connDot.classList.add('on');
    if (session) {
      socket.emit('host:resume', session, (res) => {
        if (!res || !res.ok) {
          saveSession(null);
          goHome();
        }
      });
    }
  });
  socket.on('disconnect', () => connDot.classList.remove('on'));
  socket.on('host:state', onState);
  socket.on('host:answers', ({ answeredCount, playerCount }) => {
    if (!state || state.phase !== 'question') return;
    state.answeredCount = answeredCount;
    state.playerCount = playerCount;
    updateAnswered(true);
  });

  function act(ev, btn, payload = {}) {
    if (btn) btn.disabled = true;
    socket.emit(ev, payload, (res) => {
      if (btn) btn.disabled = false;
      if (res && !res.ok && res.error) toast(res.error);
    });
  }

  function goHome() {
    state = null;
    screenKey = null;
    clearAll();
    codePill.hidden = true;
    Sound.stopMusic();
    renderHome();
  }

  function clearAll() {
    clearTimeout(pendingTimer);
    finalTimers.forEach(clearTimeout);
    finalTimers = [];
    cancelAnimationFrame(raf);
    overlay.className = 'overlay';
    overlay.innerHTML = '';
  }

  function onState(s) {
    state = s;
    codePill.hidden = false;
    codePill.innerHTML = `Código <b>${codeFmt(s.code)}</b>`;
    const key = s.phase + ':' + s.qIndex;
    if (key === screenKey) return update();
    const from = screenKey ? screenKey.split(':')[0] : null;
    screenKey = key;
    clearAll();
    switch (s.phase) {
      case 'lobby':
        Sound.startMusic('lobby');
        renderLobby();
        break;
      case 'intro':
        Sound.stopMusic();
        Sound.whoosh();
        renderIntro();
        break;
      case 'question':
        Sound.startMusic('question');
        renderQuestion();
        break;
      case 'reveal':
        Sound.stopMusic();
        if (from === 'question') {
          showTimeUp(s.reveal.reason);
          pendingTimer = setTimeout(() => {
            overlay.className = 'overlay';
            if (state.phase === 'reveal') renderReveal();
          }, 1800);
        } else renderReveal();
        break;
      case 'leaderboard':
        renderLeaderboard();
        break;
      case 'final':
        Sound.stopMusic();
        renderFinal();
        break;
    }
  }

  function update() {
    if (state.phase === 'lobby') updateLobby(false);
    if (state.phase === 'question') updateAnswered(false);
  }

  // ---------- INICIO ----------
  function renderHome() {
    const pin = config && config.pinRequired;
    app.innerHTML = `
      <section class="screen home">
        <div class="home-hero">
          <div class="eyebrow">Capacitación técnica AMMANN</div>
          <h1 class="home-title">TRIVIA TÉCNICA <span>AMMANN</span></h1>
          <p class="home-sub">¿Cuánto sabés sobre nuestras plantas?</p>
          ${pin ? '<input id="pinInput" class="field pin-field" type="password" inputmode="numeric" placeholder="PIN del presentador" autocomplete="off">' : ''}
          <button id="createBtn" class="btn btn-yellow btn-xl" data-primary>CREAR PARTIDA</button>
          <div class="home-meta">
            <span><b>10</b> preguntas</span><span><b>20</b> segundos cada una</span><span>hasta <b>1.000</b> puntos por respuesta</span>
          </div>
        </div>
        <div class="home-art" aria-hidden="true">
          ${SHAPES.map((sh, i) => `<div class="tile opt-${i}" style="--d:${i * 0.35}s"><span>${sh}</span></div>`).join('')}
        </div>
      </section>`;
    const btn = document.getElementById('createBtn');
    btn.onclick = () => {
      Sound.unlock();
      Sound.tap();
      btn.disabled = true;
      const pinEl = document.getElementById('pinInput');
      socket.emit('host:create', { pin: pinEl ? pinEl.value : '' }, (res) => {
        btn.disabled = false;
        if (!res || !res.ok) return toast((res && res.error) || 'No se pudo crear la partida.');
        saveSession({ code: res.code, hostToken: res.hostToken });
      });
    };
  }

  // ---------- SALA DE ESPERA ----------
  function renderLobby() {
    const s = state;
    const pretty = s.baseUrl.replace(/^https?:\/\//, '') + '/jugar';
    app.innerHTML = `
      <section class="screen lobby">
        <div class="join-card">
          <div class="join-qr" title="${esc(s.joinUrl)}">${s.qrSvg}</div>
          <div class="join-info">
            <div class="join-step"><b>1</b><span>Escaneá el QR con la cámara del celular</span></div>
            <div class="join-step"><b>2</b><span>o entrá a <strong class="join-url">${esc(pretty)}</strong></span></div>
            <div class="join-step"><b>3</b><span>con el código</span></div>
            <div class="join-code">${codeFmt(s.code)}</div>
            <button id="copyBtn" class="btn btn-ghost btn-sm">Copiar link de ingreso</button>
          </div>
        </div>
        <div class="lobby-side">
          <div class="lobby-title">
            <h1>TRIVIA TÉCNICA <span>AMMANN</span></h1>
            <p>¿Cuánto sabés sobre nuestras plantas?</p>
          </div>
          <div class="counter">
            <span id="pcount" class="counter-num">0</span>
            <span class="counter-label">participantes<br>conectados</span>
          </div>
          <div id="plist" class="plist empty"></div>
          <div class="lobby-actions">
            <button id="startBtn" class="btn btn-yellow btn-xl" data-primary disabled>INICIAR TRIVIA ▶</button>
            <button id="endBtn" class="btn btn-ghost btn-sm">Cerrar partida</button>
          </div>
        </div>
      </section>`;
    document.getElementById('copyBtn').onclick = () => {
      const done = () => toast('Link copiado: ' + s.joinUrl);
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(s.joinUrl).then(done, () => prompt('Copiá el link:', s.joinUrl));
      else prompt('Copiá el link:', s.joinUrl);
    };
    document.getElementById('startBtn').onclick = (e) => { Sound.tap(); act('host:start', e.currentTarget); };
    document.getElementById('endBtn').onclick = () => {
      if (!confirm('¿Cerrar esta partida? Los participantes conectados van a quedar afuera.')) return;
      socket.emit('host:end', {}, () => { saveSession(null); goHome(); });
    };
    updateLobby(true);
  }

  function updateLobby(first) {
    const s = state;
    const list = document.getElementById('plist');
    if (!list) return;
    const have = new Map([...list.querySelectorAll('.chip')].map((el) => [el.dataset.id, el]));
    let added = 0;
    s.players.forEach((p) => {
      let el = have.get(p.id);
      if (!el) {
        el = document.createElement('button');
        el.className = 'chip pop';
        el.dataset.id = p.id;
        el.title = 'Clic para quitar de la partida';
        el.innerHTML = `<i>${esc(initials(p.name))}</i><span>${esc(p.name)}</span>`;
        el.onclick = () => {
          if (confirm(`¿Quitar a "${p.name}" de la partida?`)) socket.emit('host:kick', { playerId: p.id });
        };
        list.appendChild(el);
        added++;
      } else have.delete(p.id);
      el.classList.toggle('off', !p.connected);
    });
    have.forEach((el) => el.remove());
    list.classList.toggle('empty', s.players.length === 0);
    const pc = document.getElementById('pcount');
    if (pc.textContent !== String(s.playerCount)) {
      pc.textContent = s.playerCount;
      pc.classList.remove('bump');
      void pc.offsetWidth;
      pc.classList.add('bump');
    }
    document.getElementById('startBtn').disabled = s.playerCount === 0;
    if (added && !first) Sound.join();
  }

  // ---------- INTRO DE PREGUNTA ----------
  function progressHead(s) {
    const segs = Array.from({ length: s.total }, (_, i) =>
      `<i class="${i < s.qIndex ? 'done' : i === s.qIndex ? 'now' : ''}"></i>`).join('');
    return `<div class="q-head"><span class="q-count">Pregunta <b>${s.qIndex + 1}</b> de ${s.total}</span><div class="segbar">${segs}</div></div>`;
  }

  function renderIntro() {
    const s = state;
    app.innerHTML = `
      <section class="screen intro">
        ${progressHead(s)}
        <div class="intro-center">
          <div class="intro-num">PREGUNTA <b>${s.qIndex + 1}</b><span>de ${s.total}</span></div>
          <h2 class="intro-q">${esc(s.question.text)}</h2>
          <div class="intro-bar"><i style="animation-duration:${s.remainingMs}ms"></i></div>
        </div>
      </section>`;
  }

  // ---------- PREGUNTA ----------
  function optionsHtml(s, reveal) {
    const total = reveal ? Math.max(1, reveal.counts.reduce((a, b) => a + b, 0)) : 0;
    return s.question.options.map((t, i) => {
      let cls = `opt opt-${i}`;
      let extra = '';
      if (reveal) {
        const n = reveal.counts[i];
        cls += i === reveal.correctIndex ? ' is-correct' : ' dim';
        extra = `<span class="opt-count">${n}</span><i class="opt-bar" style="--w:${(n / total) * 100}%"></i>`;
      }
      return `<div class="${cls}" style="--i:${i}">
          <span class="opt-shape">${SHAPES[i]}</span>
          <span class="opt-letter">${LETTERS[i]}</span>
          <span class="opt-text">${esc(t)}</span>
          ${reveal && i === reveal.correctIndex ? '<span class="opt-check">✔</span>' : ''}
          ${extra}
        </div>`;
    }).join('');
  }

  function renderQuestion() {
    const s = state;
    app.innerHTML = `
      <section class="screen question">
        ${progressHead(s)}
        <div class="q-body">
          <div class="timer" id="timer">
            <svg viewBox="0 0 120 120"><circle class="tr-bg" cx="60" cy="60" r="52"/><circle class="tr-fg" id="ring" cx="60" cy="60" r="52"/></svg>
            <span id="tsec">${Math.ceil(s.remainingMs / 1000)}</span>
          </div>
          <div class="q-text">${esc(s.question.text)}</div>
          <div class="answered" id="answered">
            <span id="acount">0</span>
            <small>de <b id="ptotal">0</b><br>respondieron</small>
          </div>
        </div>
        <div class="tbar"><i id="tbar"></i></div>
        <div class="options" id="options">${optionsHtml(s)}</div>
        <div class="q-foot"><button id="skipBtn" class="btn btn-ghost btn-sm">Cerrar pregunta ahora</button></div>
      </section>`;
    document.getElementById('skipBtn').onclick = (e) => act('host:next', e.currentTarget);
    updateAnswered(false);
    startTimer(s.remainingMs, s.durationMs);
  }

  function updateAnswered(withSound) {
    const a = document.getElementById('acount');
    if (!a) return;
    const prev = Number(a.textContent);
    a.textContent = state.answeredCount;
    document.getElementById('ptotal').textContent = state.playerCount;
    if (state.answeredCount !== prev) {
      const box = document.getElementById('answered');
      box.classList.remove('bump');
      void box.offsetWidth;
      box.classList.add('bump');
      if (withSound) Sound.answer();
    }
  }

  function startTimer(remaining, duration) {
    const ring = document.getElementById('ring');
    const tsec = document.getElementById('tsec');
    const tbar = document.getElementById('tbar');
    const timer = document.getElementById('timer');
    const C = 2 * Math.PI * 52;
    ring.style.strokeDasharray = C;
    const endAt = performance.now() + remaining;
    let lastSec = null;
    const loop = () => {
      const left = Math.max(0, endAt - performance.now());
      const k = left / duration;
      ring.style.strokeDashoffset = C * (1 - k);
      tbar.style.transform = `scaleX(${k})`;
      const sec = Math.ceil(left / 1000);
      if (sec !== lastSec) {
        lastSec = sec;
        tsec.textContent = sec;
        const urgent = sec <= 5 && sec > 0;
        timer.classList.toggle('urgent', urgent);
        tbar.classList.toggle('urgent', urgent);
        if (urgent) Sound.tickUrgent();
      }
      if (left > 0) raf = requestAnimationFrame(loop);
      else {
        Sound.stopMusic();
        document.getElementById('options').classList.add('locked');
      }
    };
    loop();
  }

  function showTimeUp(reason) {
    const txt = reason === 'all' ? '¡TODOS<br>RESPONDIERON!' : reason === 'skip' ? '¡PREGUNTA<br>CERRADA!' : '¡SE TERMINÓ<br>EL TIEMPO!';
    cancelAnimationFrame(raf);
    const opts = document.getElementById('options');
    if (opts) opts.classList.add('locked');
    document.body.classList.remove('shake');
    void document.body.offsetWidth;
    document.body.classList.add('shake');
    overlay.innerHTML = `<div class="stamp">${txt}</div>`;
    overlay.className = 'overlay show';
    Sound.timeUp();
  }

  // ---------- RESULTADO DE LA PREGUNTA ----------
  function renderReveal() {
    const s = state;
    const r = s.reveal;
    app.innerHTML = `
      <section class="screen question reveal">
        ${progressHead(s)}
        <div class="q-body"><div class="q-text">${esc(s.question.text)}</div></div>
        <div class="reveal-stats">
          <div class="stat ok"><b id="stOk">0</b><span>✔ acertaron</span></div>
          <div class="stat bad"><b id="stBad">0</b><span>✖ se equivocaron</span></div>
          <div class="stat none"><b id="stNone">0</b><span>sin responder</span></div>
        </div>
        <div class="options">${optionsHtml(s, r)}</div>
        <div class="q-foot"><button id="nextBtn" class="btn btn-yellow btn-lg" data-primary>VER RANKING ▶</button></div>
      </section>`;
    countUp(document.getElementById('stOk'), 0, r.correctCount, 900, 300);
    countUp(document.getElementById('stBad'), 0, r.wrongCount, 900, 300);
    countUp(document.getElementById('stNone'), 0, r.noAnswer, 900, 300);
    Sound.reveal();
    if (r.correctCount > 0) setTimeout(() => Sound.correct(), 500);
    document.getElementById('nextBtn').onclick = (e) => { Sound.tap(); act('host:next', e.currentTarget); };
  }

  // ---------- RANKING PARCIAL ----------
  function rankRow(p) {
    let move = '<span class="move same">=</span>';
    if (p.prevRank && p.prevRank > p.rank) move = `<span class="move up">▲ ${p.prevRank - p.rank}</span>`;
    else if (p.prevRank && p.prevRank < p.rank) move = `<span class="move down">▼ ${p.rank - p.prevRank}</span>`;
    else if (!p.prevRank) move = '<span class="move same"></span>';
    const top = p.rank <= 3 ? ` top top${p.rank}` : '';
    return `<li class="rank-row${top}${p.connected ? '' : ' off'}" data-prev="${p.prevRank || ''}" data-rank="${p.rank}">
        <span class="pos">${p.rank <= 3 ? ['🥇', '🥈', '🥉'][p.rank - 1] : p.rank}</span>
        <span class="avatar">${esc(initials(p.name))}</span>
        <span class="name">${esc(p.name)}</span>
        <span class="delta ${p.lastCorrect ? 'ok' : 'zero'}">${p.lastCorrect ? '+' + fmt(p.lastPoints) : '+0'}</span>
        ${move}
        <span class="score" data-from="${p.score - p.lastPoints}" data-to="${p.score}">${fmt(p.score - p.lastPoints)}</span>
      </li>`;
  }

  function renderLeaderboard() {
    const s = state;
    const shown = s.ranking.slice(0, 10);
    const last = s.qIndex + 1 >= s.total;
    app.innerHTML = `
      <section class="screen board">
        <div class="board-head">
          <h2>RANKING</h2>
          <span>después de la pregunta ${s.qIndex + 1} de ${s.total}</span>
        </div>
        <ol class="rank-list" id="rlist">${shown.map(rankRow).join('')}</ol>
        ${s.ranking.length > shown.length ? `<div class="rank-more">y ${s.ranking.length - shown.length} participantes más</div>` : ''}
        <div class="q-foot"><button id="nextBtn" class="btn btn-yellow btn-lg" data-primary>${last ? 'VER PODIO FINAL 🏆' : 'SIGUIENTE PREGUNTA ▶'}</button></div>
      </section>`;
    const rows = [...document.querySelectorAll('#rlist .rank-row')];
    if (rows.length) {
      const step = rows.length > 1 ? rows[1].offsetTop - rows[0].offsetTop : rows[0].offsetHeight;
      rows.forEach((row, i) => {
        const prev = Number(row.dataset.prev);
        const rank = Number(row.dataset.rank);
        if (prev) {
          const from = Math.min(prev, shown.length + 1);
          row.style.transform = `translateY(${(from - rank) * step}px)`;
          row.style.zIndex = prev > rank ? 2 : 1;
        } else {
          row.classList.add('fade-in');
          row.style.animationDelay = `${i * 70}ms`;
        }
      });
      requestAnimationFrame(() => requestAnimationFrame(() => {
        rows.forEach((row) => {
          if (!row.dataset.prev) return;
          row.style.transition = 'transform .9s cubic-bezier(.2,.8,.2,1) .6s';
          row.style.transform = '';
        });
      }));
      rows.forEach((row) => {
        const sc = row.querySelector('.score');
        countUp(sc, Number(sc.dataset.from), Number(sc.dataset.to), 1000, 400);
      });
    }
    Sound.rankUp();
    document.getElementById('nextBtn').onclick = (e) => { Sound.tap(); act('host:next', e.currentTarget); };
  }

  // ---------- PODIO FINAL ----------
  function podiumCol(p, place) {
    if (!p) return `<div class="pod pod-${place} empty"><div class="pod-person"></div><div class="pod-block"><span>${place}</span></div></div>`;
    return `<div class="pod pod-${place}" id="pod${place}">
        <div class="pod-person">
          ${place === 1 ? '<div class="crown">👑</div><div class="winner-tag">¡GANADOR!</div>' : ''}
          <div class="pod-avatar">${esc(initials(p.name))}</div>
          <div class="pod-name">${esc(p.name)}</div>
          <div class="pod-score"><span data-to="${p.score}">0</span> pts</div>
        </div>
        <div class="pod-block"><span>${place}</span></div>
      </div>`;
  }

  function renderFinal() {
    const s = state;
    const r = s.ranking;
    app.innerHTML = `
      <section class="screen final">
        <div class="final-stage">
          <h2 class="final-title">PODIO FINAL</h2>
          <div class="podium">${podiumCol(r[1], 2)}${podiumCol(r[0], 1)}${podiumCol(r[2], 3)}</div>
        </div>
        <aside class="final-side">
          <h3>Ranking completo <small>${r.length} participante${r.length === 1 ? '' : 's'}</small></h3>
          <ol class="full-list">
            ${r.map((p) => `<li class="${p.rank <= 3 ? 'top top' + p.rank : ''}"><span class="pos">${p.rank}</span><span class="name">${esc(p.name)}</span><span class="score">${fmt(p.score)}</span></li>`).join('')}
          </ol>
          <div class="final-actions">
            <button id="restartBtn" class="btn btn-yellow">JUGAR DE NUEVO</button>
            <button id="csvBtn" class="btn btn-ghost">Descargar resultados (CSV)</button>
            <button id="newBtn" class="btn btn-ghost">Nueva partida</button>
          </div>
        </aside>
      </section>`;

    Sound.drumroll(3.3);
    const showPod = (place, at, final) => finalTimers.push(setTimeout(() => {
      const el = document.getElementById('pod' + place);
      if (!el) return;
      el.classList.add('show');
      const sc = el.querySelector('.pod-score span');
      countUp(sc, 0, Number(sc.dataset.to), 900);
      if (final) {
        el.classList.add('winner');
        Sound.fanfare();
        confetti(220);
        finalTimers.push(setTimeout(() => confetti(160, { burst: true }), 900));
        finalTimers.push(setTimeout(() => confetti(180), 2600));
      } else Sound.podium();
    }, at));
    showPod(3, 900);
    showPod(2, 2100);
    showPod(1, 3500, true);
    finalTimers.push(setTimeout(() => document.querySelector('.final-side').classList.add('show'), 4300));

    document.getElementById('restartBtn').onclick = (e) => {
      if (!confirm('Se reinician los puntajes y todos vuelven a la sala de espera con el mismo código. ¿Continuar?')) return;
      act('host:restart', e.currentTarget);
    };
    document.getElementById('newBtn').onclick = () => {
      if (!confirm('¿Cerrar esta partida y crear una nueva? Los participantes tendrán que volver a ingresar.')) return;
      socket.emit('host:end', {}, () => { saveSession(null); goHome(); });
    };
    document.getElementById('csvBtn').onclick = () => downloadCsv(r);
  }

  function downloadCsv(r) {
    const rows = [['Puesto', 'Nombre y apellido', 'Puntaje']].concat(r.map((p) => [p.rank, p.name, p.score]));
    const csv = '﻿' + rows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `trivia-ammann-resultados-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  if (session) app.innerHTML = '<div class="loading">Recuperando la partida…</div>';
})();

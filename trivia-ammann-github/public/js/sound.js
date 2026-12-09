// Efectos de sonido sintetizados con Web Audio (sin archivos externos).
window.Sound = (() => {
  let ctx = null;
  let master = null;
  let muted = false;
  let musicTimer = null;
  let musicStep = 0;
  try { muted = localStorage.getItem('trivia-muted') === '1'; } catch (e) {}

  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.55;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // Los navegadores exigen un toque/clic antes de reproducir audio.
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, ac, { passive: true }));

  function tone(freq, at = 0, dur = 0.2, type = 'sine', vol = 0.3, slideTo = null) {
    const c = ac();
    if (!c || muted) return;
    const t0 = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  function noise(at = 0, dur = 0.2, vol = 0.2, freq = 1200, q = 0.8) {
    const c = ac();
    if (!c || muted) return;
    const t0 = c.currentTime + at;
    const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t0);
  }

  const N = (n) => 440 * Math.pow(2, (n - 69) / 12); // nota MIDI -> Hz

  const fx = {
    tap() { tone(660, 0, 0.08, 'triangle', 0.25); },
    join() { tone(N(76), 0, 0.09, 'triangle', 0.2); tone(N(83), 0.07, 0.14, 'triangle', 0.2); },
    answer() { tone(N(72), 0, 0.06, 'square', 0.08); },
    sent() { tone(N(79), 0, 0.1, 'triangle', 0.22); tone(N(84), 0.08, 0.16, 'triangle', 0.22); },
    tick() { tone(1200, 0, 0.05, 'square', 0.08); },
    tickUrgent() { tone(1500, 0, 0.07, 'square', 0.14); tone(750, 0, 0.07, 'sine', 0.1); },
    timeUp() {
      tone(N(52), 0, 0.55, 'sawtooth', 0.22, N(40));
      tone(N(55), 0, 0.55, 'square', 0.1, N(43));
      noise(0, 0.4, 0.15, 400);
    },
    whoosh() { noise(0, 0.45, 0.25, 900, 0.5); tone(220, 0, 0.4, 'sine', 0.06, 880); },
    reveal() {
      noise(0, 0.3, 0.18, 2500, 0.6);
      [N(60), N(64), N(67), N(72)].forEach((f) => tone(f, 0.05, 0.9, 'triangle', 0.12));
    },
    correct() { [N(72), N(76), N(79), N(84)].forEach((f, i) => tone(f, i * 0.09, 0.3, 'triangle', 0.25)); },
    wrong() { tone(N(50), 0, 0.22, 'square', 0.15); tone(N(46), 0.2, 0.45, 'square', 0.15); },
    rankUp() { [N(67), N(71), N(74)].forEach((f, i) => tone(f, i * 0.07, 0.18, 'triangle', 0.15)); },
    drumroll(seconds = 2.5) {
      const c = ac();
      if (!c || muted) return;
      for (let t = 0; t < seconds; t += 0.045) noise(t, 0.05, 0.05 + (t / seconds) * 0.12, 300, 0.7);
    },
    podium() { tone(N(67), 0, 0.25, 'triangle', 0.22); tone(N(74), 0.12, 0.35, 'triangle', 0.22); noise(0, 0.15, 0.2, 180, 1); },
    fanfare() {
      const seq = [[67, 0, 0.16], [67, 0.16, 0.16], [67, 0.32, 0.16], [72, 0.5, 0.7], [76, 0.5, 0.7], [79, 0.5, 0.7],
        [74, 1.25, 0.18], [76, 1.43, 0.18], [79, 1.61, 0.18], [84, 1.8, 1.2], [88, 1.8, 1.2], [91, 1.8, 1.2]];
      seq.forEach(([n, at, d]) => { tone(N(n), at, d, 'sawtooth', 0.07); tone(N(n), at, d, 'triangle', 0.14); });
      noise(1.8, 0.8, 0.2, 5000, 0.4);
    },
  };

  // Música de fondo simple (loop) para sala de espera y preguntas.
  const MUSIC = {
    lobby: { bpm: 112, bass: [45, 45, 52, 52, 50, 50, 47, 52], lead: [69, null, 72, 76, null, 74, 72, null, 71, null, 74, 76, null, 79, 76, null] },
    question: { bpm: 140, bass: [40, 40, 43, 40, 45, 43, 40, 38], lead: [null, 64, null, 64, null, 67, null, 64, null, 64, null, 69, null, 67, null, 62] },
  };
  function startMusic(kind) {
    stopMusic();
    const m = MUSIC[kind];
    if (!m) return;
    musicStep = 0;
    const stepMs = 60000 / m.bpm / 2;
    musicTimer = setInterval(() => {
      if (muted) return;
      const s = musicStep++;
      if (s % 2 === 0) tone(N(m.bass[(s / 2) % m.bass.length]), 0, stepMs / 1000 * 1.6, 'triangle', 0.09);
      const ln = m.lead[s % m.lead.length];
      if (ln) tone(N(ln), 0, stepMs / 1000 * 0.9, 'sine', 0.035);
      if (kind === 'question' && s % 2 === 1) noise(0, 0.03, 0.03, 6000, 1);
    }, stepMs);
  }
  function stopMusic() {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
  }

  function setMuted(v) {
    muted = !!v;
    try { localStorage.setItem('trivia-muted', muted ? '1' : '0'); } catch (e) {}
    if (master) master.gain.value = muted ? 0 : 0.55;
  }

  return { ...fx, startMusic, stopMusic, setMuted, isMuted: () => muted, unlock: ac };
})();

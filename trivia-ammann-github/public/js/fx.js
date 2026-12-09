// Utilidades visuales compartidas: confeti, contador animado, escape de HTML, avisos.
window.FX = (() => {
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fmt = (n) => Math.round(n).toLocaleString('es-AR');

  function countUp(el, from, to, ms = 1200, delay = 0) {
    el.textContent = fmt(from);
    setTimeout(() => {
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / ms);
        const e = 1 - Math.pow(1 - k, 3);
        el.textContent = fmt(from + (to - from) * e);
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, delay);
  }

  // Confeti en un <canvas id="confetti"> de pantalla completa.
  let parts = [];
  let raf = null;
  function confetti(amount = 160, opts = {}) {
    const cv = document.getElementById('confetti');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const resize = () => {
      cv.width = innerWidth * devicePixelRatio;
      cv.height = innerHeight * devicePixelRatio;
    };
    resize();
    const colors = opts.colors || ['#FFC20E', '#FFFFFF', '#FFD95A', '#E5322D', '#1F78D1', '#1FA35B'];
    const W = cv.width;
    const H = cv.height;
    for (let i = 0; i < amount; i++) {
      const fromSide = opts.burst;
      parts.push({
        x: fromSide ? (i % 2 ? 0 : W) : Math.random() * W,
        y: fromSide ? H * 0.75 : -20 - Math.random() * H * 0.5,
        vx: fromSide ? (i % 2 ? 1 : -1) * (6 + Math.random() * 12) * devicePixelRatio : (Math.random() - 0.5) * 4,
        vy: fromSide ? -(12 + Math.random() * 14) * devicePixelRatio : (2 + Math.random() * 4) * devicePixelRatio,
        w: (6 + Math.random() * 8) * devicePixelRatio,
        h: (10 + Math.random() * 10) * devicePixelRatio,
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        c: colors[(Math.random() * colors.length) | 0],
        life: 0,
      });
    }
    if (raf) return;
    const tick = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      parts = parts.filter((p) => p.y < cv.height + 40 && p.life < 600);
      for (const p of parts) {
        p.life++;
        p.vy += 0.25 * devicePixelRatio;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy * 0.6;
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)));
        ctx.restore();
      }
      if (parts.length) raf = requestAnimationFrame(tick);
      else {
        raf = null;
        ctx.clearRect(0, 0, cv.width, cv.height);
      }
    };
    raf = requestAnimationFrame(tick);
  }

  let toastTimer = null;
  function toast(msg, ms = 2600) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  const initials = (name) =>
    String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  return { esc, fmt, countUp, confetti, toast, initials };
})();

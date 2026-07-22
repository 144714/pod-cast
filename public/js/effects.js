(function () {
  'use strict';

  const canvas = document.getElementById('particles');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let particles = [];
  let w, h;

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }

  function initParticles() {
    particles = [];
    const count = Math.min(80, Math.floor(w * h / 18000));
    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4,
        r: Math.random() * 2 + 0.5,
        alpha: Math.random() * 0.5 + 0.2
      });
    }
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#00f0ff';

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < 0) p.x = w;
      if (p.x > w) p.x = 0;
      if (p.y < 0) p.y = h;
      if (p.y > h) p.y = 0;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.globalAlpha = p.alpha;
      ctx.fill();

      for (let j = i + 1; j < particles.length; j++) {
        const q = particles[j];
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 120) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.strokeStyle = accent;
          ctx.globalAlpha = (1 - dist / 120) * 0.15;
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(draw);
  }

  window.addEventListener('resize', () => { resize(); initParticles(); });
  resize();
  initParticles();
  draw();

  // Hero waveform (decorative)
  const waveCanvas = document.getElementById('waveform');
  if (waveCanvas) {
    const wctx = waveCanvas.getContext('2d');
    let phase = 0;

    function drawWave() {
      const rect = waveCanvas.getBoundingClientRect();
      waveCanvas.width = rect.width * devicePixelRatio;
      waveCanvas.height = rect.height * devicePixelRatio;
      wctx.scale(devicePixelRatio, devicePixelRatio);
      const ww = rect.width;
      const wh = rect.height;
      wctx.clearRect(0, 0, ww, wh);
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();

      for (let layer = 0; layer < 3; layer++) {
        wctx.beginPath();
        for (let x = 0; x <= ww; x += 2) {
          const y = wh / 2 +
            Math.sin(x * 0.02 + phase + layer) * (12 - layer * 3) +
            Math.sin(x * 0.005 + phase * 0.5) * 8;
          if (x === 0) wctx.moveTo(x, y);
          else wctx.lineTo(x, y);
        }
        wctx.strokeStyle = accent;
        wctx.globalAlpha = 0.2 - layer * 0.05;
        wctx.lineWidth = 2;
        wctx.stroke();
      }
      wctx.globalAlpha = 1;
      phase += 0.03;
      requestAnimationFrame(drawWave);
    }
    drawWave();
  }
})();

/* Демо-сцена: рисуем «кадр аниме» в canvas 2D и отдаём как источник */
(function () {
  function demo() {
    const W = 1280, H = 720;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');

    /* R8: ГПСЧ mulberry32 с фиксированным зерном — сцена одинакова при каждом вызове */
    let rs = 0x1a2b3c4d;
    const rand = () => {
      rs = (rs + 0x6d2b79f5) | 0;
      let x = Math.imul(rs ^ (rs >>> 15), 1 | rs);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };

    const sky = g.createLinearGradient(0, 0, 0, H * 0.62);
    sky.addColorStop(0, '#1b2a53');
    sky.addColorStop(0.45, '#4a5f9e');
    sky.addColorStop(0.78, '#d98a72');
    sky.addColorStop(1, '#f2c69a');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    for (let i = 0; i < 140; i++) {
      const x = rand() * W, y = rand() * H * 0.45;
      const r = rand() * 1.6 + 0.3;
      g.fillStyle = `rgba(255,255,245,${0.25 + rand() * 0.6})`;
      g.beginPath(); g.arc(x, y, r, 0, 6.284); g.fill();
    }

    const sunY = H * 0.58;
    const glow = g.createRadialGradient(W * 0.68, sunY, 10, W * 0.68, sunY, 340);
    glow.addColorStop(0, 'rgba(255,236,180,.95)');
    glow.addColorStop(0.25, 'rgba(255,190,120,.55)');
    glow.addColorStop(1, 'rgba(255,150,90,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff4d6';
    g.beginPath(); g.arc(W * 0.68, sunY, 74, 0, 6.284); g.fill();

    function cloud(cx, cy, s, a) {
      g.fillStyle = `rgba(255,225,225,${a})`;
      for (let i = 0; i < 7; i++) {
        const ox = (rand() - 0.5) * 240 * s;
        const oy = (rand() - 0.5) * 40 * s;
        g.beginPath();
        g.ellipse(cx + ox, cy + oy, (50 + rand() * 60) * s, (16 + rand() * 16) * s, 0, 0, 6.284);
        g.fill();
      }
    }
    cloud(W * 0.25, H * 0.22, 1.4, 0.18);
    cloud(W * 0.72, H * 0.33, 1.1, 0.14);
    cloud(W * 0.45, H * 0.14, 0.8, 0.10);

    function mountain(baseY, amp, color, seed) {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, H);
      g.lineTo(0, baseY);
      let rnd = seed;
      for (let x = 0; x <= W; x += 16) {
        rnd = (rnd * 9301 + 49297) % 233280;
        g.lineTo(x, baseY - Math.abs(Math.sin(x * 0.004 + rnd * 0.0006)) * amp);
      }
      g.lineTo(W, H);
      g.closePath(); g.fill();
    }
    mountain(H * 0.72, 120, '#3b3a5c', 12345);
    mountain(H * 0.80, 90, '#2a2942', 54321);

    const sea = g.createLinearGradient(0, H * 0.78, 0, H);
    sea.addColorStop(0, '#5c3b58');
    sea.addColorStop(1, '#20182b');
    g.fillStyle = sea;
    g.fillRect(0, H * 0.78, W, H * 0.22);
    for (let i = 0; i < 60; i++) {
      const y = H * 0.79 + rand() * H * 0.2;
      const w = 20 + rand() * 120;
      g.fillStyle = `rgba(255,200,150,${0.05 + rand() * 0.14})`;
      g.fillRect(W * 0.68 - w / 2 + (rand() - 0.5) * 260, y, w, 2);
    }

    /* силуэт персонажа крупным планом (профиль) */
    const px = W * 0.28, py = H * 0.5;
    g.save();
    g.translate(px, py);
    g.fillStyle = '#161324';
    g.beginPath();
    g.moveTo(-40, 220);
    g.bezierCurveTo(-90, 90, -70, 10, -10, -30);
    g.bezierCurveTo(-30, -80, 10, -120, 60, -110);
    g.bezierCurveTo(110, -100, 120, -40, 96, 0);
    g.bezierCurveTo(150, 30, 160, 120, 120, 220);
    g.closePath();
    g.fill();
    g.restore();

    g.fillStyle = '#0f0c1a';
    g.beginPath();
    g.moveTo(W * 0.15, H);
    g.bezierCurveTo(W * 0.17, H * 0.78, W * 0.20, H * 0.62, W * 0.30, H * 0.60);
    g.bezierCurveTo(W * 0.40, H * 0.62, W * 0.40, H * 0.86, W * 0.46, H);
    g.closePath();
    g.fill();

    g.fillStyle = 'rgba(255,255,255,.85)';
    g.font = 'bold 34px Segoe UI, sans-serif';
    g.fillText('EPISODE 07', W * 0.055, H * 0.12);
    g.fillStyle = 'rgba(255,220,180,.75)';
    g.font = '20px Segoe UI, sans-serif';
    g.fillText('кассета № 3 · запись 1996', W * 0.056, H * 0.165);

    g.fillStyle = 'rgba(255,255,255,.92)';
    g.font = 'italic 28px Georgia, serif';
    g.textAlign = 'right';
    g.fillText('«ещё пять минут…»', W * 0.95, H * 0.93);
    g.textAlign = 'left';

    return c;
  }
  window.__demoFrame = demo;
})();

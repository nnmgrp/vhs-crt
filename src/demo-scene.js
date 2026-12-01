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

  /* 1-bit манга-демо: скринтоны 45°, чёрные плашки, спидлайны, контур и облачко */
  function demoManga() {
    const W = 960, H = 1280;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);

    /* Рамки двух кадров манги */
    const drawFrame = (x, y, w, h, fn) => {
      g.save();
      g.beginPath(); g.rect(x, y, w, h); g.clip();
      fn(x, y, w, h);
      g.restore();
      g.strokeStyle = '#000'; g.lineWidth = 5;
      g.strokeRect(x, y, w, h);
    };

    /* Полутоновый скринтон под 45° */
    const toneRect = (x, y, w, h, step, rRatio) => {
      g.fillStyle = '#000';
      const s2 = step * 0.5;
      for (let py = y - step; py < y + h + step; py += step) {
        for (let px = x - step; px < x + w + step; px += step) {
          g.beginPath(); g.arc(px, py, step * rRatio, 0, 6.284); g.fill();
          g.beginPath(); g.arc(px + s2, py + s2, step * rRatio, 0, 6.284); g.fill();
        }
      }
    };

    /* Верхний кадр: небо со скринтоном, спидлайны, силуэт и плашка */
    drawFrame(64, 64, 832, 620, (x, y, w, h) => {
      toneRect(x, y, w, 240, 8, 0.17);
      toneRect(x, y + 240, w, 180, 6, 0.25);
      /* Спидлайны к центру */
      const cx = x + w * 0.62, cy = y + h * 0.44;
      g.strokeStyle = '#000';
      for (let i = 0; i < 96; i++) {
        const a = (i / 96) * 6.283185;
        const r0 = 155 + (i % 5) * 18;
        g.lineWidth = (i % 3 === 0) ? 3.2 : 1.4;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        g.lineTo(cx + Math.cos(a) * 680, cy + Math.sin(a) * 680);
        g.stroke();
      }
      /* Сплошная чёрная заливка-силуэт (тест pinholes / inkPooling) */
      g.fillStyle = '#000';
      g.beginPath();
      g.moveTo(x + 90, y + h);
      g.bezierCurveTo(x + 120, y + 360, x + 230, y + 250, x + 310, y + 230);
      g.bezierCurveTo(x + 390, y + 210, x + 460, y + 310, x + 490, y + h);
      g.closePath(); g.fill();
      /* Белое облако диалога с тушевым текстом */
      g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 4;
      g.beginPath(); g.ellipse(x + 670, y + 150, 128, 84, 0, 0, 6.284); g.fill(); g.stroke();
      g.fillStyle = '#000'; g.font = 'bold 28px Georgia, serif'; g.textAlign = 'center';
      g.fillText('2400 DPI', x + 670, y + 144);
      g.font = 'bold 22px Segoe UI, sans-serif';
      g.fillText('1-bit тест!', x + 670, y + 178);
    });

    /* Нижний левый кадр: градации скринтонов (для оценки dotGain на 400%) */
    drawFrame(64, 716, 400, 496, (x, y, w, h) => {
      toneRect(x, y, w, 120, 10, 0.14);
      toneRect(x, y + 120, w, 120, 8, 0.22);
      toneRect(x, y + 240, w, 120, 6, 0.30);
      g.fillStyle = '#000'; g.fillRect(x, y + 360, w, h - 360);
      g.fillStyle = '#fff'; g.font = 'bold 22px Consolas, monospace'; g.textAlign = 'left';
      g.fillText('TONE 60-85 LPI', x + 20, y + 430);
    });

    /* Нижний правый кадр: тонкая штриховка пером */
    drawFrame(496, 716, 400, 496, (x, y, w, h) => {
      g.strokeStyle = '#000';
      for (let i = 0; i < 60; i++) {
        g.lineWidth = (i % 4 === 0) ? 2.5 : 1.1;
        g.beginPath(); g.moveTo(x + i * 9, y); g.lineTo(x + i * 9 - 140, y + h); g.stroke();
      }
      g.fillStyle = '#fff'; g.fillRect(x + 50, y + 170, 300, 150);
      g.strokeStyle = '#000'; g.lineWidth = 4; g.strokeRect(x + 50, y + 170, 300, 150);
      g.fillStyle = '#000'; g.font = 'bold 26px Consolas, monospace'; g.textAlign = 'center';
      g.fillText('INK & PAPER', x + 200, y + 240);
      g.font = '18px Consolas, monospace';
      g.fillText('600 / 2400 DPI', x + 200, y + 276);
    });

    /* Жёсткий 1-bit порог (чистые 0 и 255 без полутонов антиалиасинга) */
    const id = g.getImageData(0, 0, W, H);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = d[i] < 128 ? 0 : 255;
      d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    return c;
  }

  window.__demoFrame = demo;
  window.__demoMangaFrame = demoManga;
})();

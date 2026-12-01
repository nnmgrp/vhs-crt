/* Интерфейс прототипа: загрузка, пресеты, слайдеры по стадиям, экспорт PNG */
(function () {
  const $ = (s) => document.querySelector(s);
  const err = $('#err');
  const imeta = $('#imeta');
  const canvas = $('#view');
  const empty = $('#empty');

  let app;
  try {
    app = new VhsCrt(canvas);
  } catch (e) {
    err.textContent = String(e.message || e);
    return;
  }

  const P = app.params;
  let animating = false;
  let raf = 0;

  const CONTROLS = {
    common: [
      ['mix', 'Интенсивность', 0, 1, 0.01],
      ['seed', 'Зонд шума', 0, 99999, 1],
    ],
    color: [
      ['chromaSub', 'Разрежение цвета (4:2:0)', 0, 1, 0.01],
      ['chromaSiting', 'Сдвиг 4:2:0 (ошибка DVD)', 0, 1, 0.01],
      ['chromaVert', 'Вертикальное сглаживание цвета', 0, 1, 0.01],
      ['chromaShift', 'Хрома-сдвиг', 0, 8, 0.1],
      ['aberration', 'Аберрация RGB', 0, 8, 0.1],
      ['chromaDrift', 'Дрейф хромы', 0, 6, 0.05],
      ['saturation', 'Насыщенность', 0, 1.5, 0.01],
      ['blackLift', 'Подъём чёрного', 0, 0.3, 0.005],
      ['shadowTint', 'Тон теней: − холод · + тепло', -1, 1, 0.01],
      ['contrast', 'Контраст', 0.6, 1.6, 0.01],
      ['gain', 'Яркость', 0.6, 1.2, 0.01],
    ],
    tape: [
      ['dropout', 'Дропауты', 0, 1, 0.01],
      ['signalLoss', 'Обрыв сигнала (ТВ-снег)', 0, 1, 0.01],
      ['noise', 'Зерно / шум', 0, 0.8, 0.01],
      ['lumaRing', 'Звон по яркости', 0, 1, 0.01],
      ['blurH', 'Горизонтальный смаз', 0, 2.5, 0.05],
      ['bleed', 'Растекание цвета', 0, 1, 0.01],
      ['tracking', 'Трекинг-полоса', 0, 1, 0.01],
      ['jitter', 'Дрожание строк', 0, 1, 0.01],
      ['syncPull', 'Изгиб строк от яркости (синхро)', 0, 1, 0.01],
      ['interlace', 'Чересстрочность', 0, 1, 0.01],
      ['headSwitch', 'Шум головки (низ кадра)', 0, 1, 0.01],
      ['dotCrawl', 'Dot crawl / радуга (NTSC)', 0, 1, 0.01],
      ['ghostEcho', 'Эхо сигнала (ТВ)', 0, 1, 0.01],
      ['filmGrain', 'Плёночное зерно', 0, 1, 0.01],
      ['filmDamage', 'Дефекты 16мм (царапины, пыль, вспышки)', 0, 1, 0.01],
    ],
    crt: [
      ['curvature', 'Кривизна кинескопа', 0, 1.2, 0.01],
      ['edgeBlur', 'Расфокус краёв ЭЛТ / мягкость', 0, 1, 0.01],
      ['scanline', 'Строчная развёртка', 0, 1, 0.01],
      ['scanCount', 'Линий на кадр', 60, 720, 1],
      ['maskStrength', 'Апертурная маска', 0, 1, 0.01],
      ['maskType', 'Тип маски (0 решётка · 1 теневая · 2 щелевая)', 0, 2, 1],
    ],
    glow: [
      ['bloom', 'Свечение (bloom)', 0, 1, 0.01],
      ['bloomThreshold', 'Порог свечения', 0.1, 1, 0.01],
      ['bloomRadius', 'Радиус свечения', 0.3, 5, 0.05],
      ['glow', 'Ореол люминофора', 0, 2, 0.01],
      ['halation', 'Плёночный ореол (halation)', 0, 1, 0.01],
      ['vignette', 'Виньетка', 0, 1.5, 0.01],
      ['warm', 'Тон: − холодный · + тёплый', -1, 1, 0.01],
      ['crush', 'Сжатие светов', 0, 4, 0.05],
    ],
  };

  const fmt = (v, step) => (step >= 1 ? String(Math.round(v)) : v.toFixed(step < 0.01 ? 3 : 2));

  function makeSlider(host, name, label, min, max, step) {
    const wrap = document.createElement('div');
    wrap.className = 'slider';
    const row = document.createElement('div');
    row.className = 'lbl';
    const l = document.createElement('span');
    l.textContent = label;
    const v = document.createElement('span');
    v.textContent = fmt(P[name], step);
    row.append(l, v);
    const inp = document.createElement('input');
    inp.type = 'range';
    inp.min = min; inp.max = max; inp.step = step;
    inp.value = P[name];
    inp.setAttribute('aria-label', label);
    inp.addEventListener('input', () => {
      if (name === 'mix' && comparing) {
        comparing = false;
        cmpBtn.classList.remove('active');
        cmpBtn.textContent = 'Сравнить: до';
      }
      P[name] = parseFloat(inp.value);
      v.textContent = fmt(P[name], step);
      schedule();
    });
    wrap.dataset.param = name;
    wrap.append(row, inp);
    host.append(wrap);
  }

  rows(CONTROLS.common, '#s-common');
  rows(CONTROLS.color, '#s-color');
  rows(CONTROLS.tape, '#s-tape');
  rows(CONTROLS.crt, '#s-crt');
  rows(CONTROLS.glow, '#s-glow');

  function rows(list, sel) {
    const host = $(sel);
    for (const [name, label, min, max, step] of list) makeSlider(host, name, label, min, max, step);
  }

  function syncSliders() {
    document.querySelectorAll('.slider').forEach((el) => {
      const name = el.dataset.param;
      const inp = el.querySelector('input');
      inp.value = P[name];
      el.querySelector('.lbl span:last-child').textContent =
        fmt(P[name], parseFloat(inp.step));
    });
    syncCs();
  }

  /* Переключатель BT.601 / BT.709 (g_ctrl.z) */
  const csBtn = $('#cs');
  function syncCs() {
    const on = P.colorSpace >= 0.5;
    csBtn.textContent = 'Цвет: ' + (on ? 'BT.709' : 'BT.601');
    csBtn.classList.toggle('active', on);
  }
  csBtn.addEventListener('click', () => {
    P.colorSpace = P.colorSpace >= 0.5 ? 0 : 1;
    syncCs();
    schedule();
  });

  const presetBox = $('#presets');
  const GROUP_TITLES = { real: 'Реальные режимы (по ТВЛ и стандарту)', anime: 'Старое аниме (плёнка + композит)', art: 'Художественные' };
  for (const group of ['real', 'anime', 'art']) {
    const h = document.createElement('div');
    h.className = 'sub';
    h.textContent = GROUP_TITLES[group];
    presetBox.append(h);
    for (const name of PRESET_GROUPS[group]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = name;
      if (PRESET_INFO[name]) b.title = PRESET_INFO[name];
      b.addEventListener('click', () => {
        applyPreset(name);
        presetBox.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      });
      presetBox.append(b);
    }
  }

  /* Стандарт развёртки: число видимых линий в поле (NTSC 240, PAL 288) */
  let std = 'NTSC';
  const stdBtn = $('#std');
  function syncStd() {
    stdBtn.textContent = 'Стандарт: ' + std + ' (' + SCAN_LINES[std] + ' линий)';
    stdBtn.classList.toggle('active', std === 'PAL');
  }
  stdBtn.addEventListener('click', () => {
    std = std === 'NTSC' ? 'PAL' : 'NTSC';
    P.scanCount = SCAN_LINES[std];
    syncStd();
    syncSliders();
    schedule();
  });

  /* Переключатель «До / После» (оригинал без сброса параметров) */
  let comparing = false;
  let savedMix = P.mix;
  const cmpBtn = $('#compare');
  function setCompare(on) {
    if (on === comparing) return;
    comparing = on;
    if (on) {
      savedMix = P.mix;
      P.mix = 0;
    } else {
      P.mix = savedMix;
    }
    cmpBtn.classList.toggle('active', comparing);
    cmpBtn.textContent = comparing ? 'Показан оригинал' : 'Сравнить: до';
    app.render();
  }
  cmpBtn.addEventListener('click', () => setCompare(!comparing));
  document.addEventListener('keydown', (e) => {
    const el = document.activeElement;
    const busy = el && (el.tagName === 'BUTTON' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.tagName === 'SUMMARY' || (el.tagName === 'INPUT' && el.type !== 'range'));
    if (e.code === 'Space' && !e.repeat && !busy) {
      e.preventDefault();
      setCompare(true);
    }
  });
  document.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && comparing) setCompare(false);
  });

  function applyPreset(name) {
    if (comparing) setCompare(false);
    const seed = P.seed;
    const cs = P.colorSpace;
    const savedTime = P.time;
    Object.assign(P, DEFAULTS);
    Object.assign(P, PRESETS[name]);
    if (PRESET_GROUPS.real.includes(name) || PRESET_GROUPS.anime.includes(name)) P.scanCount = SCAN_LINES[std]; /* реальные режимы следуют стандарту */
    P.seed = seed; /* смена пресета не должна менять рисунок шума */
    P.colorSpace = cs; /* и выбранное цветовое пространство (R2) */
    P.time = savedTime; /* сохраняем остановленный момент анимации */
    syncSliders();
    schedule();
  }

  let pending = 0;
  function schedule() {
    if (animating) return;
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      app.render();
    });
  }

  const drop = $('#drop');
  const stage = $('#stage');
  const cwrap = $('#cwrap');
  const origView = $('#orig-view');
  const osdOn = $('#osd-on');
  const osdMode = $('#osd-mode');
  const osdRight = $('#osd-right');
  const osdDate = $('#osd-date');

  let currentSource = null;
  let exporter = null;

  /* Компоновка исходника с VHS OSD-оверлеем (до шейдеров, чтобы текст прошёл весь тракт) */
  function composeSource(source) {
    if (!source || !osdOn || !osdOn.checked) return source;
    const w0 = source.width || source.naturalWidth;
    const h0 = source.height || source.naturalHeight;
    const k = Math.min(1, 4096 / Math.max(w0, h0));
    const w = Math.max(2, Math.round(w0 * k));
    const h = Math.max(2, Math.round(h0 * k));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.drawImage(source, 0, 0, w, h);

    const fs = Math.max(14, Math.round(h * 0.046));
    const padX = Math.round(w * 0.065);
    const padY = Math.round(h * 0.075);
    g.font = '700 ' + fs + 'px "Consolas", "Courier New", monospace';
    g.textBaseline = 'top';
    g.lineJoin = 'round';
    g.lineWidth = Math.max(2, Math.round(fs * 0.14));
    g.strokeStyle = 'rgba(0,0,0,0.82)';

    const drawOsd = (txt, x, y, align, color) => {
      if (!txt) return;
      g.textAlign = align;
      g.strokeText(txt, x, y);
      g.fillStyle = color || '#e6ffe8';
      g.fillText(txt, x, y);
    };

    const modeTxt = osdMode.value;
    if (modeTxt === 'REC ●') {
      drawOsd('REC ', padX, padY, 'left', '#e6ffe8');
      const rw = g.measureText('REC ').width;
      drawOsd('●', padX + rw, padY, 'left', '#ff4040');
    } else {
      drawOsd(modeTxt, padX, padY, 'left', '#e6ffe8');
    }
    drawOsd(osdRight.value.trim(), w - padX, padY, 'right', '#e6ffe8');
    g.textBaseline = 'bottom';
    drawOsd(osdDate.value.trim(), padX, h - padY, 'left', '#e6ffe8');
    return c;
  }

  function showImage() {
    empty.classList.remove('show');
    imeta.textContent = app.size.w + ' × ' + app.size.h + ' px';
    stage.style.setProperty('--cw', app.size.w + 'px');
    stage.style.setProperty('--ch', app.size.h + 'px');
    if (origView && currentSource) {
      origView.width = app.size.w;
      origView.height = app.size.h;
      const og = origView.getContext('2d');
      og.clearRect(0, 0, origView.width, origView.height);
      og.drawImage(currentSource, 0, 0, origView.width, origView.height);
    }
    /* R10: первый кадр — синхронно (rAF не срабатывает в скрытой вкладке) */
    if (pending) { cancelAnimationFrame(pending); pending = 0; }
    app.render();
  }

  function refreshSource() {
    if (!currentSource) return;
    app.setImage(composeSource(currentSource), 1920);
    showImage();
  }

  function loadSource(source) {
    try {
      err.textContent = '';
      currentSource = source;
      app.setImage(composeSource(source), 1920);
      showImage();
    } catch (e) {
      err.textContent = String(e.message || e);
    }
  }

  [osdOn, osdMode, osdRight, osdDate].forEach((el) => {
    if (!el) return;
    el.addEventListener(el.type === 'text' ? 'input' : 'change', refreshSource);
  });

  /* Зум холста: Вписать -> 100% -> 200% */
  const zoomBtn = $('#zoom');
  const ZOOM_MODES = [['fit', 'Масштаб: вписать'], ['100', 'Масштаб: 100%'], ['200', 'Масштаб: 200%']];
  let zoomIdx = 0;
  if (zoomBtn) {
    zoomBtn.addEventListener('click', () => {
      zoomIdx = (zoomIdx + 1) % ZOOM_MODES.length;
      const [mode, label] = ZOOM_MODES[zoomIdx];
      stage.classList.toggle('zoomed', mode !== 'fit');
      stage.classList.toggle('zoom-100', mode === '100');
      stage.classList.toggle('zoom-200', mode === '200');
      zoomBtn.textContent = label;
      zoomBtn.classList.toggle('active', mode !== 'fit');
    });
  }

  /* Интерактивная шторка До / После на холсте */
  const splitBtn = $('#split');
  let draggingSplit = false;
  function updateSplit(clientX) {
    const r = cwrap.getBoundingClientRect();
    if (r.width <= 0) return;
    const pct = Math.max(2, Math.min(98, ((clientX - r.left) / r.width) * 100));
    cwrap.style.setProperty('--split', pct.toFixed(1) + '%');
  }
  if (splitBtn && cwrap) {
    splitBtn.addEventListener('click', () => {
      const on = cwrap.classList.toggle('split-on');
      splitBtn.classList.toggle('active', on);
    });
    cwrap.addEventListener('pointerdown', (e) => {
      if (!cwrap.classList.contains('split-on')) return;
      draggingSplit = true;
      cwrap.setPointerCapture(e.pointerId);
      updateSplit(e.clientX);
    });
    cwrap.addEventListener('pointermove', (e) => {
      if (draggingSplit) updateSplit(e.clientX);
    });
    const endDrag = () => { draggingSplit = false; };
    cwrap.addEventListener('pointerup', endDrag);
    cwrap.addEventListener('pointercancel', endDrag);
  }

  /* Сохранение / загрузка своего пресета (JSON) */
  const presetMsg = $('#preset-msg');
  function flashPresetMsg(txt) {
    if (!presetMsg) return;
    presetMsg.textContent = txt;
    setTimeout(() => { if (presetMsg.textContent === txt) presetMsg.textContent = ''; }, 1800);
  }
  function exportPresetJson() {
    const out = { std };
    for (const k of Object.keys(DEFAULTS)) {
      if (k !== 'time') out[k] = +Number(P[k]).toFixed(4);
    }
    return JSON.stringify(out);
  }
  function importPresetJson(raw) {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') throw new Error('Ожидался JSON-объект');
    if (comparing) setCompare(false);
    for (const k of Object.keys(DEFAULTS)) {
      if (k !== 'time' && typeof obj[k] === 'number' && Number.isFinite(obj[k])) P[k] = obj[k];
    }
    if (obj.std === 'PAL' || obj.std === 'NTSC') {
      std = obj.std;
      syncStd();
    }
    presetBox.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
    syncSliders();
    schedule();
  }
  $('#preset-copy')?.addEventListener('click', async () => {
    const json = exportPresetJson();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(json);
        flashPresetMsg('Скопировано ✓');
        return;
      }
    } catch { /* fallback below */ }
    window.prompt('Скопируйте JSON пресета:', json);
  });
  $('#preset-load')?.addEventListener('click', () => {
    const raw = window.prompt('Вставьте JSON пресета:');
    if (!raw) return;
    try {
      err.textContent = '';
      importPresetJson(raw);
      flashPresetMsg('Загружено ✓');
    } catch (ex) {
      err.textContent = 'Неверный JSON пресета: ' + (ex.message || ex);
    }
  });

  $('#pick').addEventListener('click', () => $('#file').click());
  $('#file').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = ''; /* R6: повторный выбор того же файла снова даёт change */
    if (f) loadFile(f);
  });

  function loadFile(file) {
    err.textContent = '';
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { loadSource(img); URL.revokeObjectURL(url); };
    img.onerror = () => { err.textContent = 'Не удалось прочитать файл как изображение'; URL.revokeObjectURL(url); };
    img.src = url;
  }

  $('#demo').addEventListener('click', () => loadSource(window.__demoFrame()));
  $('#reset').addEventListener('click', () => {
    if (comparing) setCompare(false);
    if (animating) {
      animating = false;
      cancelAnimationFrame(raf);
      $('#anim').classList.remove('active');
    }
    Object.assign(P, DEFAULTS);
    P.time = 0;
    $('#anim').textContent = 'Анимация: выкл';
    presetBox.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
    std = 'NTSC';
    syncStd();
    syncSliders();
    schedule();
  });
  $('#seed').addEventListener('click', () => {
    P.seed = Math.floor(Math.random() * 90000) + 1;
    syncSliders();
    schedule();
  });

  $('#anim').addEventListener('click', (e) => {
    animating = !animating;
    e.target.classList.toggle('active', animating);
    if (animating) {
      e.target.textContent = 'Анимация: вкл';
      const baseTime = P.time;
      const t0 = performance.now();
      const loop = (t) => {
        if (!animating) return;
        P.time = baseTime + (t - t0) / 1000;
        app.render();
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    } else {
      cancelAnimationFrame(raf);
      e.target.textContent = P.time > 0.001 ? 'Анимация: пауза' : 'Анимация: выкл';
      app.render();
    }
  });

  $('#step')?.addEventListener('click', () => {
    if (animating) {
      animating = false;
      cancelAnimationFrame(raf);
      $('#anim').classList.remove('active');
    }
    P.time = +(P.time + 1 / 24).toFixed(4);
    $('#anim').textContent = 'Анимация: пауза';
    app.render();
  });

  /* Экспорт идёт в полном разрешении исходника (до 4096 px), а не в размере
     превью: превью рендерится в 1920 для отзывчивости. */
  async function renderFull() {
    if (!currentSource) return app.toBlob('image/png');
    const w0 = currentSource.width || currentSource.naturalWidth;
    const h0 = currentSource.height || currentSource.naturalHeight;
    const cap = Math.min(4096, Math.max(w0, h0));
    const same = app.size.w >= Math.min(w0, cap) * 0.999;
    if (same || typeof VhsCrt !== 'function') return app.toBlob('image/png');

    if (!exporter) {
      const off = document.createElement('canvas');
      off.width = 2;
      off.height = 2;
      exporter = new VhsCrt(off);
    }
    try {
      exporter.setImage(composeSource(currentSource), 4096);
      Object.assign(exporter.params, P);
      return await exporter.toBlob('image/png');
    } finally {
      /* R7: контекст не копится между экспортами */
      exporter.dispose();
      exporter = null;
    }
  }

  $('#export').addEventListener('click', async (e) => {
    if (!app.loaded) return;
    if (comparing) setCompare(false);
    const wasAnimated = animating;
    if (wasAnimated) $('#anim').click();
    const btn = e.currentTarget;
    btn.disabled = true;
    let blob = null;
    try {
      blob = await renderFull();
    } catch (ex) {
      err.textContent = 'Экспорт не удался: ' + (ex.message || ex);
    }
    btn.disabled = false;
    if (!blob) {
      if (wasAnimated) $('#anim').click();
      err.textContent = err.textContent || 'Экспорт не удался';
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'vhs-crt-' + P.seed + '.png';
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    if (wasAnimated) $('#anim').click();
    btn.textContent = 'PNG ✓';
    setTimeout(() => { btn.textContent = 'PNG'; }, 1200);
  });

  /* Запись короткого WebM-клипа (2.5 с) через стандартный MediaRecorder */
  $('#export-webm')?.addEventListener('click', async (e) => {
    if (!app.loaded) return;
    if (typeof MediaRecorder !== 'function' || typeof canvas.captureStream !== 'function') {
      err.textContent = 'Экспорт WebM не поддерживается этим браузером';
      return;
    }
    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
      .find((m) => MediaRecorder.isTypeSupported(m));
    if (!mime) {
      err.textContent = 'Браузер не поддерживает кодирование WebM';
      return;
    }
    err.textContent = '';
    if (comparing) setCompare(false);
    const wasAnimated = animating;
    if (wasAnimated) $('#anim').click();
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Запись…';
    const baseTime = P.time;
    const chunks = [];
    let recRaf = 0;
    try {
      const stream = canvas.captureStream(30);
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
      rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
      const done = new Promise((resolve) => { rec.onstop = resolve; });
      rec.start();
      const t0 = performance.now();
      const dur = 2500;
      await new Promise((resolve) => {
        const tick = (now) => {
          const dt = now - t0;
          P.time = baseTime + dt / 1000;
          app.render();
          if (dt < dur) { recRaf = requestAnimationFrame(tick); } else { resolve(); }
        };
        recRaf = requestAnimationFrame(tick);
      });
      rec.stop();
      await done;
      stream.getTracks().forEach((tr) => tr.stop());
      const blob = new Blob(chunks, { type: mime });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'vhs-crt-' + P.seed + '.webm';
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      btn.textContent = 'WebM ✓';
      setTimeout(() => { btn.textContent = 'WebM'; }, 1200);
    } catch (ex) {
      cancelAnimationFrame(recRaf);
      err.textContent = 'Запись WebM не удалась: ' + (ex.message || ex);
      btn.textContent = 'WebM';
    }
    P.time = baseTime;
    app.render();
    btn.disabled = false;
    if (wasAnimated) $('#anim').click();
  });

  /* Минимальный ZIP-архиватор без сжатия (store) для пакетной обработки PNG */
  const CRC_TBL = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TBL[i] = c >>> 0;
  }
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TBL[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function makeZip(entries) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    for (const { name, data } of entries) {
      const nb = enc.encode(name);
      const crc = crc32(data);
      const lh = new ArrayBuffer(30);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nb.length, true);
      parts.push(new Uint8Array(lh), nb, data);

      const ch = new ArrayBuffer(46);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nb.length, true);
      cv.setUint32(42, offset, true);
      central.push(new Uint8Array(ch), nb);
      offset += 30 + nb.length + data.length;
    }
    const cdSize = central.reduce((s, u) => s + u.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(eocd)], { type: 'application/zip' });
  }

  function decodeFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Не удалось открыть ' + file.name)); };
      img.src = url;
    });
  }

  const batchBtn = $('#batch');
  const batchInput = $('#batch-files');
  batchBtn?.addEventListener('click', () => batchInput?.click());
  batchInput?.addEventListener('change', async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    err.textContent = '';
    if (comparing) setCompare(false);
    const wasAnimated = animating;
    if (wasAnimated) $('#anim').click();
    batchBtn.disabled = true;
    const prevMeta = imeta.textContent;
    const off = document.createElement('canvas');
    off.width = 2;
    off.height = 2;
    let batchEx = null;
    try {
      batchEx = new VhsCrt(off);
      const entries = [];
      const seen = new Set();
      for (let i = 0; i < files.length; i++) {
        imeta.textContent = 'Пакет: ' + (i + 1) + ' / ' + files.length + '…';
        const img = await decodeFile(files[i]);
        batchEx.setImage(composeSource(img), 4096);
        Object.assign(batchEx.params, P);
        const blob = await batchEx.toBlob('image/png');
        const data = new Uint8Array(await blob.arrayBuffer());
        const base = files[i].name.replace(/\.[^.]+$/, '') || ('art-' + (i + 1));
        let outName = base + '-vhs.png';
        let n = 2;
        while (seen.has(outName)) outName = base + '-vhs-' + (n++) + '.png';
        seen.add(outName);
        entries.push({ name: outName, data });
      }
      const zip = makeZip(entries);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(zip);
      a.download = 'vhs-crt-batch-' + P.seed + '.zip';
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      batchBtn.textContent = 'ZIP ✓';
      setTimeout(() => { batchBtn.textContent = 'Пакет (ZIP)'; }, 1400);
    } catch (ex) {
      err.textContent = 'Пакетная обработка: ' + (ex.message || ex);
    } finally {
      if (batchEx) batchEx.dispose();
      imeta.textContent = prevMeta;
      batchBtn.disabled = false;
      if (wasAnimated) $('#anim').click();
    }
  });

  ['dragenter', 'dragover'].forEach((t) => stage.addEventListener(t, (e) => {
    e.preventDefault(); drop.classList.add('hot');
  }));
  ['dragleave', 'drop'].forEach((t) => stage.addEventListener(t, (e) => {
    e.preventDefault(); drop.classList.remove('hot');
  }));
  stage.addEventListener('drop', (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f && (/^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name))) loadFile(f);
  });

  document.addEventListener('paste', (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const it of items) {
      if (it.type && it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) loadFile(f);
      }
    }
  });

  document.querySelector('#presets button')?.click();
  loadSource(window.__demoFrame());
  window.__app = app;
  window.__vhsTools = { exportPresetJson, importPresetJson, makeZip };
})();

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
    const busy = el && (el.tagName === 'BUTTON' || el.tagName === 'TEXTAREA' || el.tagName === 'SUMMARY' || (el.tagName === 'INPUT' && el.type !== 'range'));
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

  function showImage() {
    empty.classList.remove('show');
    imeta.textContent = app.size.w + ' × ' + app.size.h + ' px';
    /* R10: первый кадр — синхронно (rAF не срабатывает в скрытой вкладке) */
    if (pending) { cancelAnimationFrame(pending); pending = 0; }
    app.render();
  }

  let currentSource = null;
  let exporter = null;

  function loadSource(source) {
    try {
      err.textContent = '';
      currentSource = source;
      app.setImage(source, 1920);
      showImage();
    } catch (e) {
      err.textContent = String(e.message || e);
    }
  }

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
      exporter.setImage(currentSource, 4096);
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

  const drop = $('#drop');
  const stage = $('#stage');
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
})();

/* Интерфейс приложения: вкладки «VHS / CRT» и «Бумага и печать», пресеты,
   слайдеры, зум до 400% с панорамированием, шторка, OSD, WebM и пакетный ZIP. */
(function () {
  const $ = (s) => document.querySelector(s);
  const err = $('#err');
  const imeta = $('#imeta');
  const canvas = $('#view');
  const paperCanvas = $('#paper-view');
  const empty = $('#empty');
  const drop = $('#drop');
  const stage = $('#stage');
  const cwrap = $('#cwrap');
  const origView = $('#orig-view');

  let app;
  let paperApp;
  try {
    app = new VhsCrt(canvas);
    paperApp = new PaperPrint(paperCanvas);
  } catch (e) {
    err.textContent = String(e.message || e);
    return;
  }

  const P = app.params;
  const PP = paperApp.params;
  let activeTab = 'vhs';
  let animating = false;
  let raf = 0;

  const activeEngine = () => (activeTab === 'paper' ? paperApp : app);
  const activeParams = () => (activeTab === 'paper' ? PP : P);

  /* Списки контролов. Блок «Главное» (common) содержит 6 ключевых параметров и открыт по
     умолчанию; каждый параметр существует в DOM строго в одном экземпляре.
     kind: 'range' (по умолчанию) | 'num' (числовое поле) | 'seg' (сегментированный переключатель). */
  const SEGMENTS = {
    maskType: [[0, 'Решётка'], [1, 'Теневая'], [2, 'Щелевая']],
    gutterSide: [[-1, 'Лево'], [0, 'Обе'], [1, 'Право']],
  };

  const VHS_CONTROLS = {
    common: [
      ['mix', 'Интенсивность', 0, 1, 0.01],
      ['saturation', 'Насыщенность', 0, 1.5, 0.01],
      ['noise', 'Зерно / шум ленты', 0, 0.8, 0.01],
      ['bleed', 'Растекание цвета', 0, 1, 0.01],
      ['scanline', 'Строчная развёртка', 0, 1, 0.01],
      ['curvature', 'Кривизна кинескопа', 0, 1.2, 0.01],
    ],
    color: [
      ['chromaSub', 'Разрежение цвета (4:2:0)', 0, 1, 0.01],
      ['chromaSiting', 'Сдвиг 4:2:0 (ошибка DVD)', 0, 1, 0.01],
      ['chromaVert', 'Вертикальное сглаживание цвета', 0, 1, 0.01],
      ['chromaShift', 'Хрома-сдвиг', 0, 8, 0.1],
      ['aberration', 'Аберрация RGB', 0, 8, 0.1],
      ['chromaDrift', 'Дрейф хромы', 0, 6, 0.05],
      ['blackLift', 'Подъём чёрного', 0, 0.3, 0.005],
      ['shadowTint', 'Тон теней: − холод · + тепло', -1, 1, 0.01],
      ['contrast', 'Контраст', 0.6, 1.6, 0.01],
      ['gain', 'Яркость', 0.6, 1.2, 0.01],
    ],
    tape: [
      ['dropout', 'Дропауты', 0, 1, 0.01],
      ['signalLoss', 'Обрыв сигнала (ТВ-снег)', 0, 1, 0.01],
      ['lumaRing', 'Звон по яркости', 0, 1, 0.01],
      ['blurH', 'Горизонтальный смаз', 0, 2.5, 0.05],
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
      ['edgeBlur', 'Расфокус краёв ЭЛТ / мягкость', 0, 1, 0.01],
      ['scanCount', 'Линий на кадр', 60, 720, 1],
      ['maskStrength', 'Апертурная маска', 0, 1, 0.01],
      ['maskType', 'Тип маски', 0, 2, 1, 'seg', SEGMENTS.maskType],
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

  const PAPER_CONTROLS = {
    common: [
      ['mix', 'Интенсивность', 0, 1, 0.01],
      ['colorMode', 'Цветность (0 ч/б ↔ 1 цвет ↔ 2 дуотон)', 0, 2, 0.01],
      ['paperTone', 'Тон бумаги', 0, 3, 0.05],
      ['paperYellow', 'Желтизна бумаги', 0, 1, 0.01],
      ['fiberStrength', 'Фактура волокон', 0, 1, 0.01],
      ['fiberScale', 'Масштаб фактуры', 0.4, 3.0, 0.05],
    ],
    paper: [
      ['paperBright', 'Светлота бумаги', 0.65, 1.0, 0.01],
      ['grainAniso', 'Направленность волокон', 0, 1, 0.01],
      ['emboss', 'Тиснение рельефа бумаги', 0, 1, 0.01],
      ['bumpLight', 'Рельеф под лампой сканера', 0, 1, 0.01],
      ['woodSplinters', 'Щепа и мелкие волокна-пылинки', 0, 1, 0.01],
      ['pulpFlecks', 'Вкрапления древесной массы', 0, 1, 0.01],
      ['edgeYellow', 'Пожелтение краёв листа', 0, 1, 0.01],
    ],
    ink: [
      ['dotGain', 'Растискивание растра (dot gain)', 0, 1, 0.01],
      ['feather', 'Капиллярные потёки по волокнам', 0, 1, 0.01],
      ['edgeChew', 'Обгрызанный край узора', 0, 1, 0.01],
      ['inkDensity', 'Насыщенность туши', 0.5, 1.3, 0.01],
      ['inkLift', 'Матовый чёрный (подъём)', 0, 0.25, 0.005],
      ['pinholes', 'Микропоры на заливках (pinholes)', 0, 1, 0.01],
      ['rollerSkips', 'Проплешины и полосы валика', 0, 1, 0.01],
      ['inkPooling', 'Краевой наплыв пигмента (pooling)', 0, 1, 0.01],
      ['inkHalo', 'Масляный ореол туши', 0, 1, 0.01],
    ],
    plate: [
      ['plateMisreg', 'Сдвиг цветных форм (px)', 0, 4, 0.1],
      ['showThrough', 'Просвет обратной стороны', 0, 1, 0.01],
      ['backOffsetX', 'Сдвиг оборота по X', -0.2, 0.2, 0.005],
      ['backScale', 'Масштаб оборота', 0.9, 1.1, 0.005],
    ],
    scan: [
      ['gutterSide', 'Сторона корешка', -1, 1, 1, 'seg', SEGMENTS.gutterSide],
      ['gutterShadow', 'Тень корешка переплёта', 0, 1, 0.01],
      ['gutterCurl', 'Изгиб страницы у корешка', 0, 1, 0.01],
      ['skew', 'Перекос листа (°)', -1.5, 1.5, 0.05],
      ['lampVignette', 'Неравномерность лампы сканера', 0, 1, 0.01],
      ['motionBlur', 'Локальный смаз / расфокус скана', 0, 1, 0.01],
      ['sensorPixel', 'Пикселизация датчика (px)', 0, 16, 0.5],
      ['cisFringe', 'Хроматические аберрации (CIS/оптика)', 0, 1, 0.01],
      ['cisBands', 'Баги CIS-сканера (полосы и сдвиг)', 0, 1, 0.01],
      ['scannerDust', 'Пыль и полоса стекла сканера', 0, 1, 0.01],
      ['scanNoise', 'Шум датчика сканера', 0, 1, 0.01],
      ['contrast', 'Контраст скана', 0.7, 1.5, 0.01],
    ],
  };

  const fmt = (v, step) => (step >= 1 ? String(Math.round(v)) : v.toFixed(step < 0.01 ? 3 : 2));
  const TONE_NAMES = ['бел', 'крем', 'газ', 'senkashi'];

  /* Читаемое значение параметра в подписи: у тона бумаги — с названием тона */
  function valueText(name, v, step) {
    if (name === 'paperTone') {
      const t = TONE_NAMES[Math.max(0, Math.min(3, Math.round(v)))];
      return fmt(v, step) + ' · ' + t;
    }
    return fmt(v, step);
  }

  /* Синхронизация одного контрола с текущим значением параметра */
  function syncControl(el, paramsObj) {
    const name = el.dataset.param;
    const val = paramsObj[name];
    const seg = el.querySelector('.seg');
    if (seg) {
      let active = null;
      seg.querySelectorAll('button').forEach((b) => {
        /* Сравнение с округлением: в пресет мог прийти дробный maskType/gutterSide,
           и без округления не подсвечивалась ни одна кнопка сегмента. */
        const on = Number(b.dataset.v) === Math.round(Number(val));
        b.classList.toggle('active', on);
        if (on) active = b;
      });
      el.querySelector('.lbl span:last-child').textContent = active ? active.textContent : '';
      return;
    }
    const inp = el.querySelector('input');
    if (!inp) return;
    if (inp.type === 'number') inp.value = Math.round(val);
    else inp.value = val;
    el.querySelector('.lbl span:last-child').textContent = valueText(name, val, parseFloat(inp.step));
  }

  function makeSlider(host, tab, paramsObj, name, label, min, max, step, kind, segOpts) {
    const wrap = document.createElement('div');
    wrap.className = 'slider';
    wrap.dataset.tab = tab;
    wrap.dataset.param = name;
    const row = document.createElement('div');
    row.className = 'lbl';
    row.title = 'Двойной клик — сброс к значению по умолчанию';
    const l = document.createElement('span');
    l.textContent = label;
    const v = document.createElement('span');
    v.textContent = valueText(name, paramsObj[name], step);
    row.append(l, v);

    const defaults = tab === 'paper' ? PAPER_DEFAULTS : DEFAULTS;
    const setVal = (num) => {
      if (comparing) {
        if (name === 'mix') {
          comparing = false;
          cmpBtn.classList.remove('active');
          cmpBtn.textContent = 'Сравнить: до';
        } else {
          setCompare(false);
        }
      }
      paramsObj[name] = num;
      schedule();
    };
    const refresh = () => { v.textContent = valueText(name, paramsObj[name], step); };

    /* Сброс одного параметра по двойному клику на подписи */
    row.addEventListener('dblclick', () => {
      if (!(name in defaults)) return;
      setVal(defaults[name]);
      syncControl(wrap, paramsObj);
      refresh();
    });

    if (kind === 'seg') {
      const seg = document.createElement('div');
      seg.className = 'seg';
      for (const [val, title] of segOpts) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = title;
        b.dataset.v = val;
        b.addEventListener('click', () => {
          setVal(Number(val));
          syncControl(wrap, paramsObj);
        });
        seg.append(b);
      }
      wrap.append(row, seg);
    } else if (kind === 'num') {
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = min; inp.max = max; inp.step = 1;
      inp.value = Math.round(paramsObj[name]);
      inp.setAttribute('aria-label', label);
      inp.title = 'Диапазон ' + min + '…' + max;
      const apply = (normalize) => {
        let n = Math.round(parseFloat(inp.value));
        if (!isFinite(n)) n = Math.round(paramsObj[name]);
        n = Math.min(max, Math.max(min, n));
        setVal(n);
        refresh();
        if (normalize) inp.value = n;
      };
      inp.addEventListener('input', () => apply(false));
      inp.addEventListener('change', () => apply(true));
      wrap.append(row, inp);
    } else {
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = min; inp.max = max; inp.step = step;
      inp.value = paramsObj[name];
      inp.setAttribute('aria-label', label);
      inp.addEventListener('input', () => {
        setVal(parseFloat(inp.value));
        refresh();
      });
      wrap.append(row, inp);
    }
    host.append(wrap);
  }

  function buildRows(list, sel, tab, paramsObj) {
    const host = $(sel);
    for (const [name, label, min, max, step, kind, segOpts] of list) {
      makeSlider(host, tab, paramsObj, name, label, min, max, step, kind, segOpts);
    }
  }

  buildRows(VHS_CONTROLS.common, '#s-common', 'vhs', P);
  buildRows(VHS_CONTROLS.color, '#s-color', 'vhs', P);
  buildRows(VHS_CONTROLS.tape, '#s-tape', 'vhs', P);
  buildRows(VHS_CONTROLS.crt, '#s-crt', 'vhs', P);
  buildRows(VHS_CONTROLS.glow, '#s-glow', 'vhs', P);

  buildRows(PAPER_CONTROLS.common, '#p-common', 'paper', PP);
  buildRows(PAPER_CONTROLS.paper, '#p-paper', 'paper', PP);
  buildRows(PAPER_CONTROLS.ink, '#p-ink', 'paper', PP);
  buildRows(PAPER_CONTROLS.plate, '#p-plate', 'paper', PP);
  buildRows(PAPER_CONTROLS.scan, '#p-scan', 'paper', PP);

  /* Зонд (Seed) — числовое поле в компактном блоке правой панели */
  makeSlider($('#vhs-seed'), 'vhs', P, 'seed', 'Зонд шума', 0, 99999, 1, 'num');
  makeSlider($('#p-seed'), 'paper', PP, 'seed', 'Зонд бумаги', 0, 99999, 1, 'num');

  const csBtn = $('#cs');
  function syncCs() {
    const on = P.colorSpace >= 0.5;
    csBtn.textContent = 'Цвет: ' + (on ? 'BT.709' : 'BT.601');
    csBtn.classList.toggle('active', on);
  }

  const pDpiBtn = $('#p-dpi');
  const p1BitBtn = $('#p-1bit');
  const pCropBtn = $('#p-crop');
  const DPI_STEPS = [300, 600, 1200, 2400];
  let paperCropMode = false;
  const cropCenter = { x: 0.5, y: 0.5 };
  let cropRect = null;
  function syncPaperButtons() {
    if (pDpiBtn) {
      pDpiBtn.textContent = 'DPI: ' + Math.round(PP.simDpi);
      pDpiBtn.classList.toggle('active', PP.simDpi >= 2000);
    }
    if (p1BitBtn) {
      const on = PP.oneBitMode >= 0.5;
      p1BitBtn.textContent = '1-bit: ' + (on ? 'вкл' : 'выкл');
      p1BitBtn.classList.toggle('active', on);
    }
    if (pCropBtn) {
      pCropBtn.textContent = '1:1 кроп: ' + (paperCropMode ? 'вкл' : 'выкл');
      pCropBtn.classList.toggle('active', paperCropMode);
    }
  }

  function syncSliders() {
    document.querySelectorAll('.slider').forEach((el) => {
      const obj = el.dataset.tab === 'paper' ? PP : P;
      syncControl(el, obj);
    });
    syncCs();
    syncPaperButtons();
  }

  csBtn.addEventListener('click', () => {
    P.colorSpace = P.colorSpace >= 0.5 ? 0 : 1;
    syncCs();
    schedule();
  });

  pDpiBtn?.addEventListener('click', () => {
    const idx = DPI_STEPS.findIndex((d) => d >= PP.simDpi - 1);
    PP.simDpi = DPI_STEPS[(idx + 1) % DPI_STEPS.length];
    syncPaperButtons();
    schedule();
  });

  p1BitBtn?.addEventListener('click', () => {
    PP.oneBitMode = PP.oneBitMode >= 0.5 ? 0 : 1;
    syncPaperButtons();
    schedule();
  });

  /* Пресеты VHS / CRT */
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
        applyVhsPreset(name);
        presetBox.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      });
      presetBox.append(b);
    }
  }

  /* Пресеты «Бумага и печать» */
  const paperPresetBox = $('#p-presets');
  const PAPER_TITLES = { real: 'Реальная печать и макро-скан 2400 DPI', color: 'Цвет и дуотон', art: 'Художественная бумага' };
  for (const group of ['real', 'color', 'art']) {
    const h = document.createElement('div');
    h.className = 'sub';
    h.textContent = PAPER_TITLES[group];
    paperPresetBox.append(h);
    for (const name of PAPER_PRESET_GROUPS[group]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = name;
      if (PAPER_PRESET_INFO[name]) b.title = PAPER_PRESET_INFO[name];
      b.addEventListener('click', () => {
        applyPaperPreset(name);
        paperPresetBox.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      });
      paperPresetBox.append(b);
    }
  }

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

  /* Переключатель «До / После» (для активной вкладки) */
  let comparing = false;
  let savedMix = 1;
  const cmpBtn = $('#compare');
  function setCompare(on) {
    if (on === comparing) return;
    comparing = on;
    const par = activeParams();
    if (on) {
      savedMix = par.mix;
      par.mix = 0;
    } else {
      par.mix = savedMix;
    }
    cmpBtn.classList.toggle('active', comparing);
    cmpBtn.textContent = comparing ? 'Показан оригинал' : 'Сравнить: до';
    const mixEl = document.querySelector(`.slider[data-tab="${activeTab}"][data-param="mix"]`);
    if (mixEl) {
      const inp = mixEl.querySelector('input');
      inp.value = par.mix;
      mixEl.querySelector('.lbl span:last-child').textContent = fmt(par.mix, parseFloat(inp.step));
    }
    activeEngine().render();
  }
  cmpBtn.addEventListener('click', () => setCompare(!comparing));
  window.addEventListener('blur', () => { if (comparing) setCompare(false); });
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

  function applyVhsPreset(name) {
    if (comparing) setCompare(false);
    const seed = P.seed;
    const cs = P.colorSpace;
    const savedTime = P.time;
    Object.assign(P, DEFAULTS);
    Object.assign(P, PRESETS[name]);
    if (PRESET_GROUPS.real.includes(name) || PRESET_GROUPS.anime.includes(name)) P.scanCount = SCAN_LINES[std];
    P.seed = seed;
    P.colorSpace = cs;
    P.time = savedTime;
    syncSliders();
    schedule();
  }

  function applyPaperPreset(name) {
    if (comparing) setCompare(false);
    const seed = PP.seed;
    Object.assign(PP, PAPER_DEFAULTS);
    Object.assign(PP, PAPER_PRESETS[name]);
    PP.seed = seed;
    syncSliders();
    schedule();
  }

  let pending = 0;
  function schedule() {
    if (activeTab === 'vhs' && animating) return;
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      activeEngine().render();
    });
  }

  const osdOn = $('#osd-on');
  const osdMode = $('#osd-mode');
  const osdRight = $('#osd-right');
  const osdDate = $('#osd-date');

  let currentSource = null;
  let userLoaded = false;
  let backSource = null;
  let autoBackSource = null;
  let exporter = null;

  function composeVhsSource(source) {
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
      drawOsd('●', padX + g.measureText('REC ').width, padY, 'left', '#ff4040');
    } else {
      drawOsd(modeTxt, padX, padY, 'left', '#e6ffe8');
    }
    drawOsd(osdRight.value.trim(), w - padX, padY, 'right', '#e6ffe8');
    g.textBaseline = 'bottom';
    drawOsd(osdDate.value.trim(), padX, h - padY, 'left', '#e6ffe8');
    return c;
  }

  function drawOrigView() {
    if (!origView || !currentSource || !cwrap || !cwrap.classList.contains('split-on')) return;
    const eng = activeEngine();
    origView.width = eng.size.w;
    origView.height = eng.size.h;
    const og = origView.getContext('2d');
    og.clearRect(0, 0, origView.width, origView.height);
    if (activeTab === 'paper' && paperCropMode && cropRect) {
      og.imageSmoothingEnabled = false;
      og.drawImage(currentSource, cropRect.x, cropRect.y, cropRect.width, cropRect.height, 0, 0, origView.width, origView.height);
    } else {
      og.imageSmoothingEnabled = true;
      og.drawImage(currentSource, 0, 0, origView.width, origView.height);
    }
  }

  function showImage() {
    const eng = activeEngine();
    empty.classList.remove('show');
    if (activeTab === 'paper' && currentSource) {
      const w0 = currentSource.width || currentSource.naturalWidth;
      const h0 = currentSource.height || currentSource.naturalHeight;
      if (paperCropMode && cropRect && (w0 > cropRect.width || h0 > cropRect.height)) {
        imeta.textContent = w0 + ' × ' + h0 + ' px · 1:1 кроп (' + cropRect.width + '×' + cropRect.height + ')';
      } else if (eng.previewScale < 0.999) {
        imeta.textContent = w0 + ' × ' + h0 + ' px (превью ' + Math.round(eng.previewScale * 100) + '%, PNG 1:1)';
      } else {
        imeta.textContent = w0 + ' × ' + h0 + ' px';
      }
    } else {
      imeta.textContent = eng.size.w + ' × ' + eng.size.h + ' px';
    }
    stage.style.setProperty('--cw', eng.size.w + 'px');
    stage.style.setProperty('--ch', eng.size.h + 'px');
    fitStageHeight();
    drawOrigView();
    if (pending) { cancelAnimationFrame(pending); pending = 0; }
    eng.render();
  }

  function applyPaperSource(source) {
    const w0 = source.width || source.naturalWidth;
    const h0 = source.height || source.naturalHeight;
    if (paperCropMode && (w0 > 1600 || h0 > 1600)) {
      const cw = Math.min(w0, 1600);
      const ch = Math.min(h0, 1600);
      const ox = Math.round(cropCenter.x * Math.max(0, w0 - cw));
      const oy = Math.round(cropCenter.y * Math.max(0, h0 - ch));
      cropRect = paperApp.setCrop(source, ox, oy, cw, ch);
      if (!backSource && autoBackSource !== source) {
        paperApp.setBackImage(source);
        autoBackSource = source;
      }
    } else {
      cropRect = null;
      paperApp.setImage(source, 2400);
      if (!backSource && autoBackSource) {
        paperApp.setBackImage(null);
        autoBackSource = null;
      }
    }
  }

  function loadSource(source, isUser) {
    try {
      err.textContent = '';
      currentSource = source;
      if (typeof isUser === 'boolean') userLoaded = isUser;
      if (activeTab === 'paper') {
        applyPaperSource(source);
      } else {
        app.setImage(composeVhsSource(source), 1920);
      }
      showImage();
    } catch (e) {
      err.textContent = String(e.message || e);
    }
  }

  pCropBtn?.addEventListener('click', () => {
    paperCropMode = !paperCropMode;
    syncPaperButtons();
    if (currentSource && activeTab === 'paper') {
      applyPaperSource(currentSource);
      showImage();
    }
  });

  function refreshVhsSource() {
    if (!currentSource || activeTab !== 'vhs') return;
    app.setImage(composeVhsSource(currentSource), 1920);
    showImage();
  }

  [osdOn, osdMode, osdRight, osdDate].forEach((el) => {
    if (!el) return;
    el.addEventListener(el.type === 'text' ? 'input' : 'change', refreshVhsSource);
  });

  /* Переключение вкладок: VHS / CRT | Бумага и печать */
  const tabVhsBtn = $('#tab-vhs');
  const tabPaperBtn = $('#tab-paper');
  function switchTab(next) {
    if (next === activeTab) return;
    if (comparing) setCompare(false);
    if (activeTab === 'vhs' && animating) $('#anim').click();
    activeTab = next;
    document.body.dataset.tab = activeTab;
    tabVhsBtn.classList.toggle('active', activeTab === 'vhs');
    tabVhsBtn.setAttribute('aria-selected', String(activeTab === 'vhs'));
    tabPaperBtn.classList.toggle('active', activeTab === 'paper');
    tabPaperBtn.setAttribute('aria-selected', String(activeTab === 'paper'));
    const src = userLoaded && currentSource
      ? currentSource
      : (activeTab === 'paper' ? window.__demoMangaFrame() : window.__demoFrame());
    loadSource(src);
    updateStageFit();
  }
  tabVhsBtn.addEventListener('click', () => switchTab('vhs'));
  tabPaperBtn.addEventListener('click', () => switchTab('paper'));

  /* Переключатель боковых панелей для узких экранов (<= 1180px):
     «Пресеты» показывает левую колонку, «Настройки» — правую. */
  const panelPresetsBtn = $('#panel-presets');
  const panelSettingsBtn = $('#panel-settings');
  function setPanel(which) {
    document.body.dataset.panel = which;
    if (panelPresetsBtn) panelPresetsBtn.classList.toggle('active', which === 'presets');
    if (panelSettingsBtn) panelSettingsBtn.classList.toggle('active', which === 'settings');
    updateStageFit();
  }
  panelPresetsBtn?.addEventListener('click', () => setPanel('presets'));
  panelSettingsBtn?.addEventListener('click', () => setPanel('settings'));

  /* Доступная высота холста в режиме «вписать» = реальная высота .stage за вычетом
     внутренних отступов и горизонтального скроллбара. Раньше стояла жёсткая формула
     100vh - 136px: при переносе тулбара на две строки (1280px) и на портретных
     страницах манги холст вылезал за пределы сцены и появлялся вертикальный скролл. */
  function fitStageHeight() {
    if (!stage) return;
    const cs = getComputedStyle(stage);
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const hBar = Math.max(0, stage.offsetHeight - stage.clientHeight);
    const avail = Math.max(80, Math.floor(stage.clientHeight - padY - hBar));
    stage.style.setProperty('--fit-h', avail + 'px');
  }

  /* Холст пересчитывает размеры при смене раскладки, панелей и вкладок */
  function updateStageFit() {
    if (!stage || !cwrap) return;
    const eng = activeEngine();
    stage.style.setProperty('--cw', eng.size.w + 'px');
    stage.style.setProperty('--ch', eng.size.h + 'px');
    fitStageHeight();
    drawOrigView();
  }
  let stageFitRaf = 0;
  window.addEventListener('resize', () => {
    if (stageFitRaf) cancelAnimationFrame(stageFitRaf);
    stageFitRaf = requestAnimationFrame(() => { stageFitRaf = 0; updateStageFit(); });
  });

  /* Зум холста: Вписать -> 100% -> 200% -> 400% + перетаскивание сцены */
  const zoomBtn = $('#zoom');
  const ZOOM_MODES = [
    ['fit', 'Масштаб: вписать'],
    ['100', 'Масштаб: 100%'],
    ['200', 'Масштаб: 200%'],
    ['400', 'Масштаб: 400%'],
  ];
  let zoomIdx = 0;
  if (zoomBtn) {
    zoomBtn.addEventListener('click', () => {
      zoomIdx = (zoomIdx + 1) % ZOOM_MODES.length;
      const [mode, label] = ZOOM_MODES[zoomIdx];
      stage.classList.toggle('zoomed', mode !== 'fit');
      stage.classList.toggle('zoom-100', mode === '100');
      stage.classList.toggle('zoom-200', mode === '200');
      stage.classList.toggle('zoom-400', mode === '400');
      zoomBtn.textContent = label;
      zoomBtn.classList.toggle('active', mode !== 'fit');
    });
  }

  /* Панорамирование сцены мышью при зуме ИЛИ перемещение окна 1:1 кропа по большому листу */
  let panState = null;
  let cropDrag = null;
  let cropRaf = 0;
  stage.addEventListener('pointerdown', (e) => {
    if (cwrap.classList.contains('split-on')) return;
    if (activeTab === 'paper' && paperCropMode && cropRect && !stage.classList.contains('zoomed') && currentSource) {
      cropDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: cropCenter.x, cy: cropCenter.y };
      stage.classList.add('panning');
      stage.setPointerCapture(e.pointerId);
      return;
    }
    if (!stage.classList.contains('zoomed')) return;
    panState = { id: e.pointerId, x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop };
    stage.classList.add('panning');
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (cropDrag && currentSource) {
      const w0 = currentSource.width || currentSource.naturalWidth;
      const h0 = currentSource.height || currentSource.naturalHeight;
      const rx = Math.max(1, w0 - (cropRect ? cropRect.width : 1600));
      const ry = Math.max(1, h0 - (cropRect ? cropRect.height : 1600));
      cropCenter.x = Math.max(0, Math.min(1, cropDrag.cx - (e.clientX - cropDrag.x) * 3 / rx));
      cropCenter.y = Math.max(0, Math.min(1, cropDrag.cy - (e.clientY - cropDrag.y) * 3 / ry));
      if (!cropRaf) {
        cropRaf = requestAnimationFrame(() => {
          cropRaf = 0;
          if (currentSource && activeTab === 'paper' && paperCropMode) {
            applyPaperSource(currentSource);
            showImage();
          }
        });
      }
      return;
    }
    if (!panState) return;
    stage.scrollLeft = panState.sl - (e.clientX - panState.x);
    stage.scrollTop = panState.st - (e.clientY - panState.y);
  });
  const endPan = () => { panState = null; cropDrag = null; stage.classList.remove('panning'); };
  stage.addEventListener('pointerup', endPan);
  stage.addEventListener('pointercancel', endPan);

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
      /* updateStageFit() сам перерисовывает 2D-шторку — отдельный drawOrigView()
         давал двойную перерисовку тяжёлого холста (на 2400×2400 это заметно). */
      updateStageFit();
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

  /* Сохранение / загрузка пресетов JSON для обеих вкладок */
  function flashMsg(el, txt) {
    if (!el) return;
    el.textContent = txt;
    setTimeout(() => { if (el.textContent === txt) el.textContent = ''; }, 1800);
  }
  function exportPresetJson(tab) {
    const t = tab || activeTab;
    if (t === 'paper') {
      const out = { mode: 'paper' };
      for (const k of Object.keys(PAPER_DEFAULTS)) out[k] = +Number(PP[k]).toFixed(4);
      return JSON.stringify(out);
    }
    const out = { mode: 'vhs', std };
    for (const k of Object.keys(DEFAULTS)) {
      if (k !== 'time') out[k] = +Number(P[k]).toFixed(4);
    }
    return JSON.stringify(out);
  }
  const VHS_BOUNDS = {
    ...Object.fromEntries(Object.values(VHS_CONTROLS).flat().map(([n, , min, max]) => [n, [min, max]])),
    colorSpace: [0, 1],
    scanCount: [120, 625],
  };
  const PAPER_BOUNDS = {
    ...Object.fromEntries(Object.values(PAPER_CONTROLS).flat().map(([n, , min, max]) => [n, [min, max]])),
    simDpi: [150, 4800],
    oneBitMode: [0, 1],
  };
  const clampBound = (bounds, k, val) => {
    const b = bounds[k];
    return b ? Math.max(b[0], Math.min(b[1], val)) : val;
  };
  /* Дискретные параметры (тип маски, сторона корешка) приводятся к ближайшему сегменту:
     в пресете мог прийти дробный maskType = 1.4 — и шейдер получил бы несуществующий режим. */
  const snapSegment = (name, val) => {
    const opts = SEGMENTS[name];
    if (!opts) return val;
    let best = opts[0][0], bd = Infinity;
    for (const [v] of opts) { const d = Math.abs(v - val); if (d < bd) { bd = d; best = v; } }
    return best;
  };
  function importPresetJson(raw, tab) {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') throw new Error('Ожидался JSON-объект');
    if (comparing) setCompare(false);
    const t = tab || (obj.mode === 'paper' ? 'paper' : activeTab);
    if (t === 'paper') {
      for (const k of Object.keys(PAPER_DEFAULTS)) {
        if (typeof obj[k] === 'number' && Number.isFinite(obj[k])) PP[k] = snapSegment(k, clampBound(PAPER_BOUNDS, k, obj[k]));
      }
      paperPresetBox.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
    } else {
      for (const k of Object.keys(DEFAULTS)) {
        if (k !== 'time' && typeof obj[k] === 'number' && Number.isFinite(obj[k])) P[k] = snapSegment(k, clampBound(VHS_BOUNDS, k, obj[k]));
      }
      if (obj.std === 'PAL' || obj.std === 'NTSC') { std = obj.std; syncStd(); }
      presetBox.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
    }
    syncSliders();
    schedule();
  }
  async function copyPreset(tab, msgEl) {
    const json = exportPresetJson(tab);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(json);
        flashMsg(msgEl, 'Скопировано ✓');
        return;
      }
    } catch { /* fallback below */ }
    window.prompt('Скопируйте JSON пресета:', json);
  }
  function loadPresetPrompt(tab, msgEl) {
    const raw = window.prompt('Вставьте JSON пресета:');
    if (!raw) return;
    try {
      err.textContent = '';
      importPresetJson(raw, tab);
      flashMsg(msgEl, 'Загружено ✓');
    } catch (ex) {
      err.textContent = 'Неверный JSON пресета: ' + (ex.message || ex);
    }
  }
  $('#preset-copy')?.addEventListener('click', () => copyPreset('vhs', $('#preset-msg')));
  $('#preset-load')?.addEventListener('click', () => loadPresetPrompt('vhs', $('#preset-msg')));
  $('#p-preset-copy')?.addEventListener('click', () => copyPreset('paper', $('#p-preset-msg')));
  $('#p-preset-load')?.addEventListener('click', () => loadPresetPrompt('paper', $('#p-preset-msg')));

  /* Загрузка файлов и оборота листа */
  $('#pick').addEventListener('click', () => $('#file').click());
  $('#file').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) loadFile(f);
  });

  function loadFile(file) {
    err.textContent = '';
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { loadSource(img, true); URL.revokeObjectURL(url); };
    img.onerror = () => { err.textContent = 'Не удалось прочитать файл как изображение'; URL.revokeObjectURL(url); };
    img.src = url;
  }

  const pBackBtn = $('#p-back');
  const backFileInput = $('#back-file');
  pBackBtn?.addEventListener('click', () => {
    if (backSource) {
      backSource = null;
      autoBackSource = null;
      paperApp.setBackImage(null);
      pBackBtn.textContent = 'Оборот';
      pBackBtn.classList.remove('active');
      schedule();
      return;
    }
    backFileInput?.click();
  });
  backFileInput?.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      backSource = img;
      autoBackSource = null;
      paperApp.setBackImage(img);
      pBackBtn.textContent = 'Оборот ✓';
      pBackBtn.classList.add('active');
      URL.revokeObjectURL(url);
      schedule();
    };
    img.onerror = () => { err.textContent = 'Не удалось прочитать оборотный лист'; URL.revokeObjectURL(url); };
    img.src = url;
  });

  $('#demo').addEventListener('click', () => {
    loadSource(activeTab === 'paper' ? window.__demoMangaFrame() : window.__demoFrame(), false);
  });

  $('#reset').addEventListener('click', () => {
    if (comparing) setCompare(false);
    if (activeTab === 'paper') {
      Object.assign(PP, PAPER_DEFAULTS);
      backSource = null;
      autoBackSource = null;
      paperApp.setBackImage(null);
      if (pBackBtn) { pBackBtn.textContent = 'Оборот'; pBackBtn.classList.remove('active'); }
      paperPresetBox.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
    } else {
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
    }
    syncSliders();
    schedule();
  });

  $('#seed').addEventListener('click', () => {
    activeParams().seed = Math.floor(Math.random() * 90000) + 1;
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

  /* Экспорт PNG: для «Бумага и печать» — 1:1 без ограничения (тайловый рендер для >4096 px) */
  async function renderFull() {
    const eng = activeEngine();
    if (!currentSource) return eng.toBlob('image/png');
    const w0 = currentSource.width || currentSource.naturalWidth;
    const h0 = currentSource.height || currentSource.naturalHeight;
    if (activeTab === 'paper') {
      if (!paperCropMode && eng.previewScale >= 0.999 && eng.size.w === w0 && eng.size.h === h0) {
        return eng.toBlob('image/png');
      }
      const prevMeta = imeta.textContent;
      const off = document.createElement('canvas');
      off.width = 2;
      off.height = 2;
      exporter = new PaperPrint(off);
      try {
        Object.assign(exporter.params, PP);
        return await exporter.exportFullPng(currentSource, backSource, (done, total) => {
          imeta.textContent = 'Экспорт ' + w0 + '×' + h0 + ': тайл ' + done + ' / ' + total + '…';
        });
      } finally {
        imeta.textContent = prevMeta;
        exporter.dispose();
        exporter = null;
      }
    }

    const cap = Math.min(4096, Math.max(w0, h0));
    const same = eng.size.w >= Math.min(w0, cap) * 0.999;
    if (same) return eng.toBlob('image/png');

    const off = document.createElement('canvas');
    off.width = 2;
    off.height = 2;
    exporter = new VhsCrt(off);
    try {
      exporter.setImage(composeVhsSource(currentSource), 4096);
      Object.assign(exporter.params, P);
      return await exporter.toBlob('image/png');
    } finally {
      exporter.dispose();
      exporter = null;
    }
  }

  $('#export').addEventListener('click', async (e) => {
    const eng = activeEngine();
    if (!eng.loaded) return;
    if (comparing) setCompare(false);
    const wasAnimated = activeTab === 'vhs' && animating;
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
    const prefix = activeTab === 'paper' ? 'paper-scan-' : 'vhs-crt-';
    a.download = prefix + activeParams().seed + '.png';
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    if (wasAnimated) $('#anim').click();
    btn.textContent = 'PNG ✓';
    setTimeout(() => { btn.textContent = 'PNG'; }, 1200);
  });

  /* Запись короткого WebM-клипа (2.5 с) для вкладки VHS / CRT */
  $('#export-webm')?.addEventListener('click', async (e) => {
    if (!app.loaded || activeTab !== 'vhs') return;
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
      lv.setUint16(6, 0x0800, true);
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
      cv.setUint16(8, 0x0800, true);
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

  /* Единая пакетная обработка (Batch -> ZIP) с отменой и случайным seed на страницу */
  const batchBtn = $('#batch');
  const batchCancelBtn = $('#batch-cancel');
  const batchRand = $('#batch-rand');
  const batchInput = $('#batch-files');
  let batchCancelled = false;

  batchBtn?.addEventListener('click', () => batchInput?.click());
  batchCancelBtn?.addEventListener('click', () => { batchCancelled = true; });
  batchInput?.addEventListener('change', async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    err.textContent = '';
    if (comparing) setCompare(false);
    const wasAnimated = activeTab === 'vhs' && animating;
    if (wasAnimated) $('#anim').click();
    batchCancelled = false;
    batchBtn.disabled = true;
    if (batchCancelBtn) batchCancelBtn.style.display = 'inline-block';
    const prevMeta = imeta.textContent;
    const tabSnap = activeTab;
    const randSeed = !!(batchRand && batchRand.checked);
    const off = document.createElement('canvas');
    off.width = 2;
    off.height = 2;
    let batchEx = null;
    try {
      batchEx = tabSnap === 'paper' ? new PaperPrint(off) : new VhsCrt(off);
      const entries = [];
      const seen = new Set();
      const suffix = tabSnap === 'paper' ? '-paper' : '-vhs';
      const paramsSnap = tabSnap === 'paper' ? { ...PP } : { ...P };
      const backSnap = backSource;
      const baseSeed = paramsSnap.seed;
      for (let i = 0; i < files.length; i++) {
        if (batchCancelled) break;
        imeta.textContent = 'Пакет: ' + (i + 1) + ' / ' + files.length + '…';
        const img = await decodeFile(files[i]);
        let blob;
        if (tabSnap === 'paper') {
          Object.assign(batchEx.params, paramsSnap);
          if (randSeed) batchEx.params.seed = ((baseSeed + i * 7919) % 99991) + 1;
          blob = await batchEx.exportFullPng(img, backSnap, (d, t) => {
            imeta.textContent = 'Пакет ' + (i + 1) + '/' + files.length + ' · тайл ' + d + '/' + t + '…';
          });
        } else {
          batchEx.setImage(composeVhsSource(img), 4096);
          Object.assign(batchEx.params, paramsSnap);
          if (randSeed) batchEx.params.seed = ((baseSeed + i * 7919) % 99991) + 1;
          blob = await batchEx.toBlob('image/png');
        }
        const data = new Uint8Array(await blob.arrayBuffer());
        const base = files[i].name.replace(/\.[^.]+$/, '') || ('art-' + (i + 1));
        let outName = base + suffix + '.png';
        let n = 2;
        while (seen.has(outName)) outName = base + suffix + '-' + (n++) + '.png';
        seen.add(outName);
        entries.push({ name: outName, data });
      }
      if (!batchCancelled && entries.length) {
        const zip = makeZip(entries);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(zip);
        a.download = (tabSnap === 'paper' ? 'paper-scan-batch-' : 'vhs-crt-batch-') + baseSeed + '.zip';
        document.body.append(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
        batchBtn.textContent = 'ZIP ✓';
        setTimeout(() => { batchBtn.textContent = 'Пакет (ZIP)'; }, 1400);
      }
    } catch (ex) {
      err.textContent = 'Пакетная обработка: ' + (ex.message || ex);
    } finally {
      if (batchEx) batchEx.dispose();
      imeta.textContent = prevMeta;
      batchBtn.disabled = false;
      if (batchCancelBtn) batchCancelBtn.style.display = 'none';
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
  document.querySelector('#p-presets button')?.click();
  loadSource(window.__demoFrame(), false);
  window.__app = app;
  window.__paperApp = paperApp;
  window.__vhsTools = { exportPresetJson, importPresetJson, makeZip, switchTab };
})();

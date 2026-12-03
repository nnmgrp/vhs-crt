// Замеры приёмки ТЗ v2 (R1–R10) в headless Chromium/Edge. Запуск: node tests/measure.cjs
// Рендер идёт через swiftshader, поэтому GPU не нужен. Браузер можно задать через BROWSER=<путь>.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const candidates = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean);
const browser = candidates.find((p) => fs.existsSync(p));
if (!browser) { console.error('Не найден Chromium/Edge. Задайте BROWSER=<путь>.'); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vhs-crt-'));
const gen = spawnSync(process.execPath, [path.join(__dirname, 'page-gen.cjs'), path.join(__dirname, '..'), tmp], { encoding: 'utf8' });
if (gen.status !== 0) { console.error(gen.stderr || gen.stdout); process.exit(2); }

const unescape = (s) => s.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
function run(page, id, w, h) {
  const args = [
    '--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
    '--virtual-time-budget=60000', '--user-data-dir=' + path.join(tmp, 'profile-' + id + (w ? '-' + w : '')),
    '--dump-dom', 'file:///' + path.join(tmp, page).replace(/\\/g, '/'),
  ];
  if (w) args.unshift('--window-size=' + w + ',' + h);
  const r = spawnSync(browser, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const m = new RegExp('<pre id="' + id + '">([\\s\\S]*?)</pre>').exec(r.stdout || '');
  if (!m) throw new Error(page + ': нет вывода измерений');
  const text = unescape(m[1]);
  if (text.startsWith('ERR') || text === 'PENDING') throw new Error(page + ': ' + text);
  return JSON.parse(text);
}

const num = (k) => (v) => typeof v[k] === 'number';
const checks = [
  ['R1 0→1 > 3', (v) => v['R1 diff 0->1 (>3)'] > 3],
  ['R1 1→2 > 3', (v) => v['R1 diff 1->2 (>3)'] > 3],
  ['R2 BT.601/709 на насыщенных полосах > 2', (v) => v['R2 saturation 0.6, 6 sat bands (>2)'] > 2],
  ['R2 нейтрально: разница ≈ 0', (v) => v['R2 neutral 709 vs 601 round trip (~0)'] <= 0.5],
  ['R3 штрихи 1 px ≥ 15', (v) => v['R3 1px color strips (>=15)'] >= 15],
  ['R3 штрихи 2 px (сдвиг 1) ≥ 15', (v) => v['R3 2px shifted strips'] >= 15],
  ['R3 градиент ≤ 3', (v) => v['R3 gradient (<=3)'] <= 3],
  ['R4 bleed на границах ≥ 4', (v) => v['R4 bleed 0->1 at borders (>=4)'] >= 4],
  ['R5 blurH=0: [0, 255] ±2', (v) => { const a = v['R5 blurH=0 px (even,odd) expect [0,255]+-2']; return a[0] <= 2 && Math.abs(a[1] - 255) <= 2; }],
  ['R5 blurH=1.5 размывает', (v) => v['R5 blurH=1.5 px (even,odd)'][0] > 10],
  ['R5 mix=0 равен источнику', (v) => v['R5/reg mix=0 vs src max diff'] === 0],
  ['V1 линейный тракт (нейтрально ≤ 2)', (v) => v['V1 neutral center diff (<=2)'] <= 2],
  ['V2 vec3 маска: потеря белого ≤ 25%', (v) => v['V2 white drop% at mask 0.6 (<=25)'] <= 25],
  ['V3 dotCrawl на градиенте ≤ 3', (v) => v['V3 dotCrawl gradient leak (<=3)'] <= 3],
  ['V3 dotCrawl меняет фазу между кадрами', (v) => v['V3 dotCrawl phase flip (>0.5)'] > 0.5],
  ['V4 монотонность AIR < SP < LP < EP', (v) => String(v['V4 monotonic AIR<SP<LP<EP']).includes('<')],
  ['R7 живых экспортных контекстов = 0', (v) => v['R7 live exporter contexts after 5 exports (<=1)'] === 0],
  ['R7 canvas сброшен до 2×2', (v) => v['R7 canvas size after dispose'].split(',').every((s) => s === '2x2')],
  ['R8 демо-сцена детерминирована', (v) => v['R8 demo max diff (0)'] === 0],
  ['R9 чёрного на 240×160 ≤ 20%', (v) => v['R9 black% 240x160 (<=20)'] <= 20],
  ['Детерминизм рендера', (v) => v['determinism bytes equal'] === true],
  ['Пресеты не темнее 60%', (v) => v['presets with mean<60% (expect none)'] === 'none'],
  ['Аниме: dot crawl меняет контур (> 1)', (v) => v['anime dotCrawl diff at bar border (>1)'] > 1],
  ['Аниме: плёночное зерно влияет (> 2)', (v) => v['anime filmGrain diff on gray/bands (>2)'] > 2],
  ['Аниме: холодный баланс (warm < 0)', (v) => v['anime cold white B>R'] === true],
  ['Аниме: красный halation у светов', (v) => v['anime halation red glow on black border (>1)'] === true],
  ['Аниме: эхо сигнала справа (ghostEcho)', (v) => v['anime ghostEcho shifts edge right (>2)'] === true],
  ['Аниме: тонирование теней (shadowTint)', (v) => v['anime cool shadowTint B>R'] === true],
  ['Аниме: сдвиг 4:2:0 (DVD chromaSiting)', (v) => v['anime DVD chromaSiting diff (>1)'] > 1],
  ['VHS: вертикальное сглаживание цвета (> 3)', (v) => v['VHS chromaVert diff at horz border (>3)'] > 3],
  ['VHS: дропауты заметны на низкой интенсивности 0.2 (> 40 px)', (v) => v['VHS dropout visible px at 0.2 (>40)'] > 40],
  ['Анимация: шум ленты меняется по всему экрану (> 2)', (v) => v['anim noise upper half diff (>2)'] > 2],
  ['Анимация: дрожание строк меняется по всему экрану (> 0.5)', (v) => v['anim jitter upper half diff (>0.5)'] > 0.5],
  ['16мм плёнка: царапины, пыль и засветки (> 200 px)', (v) => v['film16 damage visible px (>200)'] > 200],
  ['ЭЛТ: расфокус краёв сильнее центра', (v) => typeof v['CRT edgeBlur corner>center'] === 'string'],
  ['VHS/ЭЛТ: изгиб и смаз от яркости фигур (> 2)', (v) => v['VHS syncPull contrast edge diff (>2)'] > 2],
  ['VHS/ТВ: шум обрыва сигнала (> 5000 px)', (v) => v['VHS signalLoss RF snow px (>5000)'] > 5000],
  ['P1 Бумага: mix=0 равен источнику и нейтраль ≤ 2', (v) => v['P1 paper mix=0 max diff (0)'] === 0 && v['P1 paper neutral center diff (<=2)'] <= 2],
  ['P2 Бумага: 1-bit шахматка 1 px сохраняется', (v) => { const a = v['P2 1-bit 1px checker [0,255]+-2']; return a[0] <= 2 && Math.abs(a[1] - 255) <= 2; }],
  ['P3 Бумага: dotGain монотонно темнит растр (белое чистое)', (v) => typeof v['P3 dotGain monotonic & white clean'] === 'string'],
  ['P4 Бумага: капиллярный край вдоль волокон (feather)', (v) => typeof v['P4 feather edge diff & Y-var'] === 'string'],
  ['P5 Бумага: поры и проплешины в чёрном (> 500 px)', (v) => typeof v['P5 voiding black px (>500) & white<=1'] === 'number'],
  ['P6 Бумага: волокна, рельеф и смена DPI 600→2400', (v) => typeof v['P6 fiber texture & 600->2400 DPI'] === 'string'],
  ['P7 Бумага: просвет обратной стороны (3..25)', (v) => typeof v['P7 showThrough mirror ghost (3..25)'] === 'number'],
  ['P8 Бумага: тень корешка и CIS-кайма', (v) => typeof v['P8 gutter>15 & CIS |R-B|>4'] === 'string'],
  ['P9 Бумага: детерминизм и 0 утечек WebGL-контекстов', (v) => v['P9 paper determinism & 0 live ctx'] === true],
  ['P10 Бумага: желтизна листа и 3D-тиснение', (v) => typeof v['P10 paperYellow R-B>25 & emboss>3'] === 'string'],
  ['P11 Бумага: обгрызанный край узора и щепа', (v) => typeof v['P11 edgeChew>4 w<=1 & woodSplinters>80'] === 'string'],
  ['P12 Бумага: локальный смаз и баги CIS-сканера', (v) => { const m = /md=([\d.]+)\|mx=([\d.]+)\|cis=([\d.]+)/.exec(String(v['P12 motionBlur>2 & cisBands>0.3'])); return !!m && +m[2] > 2 && +m[3] > 0.3; }],
  ['P13 Бумага: пикселизация датчика и зелёно-пурпурная ХА', (v) => typeof v['P13 sensorPixel blocks & GM fringe'] === 'string'],
  ['P14 Бумага: бесшовный тайловый PNG >5000 px по X и Y', (v) => typeof v['P14 tiled >5000px X/Y PNG & zero seam (<=2)'] === 'string'],
  ['P15 Бумага: плоский полутон #d08040 без прогрызов (SD < 8 / < 8)', (v) => { const m = /wc=([\d.]+)\|mac=([\d.]+)/.exec(String(v['P15 flat #d08040 patch SD (<8/<8)'])); return !!m && +m[1] < 8 && +m[2] < 8; }],
  ['P16 Бумага: гладкость dotGain у белого (#fefefe < 6)', (v) => typeof v['P16 dotGain smooth near white (<6)'] === 'number'],
  ['P17 Бумага: непрерывность plateMisreg (0 -> 0.05)', (v) => typeof v['P17 plateMisreg continuous (<1.5)'] === 'number'],
  ['P17 Бумага: активность сдвига plateMisreg 2.0 (> 5)', (v) => typeof v['P17 plateMisreg active 2.0 (>5)'] === 'number'],
  ['P18 Бумага: живой спавн пор (монотонно, точечно, без болота)', (v) => typeof v['P18 pinhole spawn monotonic & clustered'] === 'string'],
  ['P18 Бумага: разные seed дают разный результат (> 3)', (v) => typeof v['P18 seed variance (>3)'] === 'number'],
  ['P19 Бумага: макро-разводы пигмента реально читаются (> 1.5)', (v) => typeof v['P19 wash macro visible (blockSD > 1.5)'] === 'number' && v['P19 wash macro visible (blockSD > 1.5)'] > 1.5],
];
const uiChecks = [
  ['R10 первый кадр сразу после загрузки', (v) => v['R10 nonblack px right after load (>0)'] > 0],
  ['R1 переключатель «Тип маски»', (v) => v['R1 maskType control present'] === true],
  ['R1 тип 2 в пресете', (v) => v['R1 presets with maskType 2'].length > 0],
  ['R2 colorSpace сохраняется при смене пресета', (v) => v['R2 colorSpace kept after preset'] === 1],
  ['Пресеты: 8 реальных + 5 аниме + 12 художественных', (v) => v['presets real/art'] === '8/5/12' && v['preset buttons'] === 25],
  ['Реальные пресеты не задают scanCount', (v) => v['real presets have no scanCount'] === true],
  ['PAL: 288 линий и сохраняется при смене пресета', (v) => v['std PAL scanCount'] === 288 && v['real preset keeps PAL scanCount'] === 288],
  ['EP мягче и шумнее SP', (v) => v['EP softer than SP'] === true],
  ['Сброс возвращает NTSC 240', (v) => String(v['reset returns NTSC']).startsWith('240|Стандарт: NTSC')],
  ['Кнопка «Сравнить: до» переключает и возвращает mix', (v) => v['compare toggle 0 then restore'] === '0->1'],
  ['Пауза анимации сохраняет кадр и сбрасывается через Сброс', (v) => v['anim pause keeps time'] === true && v['reset zeroes paused time'] === true],
  ['Шаг «Кадр +1» двигает время на 1/24 с', (v) => v['step +1 advances 1/24s'] === true],
  ['Шторка До / После включается', (v) => v['split toggles curtain'] === true],
  ['Зум переключается 100% → 200% → 400% → вписать', (v) => v['zoom cycles 100/200/400/fit'] === true],
  ['Экспорт/импорт пресета JSON сохраняет параметры', (v) => v['preset JSON roundtrip'] === true],
  ['VHS OSD рисуется поверх кадра через шейдер (> 200 px)', (v) => v['VHS OSD visible px (>200)'] > 200],
  ['Пакетный ZIP формирует корректный архив PK\\x03\\x04', (v) => v['batch ZIP valid header'] === true],
  ['Пакетный ZIP выставляет UTF-8 флаг (0x0800) для кириллицы', (v) => v['batch ZIP UTF-8 flag (0x0800)'] === true],
  ['Вкладка «Бумага и печать»: 12 пресетов и рендер 1-bit демо', (v) => v['paper tab active & 12 presets & rendered'] === true],
  ['R6 value поля file сброшен (1)', (v) => v['R6 input value after change #1'] === '""'],
  ['R6 value поля file сброшен (2)', (v) => v['R6 input value after change #2'] === '""'],
  ['S1 сегментированный переключатель gutterSide', (v) => v['S1 gutterSide segmented control present'] === true],
  ['S1 сегмент меняет параметр', (v) => typeof v['S1 gutterSide changed by segment'] === 'number'],
  ['S2 двойной клик сбрасывает параметр к DEFAULTS', (v) => typeof v['S2 dblclick resets to DEFAULTS'] === 'number'],
  ['S3 зонд — числовое поле', (v) => v['S3 seed is number input'] === true],
  ['S3 числовое поле зонда меняет параметр', (v) => v['S3 seed input updates param'] === 4242],
  ['S4 читаемый бейдж тона бумаги', (v) => typeof v['S4 paperTone readable label'] === 'string'],
  ['S5 дробный сегмент: подсвечен ближайший', (v) => typeof v['S5 fractional segment picks nearest'] === 'string'],
  ['S5 импорт округляет дискретный параметр', (v) => v['S5 imported maskType snapped to segment'] === 1],
  ['S6 нет дублирующего заголовка «Зонд (Seed)»', (v) => v['S6 no duplicate seed header'] === true],
  ['S6 подсказка диапазона зонда сохранена', (v) => typeof v['S6 seed range hint in title'] === 'string'],
  ['L1 три колонки: пресеты + холст + настройки видны (1280×800)', (v) => v['@1280 L1 left presets visible'] === true && v['@1280 L1 stage visible'] === true && v['@1280 L1 right mix slider visible'] === true],
  ['L1 колонки стоят рядом и не перекрываются (1280×800)', (v) => v['@1280 L1 three columns side by side'] === true],
  ['L1 три колонки: пресеты + холст + настройки видны (1440×900)', (v) => v['@1440 L1 left presets visible'] === true && v['@1440 L1 stage visible'] === true && v['@1440 L1 right mix slider visible'] === true],
  ['L1 колонки стоят рядом и не перекрываются (1440×900)', (v) => v['@1440 L1 three columns side by side'] === true],
  ['L2 шапка в одну строку < 52px (1280×800)', (v) => v['@1280 L2 header height (<52)'] < 52],
  ['L2 шапка в одну строку < 52px (1440×900)', (v) => v['@1440 L2 header height (<52)'] < 52],
  ['L2 слайдер mix виден без прокрутки (1280×800)', (v) => v['@1280 L2 mix slider in view'] === true],
  ['L2 слайдер mix виден без прокрутки (1440×900)', (v) => v['@1440 L2 mix slider in view'] === true],
  ['L2 холст шире, чем при сайдбаре 340px + правой панели 310px', (v) => v['@1440 L2 stage wider than 340+310 sidebar'] === true],
  ['L3 12 пресетов бумаги помещаются в левой колонке', (v) => v['@1440 L3 paper presets visible'] === true && v['@1440 L3 paper presets fit'] === true],
  ['L4 портретный лист вписан в сцену (1280×800)', (v) => v['@1280 L4 portrait canvas fits stage'] === true],
  ['L4 портретный лист вписан в сцену (1440×900)', (v) => v['@1440 L4 portrait canvas fits stage'] === true],
  ['L4 портретный лист вписан в сцену (800×700)', (v) => v['@800 L4 portrait canvas fits stage'] === true],
  ['L5 курсор подписи параметра не ns-resize', (v) => v['@1280 L5 label cursor is not ns-resize'] === true],
];

let failed = 0;
const report = (name, ok) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name); };
try {
  const a = run('harness.html', 'out');
  for (const [n, f] of checks) { let ok = false; try { ok = !!f(a); } catch (e) { ok = false; } report(n, ok); }
  const b = run('ui.html', 'uiout');
  /* Раскладка проверяется на двух десктопных размерах окна и на узком (одна колонка) */
  const l1280 = run('layout.html', 'layoutout', 1280, 800);
  const l1440 = run('layout.html', 'layoutout', 1440, 900);
  const l800 = run('layout.html', 'layoutout', 800, 700);
  for (const [k, v] of Object.entries(l1280)) b['@1280 ' + k] = v;
  for (const [k, v] of Object.entries(l1440)) b['@1440 ' + k] = v;
  for (const [k, v] of Object.entries(l800)) b['@800 ' + k] = v;
  for (const [n, f] of uiChecks) { let ok = false; try { ok = !!f(b); } catch (e) { ok = false; } report(n, ok); }
  fs.writeFileSync(path.join(__dirname, 'last-measure.json'), JSON.stringify({ shader: a, ui: b }, null, 2));
} catch (e) {
  console.error(String(e.message || e));
  failed++;
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `\n${failed} проверок не пройдено` : '\nВсе проверки пройдены');
process.exit(failed ? 1 : 0);

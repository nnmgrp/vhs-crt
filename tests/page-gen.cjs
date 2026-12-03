// Генератор измерительных страниц: node page-gen.cjs [корень проекта] [каталог вывода]
const fs = require('fs');
const path = require('path');
const root = process.argv[2] || path.join(__dirname, '..');
const out = process.argv[3] || __dirname;
const rd = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
const sh = {
  vert: 'fullscreen.vert', ntscEnc: 'ntsc_encode.frag', ntscDec: 'ntsc_decode.frag',
  pre: 'bloom_pre.frag', blur: 'bloom_blur.frag', composite: 'composite.frag',
  paperField: 'paper_field.frag', inkPress: 'ink_press.frag', scanBlur: 'scan_blur.frag', paperScan: 'paper_scan.frag',
};
const block = 'const SHADERS = {\n' + Object.entries(sh).map(([k, f]) => `  ${k}: \`${esc(rd('shaders/' + f))}\`,`).join('\n') + '\n};\n';

const measure = `
const R = {};
const log = (k, v) => { R[k] = v; };
function srcMap(W, H, opts) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const cols = ['#f00', '#0f0', '#00f', '#ff0', '#f0f', '#0ff', '#fff', '#000'];
  const top = Math.round(H * 520 / 720), bh = (H - top) / 4;
  cols.forEach((col, i) => { g.fillStyle = col; g.fillRect(i * W / 8, 0, W / 8, top); });
  for (let x = 0; x < W; x += 10) { g.fillStyle = '#fff'; g.fillRect(x, top, 6, bh); }
  for (let x = 0; x < W; x++) { g.fillStyle = x % 2 ? '#f00' : '#0ff'; g.fillRect(x, top + bh, 1, bh); }
  for (let x = 1; x < W; x += 4) { g.fillStyle = '#f00'; g.fillRect(x, top + 2 * bh, 2, bh);
    g.fillStyle = '#0ff'; g.fillRect(x + 2, top + 2 * bh, 2, bh); }
  const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#c33'); gr.addColorStop(1, '#3cc');
  g.fillStyle = gr; g.fillRect(0, top + 3 * bh, W, bh);
  return { c, top, bh };
}
const NEUTRAL = Object.assign({}, VHS.DEFAULTS, {
  mix: 1, colorSpace: 0, chromaSub: 0, chromaShift: 0, chromaDrift: 0, noise: 0, lumaRing: 0, blurH: 0, bleed: 0,
  dropout: 0, tracking: 0, jitter: 0, blackLift: 0, saturation: 1, interlace: 0, contrast: 1, gain: 1, headSwitch: 0,
  curvature: 0, scanline: 0, maskStrength: 0, bloom: 0, vignette: 0, warm: 0, glow: 0, crush: 0, aberration: 0,
  dotCrawl: 0, filmGrain: 0, chromaVert: 0, chromaSiting: 0, ghostEcho: 0, shadowTint: 0, halation: 0,
  filmDamage: 0, edgeBlur: 0, syncPull: 0, signalLoss: 0, time: 0,
});
const cv = document.createElement('canvas');
const app = new VhsCrt(cv);
function render(src, over) {
  app.setImage(src, 4096);
  Object.assign(app.params, NEUTRAL, over || {});
  app.render();
  const gl = app.gl, w = app.size.w, h = app.size.h;
  const raw = new Uint8Array(w * h * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) px.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  return { px, w, h };
}
function diff(a, b, x0, y0, x1, y1) {
  let s = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * a.w + x) * 4;
    s += (Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2])) / 3; n++;
  }
  return +(s / n).toFixed(2);
}
/* Максимальное расхождение в прямоугольнике: корректная метрика для ЛОКАЛЬНЫХ эффектов
   (м смаз по пятнам), фаза которых теперь зависит от seed — среднее по фиксированному
   подпрямоугольнику неустойчиво и может случайно не зацепить ни одного пятна. */
function maxDiff(a, b, x0, y0, x1, y1) {
  let m = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * a.w + x) * 4;
    const d = (Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2])) / 3;
    if (d > m) m = d;
  }
  return +m.toFixed(2);
}
const W = 1280, H = 720;
const M = srcMap(W, H); const top = M.top, bh = M.bh;
// R1
{ const a = render(M.c, { maskStrength: 0.6, maskType: 0 }), b = render(M.c, { maskStrength: 0.6, maskType: 1 }), c = render(M.c, { maskStrength: 0.6, maskType: 2 });
  log('R1 diff 0->1 (>3)', diff(a, b, 0, 0, W, H)); log('R1 diff 1->2 (>3)', diff(b, c, 0, 0, W, H)); }
// R2
{ const D = Object.assign({}, VHS.DEFAULTS, { curvature: 0, vignette: 0, maskStrength: 0, scanline: 0, noise: 0, dropout: 0, jitter: 0, tracking: 0, headSwitch: 0 }); const a = render(M.c, Object.assign({}, D, { colorSpace: 0 })), b = render(M.c, Object.assign({}, D, { colorSpace: 1 }));
  log('R2 default params, 6 sat bands', diff(a, b, 0, 0, W * 6 / 8, top)); { const D2 = Object.assign({}, D, { saturation: 0.6 }); log('R2 saturation 0.6, 6 sat bands (>2)', diff(render(M.c, Object.assign({}, D2, { colorSpace: 0 })), render(M.c, Object.assign({}, D2, { colorSpace: 1 })), 0, 0, W * 6 / 8, top)); }
  const n = render(M.c, { colorSpace: 1 }), n0 = render(M.c, { colorSpace: 0 });
  log('R2 neutral 709 vs 601 round trip (~0)', diff(n, n0, 0, 0, W, top)); }
// R3
{ const a = render(M.c, { chromaSub: 0 }), b = render(M.c, { chromaSub: 1 });
  log('R3 1px color strips (>=15)', diff(a, b, 40, top + bh + 4, W - 40, top + 2 * bh - 4));
  log('R3 2px shifted strips', diff(a, b, 40, top + 2 * bh + 4, W - 40, top + 3 * bh - 4));
  log('R3 gradient (<=3)', diff(a, b, 40, top + 3 * bh + 4, W - 40, H - 4)); }
// R4
{ const a = render(M.c, { chromaSub: 0, bleed: 0 }), b = render(M.c, { chromaSub: 0, bleed: 1 });
  let s = 0, n = 0;
  for (let k = 1; k < 8; k++) { const x = k * W / 8; s += diff(a, b, x - 8, 20, x + 8, top - 20) ; n++; }
  log('R4 bleed 0->1 at borders (>=4)', +(s / n).toFixed(2)); }
// R5
{ const sc = document.createElement('canvas'); sc.width = W; sc.height = H; const g = sc.getContext('2d');
  for (let x = 0; x < W; x++) { g.fillStyle = x % 2 ? '#fff' : '#000'; g.fillRect(x, 0, 1, H); }
  const probe = (r) => { const i = ((H >> 1) * r.w + (W >> 1)) * 4; return [r.px[i], r.px[i + 4]]; };
  log('R5 blurH=0 px (even,odd) expect [0,255]+-2', probe(render(sc, { blurH: 0 })));
  log('R5 blurH=1.5 px (even,odd)', probe(render(sc, { blurH: 1.5 })));
  const s0 = render(M.c, { mix: 0, blurH: 1.5, dotCrawl: 1 }); log('R5/reg mix=0 vs src max diff', (() => { const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; const g2 = c2.getContext('2d'); g2.drawImage(M.c, 0, 0); const d = g2.getImageData(0, 0, W, H).data; let m = 0; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(d[i + k] - s0.px[i + k])); return m; })()); }
// V1: линейный тракт — на нейтральных настройках (mix=1) центр равен источнику +-2
{ const n1 = render(M.c, { mix: 1 }), n0 = render(M.c, { mix: 0 });
  log('V1 neutral center diff (<=2)', diff(n1, n0, 60, 40, W - 60, H - 40)); }
// V2: энергосберегающая vec3 маска (потеря яркости на белом <= 25%)
{ const wh = document.createElement('canvas'); wh.width = 256; wh.height = 256; const g = wh.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  const w0 = render(wh, { mix: 0 }), wm = render(wh, { maskStrength: 0.6, maskType: 0 });
  const avg = (r) => { let s = 0, n = 0; for (let y = 32; y < 224; y++) for (let x = 32; x < 224; x++) { const i = (y * r.w + x) * 4; s += (r.px[i] + r.px[i + 1] + r.px[i + 2]) / 3; n++; } return s / n; };
  log('V2 white drop% at mask 0.6 (<=25)', +((1 - avg(wm) / avg(w0)) * 100).toFixed(2)); }
// V3: dotCrawl на градиенте не шумит, а на границе меняет фазу между кадрами
{ const g0 = render(M.c, { dotCrawl: 0 }), g1 = render(M.c, { dotCrawl: 1, time: 0 }), g2 = render(M.c, { dotCrawl: 1, time: 1 / 29.97 });
  log('V3 dotCrawl gradient leak (<=3)', diff(g0, g1, 40, top + 3 * bh + 8, W - 40, H - 8));
  log('V3 dotCrawl phase flip (>0.5)', diff(g1, g2, W / 8 - 8, 20, W / 8 + 8, top - 20)); }
// V4: монотонность полосы AIR -> SP -> LP -> EP и сдвиг цветности вправо
{ const ref = render(M.c, { mix: 0 });
  const modeDiff = (n) => diff(ref, render(M.c, VHS.PRESETS[n]), 40, 20, W - 40, top - 20);
  const a = modeDiff('Эфир · вещательный монитор'), sp = modeDiff('VHS SP · вещательный монитор'),
        lp = modeDiff('VHS LP · вещательный монитор'), ep = modeDiff('VHS EP · вещательный монитор');
  log('V4 monotonic AIR<SP<LP<EP', a < sp && sp < lp && lp < ep ? [a, sp, lp, ep].join('<') : [a, sp, lp, ep].join('!')); }
// R9
{ const white = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); return c; };
  const frac = (r) => { let n = 0; for (let i = 0; i < r.px.length; i += 4) if (Math.max(r.px[i], r.px[i + 1], r.px[i + 2]) < 4) n++; return +(100 * n / (r.w * r.h)).toFixed(2); };
  const o = { curvature: 0.62, vignette: 0 };
  log('R9 black% 240x160 (<=20)', frac(render(white(240, 160), o)));
  log('R9 black% 1920x1080', frac(render(white(1920, 1080), o)));
  log('R9 black% 480x320', frac(render(white(480, 320), o))); }
// R7
{ const live = [];
  for (let i = 0; i < 5; i++) { const c = document.createElement('canvas'); c.width = 2; c.height = 2; const e = new VhsCrt(c); e.setImage(M.c, 4096); await e.toBlob('image/png'); live.push(e); e.dispose(); }
  log('R7 live exporter contexts after 5 exports (<=1)', live.filter((e) => !e.gl.isContextLost()).length);
  log('R7 canvas size after dispose', live.map((e) => e.canvas.width + 'x' + e.canvas.height).join(',')); }
// determinism
{ const a = render(M.c, { noise: 0.3, dropout: 0.5, jitter: 0.5, seed: 77 }), b = render(M.c, { noise: 0.3, dropout: 0.5, jitter: 0.5, seed: 77 });
  let eq = a.px.length === b.px.length; for (let i = 0; eq && i < a.px.length; i++) if (a.px[i] !== b.px[i]) eq = false; log('determinism bytes equal', eq); }
// presets compile/brightness
{ const bad = []; const DF = window.__demoFrame(); const base = render(DF, { mix: 0 });
  const mean = (r) => { let s = 0; for (let i = 0; i < r.px.length; i += 4) s += r.px[i] + r.px[i + 1] + r.px[i + 2]; return s / (r.px.length / 4 * 3); };
  const m0 = mean(base);
  for (const [name, p] of Object.entries(VHS.PRESETS)) { const r = render(DF, Object.assign({}, VHS.DEFAULTS, p)); const m = mean(r); if (!(m > 0.6 * m0)) bad.push(name + ':' + (m / m0).toFixed(2)); }
  log('presets with mean<60% (expect none)', bad.join(';') || 'none'); }
// dotCrawl, filmGrain и холодная точка белого (старое аниме)
{ const a = render(M.c, { dotCrawl: 0 }), b = render(M.c, { dotCrawl: 1 });
  log('anime dotCrawl diff at bar border (>1)', diff(a, b, W / 8 - 8, 20, W / 8 + 8, top - 20)); }
{ const a = render(M.c, { filmGrain: 0 }), b = render(M.c, { filmGrain: 1 });
  log('anime filmGrain diff on gray/bands (>2)', diff(a, b, 40, 20, W - 40, top - 20)); }
{ const a = render(M.c, { warm: 0 }), b = render(M.c, { warm: -0.35 });
  const i = ((top >> 1) * W + (W * 6 / 8 + 20)) * 4;
  log('anime cold white B>R', b.px[i + 2] > b.px[i] && b.px[i] < a.px[i]); }
{ const a = render(M.c, { halation: 0 }), b = render(M.c, { halation: 0.8 });
  const i = ((top >> 1) * W + (W * 7 / 8 + 4)) * 4;
  log('anime halation red glow on black border (>1)', b.px[i] > a.px[i] + 1 && b.px[i] > b.px[i + 2]); }
{ const a = render(M.c, { ghostEcho: 0 }), b = render(M.c, { ghostEcho: 1 });
  const i = ((top >> 1) * W + (W * 7 / 8 + 14)) * 4;
  log('anime ghostEcho shifts edge right (>2)', b.px[i] + b.px[i + 1] + b.px[i + 2] > a.px[i] + a.px[i + 1] + a.px[i + 2] + 6); }
{ const b = render(M.c, { blackLift: 0.1, shadowTint: -0.8 });
  const i = ((top >> 1) * W + (W * 7 / 8 + 40)) * 4;
  log('anime cool shadowTint B>R', b.px[i + 2] > b.px[i]); }
{ const a = render(M.c, { chromaSub: 1, chromaSiting: 0 }), b = render(M.c, { chromaSub: 1, chromaSiting: 1 });
  log('anime DVD chromaSiting diff (>1)', diff(a, b, 40, top + bh + 4, W - 40, top + 2 * bh - 4)); }
{ const a = render(M.c, { chromaVert: 0 }), b = render(M.c, { chromaVert: 1 });
  log('VHS chromaVert diff at horz border (>3)', diff(a, b, 40, top - 6, W - 40, top + 6)); }
{ const a = render(M.c, { dropout: 0 }), b = render(M.c, { dropout: 0.2 });
  let ch = 0; for (let i = 0; i < a.px.length; i += 4) if (Math.abs(a.px[i] - b.px[i]) > 12) ch++;
  log('VHS dropout visible px at 0.2 (>40)', ch); }
// Анимация по всему экрану (шум и джиттер в верхней половине), дефекты 16мм, расфокус краёв, syncPull
{ const a = render(M.c, { noise: 0.35, time: 0 }), b = render(M.c, { noise: 0.35, time: 0.2 });
  log('anim noise upper half diff (>2)', diff(a, b, 40, 20, W - 40, top - 20)); }
{ const a = render(M.c, { jitter: 0.6, time: 0 }), b = render(M.c, { jitter: 0.6, time: 0.2 });
  log('anim jitter upper half diff (>0.5)', diff(a, b, 40, 20, W - 40, top - 20)); }
{ const a = render(M.c, { filmDamage: 0 }), b = render(M.c, { filmDamage: 0.8 });
  let ch = 0; for (let i = 0; i < a.px.length; i += 4) { const d = Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2]); if (d > 30) ch++; }
  log('film16 damage visible px (>200)', ch); }
{ const grid = document.createElement('canvas'); grid.width = W; grid.height = H; const gg = grid.getContext('2d');
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { gg.fillStyle = ((x >> 1) + (y >> 1)) % 2 ? '#fff' : '#000'; gg.fillRect(x, y, 2, 2); }
  const a = render(grid, { edgeBlur: 0 }), b = render(grid, { edgeBlur: 0.8 });
  const cDiff = diff(a, b, (W >> 1) - 40, (H >> 1) - 40, (W >> 1) + 40, (H >> 1) + 40);
  const eDiff = diff(a, b, 10, 10, 90, 90);
  log('CRT edgeBlur corner>center', eDiff > cDiff * 1.5 && eDiff > 15 ? eDiff + '>' + cDiff : false); }
{ const a = render(M.c, { syncPull: 0 }), b = render(M.c, { syncPull: 0.8 });
  log('VHS syncPull contrast edge diff (>2)', diff(a, b, W * 7 / 8 - 16, 20, W * 7 / 8 + 16, top - 20)); }
{ const a = render(M.c, { signalLoss: 0 }), b = render(M.c, { signalLoss: 0.5 });
  let ch = 0; for (let i = 0; i < a.px.length; i += 4) if (Math.abs(a.px[i] - b.px[i]) > 25) ch++;
  log('VHS signalLoss RF snow px (>5000)', ch); }
// R8
{ const a = window.__demoFrame(), b = window.__demoFrame();
  const da = a.getContext('2d').getImageData(0, 0, a.width, a.height).data, db = b.getContext('2d').getImageData(0, 0, b.width, b.height).data;
  let m = 0; for (let i = 0; i < da.length; i++) m = Math.max(m, Math.abs(da[i] - db[i])); log('R8 demo max diff (0)', m); }

// ---- Бумага и печать (P1–P9) ----
{
  const pcv = document.createElement('canvas');
  const paper = new PaperPrint(pcv);
  const PNEUT = Object.assign({}, PAPER.DEFAULTS, {
    mix: 1, seed: 1337, simDpi: 600, oneBitMode: 1, gutterSide: -1, colorMode: 1,
    paperTone: 0, paperBright: 1, fiberStrength: 0, fiberScale: 1,
    grainAniso: 0, pulpFlecks: 0, edgeYellow: 0, bumpLight: 0,
    paperYellow: 0, emboss: 0, edgeChew: 0, woodSplinters: 0,
    dotGain: 0, feather: 0, inkDensity: 1, inkLift: 0,
    pinholes: 0, rollerSkips: 0, inkPooling: 0, inkHalo: 0,
    plateMisreg: 0, showThrough: 0, backOffsetX: 0, backScale: 1,
    gutterShadow: 0, gutterCurl: 0, skew: 0, lampVignette: 0,
    cisFringe: 0, scannerDust: 0, scanNoise: 0, contrast: 1,
    motionBlur: 0, cisBands: 0, sensorPixel: 0,
  });
  function prender(src, over) {
    paper.setImage(src, 4096);
    Object.assign(paper.params, PNEUT, over || {});
    paper.render();
    const gl = paper.gl, w = paper.size.w, h = paper.size.h;
    const raw = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    const px = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) px.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    return { px, w, h };
  }
  const PW = 512, PH = 512;
  const pc = document.createElement('canvas'); pc.width = PW; pc.height = PH;
  const pg = pc.getContext('2d');
  pg.fillStyle = '#fff'; pg.fillRect(0, 0, PW, PH);
  pg.fillStyle = '#000'; pg.fillRect(40, 40, 160, 200); // сплошная чёрная область слева
  // 2x2 скринтон внизу слева
  for (let y = 280; y < 440; y += 4) for (let x = 40; x < 200; x += 4) pg.fillRect(x, y, 2, 2);

  // P1: mix=0 exact и нейтраль <= 2
  { const m0 = prender(pc, { mix: 0, dotGain: 0.8, paperTone: 2 });
    const sd = pg.getImageData(0, 0, PW, PH).data;
    let mx = 0; for (let i = 0; i < sd.length; i += 4) for (let k = 0; k < 3; k++) mx = Math.max(mx, Math.abs(sd[i + k] - m0.px[i + k]));
    log('P1 paper mix=0 max diff (0)', mx);
    const n1 = prender(pc, { mix: 1 });
    log('P1 paper neutral center diff (<=2)', diff(n1, m0, 240, 40, 460, 460)); }
  // P2: 1-bit 1px шахматка сохраняется при oneBitMode=1
  { const ch = document.createElement('canvas'); ch.width = 256; ch.height = 256; const cg = ch.getContext('2d');
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { cg.fillStyle = (x + y) % 2 ? '#fff' : '#000'; cg.fillRect(x, y, 1, 1); }
    const o = prender(ch, { oneBitMode: 1 });
    const i = (128 * 256 + 128) * 4;
    log('P2 1-bit 1px checker [0,255]+-2', [o.px[i], o.px[i + 4]]); }
  // P3: dotGain монотонно темнит растр и не темнит белое поле
  { const g0 = prender(pc, { dotGain: 0 }), g1 = prender(pc, { dotGain: 0.5 }), g2 = prender(pc, { dotGain: 1 });
    const meanBox = (r, x0, y0, x1, y1) => { let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += r.px[(y * r.w + x) * 4]; n++; } return +(s / n).toFixed(2); };
    const m0 = meanBox(g0, 50, 290, 190, 430), m1 = meanBox(g1, 50, 290, 190, 430), m2 = meanBox(g2, 50, 290, 190, 430);
    const wDiff = diff(g0, g2, 260, 40, 460, 220);
    log('P3 dotGain monotonic & white clean', m0 > m1 && m1 > m2 && (m0 - m2) > 10 && wDiff <= 1 ? m0 + '>' + m1 + '>' + m2 + '|w=' + wDiff : false); }
  // P4: feather даёт неоднородный капиллярный край по Y
  { const f0 = prender(pc, { feather: 0 }), f1 = prender(pc, { feather: 0.8 });
    const fd = diff(f0, f1, 194, 48, 206, 232);
    const vals = []; for (let y = 50; y < 230; y++) vals.push(f1.px[(y * PW + 200) * 4]);
    const mu = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mu) * (b - mu), 0) / vals.length);
    log('P4 feather edge diff & Y-var', fd > 4 && sd > 5 ? fd.toFixed(1) + '|sd=' + sd.toFixed(1) : false); }
  // P5: pinholes и rollerSkips открывают поры в чёрном, не трогая белое
  { const v0 = prender(pc, { pinholes: 0, rollerSkips: 0 }), v1 = prender(pc, { pinholes: 0.8, rollerSkips: 0.8 });
    let ch = 0; for (let y = 50; y < 230; y++) for (let x = 50; x < 190; x++) if (v1.px[(y * PW + x) * 4] - v0.px[(y * PW + x) * 4] > 20) ch++;
    const wDiff = diff(v0, v1, 260, 40, 460, 220);
    log('P5 voiding black px (>500) & white<=1', ch > 500 && wDiff <= 1 ? ch : false); }
  // P6: волокна и рельеф + смена DPI 600->2400
  // После введения ref_k (min(res)/1400 = 0.45 на 512×512), sqrt(dpi/600) и защиты Найквиста max(2.0, ...)
  // исчез субнайквистов алиасинг <2 px, ранее искусственно завышавший sd и dpiDiff на мелком 512 px тесте;
  // порог скорректирован под инвариантную модель (sd > 1.2 и dpiDiff > 0.4).
  { const t600 = prender(pc, { fiberStrength: 0.6, bumpLight: 0.5, simDpi: 600 });
    const t2400 = prender(pc, { fiberStrength: 0.6, bumpLight: 0.5, simDpi: 2400 });
    const vs = []; for (let y = 60; y < 200; y += 2) for (let x = 280; x < 440; x += 2) vs.push(t600.px[(y * PW + x) * 4]);
    const mu = vs.reduce((a, b) => a + b, 0) / vs.length;
    const sd = Math.sqrt(vs.reduce((a, b) => a + (b - mu) * (b - mu), 0) / vs.length);
    const dpiDiff = diff(t600, t2400, 280, 60, 440, 200);
    log('P6 fiber texture & 600->2400 DPI', sd > 1.2 && dpiDiff > 0.4 ? 'sd=' + sd.toFixed(1) + '|dpi=' + dpiDiff : false); }
  // P7: просвет обратной стороны (showThrough)
  { const s0 = prender(pc, { showThrough: 0 }), s1 = prender(pc, { showThrough: 0.7 });
    const sd = diff(s0, s1, 320, 60, 460, 220);
    log('P7 showThrough mirror ghost (3..25)', sd >= 3 && sd <= 25 ? sd : false); }
  // P8: тень корешка слева > справа и CIS-кайма |R-B| > 4
  { const g0 = prender(pc, { gutterShadow: 0.8, gutterSide: -1 });
    let sl = 0, sr = 0, n = 0;
    for (let y = 260; y < 440; y++) for (let x = 0; x < 24; x++) { sl += g0.px[(y * PW + x) * 4]; sr += g0.px[(y * PW + (PW - 1 - x)) * 4]; n++; }
    const gDiff = +((sr - sl) / n).toFixed(1);
    const c1 = prender(pc, { cisFringe: 0.8 });
    let maxRB = 0; for (let y = 60; y < 220; y++) for (let x = 195; x < 206; x++) { const ii = (y * PW + x) * 4; maxRB = Math.max(maxRB, Math.abs(c1.px[ii] - c1.px[ii + 2])); }
    log('P8 gutter>15 & CIS |R-B|>4', gDiff > 15 && maxRB > 4 ? gDiff + '|rb=' + maxRB : false); }
  // P9: детерминизм и освобождение контекстов PaperPrint
  { const a = prender(pc, { fiberStrength: 0.6, pinholes: 0.5, seed: 55 }), b = prender(pc, { fiberStrength: 0.6, pinholes: 0.5, seed: 55 });
    let eq = a.px.length === b.px.length; for (let i = 0; eq && i < a.px.length; i++) if (a.px[i] !== b.px[i]) eq = false;
    const live = [];
    for (let i = 0; i < 3; i++) { const c2 = document.createElement('canvas'); c2.width = 2; c2.height = 2; const pe = new PaperPrint(c2); pe.setImage(pc, 4096); await pe.toBlob('image/png'); live.push(pe); pe.dispose(); }
    log('P9 paper determinism & 0 live ctx', eq && live.filter((e) => !e.gl.isContextLost()).length === 0); }
  // P10: желтизна листа (paperYellow R-B > 25) и 3D-тиснение бумаги (emboss)
  { const y1 = prender(pc, { paperYellow: 0.8 });
    let rb = 0, n = 0; for (let y = 80; y < 200; y += 2) for (let x = 280; x < 440; x += 2) { const ii = (y * PW + x) * 4; rb += y1.px[ii] - y1.px[ii + 2]; n++; }
    const rbMean = +(rb / n).toFixed(1);
    const e0 = prender(pc, { emboss: 0 }), e1 = prender(pc, { emboss: 0.8 });
    const ed = diff(e0, e1, 260, 60, 440, 220);
    log('P10 paperYellow R-B>25 & emboss>3', rbMean > 25 && ed > 3 ? rbMean + '|emb=' + ed : false); }
  // P11: обгрызанный край (edgeChew без порчи белого) и щепа (woodSplinters)
  { const c0 = prender(pc, { edgeChew: 0 }), c1 = prender(pc, { edgeChew: 0.8 });
    const cd = diff(c0, c1, 194, 48, 206, 232);
    const cw = diff(c0, c1, 260, 40, 460, 220);
    const w0 = prender(pc, { woodSplinters: 0 }), w1 = prender(pc, { woodSplinters: 0.9 });
    let spPx = 0; for (let y = 40; y < 460; y++) for (let x = 250; x < 480; x++) if (w0.px[(y * PW + x) * 4 + 2] - w1.px[(y * PW + x) * 4 + 2] > 18) spPx++;
    log('P11 edgeChew>4 w<=1 & woodSplinters>80', cd > 4 && cw <= 1 && spPx > 80 ? cd + '|w=' + cw + '|sp=' + spPx : false); }
  // P12: локальный смаз (motionBlur) и баги CIS-сканера (cisBands)
  { const m0 = prender(pc, { motionBlur: 0 }), m1 = prender(pc, { motionBlur: 0.9 });
    const md = diff(m0, m1, 44, 284, 196, 436);
    const mx = maxDiff(m0, m1, 44, 284, 196, 436);
    const b0 = prender(pc, { cisBands: 0 }), b1 = prender(pc, { cisBands: 0.9 });
    const bd = diff(b0, b1, 0, 0, PW, PH);
    log('P12 motionBlur>2 & cisBands>0.3', 'md=' + md.toFixed(2) + '|mx=' + mx.toFixed(2) + '|cis=' + bd.toFixed(2)); }
  // P13: пикселизация датчика (sensorPixel=6 даёт ровные блоки 6x6 + ХА на границах блоков)
  { const px6 = prender(pc, { sensorPixel: 6, cisFringe: 0.6, scanNoise: 0.3 });
    let inBlockDiff = 0, crossDiff = 0, maxGM = 0;
    for (let y = 60; y < 220; y += 6) {
      const i0 = (y * PW + 198) * 4, i1 = (y * PW + 199) * 4, iNext = (y * PW + 204) * 4;
      inBlockDiff += Math.abs(px6.px[i0] - px6.px[i1]) + Math.abs(px6.px[i0 + 1] - px6.px[i1 + 1]);
      crossDiff += Math.abs(px6.px[i0] - px6.px[iNext]);
      for (let x = 186; x < 216; x += 6) {
        const j = (y * PW + x) * 4;
        maxGM = Math.max(maxGM, Math.abs(px6.px[j + 1] - 0.5 * (px6.px[j] + px6.px[j + 2])));
      }
    }
    log('P13 sensorPixel blocks & GM fringe', inBlockDiff === 0 && crossDiff > 500 && maxGM > 10 ? 'blk=0|x=' + crossDiff + '|gm=' + maxGM.toFixed(1) : false); }
  // P14: полноразмерный тайловый экспорт >5000 px (5200×384 по X + 384×5200 по Y) и бесшовность на стыках 2048
  { const checkTiled = async (BW, BH, cx, cy) => {
      const bc = document.createElement('canvas'); bc.width = BW; bc.height = BH;
      const bg = bc.getContext('2d');
      bg.fillStyle = '#fff'; bg.fillRect(0, 0, BW, BH);
      bg.fillStyle = '#000'; bg.fillRect(Math.max(0, cx - 100), Math.max(0, cy - 100), 200, 200);
      Object.assign(paper.params, PNEUT, { simDpi: 2400, fiberStrength: 0.7, paperYellow: 0.35, dotGain: 0.35, emboss: 0.4, sensorPixel: 4, cisFringe: 0.3 });
      const blob = await paper.exportFullPng(bc, null);
      const url = URL.createObjectURL(blob);
      const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      URL.revokeObjectURL(url);
      const cExp = document.createElement('canvas'); cExp.width = 128; cExp.height = 128;
      cExp.getContext('2d').drawImage(im, cx - 64, cy - 64, 128, 128, 0, 0, 128, 128);
      const dExp = cExp.getContext('2d').getImageData(0, 0, 128, 128).data;
      paper.setCrop(bc, cx - 128, cy - 128, 256, 256);
      paper.render();
      const raw = new Uint8Array(128 * 128 * 4);
      paper.gl.bindFramebuffer(paper.gl.FRAMEBUFFER, null);
      paper.gl.readPixels(64, 64, 128, 128, paper.gl.RGBA, paper.gl.UNSIGNED_BYTE, raw);
      let maxSeam = 0;
      for (let r = 0; r < 128; r++) for (let c = 0; c < 128; c++) {
        const a = (r * 128 + c) * 4, b = ((127 - r) * 128 + c) * 4;
        for (let k = 0; k < 3; k++) maxSeam = Math.max(maxSeam, Math.abs(dExp[a + k] - raw[b + k]));
      }
      return { ok: im.naturalWidth === BW && im.naturalHeight === BH && maxSeam <= 2, w: im.naturalWidth, h: im.naturalHeight, seam: maxSeam };
    };
    const rx = await checkTiled(5200, 256, 2048, 128);
    const ry = await checkTiled(256, 5200, 128, 2048);
    log('P14 tiled >5000px X/Y PNG & zero seam (<=2)', rx.ok && ry.ok ? rx.w + 'x' + rx.h + '(' + rx.seam + ')|' + ry.w + 'x' + ry.h + '(' + ry.seam + ')' : false); }
  // P15: плоский цветной полутон (#d08040) под «Тушь на акварельной бумаге» и «Макро 2400 DPI · чистый оттиск» без прогрызов
  { const fc = document.createElement('canvas'); fc.width = 256; fc.height = 256;
    const fg = fc.getContext('2d'); fg.fillStyle = '#d08040'; fg.fillRect(0, 0, 256, 256);
    const patchSd = (presetName) => {
      const r = prender(fc, PAPER.PRESETS[presetName]);
      const vs = [];
      for (let y = 64; y < 192; y += 2) for (let x = 64; x < 192; x += 2) {
        const i = (y * 256 + x) * 4;
        vs.push(0.2126 * r.px[i] + 0.7152 * r.px[i + 1] + 0.0722 * r.px[i + 2]);
      }
      const mu = vs.reduce((a, b) => a + b, 0) / vs.length;
      return Math.sqrt(vs.reduce((a, b) => a + (b - mu) * (b - mu), 0) / vs.length);
    };
    const sdWc = patchSd('Тушь на акварельной бумаге');
    const sdMac = patchSd('Макро 2400 DPI · чистый оттиск');
    log('P15 flat #d08040 patch SD (<8/<8)', 'wc=' + sdWc.toFixed(2) + '|mac=' + sdMac.toFixed(2)); }
  // P16: гладкость dotGain у белого (#fefefe против #ffffff < 6/255)
  { const cw = document.createElement('canvas'); cw.width = 128; cw.height = 128;
    const g1 = cw.getContext('2d'); g1.fillStyle = '#ffffff'; g1.fillRect(0, 0, 128, 128);
    const rw = prender(cw, { dotGain: 0.6 });
    const g2 = cw.getContext('2d'); g2.fillStyle = '#fefefe'; g2.fillRect(0, 0, 128, 128);
    const rn = prender(cw, { dotGain: 0.6 });
    const wd = diff(rw, rn, 16, 16, 112, 112);
    log('P16 dotGain smooth near white (<6)', wd < 6 ? wd : false); }
  // P17: непрерывность plateMisreg (0.0 -> 0.05 на цветном градиенте < 1.5)
  { const gc = document.createElement('canvas'); gc.width = 256; gc.height = 256;
    const gg = gc.getContext('2d');
    const id = gg.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      id.data[i] = x; id.data[i + 1] = y; id.data[i + 2] = 255 - x; id.data[i + 3] = 255;
    }
    gg.putImageData(id, 0, 0);
    const m0 = prender(gc, { colorMode: 1, plateMisreg: 0.0 });
    const m05 = prender(gc, { colorMode: 1, plateMisreg: 0.05 });
    const md = diff(m0, m05, 32, 32, 224, 224);
    log('P17 plateMisreg continuous (<1.5)', md < 1.5 ? md : false);
    /* Активность сдвига: plateMisreg=2.0 на контрастной полосе обязан давать заметную разницу,
       иначе рандомизация векторов от seed могла бы обнулить эффект. */
    const band = document.createElement('canvas'); band.width = 256; band.height = 256;
    const bgc = band.getContext('2d');
    bgc.fillStyle = '#000'; bgc.fillRect(0, 0, 256, 256);
    bgc.fillStyle = '#fff';
    for (let x = 0; x < 256; x += 32) bgc.fillRect(x, 0, 16, 256);
    const p0 = prender(band, { colorMode: 1, plateMisreg: 0.0 });
    const p2 = prender(band, { colorMode: 1, plateMisreg: 2.0 });
    const pd = diff(p0, p2, 0, 0, 256, 256);
    log('P17 plateMisreg active 2.0 (>5)', pd > 5 ? pd : false); }
  // P18: живой спавн пор (рост pinholes = новые поры в новых местах, без «болота») + рандом от seed
  { const bc2 = document.createElement('canvas'); bc2.width = 256; bc2.height = 256;
    const bg2 = bc2.getContext('2d'); bg2.fillStyle = '#000'; bg2.fillRect(0, 0, 256, 256);
    const hitMask = (pin) => {
      const r = prender(bc2, { pinholes: pin });
      const m = new Uint8Array(256 * 256);
      let n = 0;
      for (let i = 0; i < 256 * 256; i++) {
        const l = 0.2126 * r.px[i * 4] + 0.7152 * r.px[i * 4 + 1] + 0.0722 * r.px[i * 4 + 2];
        if (l > 40) { m[i] = 1; n++; }
      }
      return { m, n, frac: n / (256 * 256) };
    };
    const h25 = hitMask(0.25);
    const h85 = hitMask(0.85);
    /* Новые поры появляются в новых местах, а старые не раздуваются в гигантские лужи */
    let fresh = 0;
    for (let i = 0; i < 256 * 256; i++) if (h85.m[i] && !h25.m[i]) fresh++;
    /* Строгая монотонность по всему диапазону ползунка pinholes */
    const sweep = [0, 0.2, 0.4, 0.6, 0.8, 1.0].map((p) => hitMask(p).frac);
    const monotone = sweep.every((v, i) => i === 0 || v >= sweep[i - 1] - 1e-9);
    const ok = h25.frac > 0.002 && h25.frac < h85.frac && h85.frac < 0.45 && fresh > 50 && monotone;
    log('P18 pinhole spawn monotonic & clustered', ok
      ? 'f25=' + h25.frac.toFixed(4) + '|f85=' + h85.frac.toFixed(4) + '|fresh=' + fresh + '|mono=' + monotone
      : false); }
  // P18b: два разных seed на цветной контрастной сцене дают заметно разный результат
  { const csc = document.createElement('canvas'); csc.width = 256; csc.height = 256;
    const cg2 = csc.getContext('2d');
    const id2 = cg2.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      id2.data[i] = (x * 7) & 255; id2.data[i + 1] = (y * 5) & 255; id2.data[i + 2] = ((x + y) * 3) & 255; id2.data[i + 3] = 255;
    }
    cg2.putImageData(id2, 0, 0);
    const r1 = prender(csc, { plateMisreg: 2.0, fiberStrength: 0.6, seed: 1337 });
    const r2 = prender(csc, { plateMisreg: 2.0, fiberStrength: 0.6, seed: 4242 });
    const sd = diff(r1, r2, 0, 0, 256, 256);
    log('P18 seed variance (>3)', sd > 3 ? sd : false); }
  // P19: макро-разводы (wash) реально читаются — по итогам аудита (амплитуда была ±1.3%, глазом не ловилось)
  { const wcv = document.createElement('canvas'); wcv.width = 512; wcv.height = 512;
    const wg = wcv.getContext('2d'); wg.fillStyle = '#808080'; wg.fillRect(0, 0, 512, 512);
    const q0 = prender(wcv, { inkPooling: 0 });
    const q1 = prender(wcv, { inkPooling: 0.6 });
    /* Низкочастотная составляющая разности (блочные средние 64 px) — это и есть разводы;
       мелкая грануляция внутри блока усредняется. */
    const bm = [];
    for (let by = 0; by < 512; by += 64) for (let bx = 0; bx < 512; bx += 64) {
      let s = 0, n = 0;
      for (let y = by; y < by + 64; y += 2) for (let x = bx; x < bx + 64; x += 2) {
        const i = (y * 512 + x) * 4;
        s += 0.2126 * (q1.px[i] - q0.px[i]) + 0.7152 * (q1.px[i + 1] - q0.px[i + 1]) + 0.0722 * (q1.px[i + 2] - q0.px[i + 2]);
        n++;
      }
      bm.push(s / n);
    }
    const mu = bm.reduce((a, b) => a + b, 0) / bm.length;
    const sdw = Math.sqrt(bm.reduce((a, b) => a + (b - mu) * (b - mu), 0) / bm.length);
    log('P19 wash macro visible (blockSD > 1.5)', sdw > 1.5 ? sdw : false); }
  paper.dispose();
}
document.getElementById('out').textContent = JSON.stringify(R, null, 1);
`;

const harness = `<!DOCTYPE html><html><body><pre id="out">PENDING</pre><script>
${block}
${rd('src/vhs-crt.js')}
${rd('src/paper-print.js')}
${rd('src/demo-scene.js')}
(async () => { try { ${measure} } catch (e) { document.getElementById('out').textContent = 'ERR ' + (e.stack || e); } })();
</script></body></html>`;
fs.writeFileSync(path.join(out, 'harness.html'), harness);

// Страница приложения + проверки интерфейса
const app = rd('build/vhs-crt.html');
const ui = `<pre id="uiout">PENDING</pre><script>
(async () => { const R = {}; try {
  const cv = document.getElementById('view'); const gl = window.__app.gl;
  const px = new Uint8Array(cv.width * cv.height * 4); gl.readPixels(0, 0, cv.width, cv.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let nz = 0; for (let i = 0; i < px.length; i += 4) if (px[i] | px[i + 1] | px[i + 2]) nz++;
  R['R10 nonblack px right after load (>0)'] = nz;
  R['R1 maskType control present'] = !!document.querySelector('[data-param=maskType] .seg');
  R['R1 presets with maskType 2'] = Object.entries(VHS.PRESETS).filter(([, p]) => p.maskType === 2).map(([k]) => k).join(',');
  document.getElementById('cs').click();
  document.querySelectorAll('#presets button')[2].click();
  R['R2 colorSpace kept after preset'] = window.__app.params.colorSpace;
  R['presets real/art'] = VHS.PRESET_GROUPS.real.length + '/' + VHS.PRESET_GROUPS.anime.length + '/' + VHS.PRESET_GROUPS.art.length;
  R['real presets have no scanCount'] = VHS.PRESET_GROUPS.real.concat(VHS.PRESET_GROUPS.anime).every((n) => !('scanCount' in VHS.PRESETS[n]));
  const pb = [...document.querySelectorAll('#presets button')];
  R['preset buttons'] = pb.length;
  document.getElementById('std').click();
  R['std PAL scanCount'] = window.__app.params.scanCount;
  pb[0].click();
  R['real preset keeps PAL scanCount'] = window.__app.params.scanCount;
  const sp = VHS.PRESETS['VHS SP · бытовой ТВ'], ep = VHS.PRESETS['VHS EP · бытовой ТВ'];
  R['EP softer than SP'] = ep.blurH > sp.blurH && ep.bleed > sp.bleed && ep.noise > sp.noise;
  document.getElementById('reset').click();
  R['reset returns NTSC'] = window.__app.params.scanCount + '|' + document.getElementById('std').textContent;
  document.getElementById('compare').click();
  const cmpOn = window.__app.params.mix;
  document.getElementById('compare').click();
  R['compare toggle 0 then restore'] = cmpOn + '->' + window.__app.params.mix;
  document.getElementById('anim').click();
  await new Promise((r) => setTimeout(r, 80));
  document.getElementById('anim').click();
  R['anim pause keeps time'] = window.__app.params.time > 0 && document.getElementById('anim').textContent === 'Анимация: пауза';
  document.getElementById('reset').click();
  R['reset zeroes paused time'] = window.__app.params.time === 0 && document.getElementById('anim').textContent === 'Анимация: выкл';
  document.getElementById('step').click();
  R['step +1 advances 1/24s'] = window.__app.params.time > 0.03 && window.__app.params.time < 0.06 && document.getElementById('anim').textContent === 'Анимация: пауза';
  document.getElementById('split').click();
  R['split toggles curtain'] = document.getElementById('cwrap').classList.contains('split-on');
  document.getElementById('split').click();
  document.getElementById('zoom').click();
  const z100 = document.getElementById('stage').classList.contains('zoom-100');
  document.getElementById('zoom').click();
  const z200 = document.getElementById('stage').classList.contains('zoom-200');
  document.getElementById('zoom').click();
  const z400 = document.getElementById('stage').classList.contains('zoom-400');
  document.getElementById('zoom').click();
  R['zoom cycles 100/200/400/fit'] = z100 && z200 && z400 && !document.getElementById('stage').classList.contains('zoomed');
  window.__app.params.filmDamage = 0.77; window.__app.params.signalLoss = 0.33;
  const savedJ = window.__vhsTools.exportPresetJson();
  document.getElementById('reset').click();
  window.__vhsTools.importPresetJson(savedJ);
  R['preset JSON roundtrip'] = Math.abs(window.__app.params.filmDamage - 0.77) < 0.001 && Math.abs(window.__app.params.signalLoss - 0.33) < 0.001;
  const osdBefore = new Uint8Array(cv.width * cv.height * 4); gl.readPixels(0, 0, cv.width, cv.height, gl.RGBA, gl.UNSIGNED_BYTE, osdBefore);
  const osdChk = document.getElementById('osd-on'); osdChk.checked = true; osdChk.dispatchEvent(new Event('change'));
  const osdAfter = new Uint8Array(cv.width * cv.height * 4); gl.readPixels(0, 0, cv.width, cv.height, gl.RGBA, gl.UNSIGNED_BYTE, osdAfter);
  let osdCh = 0; for (let i = 0; i < osdBefore.length; i += 4) if (Math.abs(osdBefore[i] - osdAfter[i]) > 20) osdCh++;
  osdChk.checked = false; osdChk.dispatchEvent(new Event('change'));
  R['VHS OSD visible px (>200)'] = osdCh;
  const zb = window.__vhsTools.makeZip([{ name: 'a.png', data: new Uint8Array([1, 2, 3, 4]) }]);
  const zhead = new Uint8Array(await zb.slice(0, 4).arrayBuffer());
  R['batch ZIP valid header'] = zhead[0] === 0x50 && zhead[1] === 0x4b && zhead[2] === 0x03 && zhead[3] === 0x04;
  const zu = window.__vhsTools.makeZip([{ name: 'арт-1.png', data: new Uint8Array([1, 2, 3]) }]);
  const zub = new Uint8Array(await zu.arrayBuffer());
  const zdv = new DataView(zub.buffer);
  const nbLen = zdv.getUint16(26, true);
  const cdOff = 30 + nbLen + 3;
  R['batch ZIP UTF-8 flag (0x0800)'] = (zdv.getUint16(6, true) & 0x0800) === 0x0800 && (zdv.getUint16(cdOff + 8, true) & 0x0800) === 0x0800;
  // Переключение на вкладку «Бумага и печать»
  document.getElementById('tab-paper').click();
  const pPresetsCnt = document.querySelectorAll('#p-presets button').length;
  const pcv2 = document.getElementById('paper-view');
  const ppx = new Uint8Array(pcv2.width * pcv2.height * 4);
  window.__paperApp.gl.readPixels(0, 0, pcv2.width, pcv2.height, window.__paperApp.gl.RGBA, window.__paperApp.gl.UNSIGNED_BYTE, ppx);
  let pnz = 0; for (let i = 0; i < ppx.length; i += 4) if (ppx[i] | ppx[i + 1] | ppx[i + 2]) pnz++;
  R['paper tab active & 12 presets & rendered'] = document.body.dataset.tab === 'paper' && pPresetsCnt === 12 && pnz > 0;
  document.getElementById('tab-vhs').click();
  const inp = document.getElementById('file'); const c = document.createElement('canvas'); c.width = 8; c.height = 8;
  const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const f = new File([blob], 'a.png', { type: 'image/png' });
  let loads = 0; const sz = () => document.getElementById('imeta').textContent;
  for (let i = 0; i < 2; i++) { const dt = new DataTransfer(); dt.items.add(f); inp.files = dt.files; inp.dispatchEvent(new Event('change')); R['R6 input value after change #' + (i + 1)] = JSON.stringify(inp.value); await new Promise((r) => setTimeout(r, 300)); }
  R['R6 imeta after loads'] = sz();
  // S1: сегментированный переключатель дискретного режима (gutterSide) меняет параметр
  document.getElementById('panel-settings').click();
  document.getElementById('tab-paper').click();
  const gsSeg = document.querySelector('.slider[data-param="gutterSide"] .seg');
  R['S1 gutterSide segmented control present'] = !!gsSeg && gsSeg.querySelectorAll('button').length === 3 ? true : false;
  const gsBefore = window.__paperApp.params.gutterSide;
  const gsBtns = gsSeg ? gsSeg.querySelectorAll('button') : [];
  gsBtns[2].click();
  R['S1 gutterSide changed by segment'] = window.__paperApp.params.gutterSide !== gsBefore ? window.__paperApp.params.gutterSide : false;
  // S2: двойной клик по подписи слайдера возвращает параметр к PAPER.DEFAULTS
  const gsLbl = document.querySelector('.slider[data-param="gutterSide"] .lbl');
  gsLbl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  R['S2 dblclick resets to DEFAULTS'] = window.__paperApp.params.gutterSide === PAPER.DEFAULTS.gutterSide ? window.__paperApp.params.gutterSide : false;
  // S3: зонд — числовое поле (не range) и обновление параметра
  const seedInp = document.querySelector('.slider[data-param="seed"][data-tab="paper"] input');
  R['S3 seed is number input'] = seedInp && seedInp.type === 'number' ? true : false;
  if (seedInp) {
    seedInp.value = '4242';
    seedInp.dispatchEvent(new Event('input'));
  }
  R['S3 seed input updates param'] = window.__paperApp.params.seed === 4242 ? window.__paperApp.params.seed : false;
  // S4: читаемый бейдж тона бумаги
  document.getElementById('tab-paper').click();
  const toneLbl = document.querySelector('.slider[data-param="paperTone"] .lbl span:last-child');
  R['S4 paperTone readable label'] = toneLbl && toneLbl.textContent.indexOf('·') > 0 ? toneLbl.textContent : false;
  // S5: дробное значение дискретного параметра — подсвечивается ближайший сегмент, а не «пусто»
  document.getElementById('tab-vhs').click();
  window.__vhsTools.importPresetJson(JSON.stringify({ mode: 'vhs', maskType: 1.4 }));
  const mtSeg = document.querySelector('.slider[data-param="maskType"] .seg');
  const mtAct = mtSeg ? mtSeg.querySelector('button.active') : null;
  const mtVal = document.querySelector('.slider[data-param="maskType"] .lbl span:last-child');
  R['S5 fractional segment picks nearest'] = mtAct && mtAct.dataset.v === '1' && mtVal && mtVal.textContent.trim() !== ''
    ? mtAct.textContent + '|' + mtVal.textContent : false;
  R['S5 imported maskType snapped to segment'] = window.__app.params.maskType === 1 ? window.__app.params.maskType : false;
  // S6: дублирующий заголовок «Зонд (Seed)» удалён, подсказка диапазона осталась в поле
  /* Проверяем именно панель: document.body.textContent включает исходник <script>,
     где эта строка осталась в комментарии. */
  const rpanel = document.querySelector('.sidebar-right');
  R['S6 no duplicate seed header'] = !!rpanel && rpanel.textContent.indexOf('Зонд (Seed)') === -1;
  const seedInput2 = document.querySelector('.slider[data-param="seed"][data-tab="paper"] input');
  R['S6 seed range hint in title'] = seedInput2 && /99999/.test(seedInput2.title) ? seedInput2.title : false;
  document.getElementById('tab-vhs').click();
  document.getElementById('panel-presets').click();
} catch (e) { R.ERR = String(e.stack || e); }
document.getElementById('uiout').textContent = JSON.stringify(R, null, 1); })();
</script>`;
fs.writeFileSync(path.join(out, 'ui.html'), app.replace('</script>\n</body>', '</script>\n' + ui + '\n</body>'));

// Страница приложения + проверки 3-колоночной раскладки (запускается на разных размерах окна)
const layout = `<pre id="layoutout">PENDING</pre><script>
(async () => { const R = {}; try {
  const q = (s) => document.querySelector(s);
  const rect = (el) => el.getBoundingClientRect();
  const shown = (el) => !!el && rect(el).width > 0 && rect(el).height > 0;
  const vw = window.innerWidth, vh = window.innerHeight;
  R['L0 viewport'] = vw + 'x' + vh;
  const la = q('aside.sidebar-left');
  const ra = q('aside.sidebar-right');
  const stage = q('#stage');
  const presets = q('#presets');
  const mix = q('.slider[data-param="mix"]');
  R['L1 left presets visible'] = shown(presets);
  R['L1 stage visible'] = shown(stage);
  R['L1 right mix slider visible'] = shown(mix);
  const lr = rect(la), sr = rect(stage), rr = rect(ra);
  /* Три колонки стоят рядом и не перекрываются */
  R['L1 three columns side by side'] = (lr.right <= sr.left + 1 && sr.right <= rr.left + 1) ? true : false;
  /* Шапка не переносится на две строки */
  const hh = Math.round(rect(q('header')).height);
  R['L2 header height (<52)'] = hh;
  /* Слайдер mix виден в области просмотра правой панели без прокрутки */
  const mr = rect(mix);
  R['L2 mix slider in view'] = (shown(mix) && mr.top >= rr.top - 1 && mr.bottom <= rr.bottom + 1) ? true : false;
  R['L2 stage width'] = Math.round(sr.width);
  /* Холст шире, чем при наивной раскладке «старый сайдбар 340px + правая панель 310px» */
  R['L2 stage wider than 340+310 sidebar'] = Math.round(sr.width) > vw - 650 ? true : false;
  /* Все 12 пресетов бумаги должны помещаться в левой колонке без прокрутки */
  document.getElementById('tab-paper').click();
  const ppre = q('#p-presets');
  R['L3 paper presets visible'] = shown(ppre);
  R['L3 paper presets fit'] = (ppre.scrollHeight <= rect(ppre.parentElement).height + 2) ? true : false;
  document.getElementById('tab-vhs').click();
  /* L4: портретный лист манги должен вписываться в сцену без вертикального скролла */
  const pcan = document.createElement('canvas'); pcan.width = 1000; pcan.height = 1600;
  const pgc = pcan.getContext('2d');
  pgc.fillStyle = '#fff'; pgc.fillRect(0, 0, 1000, 1600);
  pgc.fillStyle = '#111'; pgc.fillRect(120, 120, 760, 1360);
  const pblob = await new Promise((r) => pcan.toBlob(r, 'image/png'));
  const pfile = new File([pblob], 'portrait.png', { type: 'image/png' });
  const finp = q('#file');
  const dt = new DataTransfer(); dt.items.add(pfile);
  finp.files = dt.files; finp.dispatchEvent(new Event('change'));
  await new Promise((r) => setTimeout(r, 800));
  const st = q('#stage');
  R['L4 portrait canvas css height'] = Math.round(rect(q('#view')).height);
  R['L4 stage scrollHeight/clientHeight'] = st.scrollHeight + '/' + st.clientHeight;
  R['L4 portrait canvas fits stage'] = st.scrollHeight <= st.clientHeight + 1 ? true : false;
  /* L5: курсор подписи параметра — обычный указатель, а не ns-resize */
  R['L5 label cursor is not ns-resize'] = getComputedStyle(q('.slider .lbl')).cursor !== 'ns-resize';
} catch (e) { R.ERR = String(e.stack || e); }
document.getElementById('layoutout').textContent = JSON.stringify(R, null, 1); })();
</script>`;
fs.writeFileSync(path.join(out, 'layout.html'), app.replace('</script>\n</body>', '</script>\n' + layout + '\n</body>'));
console.log('ok');

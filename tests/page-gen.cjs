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
document.getElementById('out').textContent = JSON.stringify(R, null, 1);
`;

const harness = `<!DOCTYPE html><html><body><pre id="out">PENDING</pre><script>
${block}
${rd('src/vhs-crt.js')}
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
  R['R1 maskType slider present'] = !!document.querySelector('[data-param=maskType] input');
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
  R['zoom cycles 100/200/fit'] = z100 && z200 && !document.getElementById('stage').classList.contains('zoomed');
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
  const inp = document.getElementById('file'); const c = document.createElement('canvas'); c.width = 8; c.height = 8;
  const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const f = new File([blob], 'a.png', { type: 'image/png' });
  let loads = 0; const sz = () => document.getElementById('imeta').textContent;
  for (let i = 0; i < 2; i++) { const dt = new DataTransfer(); dt.items.add(f); inp.files = dt.files; inp.dispatchEvent(new Event('change')); R['R6 input value after change #' + (i + 1)] = JSON.stringify(inp.value); await new Promise((r) => setTimeout(r, 300)); }
  R['R6 imeta after loads'] = sz();
} catch (e) { R.ERR = String(e.stack || e); }
document.getElementById('uiout').textContent = JSON.stringify(R, null, 1); })();
</script>`;
fs.writeFileSync(path.join(out, 'ui.html'), app.replace('</script>\n</body>', '</script>\n' + ui + '\n</body>'));
console.log('ok');

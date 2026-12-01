/**
 *
 */

const SLOT_ORDER = ['g_time', 'g_ctrl', 'vhs_a', 'vhs_b', 'vhs_c', 'vhs_d', 'crt_a', 'crt_b', 'crt_c', 'rsv0', 'rsv1', 'rsv2'];

const PARAM_LAYOUT = [
  ['resolution', 'g_time', 0], ['time', 'g_time', 2], ['seed', 'g_time', 3],
  ['mix', 'g_ctrl', 0], ['chromaSiting', 'g_ctrl', 1], ['colorSpace', 'g_ctrl', 2], ['chromaVert', 'g_ctrl', 3],
  ['chromaSub', 'vhs_a', 1], ['chromaShift', 'vhs_a', 2], ['chromaDrift', 'vhs_a', 3],
  ['noise', 'vhs_a', 0], ['lumaRing', 'vhs_b', 0], ['blurH', 'vhs_b', 1], ['bleed', 'vhs_b', 2], ['dropout', 'vhs_b', 3],
  ['tracking', 'vhs_c', 0], ['jitter', 'vhs_c', 1], ['blackLift', 'vhs_c', 2], ['saturation', 'vhs_c', 3],
  ['interlace', 'vhs_d', 0], ['contrast', 'vhs_d', 1], ['gain', 'vhs_d', 2], ['headSwitch', 'vhs_d', 3],
  ['curvature', 'crt_a', 0], ['scanline', 'crt_a', 1], ['scanCount', 'crt_a', 2], ['maskStrength', 'crt_a', 3],
  ['maskType', 'crt_b', 0], ['bloom', 'crt_b', 1], ['vignette', 'crt_b', 2], ['warm', 'crt_b', 3],
  ['bloomThreshold', 'crt_c', 0], ['bloomRadius', 'crt_c', 1], ['glow', 'crt_c', 2], ['crush', 'crt_c', 3],
  ['aberration', 'rsv1', 0], ['dotCrawl', 'rsv1', 1], ['filmGrain', 'rsv1', 2], ['halation', 'rsv1', 3],
  ['ghostEcho', 'rsv0', 2], ['shadowTint', 'rsv0', 3],
  ['filmDamage', 'rsv2', 0], ['edgeBlur', 'rsv2', 1], ['syncPull', 'rsv2', 2], ['signalLoss', 'rsv2', 3],
];

const UBO_FLOATS = SLOT_ORDER.length * 4;

const DEFAULTS = {
  mix: 1, colorSpace: 0, seed: 1337, time: 0,
  chromaSub: 0.85, chromaShift: 2.2, chromaDrift: 1.6,
  noise: 0.16, lumaRing: 0.12, blurH: 0.75, bleed: 0.42, dropout: 0.30,
  tracking: 0.30, jitter: 0.22, blackLift: 0.07, saturation: 0.84,
  interlace: 0.35, contrast: 1.06, gain: 0.94, headSwitch: 0.55,
  curvature: 0.42, scanline: 0.32, scanCount: 240, maskStrength: 0.42,
  maskType: 1, bloom: 0.24, vignette: 0.55, warm: 0.55,
  bloomThreshold: 0.55, bloomRadius: 1.6, glow: 0.55, crush: 1.6, aberration: 1.4,
  dotCrawl: 0, filmGrain: 0, chromaVert: 0,
  chromaSiting: 0, ghostEcho: 0, shadowTint: 0, halation: 0,
  filmDamage: 0, edgeBlur: 0, syncPull: 0, signalLoss: 0,
};

/* ---- Реальные режимы -------------------------------------------------------
   Полосы пропускания и задержка цветности калиброваны по ntsc-rs (MIT):
     SP: яркость 2.4 МГц, цветность 0.32 МГц, задержка цветности вправо (4 отсч.)
     LP: яркость 1.9 МГц, цветность 0.30 МГц, задержка (5 отсч.)
     EP: яркость 1.4 МГц, цветность 0.28 МГц, задержка (6 отсч.)
     LD: ~400 ТВЛ (5.0 МГц), широкая цветность; Эфир (AIR): ~4.2 МГц (330 ТВЛ)
   Дополнительно: chromaVert — вертикальное усреднение цветности (chroma_vert_blend),
   chromaSub = 0 (у аналоговой ленты цветность ограничена по горизонтали, а не 4:2:0). */
const SCAN_LINES = { NTSC: 240, PAL: 288 };

const SIGNAL = {
  SP: { tvl: 240, ctvl: 40, blurH: 0.72, bleed: 0.50, chromaVert: 0.45, noise: 0.08, dropout: 0.06, tracking: 0.05, jitter: 0.05, syncPull: 0.14, headSwitch: 0.22, chromaShift: 1.4, chromaDrift: 0.5, saturation: 0.92, blackLift: 0.04, lumaRing: 0.14 },
  LP: { tvl: 210, ctvl: 35, blurH: 0.92, bleed: 0.62, chromaVert: 0.65, noise: 0.14, dropout: 0.14, tracking: 0.10, jitter: 0.09, syncPull: 0.22, headSwitch: 0.32, chromaShift: 1.8, chromaDrift: 0.8, saturation: 0.86, blackLift: 0.06, lumaRing: 0.12 },
  EP: { tvl: 170, ctvl: 30, blurH: 1.25, bleed: 0.78, chromaVert: 0.85, noise: 0.22, dropout: 0.26, tracking: 0.20, jitter: 0.15, syncPull: 0.34, headSwitch: 0.46, chromaShift: 2.3, chromaDrift: 1.2, saturation: 0.80, blackLift: 0.08, lumaRing: 0.10 },
  LD: { tvl: 400, ctvl: 70, blurH: 0.35, bleed: 0.20, chromaVert: 0.0, noise: 0.04, dropout: 0.02, tracking: 0, jitter: 0.02, syncPull: 0.04, headSwitch: 0, chromaShift: 0.3, chromaDrift: 0, saturation: 0.98, blackLift: 0.02, lumaRing: 0.12 },
  AIR: { tvl: 330, ctvl: 100, blurH: 0.45, bleed: 0.15, chromaVert: 0.0, noise: 0.03, dropout: 0, tracking: 0, jitter: 0.02, syncPull: 0.08, headSwitch: 0, chromaShift: 0.2, chromaDrift: 0, saturation: 1.0, blackLift: 0.02, lumaRing: 0.08 },
};

const DISPLAY = {
  consumer: { maskType: 1, maskStrength: 0.32, scanline: 0.30, curvature: 0.24, edgeBlur: 0.32, vignette: 0.22, bloom: 0.16, bloomThreshold: 0.58, bloomRadius: 1.8, glow: 0.28, warm: 0.20, crush: 0.7, aberration: 0.8, interlace: 0.22, contrast: 1.02, gain: 0.99 },
  broadcast: { maskType: 0, maskStrength: 0.34, scanline: 0.45, curvature: 0.05, edgeBlur: 0.08, vignette: 0.08, bloom: 0.10, bloomThreshold: 0.62, bloomRadius: 1.4, glow: 0.20, warm: 0.06, crush: 0.5, aberration: 0.3, interlace: 0.20, contrast: 1.0, gain: 1.0 },
};

function realPreset(sig, disp) {
  const s = SIGNAL[sig];
  return Object.assign({
    mix: 1, chromaSub: 0,
    blurH: s.blurH, bleed: s.bleed, chromaVert: s.chromaVert,
    noise: s.noise, dropout: s.dropout, tracking: s.tracking, jitter: s.jitter, syncPull: s.syncPull, headSwitch: s.headSwitch,
    chromaShift: s.chromaShift, chromaDrift: s.chromaDrift, saturation: s.saturation,
    blackLift: s.blackLift, lumaRing: s.lumaRing,
  }, DISPLAY[disp]);
}

const REAL_NAMES = [
  ['VHS SP · бытовой ТВ', 'SP', 'consumer'], ['VHS LP · бытовой ТВ', 'LP', 'consumer'], ['VHS EP · бытовой ТВ', 'EP', 'consumer'],
  ['VHS SP · вещательный монитор', 'SP', 'broadcast'], ['VHS LP · вещательный монитор', 'LP', 'broadcast'], ['VHS EP · вещательный монитор', 'EP', 'broadcast'],
  ['Эфир · бытовой ТВ', 'AIR', 'consumer'], ['Эфир · вещательный монитор', 'AIR', 'broadcast'],
];

/* Старое аниме: цепочка «целлулоид → киноплёнка → телесъёмка → лента/LD → ЭЛТ».
   К реальным режимам добавлены плёночное зерно, dot crawl композитного NTSC и
   холодная точка белого японских ТВ (отрицательный warm ≈ 9300 K).
   Числа зерна и dot crawl — художественные, эталонов у них нет. */
const ANIME = [
  ['Аниме 80-е · 16мм плёнка', 'LD', 'consumer', {
    filmGrain: 0.28, filmDamage: 0.45, halation: 0.45, shadowTint: 0.45, blackLift: 0.06, saturation: 0.88, warm: 0.30,
    bleed: 0.16, blurH: 0.42, noise: 0.04, dropout: 0, jitter: 0.04, syncPull: 0.04, aberration: 0.6,
    curvature: 0.14, edgeBlur: 0.28, maskStrength: 0.14, scanline: 0.12, interlace: 0.0, vignette: 0.18,
  }, 'Киноплёнка 16 мм: царапины, пылинки и краевые засветки, красный halation на светах, тёплые тени и мягкая оптика.'],
  ['Аниме 80-е · плёнка + VHS', 'LP', 'consumer', {
    filmGrain: 0.25, filmDamage: 0.28, dotCrawl: 0.12, halation: 0.35, ghostEcho: 0.15, shadowTint: 0.25,
    saturation: 0.84, warm: 0.30, bleed: 0.48, blackLift: 0.07, contrast: 1.02, gain: 0.99,
    headSwitch: 0.26, dropout: 0.12, tracking: 0.06, jitter: 0.07, syncPull: 0.24, noise: 0.09,
    vignette: 0.20, bloom: 0.16, glow: 0.26, curvature: 0.20, edgeBlur: 0.34, chromaShift: 1.5, maskStrength: 0.18, scanline: 0.18, interlace: 0.18,
  }, 'Выцветшая плёнка с царапинами, halation и зерном, затем VHS LP: мягкое растекание, изгиб строк и расфокус краёв ЭЛТ.'],
  ['Аниме 90-е · ТВ NTSC-J', 'AIR', 'consumer', {
    filmGrain: 0.14, dotCrawl: 0.42, ghostEcho: 0.30, halation: 0.20, warm: -0.35, shadowTint: -0.35,
    saturation: 1.04, bleed: 0.22, blurH: 0.60, noise: 0.05, syncPull: 0.16, edgeBlur: 0.26, maskStrength: 0.20, scanline: 0.22, interlace: 0.20,
  }, 'Эфирный NTSC: dot crawl на контурах, эфирное эхо вправо, холодная точка белого японских ТВ (≈ 9300 K).'],
  ['Аниме 90-е · LaserDisc', 'LD', 'consumer', {
    filmGrain: 0.18, dotCrawl: 0.25, halation: 0.22, warm: -0.15, syncPull: 0.06, edgeBlur: 0.14, maskStrength: 0.18, scanline: 0.20, interlace: 0.18,
  }, 'LaserDisc ≈ 400 ТВЛ: чёткий лайн, композитный dot crawl и лёгкий плёночный ореол.'],
  ['Аниме 2000-е · DVD-рип', 'AIR', 'broadcast', {
    chromaSub: 0.75, chromaSiting: 0.45, lumaRing: 0.32, blurH: 0.35, bleed: 0.18, interlace: 0.12,
    noise: 0.03, syncPull: 0.0, aberration: 0.2, curvature: 0.0, edgeBlur: 0.0, maskStrength: 0.0, scanline: 0.0, vignette: 0.0,
    bloom: 0.06, glow: 0.10, warm: 0.0, crush: 0.3,
  }, 'Мастеринг DVD 2000-х: смещённый 4:2:0 (wrong siting), звон от шарпинга на контурах и лёгкая гребёнка без ЭЛТ-рамки.'],
];

const PRESETS = {
  'Аниме с VHS': {
    mix: 1, aberration: 1.4, curvature: 0.18, scanline: 0.10, scanCount: 240, maskStrength: 0.12, maskType: 1,
    bloom: 0.18, vignette: 0.28, warm: 0.70, chromaSub: 0.90, chromaShift: 2.6, chromaDrift: 2.0,
    blurH: 0.90, bleed: 0.50, dropout: 0.34, tracking: 0.26, jitter: 0.26,
    interlace: 0.50, noise: 0.18, saturation: 0.86, glow: 0.35, crush: 1.10,
    blackLift: 0.09, contrast: 1.04, gain: 0.96, headSwitch: 0.55, bloomRadius: 1.8, bloomThreshold: 0.52,
  },
  'Кинескоп': {
    mix: 1, aberration: 2.2, curvature: 0.62, edgeBlur: 0.52, scanline: 0.55, scanCount: 300, maskStrength: 0.62, maskType: 1,
    bloom: 0.34, vignette: 0.72, warm: 0.60, chromaSub: 0.60, chromaShift: 1.2, chromaDrift: 0.80,
    blurH: 0.70, bleed: 0.30, dropout: 0.10, tracking: 0.12, jitter: 0.08, syncPull: 0.18,
    interlace: 0.15, noise: 0.10, saturation: 0.95, glow: 0.85, crush: 2.20,
    blackLift: 0.05, contrast: 1.10, gain: 0.97, headSwitch: 0.10, bloomRadius: 2.4, bloomThreshold: 0.45,
  },
  'Затёртая кассета': {
    mix: 1, aberration: 3, curvature: 0.30, edgeBlur: 0.38, scanline: 0.20, scanCount: 240, maskStrength: 0.20, maskType: 1,
    bloom: 0.20, vignette: 0.45, warm: 0.80, chromaSub: 1.00, chromaShift: 4.2, chromaDrift: 3.4,
    blurH: 1.20, bleed: 0.70, dropout: 0.62, tracking: 0.55, jitter: 0.42, syncPull: 0.45, signalLoss: 0.08,
    interlace: 0.60, noise: 0.30, saturation: 0.72, glow: 0.40, crush: 1.40, gain: 0.88,
    blackLift: 0.12, contrast: 1.02, headSwitch: 0.85, bloomRadius: 1.6, bloomThreshold: 0.60,
  },
  'Чистый VHS': {
    mix: 1, aberration: 0.8, curvature: 0.0, scanline: 0.0, maskStrength: 0.0, bloom: 0.08, vignette: 0.08,
    warm: 0.40, chromaSub: 0.80, chromaShift: 1.8, chromaDrift: 1.2,
    blurH: 0.80, bleed: 0.35, dropout: 0.10, tracking: 0.06, jitter: 0.05, interlace: 0.50,
    noise: 0.12, saturation: 0.90, glow: 0.15, crush: 0.70, blackLift: 0.08,
    contrast: 1.03, gain: 0.98, headSwitch: 0.35, bloomRadius: 1.4, bloomThreshold: 0.55,
  },
  'Домашнее видео': {
    mix: 1, aberration: 1.2, curvature: 0.22, scanline: 0.14, scanCount: 260, maskStrength: 0.16, maskType: 1,
    bloom: 0.22, vignette: 0.34, warm: 0.88, chromaSub: 0.72, chromaShift: 1.6, chromaDrift: 1.4,
    blurH: 1.10, bleed: 0.42, dropout: 0.18, tracking: 0.14, jitter: 0.14,
    interlace: 0.45, noise: 0.20, saturation: 0.92, glow: 0.30, crush: 0.95,
    blackLift: 0.14, contrast: 0.98, gain: 0.94, headSwitch: 0.40, bloomRadius: 1.6, bloomThreshold: 0.60,
  },
  'Ночная запись': {
    mix: 1, aberration: 2.6, curvature: 0.26, scanline: 0.26, scanCount: 280, maskStrength: 0.26, maskType: 1,
    bloom: 0.42, vignette: 0.78, warm: 0.35, chromaSub: 1.00, chromaShift: 3.4, chromaDrift: 3.0,
    blurH: 1.30, bleed: 0.62, dropout: 0.40, tracking: 0.34, jitter: 0.30,
    interlace: 0.55, noise: 0.42, saturation: 0.70, glow: 0.70, crush: 2.60,
    blackLift: 0.18, contrast: 0.94, gain: 0.82, headSwitch: 0.72, bloomRadius: 2.2, bloomThreshold: 0.38,
  },
  'Пиратская копия': {
    mix: 1, aberration: 3.6, curvature: 0.24, edgeBlur: 0.42, scanline: 0.18, scanCount: 220, maskStrength: 0.14, maskType: 1,
    bloom: 0.16, vignette: 0.40, warm: 0.72, chromaSub: 1.00, chromaShift: 5.0, chromaDrift: 4.0,
    blurH: 1.60, bleed: 0.85, dropout: 0.70, tracking: 0.46, jitter: 0.38, syncPull: 0.52, signalLoss: 0.10,
    interlace: 0.65, noise: 0.34, saturation: 0.62, glow: 0.25, crush: 1.20,
    blackLift: 0.16, contrast: 0.92, gain: 0.90, headSwitch: 0.80, bloomRadius: 1.4, bloomThreshold: 0.66,
  },
  'Студийная копия': {
    mix: 1, aberration: 0.3, curvature: 0.04, scanline: 0.03, scanCount: 320, maskStrength: 0.05, maskType: 0,
    bloom: 0.10, vignette: 0.10, warm: 0.25, chromaSub: 0.45, chromaShift: 0.8, chromaDrift: 0.4,
    blurH: 0.55, bleed: 0.20, dropout: 0.04, tracking: 0.03, jitter: 0.04,
    interlace: 0.30, noise: 0.06, saturation: 0.96, glow: 0.12, crush: 0.40,
    blackLift: 0.04, contrast: 1.05, gain: 1.0, headSwitch: 0.10, bloomRadius: 1.2, bloomThreshold: 0.68,
  },
  'Аниме-фильм 80-х': {
    mix: 1, aberration: 1, curvature: 0.10, edgeBlur: 0.24, scanline: 0.06, scanCount: 240, maskStrength: 0.08, maskType: 0,
    bloom: 0.28, vignette: 0.30, warm: 0.78, chromaSub: 0.55, chromaShift: 1.4, chromaDrift: 0.9,
    blurH: 0.85, bleed: 0.34, dropout: 0.10, tracking: 0.08, jitter: 0.08, syncPull: 0.12, filmDamage: 0.35,
    interlace: 0.35, noise: 0.14, saturation: 0.78, glow: 0.55, crush: 1.30,
    blackLift: 0.10, contrast: 1.02, gain: 0.95, headSwitch: 0.20, bloomRadius: 2.6, bloomThreshold: 0.42,
  },
  'Телевещание': {
    mix: 1, aberration: 1.8, curvature: 0.34, edgeBlur: 0.26, scanline: 0.48, scanCount: 340, maskStrength: 0.50, maskType: 2,
    bloom: 0.26, vignette: 0.52, warm: 0.45, chromaSub: 0.40, chromaShift: 0.7, chromaDrift: 0.3,
    blurH: 0.45, bleed: 0.18, dropout: 0.03, tracking: 0.05, jitter: 0.03, syncPull: 0.14,
    interlace: 0.25, noise: 0.08, saturation: 1.08, glow: 0.60, crush: 1.60,
    blackLift: 0.03, contrast: 1.18, gain: 1.0, headSwitch: 0.06, bloomRadius: 1.8, bloomThreshold: 0.50,
  },
  'Сломанный трекинг': {
    mix: 1, aberration: 3.2, curvature: 0.28, edgeBlur: 0.35, scanline: 0.22, scanCount: 240, maskStrength: 0.20, maskType: 1,
    bloom: 0.24, vignette: 0.50, warm: 0.66, chromaSub: 0.95, chromaShift: 4.6, chromaDrift: 3.6,
    blurH: 1.15, bleed: 0.75, dropout: 0.85, tracking: 0.95, jitter: 0.80, syncPull: 0.72, signalLoss: 0.25,
    interlace: 0.70, noise: 0.36, saturation: 0.74, glow: 0.35, crush: 1.30,
    blackLift: 0.15, contrast: 1.0, gain: 0.92, headSwitch: 1.0, bloomRadius: 1.5, bloomThreshold: 0.58,
  },
  'Без обработки': { mix: 0, aberration: 0 },
};

/* Реальные режимы идут первыми в списке; подсказки показывают исходные ТВЛ */
const PRESET_INFO = {};
const PRESET_GROUPS = { real: [], anime: [], art: [] };
{
  const art = Object.assign({}, PRESETS);
  for (const k of Object.keys(PRESETS)) delete PRESETS[k];
  for (const [name, sig, disp] of REAL_NAMES) {
    PRESETS[name] = realPreset(sig, disp);
    PRESET_GROUPS.real.push(name);
    const s = SIGNAL[sig];
    PRESET_INFO[name] = 'Яркость ≈ ' + s.tvl + ' ТВЛ, цветность ≈ ' + s.ctvl + ' ТВЛ; ' +
      (disp === 'consumer' ? 'бытовой ЭЛТ (теневая маска)' : 'вещательный монитор (апертурная решётка)') +
      '. Число линий — по стандарту NTSC/PAL.';
  }
  for (const [name, sig, disp, over, info] of ANIME) {
    PRESETS[name] = Object.assign(realPreset(sig, disp), over);
    PRESET_GROUPS.anime.push(name);
    PRESET_INFO[name] = info;
  }
  for (const k of Object.keys(art)) { PRESETS[k] = art[k]; PRESET_GROUPS.art.push(k); }
}

function compile(gl, type, src, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || '';
    gl.deleteShader(sh);
    throw new Error(label + ': ' + log);
  }
  return sh;
}

function link(gl, vs, fs, label) {
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(label + ': ' + (gl.getProgramInfoLog(p) || ''));
  return p;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Не удалось загрузить изображение: ' + src));
    img.src = src;
  });
}

class VhsCrt {
  constructor(canvas, shaders) {
    const S = shaders || (typeof SHADERS !== 'undefined' ? SHADERS : null);
    if (!S) throw new Error('Шейдеры не переданы');

    const gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: false,
      preserveDrawingBuffer: true, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 недоступен в этом браузере');
    this.gl = gl;
    this.canvas = canvas;

    const vs = compile(gl, gl.VERTEX_SHADER, S.vert, 'vertex');
    this.progs = {
      ntscEnc: link(gl, vs, compile(gl, gl.FRAGMENT_SHADER, S.ntscEnc, 'ntsc_encode'), 'ntsc_encode'),
      ntscDec: link(gl, vs, compile(gl, gl.FRAGMENT_SHADER, S.ntscDec, 'ntsc_decode'), 'ntsc_decode'),
      pre: link(gl, vs, compile(gl, gl.FRAGMENT_SHADER, S.pre, 'bloom_pre'), 'bloom_pre'),
      blur: link(gl, vs, compile(gl, gl.FRAGMENT_SHADER, S.blur, 'bloom_blur'), 'bloom_blur'),
      comp: link(gl, vs, compile(gl, gl.FRAGMENT_SHADER, S.composite, 'composite'), 'composite'),
    };

    /* Полноэкранный треугольник: 3 вершины в клиповых координатах.
       Атрибут вместо gl_VertexID — так шейдер понимает и naga. */
    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    const ubo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
    gl.bufferData(gl.UNIFORM_BUFFER, UBO_FLOATS * 4, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);
    for (const p of Object.values(this.progs)) {
      gl.uniformBlockBinding(p, gl.getUniformBlockIndex(p, 'Params'), 0);
    }
    this.ubo = ubo;
    this.data = new Float32Array(UBO_FLOATS);

    /* Локации семплеров ищутся один раз: getUniformLocation в кадре — лишний
       синхронный вызов драйвера. */
    this.loc = {
      ntscEnc: gl.getUniformLocation(this.progs.ntscEnc, 'u_src'),
      ntscDecSrc: gl.getUniformLocation(this.progs.ntscDec, 'u_src'),
      ntscDecOrig: gl.getUniformLocation(this.progs.ntscDec, 'u_orig'),
      pre: gl.getUniformLocation(this.progs.pre, 'u_src'),
      blur: gl.getUniformLocation(this.progs.blur, 'u_src'),
      compSrc: gl.getUniformLocation(this.progs.comp, 'u_src'),
      compBloom: gl.getUniformLocation(this.progs.comp, 'u_bloom'),
      compOrig: gl.getUniformLocation(this.progs.comp, 'u_orig'),
    };

    this.srcTex = this._texture();
    this.ntscEncTex = this._texture();
    this.ntscDecTex = this._texture();
    this.preTex = this._texture();
    this.blurTex = this._texture();
    this.ntscEncFbo = this._fbo(this.ntscEncTex);
    this.ntscDecFbo = this._fbo(this.ntscDecTex);
    this.preFbo = this._fbo(this.preTex);
    this.blurFbo = this._fbo(this.blurTex);

    this.size = { w: 2, h: 2 };
    this.half = { w: 2, h: 2 };
    this.params = Object.assign({}, DEFAULTS);
    this.loaded = false;
  }

  _texture() {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    return t;
  }

  _fbo(tex) {
    const gl = this.gl;
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return f;
  }

  _alloc(tex, w, h) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }

  setImage(source, maxSide) {
    const gl = this.gl;
    const w0 = source.width || source.naturalWidth;
    const h0 = source.height || source.naturalHeight;
    let w = w0, h = h0;
    const cap = maxSide || 4096;
    const k = Math.min(1, cap / Math.max(w, h));
    w = Math.max(2, Math.round(w * k));
    h = Math.max(2, Math.round(h * k));

    this.size = { w, h };
    this.half = { w: Math.max(2, Math.round(w / 2)), h: Math.max(2, Math.round(h / 2)) };
    this.canvas.width = w;
    this.canvas.height = h;

    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);

    this._alloc(this.ntscEncTex, w, h);
    this._alloc(this.ntscDecTex, w, h);
    this._alloc(this.preTex, this.half.w, this.half.h);
    this._alloc(this.blurTex, this.half.w, this.half.h);
    this.loaded = true;
    return { width: w, height: h };
  }

  async load(url, maxSide) {
    const img = await loadImage(url);
    return this.setImage(img, maxSide);
  }

  set(name, value) {
    if (name in this.params) this.params[name] = value;
  }

  setMany(obj) {
    Object.assign(this.params, obj);
  }

  _pack(resW, resH) {
    const d = this.data;
    d.fill(0);
    for (let i = 0; i < PARAM_LAYOUT.length; i++) {
      const [name, slot, field] = PARAM_LAYOUT[i];
      d[SLOT_ORDER.indexOf(slot) * 4 + field] = this.params[name] ?? 0;
    }
    d[0] = resW;
    d[1] = resH;
    return d;
  }

  _upload() {
    const gl = this.gl;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.data);
  }

  render() {
    if (!this.loaded) return;
    const gl = this.gl;
    const R = SLOT_ORDER.indexOf('rsv0') * 4;

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);

    /* 1. NTSC YIQ кодирование */
    this._pack(this.size.w, this.size.h);
    this.data[R] = 1 / this.size.w;
    this.data[R + 1] = 1 / this.size.h;
    this._upload();

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ntscEncFbo);
    gl.viewport(0, 0, this.size.w, this.size.h);
    gl.useProgram(this.progs.ntscEnc);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.uniform1i(this.loc.ntscEnc, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    /* 2. NTSC/VHS декодирование и полосовая FIR-фильтрация */
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ntscDecFbo);
    gl.useProgram(this.progs.ntscDec);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.ntscEncTex);
    gl.uniform1i(this.loc.ntscDecSrc, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.uniform1i(this.loc.ntscDecOrig, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    /* 3. Выделение светов для bloom в Linear RGB (полуразрешение) */
    this._pack(this.half.w, this.half.h);
    this.data[R] = 1 / this.size.w;
    this.data[R + 1] = 1 / this.size.h;
    this._upload();

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.preFbo);
    gl.viewport(0, 0, this.half.w, this.half.h);
    gl.useProgram(this.progs.pre);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.ntscDecTex);
    gl.uniform1i(this.loc.pre, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    /* 4. 2D-размытие светов (полуразрешение) */
    const br = Math.max(this.params.bloomRadius, 0.2);
    this.data[R] = br / this.half.w;
    this.data[R + 1] = br / this.half.h;
    this._upload();

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFbo);
    gl.useProgram(this.progs.blur);
    gl.bindTexture(gl.TEXTURE_2D, this.preTex);
    gl.uniform1i(this.loc.blur, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    /* 5. Композитинг ленты и кинескопа (Linear CRT) */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.size.w, this.size.h);
    this._pack(this.size.w, this.size.h);
    this._upload();

    gl.useProgram(this.progs.comp);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.ntscDecTex);
    gl.uniform1i(this.loc.compSrc, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.blurTex);
    gl.uniform1i(this.loc.compBloom, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.uniform1i(this.loc.compOrig, 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  toBlob(type, quality) {
    this.render();
    return new Promise((resolve) => this.canvas.toBlob(resolve, type || 'image/png', quality));
  }

  /* R7: освобождает GPU-ресурсы и сам WebGL-контекст (для временных экспортёров). */
  dispose() {
    const gl = this.gl;
    if (!gl || this.disposed) return;
    this.disposed = true;
    this.loaded = false;
    for (const t of [this.srcTex, this.ntscEncTex, this.ntscDecTex, this.preTex, this.blurTex]) gl.deleteTexture(t);
    for (const f of [this.ntscEncFbo, this.ntscDecFbo, this.preFbo, this.blurFbo]) gl.deleteFramebuffer(f);
    for (const p of Object.values(this.progs)) gl.deleteProgram(p);
    gl.deleteBuffer(this.quadBuf);
    gl.deleteBuffer(this.ubo);
    gl.deleteVertexArray(this.vao);
    const ext = gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
    this.canvas.width = 2;
    this.canvas.height = 2;
  }
}

if (typeof window !== 'undefined') {
  window.VhsCrt = VhsCrt;
  window.VHS = { SLOT_ORDER, PARAM_LAYOUT, UBO_FLOATS, DEFAULTS, PRESETS, PRESET_GROUPS, PRESET_INFO, SCAN_LINES };
}

/* Четырёхпроходной WebGL2-пайплайн «Бумага и печать»:
   paper_field (кэш волокон/пор) → ink_press (растискивание/капилляры/просвет) →
   scan_blur (2D-рассеяние/ореол) → paper_scan (рельеф, корешок, CIS/CCD, Linear RGB). */

const PAPER_SLOT_ORDER = [
  'p_time', 'p_ctrl', 'paper_a', 'paper_b', 'paper_c',
  'ink_a', 'ink_b', 'plate_a', 'scan_a', 'scan_b', 'scan_c', 'p_tile', 'p_rsv0',
];

const PAPER_PARAM_LAYOUT = [
  ['simDpi', 'p_time', 2], ['seed', 'p_time', 3],
  ['mix', 'p_ctrl', 0], ['oneBitMode', 'p_ctrl', 1], ['gutterSide', 'p_ctrl', 2], ['colorMode', 'p_ctrl', 3],
  ['paperTone', 'paper_a', 0], ['paperBright', 'paper_a', 1], ['fiberStrength', 'paper_a', 2], ['fiberScale', 'paper_a', 3],
  ['grainAniso', 'paper_b', 0], ['pulpFlecks', 'paper_b', 1], ['edgeYellow', 'paper_b', 2], ['bumpLight', 'paper_b', 3],
  ['paperYellow', 'paper_c', 0], ['emboss', 'paper_c', 1], ['edgeChew', 'paper_c', 2], ['woodSplinters', 'paper_c', 3],
  ['dotGain', 'ink_a', 0], ['feather', 'ink_a', 1], ['inkDensity', 'ink_a', 2], ['inkLift', 'ink_a', 3],
  ['pinholes', 'ink_b', 0], ['rollerSkips', 'ink_b', 1], ['inkPooling', 'ink_b', 2], ['inkHalo', 'ink_b', 3],
  ['plateMisreg', 'plate_a', 0], ['showThrough', 'plate_a', 1], ['backOffsetX', 'plate_a', 2], ['backScale', 'plate_a', 3],
  ['gutterShadow', 'scan_a', 0], ['gutterCurl', 'scan_a', 1], ['skew', 'scan_a', 2], ['lampVignette', 'scan_a', 3],
  ['cisFringe', 'scan_b', 0], ['scannerDust', 'scan_b', 1], ['scanNoise', 'scan_b', 2], ['contrast', 'scan_b', 3],
  ['motionBlur', 'scan_c', 0], ['cisBands', 'scan_c', 1], ['sensorPixel', 'scan_c', 2],
];

const PAPER_UBO_FLOATS = PAPER_SLOT_ORDER.length * 4;
const PAPER_SLOT_SCAN_C = PAPER_SLOT_ORDER.indexOf('scan_c') * 4;
const PAPER_SLOT_TILE = PAPER_SLOT_ORDER.indexOf('p_tile') * 4;
const PAPER_SLOT_RSV0 = PAPER_SLOT_ORDER.indexOf('p_rsv0') * 4;
const PAPER_PARAM_OFFSETS = PAPER_PARAM_LAYOUT.map(
  ([name, slot, field]) => [name, PAPER_SLOT_ORDER.indexOf(slot) * 4 + field],
);

const PAPER_DEFAULTS = {
  mix: 1, seed: 1337, simDpi: 600, oneBitMode: 1, gutterSide: -1, colorMode: 0,
  paperTone: 1.0, paperBright: 0.96, fiberStrength: 0.45, fiberScale: 1.0,
  grainAniso: 0.55, pulpFlecks: 0.25, edgeYellow: 0.22, bumpLight: 0.32,
  paperYellow: 0.0, emboss: 0.30, edgeChew: 0.25, woodSplinters: 0.20,
  dotGain: 0.35, feather: 0.28, inkDensity: 1.0, inkLift: 0.08,
  pinholes: 0.22, rollerSkips: 0.14, inkPooling: 0.18, inkHalo: 0.15,
  plateMisreg: 0, showThrough: 0.18, backOffsetX: 0.02, backScale: 1.0,
  gutterShadow: 0.20, gutterCurl: 0.12, skew: 0, lampVignette: 0.14,
  cisFringe: 0.14, scannerDust: 0.12, scanNoise: 0.10, contrast: 1.04,
  motionBlur: 0.15, cisBands: 0.0, sensorPixel: 0.0,
};

const PAPER_PRESET_DEFS = [
  ['real', 'Журнал манги · senkashi', {
    simDpi: 600, oneBitMode: 1, colorMode: 0, paperTone: 2.85, paperBright: 0.94,
    fiberStrength: 0.65, fiberScale: 1.05, grainAniso: 0.72, pulpFlecks: 0.58, edgeYellow: 0.32, bumpLight: 0.38,
    paperYellow: 0.22, emboss: 0.36, edgeChew: 0.38, woodSplinters: 0.45,
    dotGain: 0.52, feather: 0.42, inkDensity: 0.98, inkLift: 0.13,
    pinholes: 0.36, rollerSkips: 0.24, inkPooling: 0.14, inkHalo: 0.26,
    showThrough: 0.48, gutterShadow: 0.34, gutterCurl: 0.22, skew: 0.25, lampVignette: 0.18,
    cisFringe: 0.18, scannerDust: 0.18, scanNoise: 0.16, contrast: 1.02,
    motionBlur: 0.22, cisBands: 0.14,
  }, 'Тонкая дешёвая журнальная бумага (Shonen Jump / senkashi): желтизна, щепа, просвет оборота, растискивание и проплешины.'],
  ['real', 'Танкобон 90-х · пожелтевший том', {
    simDpi: 600, oneBitMode: 1, colorMode: 0, paperTone: 1.15, paperBright: 0.95,
    fiberStrength: 0.44, fiberScale: 0.95, grainAniso: 0.55, pulpFlecks: 0.24, edgeYellow: 0.68, bumpLight: 0.28,
    paperYellow: 0.48, emboss: 0.28, edgeChew: 0.26, woodSplinters: 0.28,
    dotGain: 0.34, feather: 0.25, inkDensity: 1.02, inkLift: 0.09,
    pinholes: 0.20, rollerSkips: 0.12, inkPooling: 0.12, inkHalo: 0.18,
    showThrough: 0.22, gutterShadow: 0.48, gutterCurl: 0.34, skew: -0.20, lampVignette: 0.22,
    cisFringe: 0.14, scannerDust: 0.14, scanNoise: 0.12, contrast: 1.05,
    motionBlur: 0.18, cisBands: 0.10,
  }, 'Классический томик манги 90-х: пожелтение листа и краёв, тень и изгиб корешка, мягкое растискивание.'],
  ['real', 'Газетная печать · плохой прокат', {
    simDpi: 600, oneBitMode: 1, colorMode: 0, paperTone: 2.05, paperBright: 0.92,
    fiberStrength: 0.78, fiberScale: 1.25, grainAniso: 0.85, pulpFlecks: 0.72, edgeYellow: 0.38, bumpLight: 0.45,
    paperYellow: 0.30, emboss: 0.48, edgeChew: 0.55, woodSplinters: 0.68,
    dotGain: 0.64, feather: 0.55, inkDensity: 0.92, inkLift: 0.17,
    pinholes: 0.48, rollerSkips: 0.56, inkPooling: 0.18, inkHalo: 0.32,
    showThrough: 0.52, gutterShadow: 0.18, gutterCurl: 0.10, skew: 0.45, lampVignette: 0.20,
    cisFringe: 0.22, scannerDust: 0.28, scanNoise: 0.22, contrast: 0.98,
    motionBlur: 0.30, cisBands: 0.22,
  }, 'Грубая газетная бумага с щепой, обгрызанным растром, сухими проплешинами валика и матовым серым чёрным.'],
  ['real', 'Макро 2400 DPI · чистый оттиск', {
    simDpi: 2400, oneBitMode: 1, colorMode: 0, paperTone: 0.06, paperBright: 0.98,
    fiberStrength: 0.86, fiberScale: 0.92, grainAniso: 0.22, pulpFlecks: 0.24, edgeYellow: 0.04, bumpLight: 0.48,
    paperYellow: 0.0, emboss: 0.34, edgeChew: 0.46, woodSplinters: 0.36,
    dotGain: 0.36, feather: 0.44, inkDensity: 0.95, inkLift: 0.175,
    pinholes: 0.18, rollerSkips: 0.04, inkPooling: 0.12, inkHalo: 0.20,
    showThrough: 0.05, gutterShadow: 0.04, gutterCurl: 0.0, skew: 0.0, lampVignette: 0.04,
    cisFringe: 0.30, scannerDust: 0.05, scanNoise: 0.14, contrast: 1.02,
    motionBlur: 0.24, cisBands: 0.22, sensorPixel: 2.5,
  }, 'Калиброван по реальному 2400 DPI скану: пятнистый войлок с тиснением, обгрызанный край, пикселизация датчика с зелёно-пурпурной ХА и полосы CIS.'],
  ['real', 'Макро 2400 DPI · старый оттиск', {
    simDpi: 2400, oneBitMode: 1, colorMode: 0, paperTone: 1.15, paperBright: 0.94,
    fiberStrength: 0.92, fiberScale: 1.05, grainAniso: 0.42, pulpFlecks: 0.52, edgeYellow: 0.32, bumpLight: 0.64,
    paperYellow: 0.46, emboss: 0.62, edgeChew: 0.62, woodSplinters: 0.58,
    dotGain: 0.52, feather: 0.50, inkDensity: 0.94, inkLift: 0.18,
    pinholes: 0.38, rollerSkips: 0.22, inkPooling: 0.24, inkHalo: 0.40,
    showThrough: 0.16, gutterShadow: 0.12, gutterCurl: 0.05, skew: 0.12, lampVignette: 0.12,
    cisFringe: 0.42, scannerDust: 0.22, scanNoise: 0.22, contrast: 1.02,
    motionBlur: 0.48, cisBands: 0.45, sensorPixel: 3.5,
  }, 'Пожелтевшая рыхлая бумага при 2400 DPI: глубокое тиснение, щепа, обгрызанный растр, пикселизация датчика, смаз и сбои CIS.'],
  ['real', 'Ксерокс / додзинси 90-х', {
    simDpi: 600, oneBitMode: 1, colorMode: 0, paperTone: 0.25, paperBright: 0.98,
    fiberStrength: 0.28, fiberScale: 0.9, grainAniso: 0.40, pulpFlecks: 0.10, edgeYellow: 0.08, bumpLight: 0.18,
    paperYellow: 0.06, emboss: 0.14, edgeChew: 0.32, woodSplinters: 0.12,
    dotGain: 0.46, feather: 0.18, inkDensity: 1.18, inkLift: 0.06,
    pinholes: 0.42, rollerSkips: 0.62, inkPooling: 0.06, inkHalo: 0.05,
    showThrough: 0.06, gutterShadow: 0.26, gutterCurl: 0.10, skew: 0.75, lampVignette: 0.16,
    cisFringe: 0.08, scannerDust: 0.48, scanNoise: 0.24, contrast: 1.24,
    motionBlur: 0.12, cisBands: 0.28,
  }, 'Жёсткий копир: тонерные полосы непропечатки на плашках, пыль стекла, перекос и высокий контраст.'],
  ['color', 'Ризограф (2 цвета · сдвиг)', {
    simDpi: 600, oneBitMode: 0, colorMode: 1, paperTone: 0.95, paperBright: 0.96,
    fiberStrength: 0.62, fiberScale: 1.1, grainAniso: 0.45, pulpFlecks: 0.22, edgeYellow: 0.14, bumpLight: 0.42,
    paperYellow: 0.12, emboss: 0.38, edgeChew: 0.30, woodSplinters: 0.24,
    dotGain: 0.38, feather: 0.32, inkDensity: 0.95, inkLift: 0.11,
    pinholes: 0.34, rollerSkips: 0.22, inkPooling: 0.22, inkHalo: 0.18,
    plateMisreg: 2.4, showThrough: 0.14, gutterShadow: 0.08, gutterCurl: 0.0, skew: 0.30, lampVignette: 0.12,
    cisFringe: 0.10, scannerDust: 0.16, scanNoise: 0.16, contrast: 1.02,
    motionBlur: 0.10, cisBands: 0.08,
  }, 'Смещение цветных форм (misregistration), матовая пористая краска и фактурная бумага.'],
  ['color', 'Старая цветная обложка · офсет', {
    simDpi: 600, oneBitMode: 0, colorMode: 1, paperTone: 0.75, paperBright: 0.97,
    fiberStrength: 0.30, fiberScale: 0.85, grainAniso: 0.35, pulpFlecks: 0.08, edgeYellow: 0.42, bumpLight: 0.22,
    paperYellow: 0.24, emboss: 0.18, edgeChew: 0.16, woodSplinters: 0.12,
    dotGain: 0.22, feather: 0.14, inkDensity: 1.0, inkLift: 0.06,
    pinholes: 0.10, rollerSkips: 0.08, inkPooling: 0.10, inkHalo: 0.12,
    plateMisreg: 1.2, showThrough: 0.04, gutterShadow: 0.22, gutterCurl: 0.12, skew: -0.15, lampVignette: 0.20,
    cisFringe: 0.24, scannerDust: 0.16, scanNoise: 0.12, contrast: 1.04,
    motionBlur: 0.14, cisBands: 0.10,
  }, 'Цветной офсет 80–90-х: лёгкое смещение пластин, пожелтение, хроматика и мягкий скан.'],
  ['color', 'Вставка манги · ч/б + красный', {
    simDpi: 600, oneBitMode: 0, colorMode: 2, paperTone: 2.55, paperBright: 0.95,
    fiberStrength: 0.58, fiberScale: 1.0, grainAniso: 0.65, pulpFlecks: 0.42, edgeYellow: 0.26, bumpLight: 0.34,
    paperYellow: 0.25, emboss: 0.32, edgeChew: 0.34, woodSplinters: 0.38,
    dotGain: 0.44, feather: 0.34, inkDensity: 1.0, inkLift: 0.11,
    pinholes: 0.28, rollerSkips: 0.18, inkPooling: 0.16, inkHalo: 0.22,
    plateMisreg: 1.6, showThrough: 0.36, gutterShadow: 0.28, gutterCurl: 0.18, skew: 0.20, lampVignette: 0.16,
    cisFringe: 0.14, scannerDust: 0.18, scanNoise: 0.14, contrast: 1.04,
    motionBlur: 0.16, cisBands: 0.10,
  }, 'Двухцветная страница журнала манги (чёрная + красная форма) на дешёвой бумаге с просветом.'],
  ['art', 'Тушь на акварельной бумаге', {
    simDpi: 1200, oneBitMode: 0, colorMode: 1, paperTone: 0.85, paperBright: 0.98,
    fiberStrength: 0.72, fiberScale: 1.55, grainAniso: 0.20, pulpFlecks: 0.14, edgeYellow: 0.12, bumpLight: 0.78,
    paperYellow: 0.10, emboss: 0.76, edgeChew: 0.42, woodSplinters: 0.22,
    dotGain: 0.24, feather: 0.48, inkDensity: 1.02, inkLift: 0.06,
    pinholes: 0.18, rollerSkips: 0.04, inkPooling: 0.72, inkHalo: 0.28,
    plateMisreg: 0.0, showThrough: 0.0, gutterShadow: 0.0, gutterCurl: 0.0, skew: 0.0, lampVignette: 0.10,
    cisFringe: 0.0, scannerDust: 0.05, scanNoise: 0.06, contrast: 1.02,
    motionBlur: 0.0, cisBands: 0.0,
  }, 'Плотная фактурная бумага холодного прессования, глубокое тиснение, краевые наплывы туши и капиллярный край.'],
  ['art', 'Затёртый фанзин · скан с переплёта', {
    simDpi: 600, oneBitMode: 1, colorMode: 0, paperTone: 1.80, paperBright: 0.92,
    fiberStrength: 0.68, fiberScale: 1.1, grainAniso: 0.60, pulpFlecks: 0.55, edgeYellow: 0.78, bumpLight: 0.46,
    paperYellow: 0.58, emboss: 0.44, edgeChew: 0.46, woodSplinters: 0.52,
    dotGain: 0.46, feather: 0.38, inkDensity: 0.96, inkLift: 0.14,
    pinholes: 0.38, rollerSkips: 0.44, inkPooling: 0.20, inkHalo: 0.24,
    showThrough: 0.40, gutterShadow: 0.74, gutterCurl: 0.55, skew: -0.75, lampVignette: 0.34,
    cisFringe: 0.34, scannerDust: 0.52, scanNoise: 0.24, contrast: 1.08,
    motionBlur: 0.44, cisBands: 0.48,
  }, 'Сильно потрёпанный скан из переплёта: пожелтение, глубокая тень корешка, локальный смаз и баги CIS-сканера.'],
  ['art', 'Без обработки', { mix: 0 }, 'Исходник без изменений.'],
];

const PAPER_PRESETS = {};
const PAPER_PRESET_GROUPS = { real: [], color: [], art: [] };
const PAPER_PRESET_INFO = {};
for (const [grp, name, val, info] of PAPER_PRESET_DEFS) {
  PAPER_PRESETS[name] = val;
  PAPER_PRESET_GROUPS[grp].push(name);
  PAPER_PRESET_INFO[name] = info;
}

class PaperPrint {
  constructor(canvas, shaders) {
    const S = shaders || (typeof SHADERS !== 'undefined' ? SHADERS : null);
    if (!S || !S.paperField) throw new Error('Шейдеры бумаги не переданы');

    const gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: false,
      preserveDrawingBuffer: true, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 недоступен в этом браузере');
    this.gl = gl;
    this.canvas = canvas;

    const compile = (type, src, label) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh) || '';
        gl.deleteShader(sh);
        throw new Error(label + ': ' + log);
      }
      return sh;
    };
    const link = (vs, fs, label) => {
      const p = gl.createProgram();
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      const ok = gl.getProgramParameter(p, gl.LINK_STATUS);
      const errLog = ok ? '' : (gl.getProgramInfoLog(p) || '');
      gl.detachShader(p, vs);
      gl.detachShader(p, fs);
      gl.deleteShader(fs);
      if (!ok) {
        gl.deleteProgram(p);
        throw new Error(label + ': ' + errLog);
      }
      return p;
    };

    const vs = compile(gl.VERTEX_SHADER, S.vert, 'paper_vertex');
    try {
      this.progs = {
        field: link(vs, compile(gl.FRAGMENT_SHADER, S.paperField, 'paper_field'), 'paper_field'),
        press: link(vs, compile(gl.FRAGMENT_SHADER, S.inkPress, 'ink_press'), 'ink_press'),
        blur: link(vs, compile(gl.FRAGMENT_SHADER, S.scanBlur, 'scan_blur'), 'scan_blur'),
        scan: link(vs, compile(gl.FRAGMENT_SHADER, S.paperScan, 'paper_scan'), 'paper_scan'),
      };
    } finally {
      gl.deleteShader(vs);
    }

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
    gl.bufferData(gl.UNIFORM_BUFFER, PAPER_UBO_FLOATS * 4, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);
    for (const p of Object.values(this.progs)) {
      gl.uniformBlockBinding(p, gl.getUniformBlockIndex(p, 'PaperParams'), 0);
    }
    this.ubo = ubo;
    this.data = new Float32Array(PAPER_UBO_FLOATS);

    this.loc = {
      pressSrc: gl.getUniformLocation(this.progs.press, 'u_src'),
      pressPaper: gl.getUniformLocation(this.progs.press, 'u_paper'),
      pressBack: gl.getUniformLocation(this.progs.press, 'u_back'),
      blurSrc: gl.getUniformLocation(this.progs.blur, 'u_src'),
      scanSrc: gl.getUniformLocation(this.progs.scan, 'u_src'),
      scanPaper: gl.getUniformLocation(this.progs.scan, 'u_paper'),
      scanBlur: gl.getUniformLocation(this.progs.scan, 'u_blur'),
      scanOrig: gl.getUniformLocation(this.progs.scan, 'u_orig'),
    };

    this.srcTex = this._texture();
    this.backTex = this._texture();
    this.fieldTex = this._texture();
    this.pressTex = this._texture();
    this.blurTex = this._texture();
    this.fieldFbo = this._fbo(this.fieldTex);
    this.pressFbo = this._fbo(this.pressTex);
    this.blurFbo = this._fbo(this.blurTex);

    /* 16-битная (HALF_FLOAT) карта высот убирает 8-битные ступеньки на bumpLight и emboss */
    const hasCbHalf = !!(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'));
    gl.getExtension('OES_texture_half_float_linear');
    this.fieldHalf = false;
    if (hasCbHalf) {
      gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 2, 2, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fieldFbo);
      this.fieldHalf = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!this.fieldHalf) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
    }

    this.size = { w: 2, h: 2 };
    this.half = { w: 2, h: 2 };
    this.origSize = { w: 2, h: 2 };
    this.tile = { ox: 0, oy: 0, fw: 2, fh: 2 };
    this.previewScale = 1;
    this.gpuMax = Math.min(
      gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096,
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096,
    );
    this.params = Object.assign({}, PAPER_DEFAULTS);
    this.loaded = false;
    this.hasBack = false;
    this._fieldKey = '';
  }

  _downscaleClean(source, tw, th) {
    const w0 = source.width || source.naturalWidth;
    const h0 = source.height || source.naturalHeight;
    let cur = source;
    let cw = w0;
    let ch = h0;
    /* Пошаговое уменьшение по 0.5× (или сразу к 4096 с сохранением пропорций) убирает муар на 1-bit скринтонах */
    while (cw > tw * 2 || ch > th * 2) {
      const s = Math.min(0.5, 4096 / Math.max(cw, ch));
      const nw = Math.max(tw, Math.round(cw * s));
      const nh = Math.max(th, Math.round(ch * s));
      const tmp = document.createElement('canvas');
      tmp.width = nw;
      tmp.height = nh;
      const g = tmp.getContext('2d');
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(cur, 0, 0, nw, nh);
      cur = tmp;
      cw = nw;
      ch = nh;
      if (nw === tw && nh === th) return cur;
    }
    const out = document.createElement('canvas');
    out.width = tw;
    out.height = th;
    const g = out.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, tw, th);
    return out;
  }

  _texture() {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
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

  _alloc(tex, w, h, half) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (half) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
  }

  _resizeTargets(w, h) {
    const changed = this.size.w !== w || this.size.h !== h;
    this.size = { w, h };
    this.half = { w: Math.max(2, Math.round(w / 2)), h: Math.max(2, Math.round(h / 2)) };
    if (changed) {
      this.canvas.width = w;
      this.canvas.height = h;
      this._alloc(this.fieldTex, w, h, this.fieldHalf);
      this._alloc(this.pressTex, w, h, false);
      this._alloc(this.blurTex, this.half.w, this.half.h, false);
      this._fieldKey = '';
    }
  }

  setImage(source, maxSide) {
    const gl = this.gl;
    const w0 = source.width || source.naturalWidth;
    const h0 = source.height || source.naturalHeight;
    const cap = Math.min(maxSide || 4096, this.gpuMax);
    const k = Math.min(1, cap / Math.max(w0, h0));
    const w = Math.max(2, Math.round(w0 * k));
    const h = Math.max(2, Math.round(h0 * k));

    this.origSize = { w: w0, h: h0 };
    this.tile = { ox: 0, oy: 0, fw: w, fh: h };
    this.previewScale = w / Math.max(1, w0);
    this._resizeTargets(w, h);

    /* Если исходник больше целевого превью (например, 14000 px 2400 DPI) —
       мягко уменьшаем заранее, чтобы не было муара GL_NEAREST и ошибки MAX_TEXTURE_SIZE */
    const upload = (w < w0 || h < h0) ? this._downscaleClean(source, w, h) : source;
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, upload);

    this.loaded = true;
    return { width: w, height: h, origWidth: w0, origHeight: h0, scale: this.previewScale };
  }

  /* Вырезает 1:1 пиксельный фрагмент из огромного 2400 DPI исходника без масштабирования */
  setCrop(source, ox, oy, cw, ch, tileCanvas) {
    const gl = this.gl;
    const w0 = source.width || source.naturalWidth;
    const h0 = source.height || source.naturalHeight;
    const sx = Math.max(0, Math.min(w0 - 2, Math.round(ox)));
    const sy = Math.max(0, Math.min(h0 - 2, Math.round(oy)));
    const sw = Math.max(2, Math.min(w0 - sx, Math.round(cw), this.gpuMax));
    const sh = Math.max(2, Math.min(h0 - sy, Math.round(ch), this.gpuMax));

    const cv = tileCanvas || document.createElement('canvas');
    if (cv.width !== sw || cv.height !== sh) { cv.width = sw; cv.height = sh; }
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, sw, sh);
    g.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);

    this.origSize = { w: w0, h: h0 };
    this.tile = { ox: sx, oy: h0 - (sy + sh), fw: w0, fh: h0 };
    this.previewScale = 1;
    this._resizeTargets(sw, sh);

    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);

    this.loaded = true;
    return { x: sx, y: sy, width: sw, height: sh };
  }

  setBackImage(source) {
    const gl = this.gl;
    if (!source) { this.hasBack = false; return; }
    const w0 = source.width || source.naturalWidth;
    const h0 = source.height || source.naturalHeight;
    const cap = Math.min(2048, this.gpuMax);
    const k = Math.min(1, cap / Math.max(w0, h0));
    const upload = k < 1 ? this._downscaleClean(source, Math.max(2, Math.round(w0 * k)), Math.max(2, Math.round(h0 * k))) : source;
    gl.bindTexture(gl.TEXTURE_2D, this.backTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, upload);
    this.hasBack = true;
  }

  _pack(resW, resH) {
    const d = this.data;
    d.fill(0);
    for (let i = 0; i < PAPER_PARAM_OFFSETS.length; i++) {
      const [name, offset] = PAPER_PARAM_OFFSETS[i];
      d[offset] = this.params[name] ?? 0;
    }
    /* Шаг пикселизации масштабируем под превью; физический масштаб волокон держит ref_k по p_tile.zw */
    if (this.previewScale < 0.999 && d[PAPER_SLOT_SCAN_C + 2] > 1) {
      d[PAPER_SLOT_SCAN_C + 2] = Math.max(0, d[PAPER_SLOT_SCAN_C + 2] * this.previewScale);
    }
    d[0] = resW;
    d[1] = resH;
    d[PAPER_SLOT_TILE] = this.tile.ox;
    d[PAPER_SLOT_TILE + 1] = this.tile.oy;
    d[PAPER_SLOT_TILE + 2] = this.tile.fw;
    d[PAPER_SLOT_TILE + 3] = this.tile.fh;
    d[PAPER_SLOT_RSV0 + 2] = this.hasBack ? 1 : 0;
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
    const R = PAPER_SLOT_RSV0;

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);

    /* Внутри многовыборочного GPU-пайплайна держим gl.LINEAR; логика 1-bit задаётся через p_ctrl.y */
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    /* 1. Карта бумаги (кэшируется, перерисовывается только при смене параметров поля или тайла) */
    const fk = [
      this.size.w, this.size.h, this.tile.ox, this.tile.oy, this.tile.fw, this.tile.fh,
      this.previewScale.toFixed(4), this.params.seed, this.params.simDpi,
      this.params.paperTone, this.params.emboss,
      this.params.fiberScale, this.params.grainAniso, this.params.pulpFlecks,
      this.params.woodSplinters, this.params.pinholes, this.params.rollerSkips,
    ].join('|');
    this._pack(this.size.w, this.size.h);
    this.data[R] = 1 / this.size.w;
    this.data[R + 1] = 1 / this.size.h;
    this._upload();

    if (fk !== this._fieldKey) {
      this._fieldKey = fk;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fieldFbo);
      gl.viewport(0, 0, this.size.w, this.size.h);
      gl.useProgram(this.progs.field);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /* 2. Перенос туши, растискивание, капилляры, поры и просвет оборота */
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pressFbo);
    gl.viewport(0, 0, this.size.w, this.size.h);
    gl.useProgram(this.progs.press);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.uniform1i(this.loc.pressSrc, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.uniform1i(this.loc.pressPaper, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.backTex);
    gl.uniform1i(this.loc.pressBack, 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    /* 3. 2D-рассеяние в бумаге / ореол связующего (полуразрешение) */
    const refK = Math.max(0.45, Math.min(16, Math.min(this.tile.fw, this.tile.fh) / 1400));
    const dpiK = Math.max(0.7, Math.min(2.2, Math.sqrt((this.params.simDpi || 600) / 600)));
    const haloRad = Math.max(0.8, Math.min(3.2, 0.7 * refK * dpiK));
    this._pack(this.half.w, this.half.h);
    this.data[R] = haloRad / this.half.w;
    this.data[R + 1] = haloRad / this.half.h;
    this._upload();

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFbo);
    gl.viewport(0, 0, this.half.w, this.half.h);
    gl.useProgram(this.progs.blur);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pressTex);
    gl.uniform1i(this.loc.blurSrc, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    /* 4. Финальный скан в Linear RGB (бумага, рельеф, корешок, CIS/CCD, шум) */
    this._pack(this.size.w, this.size.h);
    this.data[R] = 1 / this.size.w;
    this.data[R + 1] = 1 / this.size.h;
    this._upload();

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.size.w, this.size.h);
    gl.useProgram(this.progs.scan);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pressTex);
    gl.uniform1i(this.loc.scanSrc, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.uniform1i(this.loc.scanPaper, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.blurTex);
    gl.uniform1i(this.loc.scanBlur, 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.uniform1i(this.loc.scanOrig, 3);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  toBlob(type, quality) {
    this.render();
    return new Promise((resolve) => this.canvas.toBlob(resolve, type || 'image/png', quality));
  }

  /* Бесшовный полноразмерный тайловый экспорт PNG без ограничения 4096/5000 px:
     рендерит листы 2400 DPI (6000×9000, 12000×17000, 20000×28000+ px) тайлами с перекрытием
     и пакует в потоковый PNG через встроенный CompressionStream('deflate'). */
  async exportFullPng(source, backSource, onProgress) {
    const w0 = source.width || source.naturalWidth;
    const h0 = source.height || source.naturalHeight;
    const singleCap = Math.min(this.gpuMax, 4096);
    if (Math.max(w0, h0) <= singleCap && w0 * h0 <= 16777216) {
      this.setImage(source, Math.max(w0, h0));
      if (backSource) this.setBackImage(backSource);
      return this.toBlob('image/png');
    }

    const gl = this.gl;
    const maxDim = Math.max(w0, h0);
    const skewPad = Math.abs(this.params.skew || 0) > 0.001
      ? Math.min(512, Math.ceil(Math.abs(this.params.skew) * 0.0175 * maxDim * 0.55))
      : 0;
    const curlPad = (this.params.gutterCurl || 0) > 0.001
      ? Math.ceil(this.params.gutterCurl * 0.048 * maxDim)
      : 0;
    const padMax = Math.max(96, Math.floor((this.gpuMax - 512) / 2));
    const pad = Math.min(padMax, 96 + skewPad + curlPad);
    const tileX = Math.min(2048, Math.max(256, this.gpuMax - pad * 2));
    const tileY = Math.min(tileX, Math.max(256, Math.floor(20000000 / Math.max(1, w0))));

    /* Для просвета оборота (showThrough) кладём уменьшенную копию оборота (или самого листа) в backTex */
    if (backSource) {
      this.setBackImage(backSource);
    } else if ((this.params.showThrough || 0) > 0.001) {
      this.setBackImage(source);
    }

    const cols = Math.ceil(w0 / tileX);
    const rows = Math.ceil(h0 / tileY);
    const total = cols * rows;
    let done = 0;

    const tileCv = document.createElement('canvas');
    const useStream = typeof CompressionStream !== 'undefined';

    if (!useStream) {
      const out = document.createElement('canvas');
      out.width = w0;
      out.height = h0;
      const og = out.getContext('2d');
      for (let ty = 0; ty < h0; ty += tileY) {
        const ch = Math.min(tileY, h0 - ty);
        for (let tx = 0; tx < w0; tx += tileX) {
          const cw = Math.min(tileX, w0 - tx);
          const sx0 = Math.max(0, tx - pad);
          const sy0 = Math.max(0, ty - pad);
          const sx1 = Math.min(w0, tx + cw + pad);
          const sy1 = Math.min(h0, ty + ch + pad);
          this.setCrop(source, sx0, sy0, sx1 - sx0, sy1 - sy0, tileCv);
          this.render();
          og.drawImage(this.canvas, tx - sx0, ty - sy0, cw, ch, tx, ty, cw, ch);
          done++;
          if (onProgress) onProgress(done, total);
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      return new Promise((resolve) => out.toBlob(resolve, 'image/png'));
    }

    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    const reader = cs.readable.getReader();
    const zchunks = [];
    const drain = (async () => {
      for (;;) {
        const res = await reader.read();
        if (res.done) break;
        if (res.value && res.value.length) zchunks.push(res.value);
      }
    })();
    const rowStride = 1 + w0 * 3;
    const rowBytes = w0 * 3;
    let rgbaBuf = new Uint8Array(0);

    try {
      for (let ty = 0; ty < h0; ty += tileY) {
        const ch = Math.min(tileY, h0 - ty);
        const strip = new Uint8Array(ch * rowStride);
        for (let tx = 0; tx < w0; tx += tileX) {
          const cw = Math.min(tileX, w0 - tx);
          const sx0 = Math.max(0, tx - pad);
          const sy0 = Math.max(0, ty - pad);
          const sx1 = Math.min(w0, tx + cw + pad);
          const sy1 = Math.min(h0, ty + ch + pad);
          this.setCrop(source, sx0, sy0, sx1 - sx0, sy1 - sy0, tileCv);
          this.render();

          const need = cw * ch * 4;
          if (rgbaBuf.length < need) rgbaBuf = new Uint8Array(need);
          const view = rgbaBuf.subarray(0, need);
          const cropLeft = tx - sx0;
          const cropBottom = sy1 - (ty + ch);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(cropLeft, cropBottom, cw, ch, gl.RGBA, gl.UNSIGNED_BYTE, view);

          /* Переворачиваем строки из WebGL (снизу вверх) в PNG (сверху вниз) и пишем RGB */
          for (let r = 0; r < ch; r++) {
            let srcOff = (ch - 1 - r) * cw * 4;
            let dstOff = r * rowStride + 1 + tx * 3;
            for (let c = 0; c < cw; c++) {
              strip[dstOff] = view[srcOff];
              strip[dstOff + 1] = view[srcOff + 1];
              strip[dstOff + 2] = view[srcOff + 2];
              srcOff += 4;
              dstOff += 3;
            }
          }
          done++;
          if (onProgress) onProgress(done, total);
          await new Promise((r) => setTimeout(r, 0));
        }
        /* In-place PNG Sub-фильтр (тип 1) заметно сжимает сканы и выполняется справа налево */
        for (let r = 0; r < ch; r++) {
          const base = r * rowStride;
          strip[base] = 1;
          const rowStart = base + 1;
          for (let i = rowBytes - 1; i >= 3; i--) {
            strip[rowStart + i] -= strip[rowStart + i - 3];
          }
        }
        await writer.write(strip);
      }
      await writer.close();
      await drain;
    } catch (ex) {
      try { await writer.abort(ex); } catch { /* ignore */ }
      throw ex;
    }

    /* Сборка стандартного PNG (IHDR + pHYs + IDAT + IEND) с CRC32 без промежуточной копии zbytes */
    const crcTab = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      crcTab[i] = c >>> 0;
    }
    const pngChunk = (typeStr, payload) => {
      const len = payload.length;
      const buf = new Uint8Array(12 + len);
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, len, false);
      for (let i = 0; i < 4; i++) buf[4 + i] = typeStr.charCodeAt(i);
      buf.set(payload, 8);
      let crc = 0xffffffff;
      for (let i = 4; i < 8 + len; i++) crc = crcTab[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
      dv.setUint32(8 + len, (crc ^ 0xffffffff) >>> 0, false);
      return buf;
    };

    const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const ihdr = new Uint8Array(13);
    const iv = new DataView(ihdr.buffer);
    iv.setUint32(0, w0, false);
    iv.setUint32(4, h0, false);
    ihdr[8] = 8; // 8 бит на канал
    ihdr[9] = 2; // RGB
    const phys = new Uint8Array(9);
    const pv = new DataView(phys.buffer);
    const ppm = Math.round((this.params.simDpi || 600) / 0.0254);
    pv.setUint32(0, ppm, false);
    pv.setUint32(4, ppm, false);
    phys[8] = 1; // единица: метр
    const parts = [sig, pngChunk('IHDR', ihdr), pngChunk('pHYs', phys)];
    const chunkMax = 4 * 1024 * 1024;
    for (let i = 0; i < zchunks.length; i++) {
      const c = zchunks[i];
      if (c.length <= chunkMax) {
        parts.push(pngChunk('IDAT', c));
      } else {
        for (let off = 0; off < c.length; off += chunkMax) {
          parts.push(pngChunk('IDAT', c.subarray(off, Math.min(c.length, off + chunkMax))));
        }
      }
    }
    parts.push(pngChunk('IEND', new Uint8Array(0)));
    return new Blob(parts, { type: 'image/png' });
  }

  dispose() {
    const gl = this.gl;
    if (!gl || this.disposed) return;
    this.disposed = true;
    this.loaded = false;
    for (const t of [this.srcTex, this.backTex, this.fieldTex, this.pressTex, this.blurTex]) gl.deleteTexture(t);
    for (const f of [this.fieldFbo, this.pressFbo, this.blurFbo]) gl.deleteFramebuffer(f);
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
  window.PaperPrint = PaperPrint;
  window.PAPER = {
    SLOT_ORDER: PAPER_SLOT_ORDER,
    PARAM_LAYOUT: PAPER_PARAM_LAYOUT,
    UBO_FLOATS: PAPER_UBO_FLOATS,
    DEFAULTS: PAPER_DEFAULTS,
    PRESETS: PAPER_PRESETS,
    PRESET_GROUPS: PAPER_PRESET_GROUPS,
    PRESET_INFO: PAPER_PRESET_INFO,
  };
}

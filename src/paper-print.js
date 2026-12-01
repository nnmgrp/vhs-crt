/* Четырёхпроходной WebGL2-пайплайн «Бумага и печать»:
   paper_field (кэш волокон/пор) → ink_press (растискивание/капилляры/просвет) →
   scan_blur (2D-рассеяние/ореол) → paper_scan (рельеф, корешок, CIS/CCD, Linear RGB). */

const PAPER_SLOT_ORDER = [
  'p_time', 'p_ctrl', 'paper_a', 'paper_b', 'paper_c',
  'ink_a', 'ink_b', 'plate_a', 'scan_a', 'scan_b', 'scan_c', 'p_rsv0',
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
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(label + ': ' + (gl.getProgramInfoLog(p) || ''));
      return p;
    };

    const vs = compile(gl.VERTEX_SHADER, S.vert, 'paper_vertex');
    this.progs = {
      field: link(vs, compile(gl.FRAGMENT_SHADER, S.paperField, 'paper_field'), 'paper_field'),
      press: link(vs, compile(gl.FRAGMENT_SHADER, S.inkPress, 'ink_press'), 'ink_press'),
      blur: link(vs, compile(gl.FRAGMENT_SHADER, S.scanBlur, 'scan_blur'), 'scan_blur'),
      scan: link(vs, compile(gl.FRAGMENT_SHADER, S.paperScan, 'paper_scan'), 'paper_scan'),
    };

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

    this.size = { w: 2, h: 2 };
    this.half = { w: 2, h: 2 };
    this.params = Object.assign({}, PAPER_DEFAULTS);
    this.loaded = false;
    this.hasBack = false;
    this._fieldKey = '';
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
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);

    this._alloc(this.fieldTex, w, h);
    this._alloc(this.pressTex, w, h);
    this._alloc(this.blurTex, this.half.w, this.half.h);
    this._fieldKey = '';
    this.loaded = true;
    return { width: w, height: h };
  }

  setBackImage(source) {
    const gl = this.gl;
    if (!source) { this.hasBack = false; return; }
    gl.bindTexture(gl.TEXTURE_2D, this.backTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    this.hasBack = true;
  }

  _pack(resW, resH) {
    const d = this.data;
    d.fill(0);
    for (let i = 0; i < PAPER_PARAM_LAYOUT.length; i++) {
      const [name, slot, field] = PAPER_PARAM_LAYOUT[i];
      d[PAPER_SLOT_ORDER.indexOf(slot) * 4 + field] = this.params[name] ?? 0;
    }
    d[0] = resW;
    d[1] = resH;
    const R = PAPER_SLOT_ORDER.indexOf('p_rsv0') * 4;
    d[R + 2] = this.hasBack ? 1 : 0;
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
    const R = PAPER_SLOT_ORDER.indexOf('p_rsv0') * 4;

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);

    /* Режим 1-bit входа: NEAREST на u_src сохраняет острые точки скринтонов до печати */
    const filt = this.params.oneBitMode >= 0.5 ? gl.NEAREST : gl.LINEAR;
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);

    /* 1. Карта бумаги (кэшируется, перерисовывается только при смене параметров поля) */
    const fk = [
      this.size.w, this.size.h, this.params.seed, this.params.simDpi,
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
    const haloRad = Math.max(0.8, 1.5 * Math.min(4, Math.max(0.5, this.params.simDpi / 600)));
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

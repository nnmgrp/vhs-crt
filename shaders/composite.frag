#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform Params {
  vec4 g_time;   // x=w  y=h  z=time  w=seed
  vec4 g_ctrl;   // x=mix  y=chroma_siting  z=bt709  w=chroma_vert
  vec4 vhs_a;    // x=noise  y=chroma_sub  z=chroma_shift  w=chroma_drift
  vec4 vhs_b;    // x=luma_ring  y=blur_h  z=bleed  w=dropout
  vec4 vhs_c;    // x=tracking  y=jitter  z=black_lift  w=saturation
  vec4 vhs_d;    // x=interlace  y=contrast  z=gain  w=head_switch
  vec4 crt_a;    // x=curvature  y=scanline  z=scan_count  w=mask_strength
  vec4 crt_b;    // x=mask_type  y=bloom  z=vignette  w=warm
  vec4 crt_c;    // x=bloom_threshold  y=bloom_radius  z=glow  w=crush
  vec4 rsv0;     // x=texel.x  y=texel.y  z=ghost_echo  w=shadow_tint
  vec4 rsv1;     // x=aberration  y=dot_crawl  z=film_grain  w=halation
  vec4 rsv2;     // x=film_damage  y=edge_blur  z=sync_pull  w=signal_loss
};

uniform sampler2D u_src;
uniform sampler2D u_bloom;
uniform sampler2D u_orig;

in vec2 v_uv;
layout(location = 0) out vec4 frag_color;

const float PI = 3.141592653589793;
const float HASH_A = 2.3283064365386963e-10; /* 1/2^32 */

float luma_k(vec3 c, float bt709) {
  return mix(dot(c, vec3(0.299, 0.587, 0.114)), dot(c, vec3(0.2126, 0.7152, 0.0722)), bt709);
}

float to_linear1(float c) {
  return (c <= 0.04045) ? (c / 12.92) : pow((c + 0.055) / 1.055, 2.4);
}

vec3 to_linear(vec3 c) {
  vec3 cc = max(c, vec3(0.0));
  return vec3(to_linear1(cc.r), to_linear1(cc.g), to_linear1(cc.b));
}

float to_srgb1(float c) {
  return (c < 0.0031308) ? (c * 12.92) : (1.055 * pow(c, 1.0 / 2.4) - 0.055);
}

vec3 to_srgb(vec3 c) {
  vec3 cc = clamp(c, 0.0, 1.0);
  return vec3(to_srgb1(cc.r), to_srgb1(cc.g), to_srgb1(cc.b));
}

uint hash_int(uint x) {
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

float rnd(uint a, uint b) {
  return float(hash_int(a ^ hash_int(b))) * HASH_A;
}

float film_grain(vec2 frag, float gs, uint s) {
  vec2 g = frag / gs;
  vec2 i = floor(g);
  vec2 f = fract(g);
  f = f * f * (3.0 - 2.0 * f);
  uint ix = uint(i.x);
  uint iy = uint(i.y);
  float a = rnd(ix * 1973u ^ iy * 9277u ^ s, 41u);
  float b = rnd((ix + 1u) * 1973u ^ iy * 9277u ^ s, 41u);
  float c = rnd(ix * 1973u ^ (iy + 1u) * 9277u ^ s, 41u);
  float d = rnd((ix + 1u) * 1973u ^ (iy + 1u) * 9277u ^ s, 41u);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y) - 0.5;
}

float rf_noise1d(float x, uint row_s, uint salt) {
  float i = floor(x);
  float f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  uint ix = uint(max(i, 0.0));
  float a = rnd(ix * 2654435761u ^ row_s, salt);
  float b = rnd((ix + 1u) * 2654435761u ^ row_s, salt);
  return mix(a, b, f);
}

vec2 barrel(vec2 uv, float curve) {
  vec2 cc = uv * 2.0 - 1.0;
  float r2 = dot(cc, cc);
  float f = 1.0 + curve * 0.10 * r2;
  return (cc * f) * 0.5 + 0.5;
}

float rounded_box(vec2 q, float r) {
  vec2 d = abs(q) - vec2(0.5 - r);
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}

/* Энергосберегающая RGB-маска по crt-lottes (Public Domain):
   раздельные веса субпикселей R/G/B вместо скалярного затемнения. */
vec3 rgb_mask(vec2 mp, float mtype, float strength) {
  float light = 1.0 + 0.50 * strength;
  float dark = 1.0 - 0.45 * strength;
  vec3 m = vec3(dark);

  if (mtype < 0.5) {
    /* 0: апертурная решётка (вертикальные триады R/G/B) */
    float px = fract(mp.x / 3.0);
    if (px < 0.3333) m.r = light;
    else if (px < 0.6667) m.g = light;
    else m.b = light;
  } else if (mtype < 1.5) {
    /* 1: теневая маска (шахматные триады со сдвигом по строкам) */
    float odd = (fract(mp.x / 6.0) < 0.5) ? 1.0 : 0.0;
    float line = (fract((mp.y + odd) * 0.5) < 0.5) ? dark : light;
    float px = fract(mp.x / 3.0);
    if (px < 0.3333) m.r = light;
    else if (px < 0.6667) m.g = light;
    else m.b = light;
    m *= mix(1.0, line, 0.55);
  } else {
    /* 2: щелевая маска (вертикальные ячейки с перемычками по высоте) */
    float odd = (fract(mp.x / 6.0) < 0.5) ? 0.5 : 0.0;
    float slot = (fract(mp.y / 3.0 + odd) < 0.22) ? dark : 1.0;
    float px = fract(mp.x / 3.0);
    if (px < 0.3333) m.r = light;
    else if (px < 0.6667) m.g = light;
    else m.b = light;
    m *= mix(1.0, slot, 0.70);
  }
  return m;
}

void main() {
  vec2 res = max(g_time.xy, vec2(1.0));
  float t = g_time.z;
  uint seed = uint(max(g_time.w, 0.0)) + 1u;
  vec2 uv = clamp(v_uv, 0.0, 1.0);
  vec2 frag = uv * res;
  vec2 texel = 1.0 / res;
  float bt709 = clamp(g_ctrl.z, 0.0, 1.0);
  float mix_amt = clamp(g_ctrl.x, 0.0, 1.0);

  if (mix_amt <= 0.0001) {
    frag_color = vec4(texture(u_orig, uv).rgb, 1.0);
    return;
  }

  vec2 cc = uv * 2.0 - 1.0;

  /* R9: ослабление бочки на малых кадрах */
  float curve = crt_a.x * clamp(min(res.x, res.y) / 480.0, 0.35, 1.0);
  vec2 p = barrel(uv, curve);

  float row = floor(clamp(p.y, 0.0, 1.0) * res.y);
  float sc_f = max(1.0, res.y / 480.0);
  uint tf29 = uint(floor(max(t, 0.0) * 29.97 + 0.001));
  uint tf24 = uint(floor(max(t, 0.0) * 24.0 + 0.001));
  uint rseed = seed ^ uint(row) * 2654435761u ^ (tf29 * 2246822519u);

  /* Дрожание строк (jitter) с плавной волной и трекинг-полоса по кадру */
  float h_wave = sin(p.y * 28.0 + t * 9.5 + float(seed & 63u)) * 0.45;
  p.x += ((rnd(rseed, 11u) - 0.5) * 2.0 + h_wave) * vhs_c.y * texel.x * 2.5;
  float band_pos = (t <= 0.001) ? 0.055 : fract(0.055 + t * 0.16);
  float band = 1.0 - smoothstep(0.0, 0.075, abs(p.y - band_pos));
  float band2_pos = fract(0.62 - t * 0.09);
  float band2 = (1.0 - smoothstep(0.0, 0.06, abs(p.y - band2_pos))) * smoothstep(0.35, 1.0, vhs_c.x) * 0.65;
  float tband = max(band, band2);
  float wobble = sin(p.y * 210.0 + t * 11.0) * 0.5 + sin(p.y * 61.0 - t * 5.0) * 0.5;
  p.x += tband * vhs_c.x * (0.012 * wobble + 0.006 * (rnd(rseed, 13u) - 0.5));

  /* Срыв строчной синхронизации в зонах обрыва сигнала (signalLoss):
     рваные построчные полосы без искусственной геометрии */
  float sloss = clamp(rsv2.w, 0.0, 1.0);
  float sband = 0.0;
  if (sloss > 0.001) {
    float row_jit = (rnd(rseed, 113u) - 0.5) * 0.09;
    float p1 = fract(0.24 + t * 0.27 + float(seed & 31u) * 0.031);
    float p2 = fract(0.71 - t * 0.19 + float((seed >> 4u) & 31u) * 0.037);
    float d1 = min(abs(p.y - p1), 1.0 - abs(p.y - p1));
    float d2 = min(abs(p.y - p2), 1.0 - abs(p.y - p2));
    float sb1 = 1.0 - smoothstep(0.01, 0.07 + 0.22 * sloss, max(d1 + row_jit, 0.0));
    float sb2 = 1.0 - smoothstep(0.01, 0.05 + 0.16 * sloss, max(d2 - row_jit * 0.8, 0.0));
    float burst = smoothstep(1.0 - sloss * 0.42, 1.0, rnd(rseed, 114u));
    sband = clamp(max(sb1, sb2 * 0.85) * 0.88 + burst * 0.65 + sloss * sloss * 0.48, 0.0, 1.0) * sloss;
    /* Срыв синхронизации гнёт и рвёт строки горизонтально */
    float sync_wave = sin(p.y * 47.0 + t * 17.0) * 0.5 + (rnd(rseed, 115u) - 0.5);
    p.x += sync_wave * 0.055 * sband * (0.4 + 0.6 * sloss);
  }

  /* Влияние яркости фигур на горизонтальную синхронизацию (sync pull) и загиб верха VHS (flagging) */
  float sp = clamp(rsv2.z, 0.0, 1.0);
  if (sp > 0.001) {
    float l_here = luma_k(texture(u_src, clamp(p, texel, 1.0 - texel)).rgb, bt709);
    float l_left = luma_k(texture(u_src, clamp(p - vec2(10.0 * sc_f * texel.x, 0.0), texel, 1.0 - texel)).rgb, bt709);
    float l_far = luma_k(texture(u_src, clamp(p - vec2(28.0 * sc_f * texel.x, 0.0), texel, 1.0 - texel)).rgb, bt709);
    float edge_pull = (l_here - l_left) * 0.65 + (l_here - l_far) * 0.35;
    float top_flag = smoothstep(0.84, 1.0, p.y);
    float flag_bend = top_flag * top_flag * (0.65 + 0.35 * sin(t * 7.0 + float(seed & 63u))) * 8.5;
    float fig_bend = edge_pull * 6.5 + sin(p.y * 19.0 + l_far * 3.5 + t * 4.5) * 1.4;
    p.x += (fig_bend + flag_bend) * sp * sc_f * texel.x;
  }

  vec3 col = texture(u_src, clamp(p, texel, 1.0 - texel)).rgb;

  /* Оптический расфокус ЭЛТ к краям и углам экрана (8-точечный круговой мягкий луч) */
  float eb = clamp(rsv2.y, 0.0, 1.0);
  if (eb > 0.001) {
    float edge_r = smoothstep(0.18, 1.12, length(cc));
    float rad = (0.60 + 1.45 * edge_r) * sc_f * (0.65 + 0.55 * eb);
    vec2 od = vec2(rad) * texel;
    vec2 od7 = od * 0.7071;
    vec3 cl = texture(u_src, clamp(p - vec2(od.x, 0.0), texel, 1.0 - texel)).rgb;
    vec3 cr = texture(u_src, clamp(p + vec2(od.x, 0.0), texel, 1.0 - texel)).rgb;
    vec3 cu = texture(u_src, clamp(p - vec2(0.0, od.y), texel, 1.0 - texel)).rgb;
    vec3 cd = texture(u_src, clamp(p + vec2(0.0, od.y), texel, 1.0 - texel)).rgb;
    vec3 ctl = texture(u_src, clamp(p + vec2(-od7.x, -od7.y), texel, 1.0 - texel)).rgb;
    vec3 ctr = texture(u_src, clamp(p + vec2( od7.x, -od7.y), texel, 1.0 - texel)).rgb;
    vec3 cbl = texture(u_src, clamp(p + vec2(-od7.x,  od7.y), texel, 1.0 - texel)).rgb;
    vec3 cbr = texture(u_src, clamp(p + vec2( od7.x,  od7.y), texel, 1.0 - texel)).rgb;
    vec3 cblur = col * 0.20 + (cl + cr + cu + cd) * 0.12 + (ctl + ctr + cbl + cbr) * 0.08;
    col = mix(col, cblur, clamp(eb * (0.20 + 0.80 * edge_r), 0.0, 1.0));
  }

  /* Аналоговый хвост/смаз вправо от ярких контуров фигур */
  if (sp > 0.001) {
    vec3 t1 = texture(u_src, clamp(p - vec2(4.0 * sc_f * texel.x, 0.0), texel, 1.0 - texel)).rgb;
    vec3 t2 = texture(u_src, clamp(p - vec2(9.0 * sc_f * texel.x, 0.0), texel, 1.0 - texel)).rgb;
    vec3 trail = max(t1 * 0.65 + t2 * 0.35 - col, vec3(0.0));
    col += trail * (sp * 0.36);
  }
  vec3 c_raw = col;

  /* Хроматическая аберрация: сдвиговая разница по R и B с сохранением NTSC/VHS-эффекта */
  float ab = rsv1.x;
  if (ab > 0.001) {
    float rr = max(length(cc), 1e-4);
    vec2 abdir = cc / rr;
    float abpx = ab * texel.x * (0.25 + rr * 0.85);
    col.r += texture(u_src, clamp(p + abdir * abpx, texel, 1.0 - texel)).r - c_raw.r;
    col.b += texture(u_src, clamp(p - abdir * abpx, texel, 1.0 - texel)).b - c_raw.b;
  }

  /* Эфирное эхо (ghost echo): слабая размытая копия сигнала справа от контуров */
  float ge = rsv0.z;
  if (ge > 0.001) {
    float edx = 14.0 * max(1.0, floor(res.y / 480.0)) * texel.x;
    vec3 ec = 0.5 * (
      texture(u_src, clamp(p - vec2(edx - texel.x * 1.5, 0.0), texel, 1.0 - texel)).rgb +
      texture(u_src, clamp(p - vec2(edx + texel.x * 1.5, 0.0), texel, 1.0 - texel)).rgb
    );
    col += (ec - c_raw) * (ge * 0.16);
  }

  /* Шум ленты (попиксельный, анимированный 29.97 Гц) и РФ-снег внутри полосы трекинга */
  uint pid = uint(frag.x) * 1973u ^ uint(frag.y) * 9277u ^ seed * 7919u ^ (tf29 * 1664525u);
  if (vhs_a.x > 0.001) {
    float yn = (rnd(pid, 19u) - 0.5) * vhs_a.x * 0.18;
    vec3 cn = vec3(rnd(pid, 23u) - 0.5, 0.0, rnd(pid, 29u) - 0.5) * vhs_a.x * 0.05;
    col += yn + cn;
  }
  if (tband * vhs_c.x > 0.02) {
    float tsnow = rnd(pid, 61u);
    col = mix(col, vec3(tsnow), tband * vhs_c.x * 0.20 * step(0.45, tsnow));
  }

  /* Аналоговый шум обрыва сигнала (1D ЧМ-помехи вдоль строк, штрихи разной длины и color-killer) */
  if (sloss > 0.001) {
    float sl_lum = luma_k(col, bt709);
    col = mix(col, vec3(sl_lum), clamp(sband * 0.95 + sloss * 0.32, 0.0, 0.94));
    float hy = floor(frag.y / max(1.0, sc_f));
    uint srow = uint(max(hy, 0.0)) * 668265263u ^ seed * 1597334677u ^ (tf29 * 2246822519u);
    float xoff = rnd(srow, 116u) * 251.0;
    float sx = frag.x / max(1.0, sc_f);
    /* Три полосы аналогового 1D-шума вдоль строки: мелкий РФ-снег, средние и длинные штрихи */
    float n_fine = rf_noise1d((sx + xoff) * 0.42, srow, 117u);
    float n_med = rf_noise1d((sx + xoff * 0.7) * 0.11, srow, 119u);
    float n_long = rf_noise1d((sx + xoff * 0.3) * 0.032, srow, 121u);
    float rf_base = n_fine * 0.52 + n_med * 0.33 + n_long * 0.15;
    /* Характерные горизонтальные ЧМ-всплески (белые и чёрные хвосты демодулятора) */
    float streak_w = smoothstep(0.76 - 0.14 * sband, 0.92 - 0.08 * sband, n_med * 0.65 + n_fine * 0.35) * smoothstep(0.38, 0.75, n_long);
    float streak_b = smoothstep(0.76 - 0.14 * sband, 0.92 - 0.08 * sband, (1.0 - n_med) * 0.65 + (1.0 - n_fine) * 0.35) * smoothstep(0.35, 0.75, 1.0 - n_long);
    float static_luma = clamp((rf_base - 0.5) * 1.45 + 0.46 + (rnd(srow, 122u) - 0.5) * 0.22, 0.02, 0.96);
    vec3 snow_col = vec3(static_luma);
    /* Редкие горизонтальные всплески цветности при срыве поднесущей */
    float cburst = smoothstep(0.82, 0.96, n_long) * (1.0 - sloss * 0.45);
    if (cburst > 0.01) {
      snow_col += (vec3(n_med, 0.5, 1.0 - n_fine) - 0.5) * 0.55 * cburst;
    }
    /* Модуляция плотности шума по горизонтали, чтобы сигнал рвался неравномерными кусками */
    float patch_m = clamp(sband * (0.55 + 0.65 * n_long) + sloss * sloss * 0.42, 0.0, 0.94);
    col = mix(col, snow_col, patch_m);
    col = mix(col, vec3(0.94, 0.94, 0.92), streak_w * clamp(0.45 * sloss + 0.65 * sband, 0.0, 0.90));
    col = mix(col, vec3(0.03), streak_b * clamp(0.40 * sloss + 0.60 * sband, 0.0, 0.85));
  }

  /* Шум головки внизу кадра (head switching) */
  float heady = smoothstep(0.02, 0.0, p.y) * vhs_d.w;
  if (heady > 0.001) {
    float hl = 0.75 + 0.25 * sin(uv.y * 420.0 + t * 30.0);
    col = mix(col, vec3(hl), heady * 0.7);
  }

  /* Чересстрочность (59.94 Гц переключение полей при анимации) */
  float field_ph = mod(floor(max(t, 0.0) * 59.94 + 0.001), 2.0);
  col *= 1.0 - vhs_d.x * 0.30 * step(0.5, fract((frag.y + field_ph) * 0.5));

  /* Органическое двухоктавное плёночное зерно (24 кадр/с, без привязки к регулярной сетке) */
  float fgr = rsv1.z;
  if (fgr > 0.001) {
    float gs = max(1.0, res.y / 720.0) * 1.15;
    uint fs = seed ^ (tf24 * 2246822519u);
    vec2 j_off = vec2(rnd(fs, 43u), rnd(fs, 47u)) * 197.0;
    vec2 fp = frag + j_off;
    /* Повёрнутые координаты второй октавы убирают «запечённую» решётку */
    vec2 fp_rot = vec2(fp.x * 0.8 - fp.y * 0.6, fp.x * 0.6 + fp.y * 0.8) + vec2(53.0, 91.0);
    float g_fine = film_grain(fp, gs, fs) * 2.1;
    float g_clump = film_grain(fp_rot, gs * 2.3, fs ^ 0x517cc1b7u) * 2.1;
    float g_r = film_grain(fp + vec2(17.0, 7.0), gs * 1.35, fs ^ 0x27d4eb2du) * 1.8;
    float g_b = film_grain(fp + vec2(31.0, 23.0), gs * 1.55, fs ^ 0x9e3779b9u) * 2.0;
    float g_luma = g_fine * 0.58 + g_clump * 0.42;
    float yc = luma_k(col, bt709);
    float lw = 0.30 + 0.70 * clamp(4.0 * yc * (1.0 - yc), 0.0, 1.0);
    vec3 grain_rgb = vec3(g_luma + g_r * 0.16, g_luma * 0.97, g_luma * 0.92 + g_b * 0.24);
    col += fgr * 0.115 * lw * grain_rgb;
  }

  /* Дефекты 16мм киноплёнки: вертикальные чёрные/светлые царапины, пылинки, мерцание и вспышки */
  float fd = clamp(rsv2.x, 0.0, 1.0);
  if (fd > 0.001) {
    uint f16 = seed ^ (tf24 * 747796405u);
    uint f_slow = seed ^ ((tf24 / 3u) * 2654435761u);

    /* 3 случайные тонкие вертикальные царапины эмульсии (живые, гуляют и рвутся по Y) */
    for (int k = 0; k < 3; k++) {
      float thr = float(k) * 0.30 + 0.04;
      if (fd > thr) {
        uint ks = f_slow ^ (uint(k) * 1597334677u);
        float sx = 0.06 + 0.88 * rnd(ks, 71u);
        float wobble_x = sin(p.y * (8.0 + float(k) * 4.5) + float(ks & 63u)) * 0.0014;
        float sw = (0.35 + 0.45 * rnd(ks, 73u)) * sc_f * texel.x;
        float dist_x = abs(p.x - (sx + wobble_x));
        if (dist_x < sw * 2.4) {
          float line_w = exp(-0.5 * (dist_x / max(sw, 1e-5)) * (dist_x / max(sw, 1e-5)));
          /* Прерывистость царапины по вертикали */
          float seg = 0.5 + 0.35 * sin(p.y * (13.0 + float(k) * 7.0) + rnd(ks, 79u) * 25.0) +
                            0.25 * sin(p.y * 37.0 + rnd(ks, 85u) * 19.0);
          float vis = smoothstep(0.28, 0.68, seg) * clamp((fd - thr) * 2.0, 0.0, 1.0);
          float s_alpha = line_w * vis * (0.48 + 0.32 * rnd(ks, 81u));
          bool light_sc = (k == 2) && (rnd(ks, 83u) > 0.45);
          if (light_sc) {
            col = mix(col, vec3(0.92, 0.89, 0.82), s_alpha * 0.65);
          } else {
            col *= (1.0 - s_alpha * 0.82);
          }
        }
      }
    }

    /* Пылинки и мелкие чёрные/белые соринки на кадре (меняются каждые 24 кадр/с) */
    float cell_sz = 44.0 * sc_f;
    vec2 gpos = frag / cell_sz;
    vec2 fcell = floor(gpos);
    vec2 flocal = fract(gpos) - 0.5;
    uint cx = uint(max(fcell.x, 0.0));
    uint cy = uint(max(fcell.y, 0.0));
    uint dcell = cx * 374761393u ^ cy * 668265263u ^ f16;
    if (rnd(dcell, 87u) < fd * 0.055) {
      vec2 off = (vec2(rnd(dcell, 89u), rnd(dcell, 91u)) - 0.5) * 0.65;
      vec2 dv = flocal - off;
      float ang = rnd(dcell, 93u) * 6.283185;
      float ca = cos(ang);
      float sa = sin(ang);
      vec2 rv = vec2(dv.x * ca - dv.y * sa, (dv.x * sa + dv.y * ca) * (1.4 + 2.2 * rnd(dcell, 95u)));
      float r_dust = 0.032 + 0.055 * rnd(dcell, 97u);
      float dm = 1.0 - smoothstep(r_dust * 0.5, r_dust, length(rv));
      if (rnd(dcell, 99u) < 0.22) {
        col = mix(col, vec3(0.94, 0.91, 0.85), dm * 0.72);
      } else {
        col = mix(col, vec3(0.03, 0.025, 0.02), dm * 0.90);
      }
    }

    /* Мерцание проектора и тёплая краевая засветка / редкие вспышки */
    float flick = (t > 0.001) ? ((rnd(f16, 103u) - 0.5) * 0.14 * fd) : 0.0;
    col *= (1.0 + flick);
    float leak_side = (rnd(f_slow, 105u) > 0.5) ? 0.96 : 0.04;
    float leak_y = 0.15 + 0.70 * rnd(f_slow, 107u);
    vec2 lp = vec2(leak_side, leak_y);
    float ldist = length((p - lp) * vec2(1.0, 0.65));
    float leak = exp(-ldist * ldist * 9.0) * (0.35 + 0.65 * rnd(f_slow, 109u));
    col += vec3(1.0, 0.60, 0.24) * leak * fd * 0.36;
    if (t > 0.001 && rnd(f16, 111u) < 0.09 * fd) {
      col += vec3(0.38, 0.31, 0.20) * fd;
    }
  }

  /* Подъём чёрного, тонирование теней плёнки, насыщенность, контраст, усиление, температура */
  vec3 lift_col = vec3(0.055);
  float st = clamp(rsv0.w, -1.0, 1.0);
  if (abs(st) > 0.001) {
    vec3 cool_lift = vec3(0.025, 0.048, 0.130);
    vec3 warm_lift = vec3(0.115, 0.070, 0.020);
    lift_col = (st < 0.0) ? mix(lift_col, cool_lift, -st) : mix(lift_col, warm_lift, st);
  }
  col = col * (1.0 - vhs_c.z) + vhs_c.z * lift_col;
  if (abs(st) > 0.001) {
    float sh_w = pow(1.0 - clamp(luma_k(col, bt709), 0.0, 1.0), 2.2);
    col += (lift_col - vec3(0.055)) * sh_w * 1.10;
  }
  float lum_c = luma_k(col, bt709);
  col = mix(vec3(lum_c), col, vhs_c.w);
  col = (col - 0.5) * clamp(vhs_d.y, 0.2, 3.0) + 0.5;
  col *= clamp(vhs_d.z, 0.05, 3.0);
  col *= mix(vec3(1.0), vec3(1.045, 1.0, 0.925), crt_b.w);

  /* ---- Линейное пространство CRT (V1, V2, V5 по crt-lottes) ---- */
  vec3 lin = to_linear(col);

  /* Гауссовы сканлайны: яркий луч шире, тёмный сжимается */
  float scan_amt = crt_a.y * clamp((res.y / max(crt_a.z, 1.0) - 1.0) * 0.8, 0.0, 1.0);
  if (scan_amt > 0.001) {
    float lum_lin = dot(lin, vec3(0.2126, 0.7152, 0.0722));
    float d = fract(uv.y * max(crt_a.z, 1.0)) - 0.5;
    float hard = mix(-8.0, -2.5, clamp(lum_lin, 0.0, 1.0));
    float w0 = exp2(hard * d * d);
    float wp = exp2(hard * (d + 1.0) * (d + 1.0));
    float wn = exp2(hard * (d - 1.0) * (d - 1.0));
    float beam = (w0 + wp + wn) * mix(1.0, 1.18, clamp(lum_lin, 0.0, 1.0));
    lin *= mix(vec3(1.0), vec3(beam), scan_amt);
  }

  /* Энергосберегающая vec3 RGB-маска */
  float ms = crt_a.w * (0.55 + 0.45 * smoothstep(0.0, 0.55, length(cc)));
  if (ms > 0.001) {
    float mscale = max(1.0, res.y / 720.0);
    lin *= rgb_mask(frag / mscale, crt_b.x, ms);
  }

  /* 2D-свечение (bloom), широкий паразитный ореол стекла ЭЛТ (glow) и halation в Linear RGB */
  float blm_s = max(crt_b.y, 0.0);
  float glw_s = max(crt_c.z, 0.0);
  float hal = max(rsv1.w, 0.0);
  if (blm_s > 0.001 || glw_s > 0.001 || hal > 0.001) {
    vec3 blm0 = texture(u_bloom, clamp(p, texel, 1.0 - texel)).rgb;
    float r_b = max(crt_c.y, 0.4);
    vec2 t_off = vec2(r_b * 1.8) * texel;
    vec3 blm_tight = (
      blm0 * 0.40 +
      (texture(u_bloom, clamp(p + vec2( t_off.x, 0.0), texel, 1.0 - texel)).rgb +
       texture(u_bloom, clamp(p + vec2(-t_off.x, 0.0), texel, 1.0 - texel)).rgb +
       texture(u_bloom, clamp(p + vec2(0.0,  t_off.y), texel, 1.0 - texel)).rgb +
       texture(u_bloom, clamp(p + vec2(0.0, -t_off.y), texel, 1.0 - texel)).rgb) * 0.15
    );
    if (blm_s > 0.001) {
      lin += blm_tight * (blm_s * 0.65) * vec3(1.0, 0.96, 0.90);
    }
    if (glw_s > 0.001) {
      /* Гладкое широкое рассеяние в стекле кинескопа без горизонтальных полос */
      vec2 w1 = vec2(r_b * 3.6) * texel;
      vec2 w2 = vec2(r_b * 6.5) * texel;
      vec3 blm_wide = (
        blm_tight * 0.24 +
        (texture(u_bloom, clamp(p + vec2( w1.x,  w1.y), texel, 1.0 - texel)).rgb +
         texture(u_bloom, clamp(p + vec2(-w1.x,  w1.y), texel, 1.0 - texel)).rgb +
         texture(u_bloom, clamp(p + vec2( w1.x, -w1.y), texel, 1.0 - texel)).rgb +
         texture(u_bloom, clamp(p + vec2(-w1.x, -w1.y), texel, 1.0 - texel)).rgb) * 0.12 +
        (texture(u_bloom, clamp(p + vec2( w2.x, 0.0), texel, 1.0 - texel)).rgb +
         texture(u_bloom, clamp(p + vec2(-w2.x, 0.0), texel, 1.0 - texel)).rgb +
         texture(u_bloom, clamp(p + vec2(0.0,  w2.y), texel, 1.0 - texel)).rgb +
         texture(u_bloom, clamp(p + vec2(0.0, -w2.y), texel, 1.0 - texel)).rgb) * 0.07
      );
      /* Сильнее проявляется вокруг светящихся точек/объектов, не пережигая их в белый */
      vec3 surround = 1.0 - clamp(lin, 0.0, 1.0) * 0.42;
      lin += (blm_tight * 0.28 + blm_wide * 0.56) * glw_s * surround * vec3(1.0, 0.95, 0.88);
    }
    if (hal > 0.001) {
      lin += blm_tight * hal * 0.65 * vec3(1.0, 0.26, 0.05);
    }
  }

  /* Виньетка */
  lin *= 1.0 - crt_b.z * 0.55 * smoothstep(0.30, 1.0, length(cc) * 0.75);

  /* Мягкое ограничение светов только при crush > 0 */
  lin = max(lin, vec3(0.0));
  if (crt_c.w > 0.001) {
    lin = lin / (1.0 + max(lin - 0.65, vec3(0.0)) * crt_c.w * 0.65);
  }

  /* Скруглённая рамка, внутренний стеклянный отблеск и паразитное свечение на ободке ЭЛТ */
  float curve_on = clamp(crt_a.x * 5.0, 0.0, 1.0);
  float bezel = smoothstep(0.0, 0.015, -rounded_box(uv - 0.5, 0.03));
  vec2 dd = min(p, 1.0 - p);
  float edge_d = min(dd.x, dd.y);
  float inside = smoothstep(-0.0015, 0.0015, edge_d);
  float frame_mask = mix(1.0, bezel, curve_on) * inside;

  vec3 rim_glow = vec3(0.0);
  if (curve_on > 0.01) {
    /* Ближний свет экрана отражается в толстом изогнутом стекле и на тёмной пластиковой рамке */
    vec2 pe = clamp(p, texel * 2.0, 1.0 - texel * 2.0);
    vec3 edge_col = max(texture(u_bloom, pe).rgb * 0.75, to_linear(texture(u_src, pe).rgb) * 0.42);
    float inner_rim = exp(-max(edge_d, 0.0) * 42.0) * inside;
    float outer_rim = exp(-max(-edge_d, 0.0) * 48.0) * (1.0 - inside) * bezel;
    float bezel_lip = (1.0 - bezel) * smoothstep(-0.045, 0.0, -rounded_box(uv - 0.5, 0.03));
    float glass_fresnel = smoothstep(0.70, 1.25, length(cc)) * 0.016 * inside;
    float rim_str = (0.35 + 0.65 * clamp(crt_a.x, 0.0, 1.0)) * (0.55 + 0.45 * clamp(crt_c.z + crt_b.y, 0.0, 1.0));
    rim_glow = edge_col * (inner_rim * 0.16 + outer_rim * 0.24 + bezel_lip * 0.12) * rim_str +
               vec3(0.85, 0.92, 1.0) * glass_fresnel * curve_on;
  }

  lin = lin * frame_mask + rim_glow;

  vec3 out_rgb = to_srgb(lin);
  vec3 orig = texture(u_orig, uv).rgb;
  out_rgb = mix(orig, out_rgb, mix_amt);

  frag_color = vec4(clamp(out_rgb, 0.0, 1.0), 1.0);
}

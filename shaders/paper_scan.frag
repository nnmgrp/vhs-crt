#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform PaperParams {
  vec4 p_time;   // x=w  y=h  z=sim_dpi  w=seed
  vec4 p_ctrl;   // x=mix  y=one_bit  z=gutter_side  w=color_mode
  vec4 paper_a;  // x=paper_tone  y=paper_bright  z=fiber_strength  w=fiber_scale
  vec4 paper_b;  // x=grain_aniso  y=pulp_flecks  z=edge_yellow  w=bump_light
  vec4 ink_a;    // x=dot_gain  y=feather  z=ink_density  w=ink_lift
  vec4 ink_b;    // x=pinholes  y=roller_skips  z=ink_pooling  w=ink_halo
  vec4 plate_a;  // x=plate_misreg  y=show_through  z=back_offset_x  w=back_scale
  vec4 scan_a;   // x=gutter_shadow  y=gutter_curl  z=skew  w=lamp_vignette
  vec4 scan_b;   // x=cis_fringe  y=scanner_dust  z=scan_noise  w=contrast
  vec4 p_rsv0;   // x=step.x  y=step.y  z=has_back_tex  w=unused
};

uniform sampler2D u_src;
uniform sampler2D u_paper;
uniform sampler2D u_blur;
uniform sampler2D u_orig;

in vec2 v_uv;
layout(location = 0) out vec4 frag_color;

const float HASH_A = 2.3283064365386963e-10;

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

/* Палитра подложки бумаги: 0 = чисто белая (нейтрально), 1 = кремовый танкобон,
   2 = серая газетная, 3 = розовато-жёлтая журнальная senkashi */
vec3 paper_palette(float tone) {
  vec3 c0 = vec3(1.000, 1.000, 1.000);
  vec3 c1 = vec3(0.955, 0.918, 0.835);
  vec3 c2 = vec3(0.865, 0.855, 0.822);
  vec3 c3 = vec3(0.935, 0.868, 0.818);
  if (tone < 1.0) return mix(c0, c1, clamp(tone, 0.0, 1.0));
  if (tone < 2.0) return mix(c1, c2, clamp(tone - 1.0, 0.0, 1.0));
  return mix(c2, c3, clamp(tone - 2.0, 0.0, 1.0));
}

void main() {
  vec2 res = max(p_time.xy, vec2(1.0));
  vec2 uv = clamp(v_uv, 0.0, 1.0);
  vec2 texel = 1.0 / res;
  float mix_amt = clamp(p_ctrl.x, 0.0, 1.0);

  if (mix_amt <= 0.0001) {
    frag_color = vec4(texture(u_orig, uv).rgb, 1.0);
    return;
  }

  uint seed = uint(max(p_time.w, 0.0)) + 1u;
  float dpi_k = clamp(p_time.z / 600.0, 0.4, 5.0);
  float fscale = max(0.3, paper_a.w) * dpi_k;

  /* Геометрия скана: лёгкий перекос листа (skew) и изгиб страницы у корешка переплёта */
  vec2 p = uv;
  float skew_deg = clamp(scan_a.z, -2.5, 2.5);
  if (abs(skew_deg) > 0.001) {
    float ang = skew_deg * 0.01745329;
    float ca = cos(ang);
    float sa = sin(ang);
    vec2 q = (p - 0.5) * vec2(res.x / res.y, 1.0);
    vec2 rq = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca);
    p = rq * vec2(res.y / res.x, 1.0) + 0.5;
  }

  float g_side = p_ctrl.z;
  float g_dist = (g_side > 0.2) ? (1.0 - p.x) : ((g_side < -0.2) ? p.x : min(p.x, 1.0 - p.x));
  float g_zone = smoothstep(0.24, 0.0, g_dist);
  float g_curl = clamp(scan_a.y, 0.0, 1.0);
  if (g_curl > 0.001) {
    float sign_x = (g_side > 0.2) ? -1.0 : ((g_side < -0.2) ? 1.0 : ((p.x < 0.5) ? 1.0 : -1.0));
    p.x += sign_x * g_zone * g_zone * g_curl * 0.045;
    p.y += (p.y - 0.5) * g_zone * g_zone * g_curl * 0.035;
  }

  vec2 pc = clamp(p, texel * 0.5, 1.0 - texel * 0.5);
  vec4 press = texture(u_src, pc);
  vec4 pmap = texture(u_paper, pc);
  vec4 blr = texture(u_blur, pc);

  /* Микро-цветовая кайма CIS/CCD сканера на контрастных вертикальных границах */
  float cis = clamp(scan_b.x, 0.0, 1.0);
  vec3 press_rgb = press.rgb;
  if (cis > 0.001) {
    float cdx = (0.45 + 0.75 * cis) * min(1.5, max(0.8, dpi_k * 0.45)) * texel.x;
    float r_s = texture(u_src, clamp(pc + vec2(cdx, 0.0), texel, 1.0 - texel)).r;
    float b_s = texture(u_src, clamp(pc - vec2(cdx, 0.0), texel, 1.0 - texel)).b;
    press_rgb.r = mix(press_rgb.r, r_s, cis * 0.42);
    press_rgb.b = mix(press_rgb.b, b_s, cis * 0.42);
  }

  /* Оптическая PSF сканера поверх печати (бархатистый край без ступенек) */
  float scan_soft = clamp(ink_a.x * 0.58 + ink_a.y * 0.65, 0.0, 0.94);
  if (scan_soft > 0.001) {
    vec2 so = vec2(max(1.0, min(2.6, dpi_k * 0.65))) * texel;
    vec2 so7 = so * 0.7071;
    vec3 s_blur = (
      press_rgb * 0.24 +
      (texture(u_src, clamp(pc + vec2(so.x, 0.0), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc - vec2(so.x, 0.0), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc + vec2(0.0, so.y), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc - vec2(0.0, so.y), texel, 1.0 - texel)).rgb) * 0.12 +
      (texture(u_src, clamp(pc + vec2( so7.x,  so7.y), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc + vec2(-so7.x,  so7.y), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc + vec2( so7.x, -so7.y), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc + vec2(-so7.x, -so7.y), texel, 1.0 - texel)).rgb) * 0.07
    );
    press_rgb = mix(press_rgb, s_blur, scan_soft * 0.88);
  }

  /* Цвет подложки бумаги, старение краёв, вкрапления древесной массы и боковой рельеф лампы */
  vec3 p_col = paper_palette(paper_a.x) * clamp(paper_a.y, 0.5, 1.05);
  float edge_y = clamp(paper_b.z, 0.0, 1.0);
  if (edge_y > 0.001) {
    vec2 ec = abs(p - 0.5) * 2.0;
    float em = smoothstep(0.35, 1.0, max(ec.x, ec.y));
    vec3 aged = p_col * vec3(0.96, 0.87, 0.68);
    p_col = mix(p_col, aged, em * edge_y * 0.78);
  }
  if (pmap.a > 0.001) {
    /* Тёпло-охристые древесные волоконца и крапинки в белой бумаге */
    p_col = mix(p_col, p_col * vec3(0.72, 0.58, 0.38), pmap.a * 0.72);
  }

  float fstr = clamp(paper_a.z, 0.0, 1.0);
  float bump = clamp(paper_b.w, 0.0, 1.0);
  float dh = 0.0;
  if (bump > 0.001) {
    vec2 bo = max(1.0, fscale * 0.55) * texel;
    float hr = texture(u_paper, clamp(pc + vec2(bo.x, 0.0), texel, 1.0 - texel)).r;
    float hl = texture(u_paper, clamp(pc - vec2(bo.x, 0.0), texel, 1.0 - texel)).r;
    float hu = texture(u_paper, clamp(pc + vec2(0.0, bo.y), texel, 1.0 - texel)).r;
    float hd = texture(u_paper, clamp(pc - vec2(0.0, bo.y), texel, 1.0 - texel)).r;
    dh = (hr - hl) * 0.7 + (hu - hd) * 0.7;
  }
  float fib_mod = 1.0 + (pmap.r - 0.49) * 0.46 * fstr + dh * 0.48 * bump;
  p_col = clamp(p_col * fib_mod, 0.0, 1.0);

  /* Эффект Юла–Нильсена (оптическая ловушка света в бумаге между плотными точками растра):
     просветы между близкими чёрными точками темнеют к мягкому серому, как на реальном скане */
  float trap_amt = clamp(ink_a.x * 0.78 + ink_b.w * 0.55, 0.0, 1.0);
  if (trap_amt > 0.001) {
    float local_trap = clamp(blr.a * (1.0 - press.a * 0.25), 0.0, 1.0);
    p_col *= (1.0 - local_trap * trap_amt * 0.38);
  }

  /* Ореол впитанного масла/связующего вокруг плотной туши (inkHalo) */
  float halo_amt = clamp(ink_b.w, 0.0, 1.0);
  if (halo_amt > 0.001) {
    float outer_h = clamp((blr.a - press.a * 0.55) * 1.65, 0.0, 1.0);
    p_col = mix(p_col, p_col * vec3(0.93, 0.89, 0.80), outer_h * halo_amt * 0.45);
  }

  /* Тёплый графитово-бурый матовый чёрный типографской краски (inkLift) и Linear RGB:
     при inkLift=0.17 чистый чёрный становится #2c2926 — точно как на реальных 2400 DPI сканах */
  float ilift = clamp(ink_a.w, 0.0, 0.35);
  vec3 ink_lifted = press_rgb * (1.0 - ilift) + ilift * vec3(1.0, 0.96, 0.91);
  vec3 lin = to_linear(p_col) * to_linear(ink_lifted);

  /* Войлочная текстура волокон и микрорельеф, просвечивающие поверх матовой чёрной туши */
  if (fstr > 0.001 || bump > 0.001) {
    float ink_fib = (pmap.r - 0.44) * 0.068 * fstr + dh * 0.048 * bump;
    lin = max(lin + vec3(1.0, 0.96, 0.92) * ink_fib * press.a, vec3(0.0));
  }

  /* Тень корешка переплёта и неравномерность лампы планшетного сканера */
  float g_sh = clamp(scan_a.x, 0.0, 1.0);
  if (g_sh > 0.001) {
    lin *= 1.0 - g_sh * 0.68 * pow(g_zone, 1.65);
  }
  float lvig = clamp(scan_a.w, 0.0, 1.0);
  if (lvig > 0.001) {
    vec2 cc = p * 2.0 - 1.0;
    lin *= 1.0 - lvig * 0.28 * smoothstep(0.25, 1.35, length(cc));
  }

  vec3 col = to_srgb(lin);

  /* Пылинки на стекле и редкая тонкая вертикальная полоса калибровки CIS-датчика */
  float dust = clamp(scan_b.y, 0.0, 1.0);
  vec2 frag = uv * res;
  if (dust > 0.001) {
    /* Вертикальная полоса пылинки на линейке сканера */
    uint st_s = seed ^ 0x45d9f3bu;
    float sx = 0.08 + 0.84 * rnd(st_s, 13u);
    float sw = 1.1 * max(1.0, dpi_k * 0.5) * texel.x;
    float d_st = abs(uv.x - sx);
    if (d_st < sw * 2.5) {
      float sm = exp(-0.5 * (d_st / sw) * (d_st / sw)) * dust * 0.24;
      col = mix(col, vec3(0.88, 0.90, 0.92), sm);
    }
    /* Пылинки / мелкие соринки на стекле */
    float dsz = max(24.0, 38.0 * fscale);
    vec2 dg = frag / dsz;
    vec2 dc = floor(dg);
    vec2 dl = fract(dg) - 0.5;
    uint dh_i = uint(max(dc.x, 0.0)) * 374761393u ^ uint(max(dc.y, 0.0)) * 668265263u ^ (seed * 7919u);
    if (rnd(dh_i, 19u) < dust * 0.06) {
      vec2 off = (vec2(rnd(dh_i, 23u), rnd(dh_i, 29u)) - 0.5) * 0.65;
      float dr = 0.025 + 0.045 * rnd(dh_i, 31u);
      float dm = 1.0 - smoothstep(dr * 0.4, dr, length(dl - off));
      vec3 dcol = (rnd(dh_i, 37u) > 0.35) ? vec3(0.95, 0.95, 0.94) : vec3(0.10, 0.09, 0.08);
      col = mix(col, dcol, dm * 0.82);
    }
  }

  /* Шум датчика сканера */
  float sn = clamp(scan_b.z, 0.0, 1.0);
  if (sn > 0.001) {
    uint pid = uint(frag.x) * 1973u ^ uint(frag.y) * 9277u ^ (seed * 1664525u);
    float yn = (rnd(pid, 41u) - 0.5) * sn * 0.09;
    vec3 cn = vec3(rnd(pid, 43u) - 0.5, 0.0, rnd(pid, 47u) - 0.5) * sn * 0.035;
    col += yn + cn;
  }

  /* Контраст скана и фон под перекошенным краем листа */
  col = (col - 0.5) * clamp(scan_b.w, 0.5, 2.0) + 0.5;
  vec2 in_b = min(p, 1.0 - p);
  float sheet_mask = smoothstep(-0.001, 0.001, min(in_b.x, in_b.y));
  col = mix(vec3(0.14, 0.14, 0.15), col, sheet_mask);

  vec3 orig = texture(u_orig, uv).rgb;
  col = mix(orig, col, mix_amt);
  frag_color = vec4(clamp(col, 0.0, 1.0), 1.0);
}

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

in vec2 v_uv;
layout(location = 0) out vec4 frag_color;

const float HASH_A = 2.3283064365386963e-10; /* 1/2^32 */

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

float vnoise(vec2 p, uint s, uint salt) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  uint ix = uint(max(i.x + 32768.0, 0.0));
  uint iy = uint(max(i.y + 32768.0, 0.0));
  float a = rnd(ix * 1973u ^ iy * 9277u ^ s, salt);
  float b = rnd((ix + 1u) * 1973u ^ iy * 9277u ^ s, salt);
  float c = rnd(ix * 1973u ^ (iy + 1u) * 9277u ^ s, salt);
  float d = rnd((ix + 1u) * 1973u ^ (iy + 1u) * 9277u ^ s, salt);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

vec2 rot2(vec2 v, float ca, float sa) {
  return vec2(v.x * ca - v.y * sa, v.x * sa + v.y * ca);
}

void main() {
  vec2 res = max(p_time.xy, vec2(1.0));
  vec2 uv = clamp(v_uv, 0.0, 1.0);
  vec2 frag = uv * res;
  uint seed = uint(max(p_time.w, 0.0)) + 1u;

  float dpi_k = clamp(p_time.z / 600.0, 0.4, 5.0);
  float fscale = max(0.3, paper_a.w) * dpi_k;
  float aniso = clamp(paper_b.x, 0.0, 1.0);

  /* R: плотный «войлок» переплетённых хлопковых микроволокон с органическим изгибом */
  vec2 stretch = vec2(1.0, 1.0 / (1.0 + 1.8 * aniso));
  float n_sheet = vnoise(frag / (38.0 * fscale), seed, 11u);
  /* Лёгкий domain-warp сгибает волокна, убирая искусственные прямые штрихи */
  vec2 warp = vec2(
    vnoise(frag / (5.5 * fscale), seed, 13u) - 0.5,
    vnoise(frag / (5.5 * fscale), seed, 19u) - 0.5
  ) * (3.2 * fscale);
  vec2 fw = frag + warp;
  float clump = vnoise(fw / (2.3 * fscale), seed, 17u);
  float f1 = vnoise((rot2(fw, 1.000,  0.000) * stretch * vec2(1.0, 0.52)) / (1.25 * fscale), seed, 23u);
  float f2 = vnoise((rot2(fw, 0.500,  0.866) * vec2(1.0, 0.52)) / (1.20 * fscale), seed, 29u);
  float f3 = vnoise((rot2(fw, -0.500, 0.866) * vec2(1.0, 0.52)) / (1.15 * fscale), seed, 33u);
  float ridge1 = 1.0 - abs(f1 - 0.5) * 2.0;
  float ridge2 = 1.0 - abs(f2 - 0.5) * 2.0;
  float ridge3 = 1.0 - abs(f3 - 0.5) * 2.0;
  float n_micro = vnoise(frag / max(1.0, 0.72 * fscale), seed, 31u);
  float height = clamp(
    n_sheet * 0.10 + clump * 0.24 + ridge1 * 0.17 + ridge2 * 0.17 + ridge3 * 0.16 + n_micro * 0.16,
    0.0, 1.0
  );

  /* G: капиллярная впитываемость (сильнее вдоль переплетённых волокон и микропор) */
  float cap1 = vnoise((fw * stretch) / (1.65 * fscale), seed ^ 0x517cc1b7u, 37u);
  float cap2 = vnoise(rot2(fw, 0.500, -0.866) * vec2(1.0, 0.55) / (2.2 * fscale), seed ^ 0x27d4eb2du, 41u);
  float absorb = clamp((1.0 - height) * 0.42 + cap1 * 0.34 + cap2 * 0.24, 0.0, 1.0);

  /* B: карта потерь переноса — мелкие волокнистые просветы/микропоры + полосы сухого валика */
  float pin_amt = clamp(ink_b.x, 0.0, 1.0);
  float skip_amt = clamp(ink_b.y, 0.0, 1.0);
  float void_m = 0.0;
  if (pin_amt > 0.001) {
    float p_fine = vnoise(frag / max(1.0, 1.35 * fscale), seed ^ 0x9e3779b9u, 43u);
    float p_fib = vnoise((rot2(frag, 0.74, -0.67) * vec2(1.0, 0.32)) / (2.4 * fscale), seed ^ 0x85ebca6bu, 47u);
    float pit = p_fine * 0.56 + p_fib * 0.44;
    float p_thr = 0.86 - 0.30 * pin_amt;
    void_m = max(void_m, smoothstep(p_thr, p_thr + 0.14, pit) * (0.38 + 0.62 * pin_amt));
  }
  if (skip_amt > 0.001) {
    /* Полосы сухого валика (вдоль проката Y) + пятна пыли на офсетной пластине */
    float band_x = vnoise(vec2(frag.x / (18.0 * fscale), frag.y / (220.0 * fscale)), seed ^ 0xc2b2ae35u, 53u);
    float patch_s = vnoise(frag / (24.0 * fscale), seed ^ 0x27d4eb2du, 59u);
    float detail_s = vnoise(frag / (5.5 * fscale), seed ^ 0x165667b1u, 61u);
    float skip_raw = band_x * 0.52 + patch_s * 0.30 + detail_s * 0.18;
    float s_thr = 0.84 - 0.28 * skip_amt;
    void_m = max(void_m, smoothstep(s_thr, s_thr + 0.14, skip_raw) * (0.50 + 0.50 * skip_amt));
  }

  /* A: вкрапления древесной массы (pulp flecks) для дешёвой журнальной и газетной бумаги */
  float fleck_amt = clamp(paper_b.y, 0.0, 1.0);
  float fleck = 0.0;
  if (fleck_amt > 0.001) {
    float csz = max(14.0, 26.0 * fscale);
    vec2 gp = frag / csz;
    vec2 fc = floor(gp);
    vec2 fl = fract(gp) - 0.5;
    uint cx = uint(max(fc.x, 0.0));
    uint cy = uint(max(fc.y, 0.0));
    uint ch = cx * 374761393u ^ cy * 668265263u ^ seed * 1597334677u;
    if (rnd(ch, 67u) < fleck_amt * 0.24) {
      vec2 off = (vec2(rnd(ch, 71u), rnd(ch, 73u)) - 0.5) * 0.62;
      vec2 dv = fl - off;
      float ang = rnd(ch, 79u) * 6.283185;
      vec2 rv = rot2(dv, cos(ang), sin(ang)) * vec2(1.0, 1.8 + 2.8 * rnd(ch, 83u));
      float rr = 0.035 + 0.065 * rnd(ch, 89u);
      fleck = (1.0 - smoothstep(rr * 0.45, rr, length(rv))) * (0.50 + 0.50 * rnd(ch, 97u));
    }
  }

  frag_color = vec4(height, absorb, clamp(void_m, 0.0, 1.0), clamp(fleck, 0.0, 1.0));
}

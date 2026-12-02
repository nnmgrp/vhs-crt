#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform PaperParams {
  vec4 p_time;   // x=w  y=h  z=sim_dpi  w=seed
  vec4 p_ctrl;   // x=mix  y=one_bit  z=gutter_side  w=color_mode
  vec4 paper_a;  // x=paper_tone  y=paper_bright  z=fiber_strength  w=fiber_scale
  vec4 paper_b;  // x=grain_aniso  y=pulp_flecks  z=edge_yellow  w=bump_light
  vec4 paper_c;  // x=paper_yellow  y=emboss  z=edge_chew  w=wood_splinters
  vec4 ink_a;    // x=dot_gain  y=feather  z=ink_density  w=ink_lift
  vec4 ink_b;    // x=pinholes  y=roller_skips  z=ink_pooling  w=ink_halo
  vec4 plate_a;  // x=plate_misreg  y=show_through  z=back_offset_x  w=back_scale
  vec4 scan_a;   // x=gutter_shadow  y=gutter_curl  z=skew  w=lamp_vignette
  vec4 scan_b;   // x=cis_fringe  y=scanner_dust  z=scan_noise  w=contrast
  vec4 scan_c;   // x=motion_blur  y=cis_bands  z=sensor_pixel  w=unused
  vec4 p_tile;   // x=tile_ox  y=tile_oy  z=full_w  w=full_h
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
  vec2 full_res = max(p_tile.zw, res);
  vec2 uv = clamp(v_uv, 0.0, 1.0);
  /* Глобальные пиксельные координаты на полном листе — бесшовность тайлов на 2400 DPI */
  vec2 frag = p_tile.xy + uv * res;
  uint seed = uint(max(p_time.w, 0.0)) + 1u;

  float ref_k = clamp(min(full_res.x, full_res.y) / 1400.0, 0.45, 16.0);
  float dpi_k = clamp(sqrt(max(p_time.z, 150.0) / 600.0), 0.7, 2.2);
  float fscale = max(0.5, paper_a.w) * ref_k * dpi_k;
  float aniso = clamp(paper_b.x, 0.0, 1.0);

  /* R: полностью процедурный «войлок» + морфология акварельной бумаги при высоком emboss и низком aniso */
  vec2 fiber_stretch = vec2(1.0, 1.0 / (1.0 + 7.5 * aniso));
  float n_sheet = vnoise(frag / max(2.0, 38.0 * fscale), seed, 11u);
  /* Пятнистая карта выраженности: местами волокна и рельеф бумаги заметно глубже, местами глаже */
  float prom_raw = vnoise(frag / max(2.0, 54.0 * fscale), seed, 5u) * 0.62
                 + vnoise(frag / max(2.0, 20.0 * fscale), seed, 7u) * 0.38;
  float patch_prom = mix(0.45, 1.48, smoothstep(0.18, 0.84, prom_raw));
  /* Лёгкий domain-warp сгибает волокна, убирая искусственные прямые штрихи */
  vec2 warp = vec2(
    vnoise(frag / max(2.0, 5.5 * fscale), seed, 13u) - 0.5,
    vnoise(frag / max(2.0, 5.5 * fscale), seed, 19u) - 0.5
  ) * (3.2 * fscale);
  vec2 fw = frag + warp;
  float clump = vnoise(fw / max(2.0, 2.4 * fscale), seed, 17u);
  float f1 = vnoise((rot2(fw, 1.000,  0.000) * fiber_stretch) / max(2.0, 2.4 * fscale), seed, 23u);
  float f2 = vnoise((rot2(fw, 0.866,  0.500) * mix(vec2(1.0, 0.4), fiber_stretch, 0.65)) / max(2.0, 2.2 * fscale), seed, 29u);
  float f3 = vnoise((rot2(fw, 0.866, -0.500) * mix(vec2(1.0, 0.4), fiber_stretch, 0.65)) / max(2.0, 2.1 * fscale), seed, 33u);
  /* Центрирование гребней: E[abs(f - 0.5) * 2] ≈ 0.31, поэтому центр на 0.69 */
  float ridge1 = clamp(0.5 + (0.69 - abs(f1 - 0.5) * 2.0) * 1.35, 0.0, 1.0);
  float ridge2 = clamp(0.5 + (0.69 - abs(f2 - 0.5) * 2.0) * 1.35, 0.0, 1.0);
  float ridge3 = clamp(0.5 + (0.69 - abs(f3 - 0.5) * 2.0) * 1.35, 0.0, 1.0);
  float n_micro = vnoise(frag / max(2.0, 0.72 * fscale), seed, 31u);

  float cell_scale = max(4.5, 9.0 * fscale);
  vec2 wp_cell = (frag + warp * 0.7) / cell_scale;
  float cold_press = vnoise(wp_cell, seed ^ 0x13579bdfu, 191u) * 0.55
                   + vnoise(wp_cell * 2.1, seed ^ 0x2468ace0u, 193u) * 0.30
                   + vnoise(wp_cell * 0.45, seed ^ 0x369cf258u, 197u) * 0.15;
  float wc_morph = clamp(paper_c.y * (1.0 - aniso), 0.0, 1.0);
  float h_felt = n_sheet * 0.12 + clump * 0.22 + ridge1 * 0.22 + ridge2 * 0.16 + ridge3 * 0.14 + n_micro * 0.14;
  float h_base = mix(h_felt, cold_press, wc_morph * 0.75);
  float height = clamp(0.5 + (h_base - 0.5) * patch_prom, 0.0, 1.0);

  /* G: капиллярная впитываемость (сильнее вдоль переплетённых волокон и микропор) */
  float cap1 = vnoise((fw * mix(vec2(1.0, 0.5), fiber_stretch, 0.5)) / max(2.0, 1.65 * fscale), seed ^ 0x517cc1b7u, 37u);
  float cap2 = vnoise(rot2(fw, 0.500, -0.866) * vec2(1.0, 0.55) / max(2.0, 2.2 * fscale), seed ^ 0x27d4eb2du, 41u);
  float absorb = clamp(0.5 + (((1.0 - height) * 0.42 + cap1 * 0.34 + cap2 * 0.24) - 0.5) * mix(0.7, 1.25, smoothstep(0.2, 0.8, prom_raw)), 0.0, 1.0);

  /* B: карта потерь переноса — мелкие волокнистые просветы/микропоры + полосы сухого валика */
  float pin_amt = clamp(ink_b.x, 0.0, 1.0);
  float skip_amt = clamp(ink_b.y, 0.0, 1.0);
  float void_m = 0.0;
  if (pin_amt > 0.001) {
    float p_fine = vnoise(frag / max(2.0, 1.35 * fscale), seed ^ 0x9e3779b9u, 43u);
    float p_fib = vnoise((rot2(frag, 0.74, -0.67) * vec2(1.0, 0.32)) / max(2.0, 2.4 * fscale), seed ^ 0x85ebca6bu, 47u);
    float pit = p_fine * 0.56 + p_fib * 0.44;
    float p_thr = 0.86 - 0.30 * pin_amt;
    void_m = max(void_m, smoothstep(p_thr, p_thr + 0.14, pit) * (0.38 + 0.62 * pin_amt));
  }
  if (skip_amt > 0.001) {
    /* Полосы сухого валика (вдоль проката Y) + пятна пыли на офсетной пластине */
    float band_x = vnoise(vec2(frag.x / max(2.0, 18.0 * fscale), frag.y / max(2.0, 220.0 * fscale)), seed ^ 0xc2b2ae35u, 53u);
    float patch_s = vnoise(frag / max(2.0, 24.0 * fscale), seed ^ 0x27d4eb2du, 59u);
    float detail_s = vnoise(frag / max(2.0, 5.5 * fscale), seed ^ 0x165667b1u, 61u);
    float skip_raw = band_x * 0.52 + patch_s * 0.30 + detail_s * 0.18;
    float s_thr = 0.84 - 0.28 * skip_amt;
    void_m = max(void_m, smoothstep(s_thr, s_thr + 0.14, skip_raw) * (0.50 + 0.50 * skip_amt));
  }

  /* A: вкрапления древесной массы (pulp flecks) + мелкая щепа и пылевидные волоконца (woodSplinters) */
  float fleck_amt = clamp(paper_b.y, 0.0, 1.0);
  float splinter_amt = clamp(paper_c.w, 0.0, 1.0);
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
  if (splinter_amt > 0.001) {
    /* Мелкая рыже-бурая щепа и тонкие изогнутые волоконца-пылинки в массе бумаги */
    float ssz = max(10.0, 16.0 * fscale);
    vec2 sgp = frag / ssz;
    vec2 sfc = floor(sgp);
    vec2 sfl = fract(sgp) - 0.5;
    uint sx = uint(max(sfc.x, 0.0));
    uint sy = uint(max(sfc.y, 0.0));
    uint sh = sx * 2246822519u ^ sy * 3266489917u ^ (seed * 668265263u);
    if (rnd(sh, 101u) < splinter_amt * 0.34) {
      vec2 off = (vec2(rnd(sh, 103u), rnd(sh, 107u)) - 0.5) * 0.46;
      vec2 dv = sfl - off;
      float ang = rnd(sh, 109u) * 6.283185;
      vec2 rv = rot2(dv, cos(ang), sin(ang));
      /* Лёгкий изгиб волокна-пылинки (дуга не выходит за границы ячейки) */
      rv.y += rv.x * rv.x * (rnd(sh, 113u) - 0.5) * 2.2;
      float is_chip = step(0.68, rnd(sh, 127u));
      float half_len = mix(0.10 + 0.10 * rnd(sh, 131u), 0.04 + 0.05 * rnd(sh, 137u), is_chip);
      float half_w = mix(0.012 + 0.010 * rnd(sh, 139u), 0.024 + 0.020 * rnd(sh, 149u), is_chip);
      vec2 q = vec2(max(abs(rv.x) - half_len, 0.0), abs(rv.y));
      float d = length(q / vec2(half_w, half_w));
      float sp = (1.0 - smoothstep(0.45, 1.0, d)) * (0.48 + 0.52 * rnd(sh, 151u));
      fleck = max(fleck, sp);
    }
  }

  frag_color = vec4(height, absorb, clamp(void_m, 0.0, 1.0), clamp(fleck, 0.0, 1.0));
}

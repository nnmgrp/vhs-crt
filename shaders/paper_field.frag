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

/* Повёрнутый fBm: каждая октава повёрнута матрицей (0.8,-0.6;0.6,0.8), масштабирована в 2.07
   и сдвинута по фазе от salt. Полностью убирает квадратную сетку билинейного vnoise.
   Среднее значение строго ~0.5 (нормализация по сумме амплитуд). */
float fbm_rot(vec2 p, uint s, uint salt) {
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  vec2 q = p;
  for (int i = 0; i < 3; i++) {
    uint si = salt + uint(i) * 1013u;
    sum += amp * vnoise(q, s, si);
    norm += amp;
    amp *= 0.5;
    vec2 ph = vec2(rnd(s, si + 7u), rnd(s, si + 11u)) - 0.5;
    q = rot2(q, 0.8, 0.6) * 2.07 + ph * 7.3;
  }
  return sum / norm;
}

/* Органический рельеф бумаги: ячейки со случайными центрами (обход 3x3 соседей).
   Возвращает высоту, центрированную около 0.5. */
float cell_tooth(vec2 p, uint s, uint salt) {
  vec2 ip = floor(p);
  vec2 fp = fract(p);
  float d_min = 8.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 g = vec2(float(dx), float(dy));
      uint hx = uint(max(ip.x + g.x + 32768.0, 0.0));
      uint hy = uint(max(ip.y + g.y + 32768.0, 0.0));
      uint ch = hx * 374761393u ^ hy * 668265263u ^ s * 1597334677u;
      vec2 jit = vec2(0.15 + 0.70 * rnd(ch, salt), 0.15 + 0.70 * rnd(ch, salt + 1u));
      d_min = min(d_min, length(g + jit - fp));
    }
  }
  return clamp(0.5 + (0.52 - d_min) * 1.25, 0.0, 1.0);
}

/* Один клеточный слой пор (микропоры оттиска).
   Геометрия поры (центр, угол, вытянутость, радиус) зависит только от хэша ячейки и НЕ зависит
   от pin_amt, поэтому рост ползунка добавляет НОВЫЕ поры в новых местах, а не раздувает старые
   в гигантские лужи (монотонность по pin_amt сохраняется).
   Инвариант отсутствия обрезки: |off| <= 0.24 и радиус <= 0.20 => 0.44 < 0.50 (половина ячейки).
   Нижняя граница радиуса 0.10 (не 0.05) — иначе на малом fscale поры вырождались в
   субпиксельную пыль (радиус < 0.5 px) и мерцали вместо того, чтобы читаться порами. */
float pore_layer(vec2 fp, float sz, float dens, float pin_amt, float c_mod, uint s, uint salt, float absorb) {
  if (sz < 1.0) return 0.0;
  vec2 gp = fp / sz;
  vec2 fc = floor(gp);
  vec2 fl = fract(gp) - 0.5;
  uint cx = uint(max(fc.x + 32768.0, 0.0));
  uint cy = uint(max(fc.y + 32768.0, 0.0));
  uint ch = cx * 374761393u ^ cy * 668265263u ^ s * 1597334677u;
  float spawn_p = dens * pin_amt * c_mod;
  if (rnd(ch, salt) >= spawn_p) return 0.0;
  vec2 off = (vec2(rnd(ch, salt + 3u), rnd(ch, salt + 5u)) - 0.5) * 0.48; /* ±0.24 */
  float ang = rnd(ch, salt + 7u) * 6.2831853;
  float elong = 1.0 + 1.6 * rnd(ch, salt + 9u);                          /* 1.0..2.6 */
  float rr = 0.10 + 0.10 * rnd(ch, salt + 11u);                         /* 0.10..0.20 */
  /* Лёгкая неровность края от впитываемости бумаги (absorb) */
  float rr_e = rr * (1.0 + (absorb - 0.5) * 0.30);
  /* Вытянутость сжимает minor-полуось, поэтому габарит поры = rr, а не rr*elong:
     суммарно |off| + rr*1.15 = 0.47 < 0.50 — обрезки границей ячейки нет. */
  vec2 dv = rot2(fl - off, cos(ang), sin(ang));
  vec2 q = vec2(dv.x / max(rr_e, 1e-4), dv.y / max(rr_e / elong, 1e-4));
  return (1.0 - smoothstep(0.55, 1.0, length(q))) * (0.38 + 0.62 * pin_amt);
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
  /* Направление отлива (волокон) берётся от seed: разброс угла масштабируется анизотропией —
     у изотропной бумаги произвольное направление (±180°), у газетной/манги почти вдоль
     отлива (±10°). Используется ОДИН rnd с масштабируемым разбросом: интерполяция двух
     независимых случайных углов давала произвольный «серединный» угол при aniso ~ 0.5
     и вращала волокна как стрелку часов при перетаскивании ползунка.
     Каждое из трёх направлений волокон получает свой разброс угла и масштаба
     (0.88..1.14), чтобы разные seed не давали одинаковых колец в Фурье-спектре. */
  float grain_ang = (rnd(seed, 4u) - 0.5) * mix(6.2831853, 0.35, aniso);
  float a1 = grain_ang + (rnd(seed, 301u) - 0.5) * 0.30;
  float a2 = grain_ang + 0.5235988 + (rnd(seed, 307u) - 0.5) * 0.30;
  float a3 = grain_ang - 0.5235988 + (rnd(seed, 311u) - 0.5) * 0.30;
  float sc1 = 0.88 + 0.26 * rnd(seed, 313u);
  float sc2 = 0.88 + 0.26 * rnd(seed, 317u);
  float sc3 = 0.88 + 0.26 * rnd(seed, 331u);
  float f1 = vnoise((rot2(fw, cos(a1), sin(a1)) * fiber_stretch) / max(2.0, 2.4 * fscale * sc1), seed, 23u);
  float f2 = vnoise((rot2(fw, cos(a2), sin(a2)) * mix(vec2(1.0, 0.4), fiber_stretch, 0.65)) / max(2.0, 2.2 * fscale * sc2), seed, 29u);
  float f3 = vnoise((rot2(fw, cos(a3), sin(a3)) * mix(vec2(1.0, 0.4), fiber_stretch, 0.65)) / max(2.0, 2.1 * fscale * sc3), seed, 33u);
  /* Центрирование гребней: E[abs(f - 0.5) * 2] ≈ 0.31, поэтому центр на 0.69 */
  float ridge1 = clamp(0.5 + (0.69 - abs(f1 - 0.5) * 2.0) * 1.35, 0.0, 1.0);
  float ridge2 = clamp(0.5 + (0.69 - abs(f2 - 0.5) * 2.0) * 1.35, 0.0, 1.0);
  float ridge3 = clamp(0.5 + (0.69 - abs(f3 - 0.5) * 2.0) * 1.35, 0.0, 1.0);
  float n_micro = vnoise(frag / max(2.0, 0.72 * fscale), seed, 31u);

  float wc_morph = clamp(paper_c.y * (1.0 - aniso), 0.0, 1.0);
  float cold_press = 0.5;
  if (wc_morph > 0.01) {
    /* Органический рельеф холодного прессования: ячейки со случайными центрами вместо
       квадратного билинейного шума + мягкая крупная неровность листа.
       Считается только для гладкой (акварельной) бумаги: на плотной волокнистой не тратим GPU
       (wc_morph <= 0.01 -> cold_press = 0.5). */
    float cs = max(4.5, 8.5 * fscale);
    float ta = rnd(seed, 337u) * 6.2831853;
    vec2 wpc1 = rot2((frag + warp * 0.7) / cs, cos(ta), sin(ta));
    vec2 wpc2 = rot2((frag + warp * 0.7) / (cs * 0.52), 0.8, 0.6);
    float soft = fbm_rot(frag / max(2.0, 34.0 * fscale), seed ^ 0x369cf258u, 197u);
    float cp_raw = cell_tooth(wpc1, seed ^ 0x13579bdfu, 191u) * 0.50
                 + cell_tooth(wpc2, seed ^ 0x2468ace0u, 193u) * 0.32
                 + soft * 0.18;
    /* Макро-карта фактуры: одни зоны листа рельефнее, другие глаже (0.55..1.45) */
    float macro_tooth = mix(0.55, 1.45, smoothstep(0.12, 0.88, fbm_rot(frag / max(2.0, 75.0 * fscale), seed ^ 0x27d4eb2du, 211u)));
    cold_press = clamp(0.5 + (cp_raw - 0.5) * macro_tooth, 0.0, 1.0);
  }
  float h_felt = n_sheet * 0.12 + clump * 0.22 + ridge1 * 0.22 + ridge2 * 0.16 + ridge3 * 0.14 + n_micro * 0.14;
  float h_base = mix(h_felt, cold_press, wc_morph * 0.75);
  float height = clamp(0.5 + (h_base - 0.5) * patch_prom, 0.0, 1.0);

  /* G: капиллярная впитываемость (сильнее вдоль переплетённых волокон и микропор) */
  float cap1 = vnoise((fw * mix(vec2(1.0, 0.5), fiber_stretch, 0.5)) / max(2.0, 1.65 * fscale), seed ^ 0x517cc1b7u, 37u);
  float cap2 = vnoise(rot2(fw, 0.500, -0.866) * vec2(1.0, 0.55) / max(2.0, 2.2 * fscale), seed ^ 0x27d4eb2du, 41u);
  float absorb = clamp(0.5 + (((1.0 - height) * 0.42 + cap1 * 0.34 + cap2 * 0.24) - 0.5) * mix(0.7, 1.25, smoothstep(0.2, 0.8, prom_raw)), 0.0, 1.0);

  /* B: карта потерь переноса — клеточный спавн микропор + нестатичные полосы сухого валика */
  float pin_amt = clamp(ink_b.x, 0.0, 1.0);
  float skip_amt = clamp(ink_b.y, 0.0, 1.0);
  float void_m = 0.0;
  if (pin_amt > 0.001) {
    /* Клеточный спавн пор вместо порога по статичной карте: при росте pinholes появляются
       НОВЫЕ случайные поры в новых местах, а старые не раздуваются в гигантские лужи.
       Низкочастотная кластер-маска: в одних зонах пор гуще, в других почти нет. */
    float p_cluster = smoothstep(0.20, 0.82, fbm_rot(frag / max(2.0, 65.0 * fscale), seed ^ 0x9e3779b9u, 211u));
    float c_mod = mix(0.35, 1.55, p_cluster);
    /* Слой 1: мелкие микропоры (ячейка 11 * fscale — при малом fscale радиус остаётся >= 0.5 px) */
    void_m = max(void_m, pore_layer(frag, 11.0 * fscale, 0.55, pin_amt, c_mod, seed ^ 0x1b873593u, 201u, absorb));
    /* Слой 2: средние сколы (~16 * fscale) */
    void_m = max(void_m, pore_layer(frag, 16.0 * fscale, 0.30, pin_amt, c_mod, seed ^ 0x85ebca6bu, 211u, absorb));
    /* Слой 3: редкие крупные проплешины (~36 * fscale) */
    void_m = max(void_m, pore_layer(frag, 36.0 * fscale, 0.12, pin_amt, c_mod, seed ^ 0xc2b2ae35u, 221u, absorb));
  }
  if (skip_amt > 0.001) {
    /* Нестатичные полосы сухого валика: 2-3 независимых salt-сдвинутых прохода с узким резким
       порогом; skip_amt последовательно включает дополнительные полосы/кластеры и модулирует
       их макро-маской по Y. Небольшой случайный наклон проката от seed (±3°). */
    float roll_ang = (rnd(seed, 401u) - 0.5) * 0.1047198;
    vec2 roll_p = rot2(frag, cos(roll_ang), sin(roll_ang));
    float y_macro = vnoise(vec2(roll_p.y / max(2.0, 150.0 * fscale), 0.5), seed ^ 0x2545f491u, 67u);
    float y_mask = mix(0.30, 1.0, smoothstep(0.25, 0.80, y_macro));

    /* Проход 1: узкие продольные полосы сухого валика (фиксированный узкий порог 0.72..0.82) */
    float band1 = vnoise(vec2(roll_p.x / max(2.0, 18.0 * fscale), roll_p.y / max(2.0, 220.0 * fscale)), seed ^ 0xc2b2ae35u, 53u);
    float skip_raw = smoothstep(0.72, 0.82, band1) * y_mask;

    /* Проход 2: локальные пятна пыли офсетной пластины (включается при среднем skip_amt) */
    if (skip_amt > 0.30) {
      float patch_s = vnoise(roll_p / max(2.0, 24.0 * fscale), seed ^ 0x27d4eb2du, 59u);
      skip_raw = max(skip_raw, smoothstep(0.74, 0.84, patch_s) * mix(0.45, 1.0, y_mask) * mix(0.50, 1.0, smoothstep(0.30, 0.65, skip_amt)));
    }
    /* Проход 3: мелкая структура сетки валика (только при высоком skip_amt) */
    if (skip_amt > 0.60) {
      float detail_s = vnoise(roll_p / max(2.0, 5.5 * fscale), seed ^ 0x165667b1u, 61u);
      skip_raw = max(skip_raw, smoothstep(0.76, 0.86, detail_s) * mix(0.30, 0.85, smoothstep(0.60, 1.0, skip_amt)));
    }
    /* Амплитуда строго пропорциональна skip_amt: при 0 полос нет вовсе, при 1 — полная сила.
       Раньше множитель (0.50 + 0.50 * skip_amt) давал скачок 0 -> 0.5 уже при skip_amt ~ 0,
       т.е. первое же появление полосы выбивало ~44% краски. */
    void_m = max(void_m, clamp(skip_raw, 0.0, 1.0) * skip_amt * (0.60 + 0.40 * skip_amt));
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

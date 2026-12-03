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

uniform sampler2D u_src;
uniform sampler2D u_paper;
uniform sampler2D u_back;

in vec2 v_uv;
layout(location = 0) out vec4 frag_color;

float luma709(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 sample_src(vec2 q, vec2 texel) {
  return texture(u_src, clamp(q, texel * 0.5, 1.0 - texel * 0.5)).rgb;
}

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

/* Двухоктавный повёрнутый макро-шум со средним строго 0.5 — основа акварельных разводов. */
float fbm_rot2(vec2 p, uint s, uint salt) {
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  vec2 q = p;
  for (int i = 0; i < 2; i++) {
    uint si = salt + uint(i) * 1013u;
    sum += amp * vnoise(q, s, si);
    norm += amp;
    amp *= 0.5;
    vec2 ph = vec2(rnd(s, si + 7u), rnd(s, si + 11u)) - 0.5;
    q = rot2(q, 0.8, 0.6) * 2.07 + ph * 7.3;
  }
  return sum / norm;
}

void main() {
  vec2 res = max(p_time.xy, vec2(1.0));
  vec2 uv = clamp(v_uv, 0.0, 1.0);
  vec2 texel = 1.0 / res;

  if (p_ctrl.x <= 0.0001) {
    vec3 orig = texture(u_src, uv).rgb;
    frag_color = vec4(orig, 1.0 - luma709(orig));
    return;
  }

  uint seed = uint(max(p_time.w, 0.0)) + 1u;
  /* Глобальные пиксельные координаты листа: бесшовность тайлов + детерминизм от seed */
  vec2 frag = p_tile.xy + uv * res;

  vec2 full_res = max(p_tile.zw, res);
  float ref_k = clamp(min(full_res.x, full_res.y) / 1400.0, 0.45, 16.0);
  float dpi_k = clamp(sqrt(max(p_time.z, 150.0) / 600.0), 0.7, 2.2);
  float fscale = max(0.5, paper_a.w) * ref_k * dpi_k;
  float dot_gain = clamp(ink_a.x, 0.0, 1.0);
  float feather = clamp(ink_a.y, 0.0, 1.0);
  float edge_chew = clamp(paper_c.z, 0.0, 1.0);
  float ink_dens = clamp(ink_a.z, 0.4, 1.5);
  float pooling = clamp(ink_b.z, 0.0, 1.0);
  float misreg = clamp(plate_a.x, 0.0, 6.0);
  float show_thr = clamp(plate_a.y, 0.0, 1.0);
  float color_mode = p_ctrl.w;

  vec4 pm = texture(u_paper, uv);
  float absorb = pm.g;
  float void_m = pm.b;

  /* Капиллярное смещение границ туши вдоль локального направления волокон бумаги */
  vec2 p_ink = uv;
  if (feather > 0.001 || edge_chew > 0.001) {
    vec2 goff = max(1.0, fscale * 0.8) * texel;
    float pr = texture(u_paper, clamp(uv + vec2(goff.x, 0.0), texel, 1.0 - texel)).g;
    float pl = texture(u_paper, clamp(uv - vec2(goff.x, 0.0), texel, 1.0 - texel)).g;
    float pu = texture(u_paper, clamp(uv + vec2(0.0, goff.y), texel, 1.0 - texel)).g;
    float pd = texture(u_paper, clamp(uv - vec2(0.0, goff.y), texel, 1.0 - texel)).g;
    vec2 fgrad = vec2(pr - pl, pu - pd);
    float fshift = (feather + edge_chew * 0.55) * (1.05 + 1.15 * absorb) * min(1.65, max(0.85, fscale));
    p_ink = clamp(uv + fgrad * fshift * texel * 4.4, texel * 0.5, 1.0 - texel * 0.5);
  }

  /* Геометрический edgeChew: локальный высокочастотный + среднечастотный сдвиг границы,
     повёрнутый от seed и сгруппированный макро-кластером chew_cluster — часть контура
     остаётся ровной, а соседние участки рвутся и выгрызаются неравномерно.
     Меняет ФОРМУ края, а не только контраст статичного трафарета.
     Смещение 2D: два независимых шума вдоль cc_dir и вдоль перпендикуляра. Один вектор
     давал паразит — штрихи, параллельные направлению смещения, не грызлись вовсе. */
  float chew_cluster = 0.5;
  if (edge_chew > 0.001) {
    float cc_ang = rnd(seed, 211u) * 6.2831853;
    vec2 cc_dir = vec2(cos(cc_ang), sin(cc_ang));
    vec2 cc_perp = vec2(-cc_dir.y, cc_dir.x);
    chew_cluster = fbm_rot2(frag / max(2.0, 48.0 * max(0.5, fscale)), seed ^ 0x27d4eb2du, 221u);
    float chew_mix = mix(0.25, 1.35, smoothstep(0.25, 0.80, chew_cluster));
    /* ВЧ-шум вдоль направления смещения и ВЧ-шум поперёк — независимые соли */
    float hf_a = vnoise(rot2(frag, cc_dir.x, cc_dir.y) / max(1.5, 2.6 * fscale), seed ^ 0x165667b1u, 223u) - 0.5;
    float hf_b = vnoise(rot2(frag, cc_perp.x, cc_perp.y) / max(1.5, 2.6 * fscale), seed ^ 0x1b873593u, 229u) - 0.5;
    /* СЧ-шум — наоборот, по другой оси */
    float mf_a = vnoise(rot2(frag, cc_perp.x, cc_perp.y) / max(2.0, 11.0 * fscale), seed ^ 0x2545f491u, 227u) - 0.5;
    float mf_b = vnoise(rot2(frag, cc_dir.x, cc_dir.y) / max(2.0, 11.0 * fscale), seed ^ 0x9e3779b9u, 233u) - 0.5;
    float along = (hf_a * 1.35 + mf_b * 2.10) * edge_chew * chew_mix * min(1.85, max(0.85, fscale));
    float across = (hf_b * 1.35 + mf_a * 2.10) * edge_chew * chew_mix * min(1.85, max(0.85, fscale));
    p_ink = clamp(p_ink + (cc_dir * along + cc_perp * across) * texel, texel * 0.5, 1.0 - texel * 0.5);
  }

  vec3 c0 = sample_src(p_ink, texel);
  vec3 ink_rgb = c0;
  float ink_k = 1.0 - luma709(c0);

  /* Физическое растискивание (dot gain), мягкая оптическая PSF сканера, обгрызанный край и краевой наплыв */
  if (dot_gain > 0.001 || feather > 0.001 || pooling > 0.001 || edge_chew > 0.001) {
    float rad = (0.75 + 0.95 * dot_gain + 0.45 * feather + 0.35 * edge_chew) * min(2.2, max(0.85, fscale * 0.65));
    vec2 od = vec2(rad) * texel;
    vec2 od7 = od * 0.7071;
    vec3 cl = sample_src(p_ink - vec2(od.x, 0.0), texel);
    vec3 cr = sample_src(p_ink + vec2(od.x, 0.0), texel);
    vec3 cu = sample_src(p_ink - vec2(0.0, od.y), texel);
    vec3 cd = sample_src(p_ink + vec2(0.0, od.y), texel);
    vec3 ctl = sample_src(p_ink + vec2(-od7.x, -od7.y), texel);
    vec3 ctr = sample_src(p_ink + vec2( od7.x, -od7.y), texel);
    vec3 cbl = sample_src(p_ink + vec2(-od7.x,  od7.y), texel);
    vec3 cbr = sample_src(p_ink + vec2( od7.x,  od7.y), texel);

    /* Плавный 2D-Гаусс (без ступенчатого двойного ореола от min):
       мелкие изолированные точки-песчинки мягко светлеют до графита, а плашки остаются плотными */
    vec3 c_avg = c0 * 0.24 + (cl + cr + cu + cd) * 0.12 + (ctl + ctr + cbl + cbr) * 0.07;
    float soft_w = clamp(dot_gain * 0.85 + feather * 0.95 + edge_chew * 0.35, 0.0, 0.95);
    ink_rgb = mix(ink_rgb, c_avg, soft_w);

    if (dot_gain > 0.001) {
      /* Гладкая параболическая кривая растискивания (ISO TVI) без разрыва у нуля */
      vec3 d_k = clamp(1.0 - ink_rgb, 0.0, 1.0);
      float gain_k = dot_gain * (0.45 + 0.25 * absorb);
      vec3 tvi = d_k + gain_k * d_k * (1.0 - d_k);
      ink_rgb = clamp(1.0 - tvi, 0.0, 1.0);
    }

    /* Обгрызанный край узора (edgeChew): честный детектор реальных границ по градиенту
       яркости/цвета. Хак is_1bit * 3.6 * k * (1 - k) удалён — он фонил на плоских
       полутонах (P15) и дублировал геометрию обгрызания. */
    if (edge_chew > 0.001) {
      float k_now = 1.0 - luma709(ink_rgb);
      float k_avg = 1.0 - luma709(c_avg);
      float grad_l = abs(k_now - k_avg);
      float grad_c = length(ink_rgb - c_avg);
      float edge_z = clamp(max(grad_l, grad_c * 0.85) * 4.8, 0.0, 1.0);
      if (edge_z > 0.005) {
        vec2 eo = max(1.0, fscale * 1.15) * texel;
        float h_near = texture(u_paper, clamp(uv + vec2(eo.x, -eo.y * 0.7), texel, 1.0 - texel)).r;
        float g_near = texture(u_paper, clamp(uv + vec2(-eo.x * 0.8, eo.y), texel, 1.0 - texel)).g;
        float dry_ridge = smoothstep(0.50, 0.82, pm.r * 0.52 + h_near * 0.28 + (1.0 - absorb) * 0.20);
        float wet_wick  = smoothstep(0.54, 0.86, absorb * 0.58 + g_near * 0.42);
        float delta_k = (-dry_ridge * 0.55 + wet_wick * 0.35 * smoothstep(0.08, 0.36, k_avg)) * edge_chew * edge_z * mix(0.25, 1.35, chew_cluster);
        float k_chew = clamp(k_now + delta_k, 0.0, 1.0);
        if (k_now > 0.008) {
          ink_rgb = clamp(mix(vec3(1.0), ink_rgb, k_chew / k_now), 0.0, 1.0);
        } else if (k_chew > 0.008) {
          ink_rgb = vec3(1.0 - k_chew);
        }
      }
    }

    /* Неравномерность пропечатки каждой точки растра от волокна целлюлозы под ней */
    if (feather > 0.001 || dot_gain > 0.001) {
      float k_loc = 1.0 - luma709(ink_rgb);
      float dot_var = (absorb - 0.50) * 0.20 * clamp(feather + dot_gain * 0.5, 0.0, 1.0);
      float k_mod = clamp(k_loc * (1.0 + dot_var), 0.0, 1.0);
      if (k_loc > 0.01) {
        ink_rgb = clamp(mix(vec3(1.0), ink_rgb, k_mod / k_loc), 0.0, 1.0);
      }
    }

    if (pooling > 0.001) {
      /* Сгущение пигмента по внутреннему и цветовому краю, грануляция во впадинах высоты и осветление середины */
      float k_now = 1.0 - luma709(ink_rgb);
      float k_avg = 1.0 - luma709(c_avg);
      float c_edge = length(ink_rgb - c_avg) * smoothstep(0.06, 0.25, k_now);
      float edge_ring = clamp(max(k_now - k_avg, c_edge * 0.85) * 2.6, 0.0, 1.0) * smoothstep(0.08, 0.45, k_now);
      float inner_flat = smoothstep(0.55, 0.96, k_avg) * (1.0 - edge_ring);
      float gran = (0.5 - pm.r) * 0.32 * smoothstep(0.05, 0.55, k_now) * (1.0 - smoothstep(0.75, 1.0, k_now));
      float mod_k = 1.0 + pooling * (0.28 * edge_ring + gran - 0.14 * inner_flat * (0.4 + 0.6 * pm.r));
      /* Макро-разводы плотности пигмента (убирают «обоеобразную» сетку на акварели):
         медленный повёрнутый 2-октавный шум со средним строго 0.5 даёт мягкие разводы
         концентрации краски по крупным заливкам (небо, одежда), не трогая белую бумагу
         и чистый чёрный контур.
         Амплитуда 0.45: у 2-октавного fbm σ ≈ 0.14, поэтому wash_mod даёт ~±4% плотности
         (при 0.16 было бы ±1.3% — глазом не ловилось).
         Масштаб 200 * fscale (≈14% меньшей стороны листа): разводы должны быть КРУПНЫМИ,
         иначе мелкая сетка разводов сама становится «обоями» и бьёт по плоским заливкам. */
      float wash = fbm_rot2(frag / max(2.0, 200.0 * fscale), seed ^ 0x27d4eb2du, 401u);
      float wash_mod = (wash - 0.5) * 0.45 * pooling * smoothstep(0.04, 0.30, k_now) * (1.0 - smoothstep(0.78, 0.98, k_now));
      mod_k = mod_k + wash_mod;
      ink_rgb = clamp(1.0 - (1.0 - ink_rgb) * mod_k, 0.0, 1.0);
    }
  }

  /* Плавный сдвиг цветных форм (plateMisreg) как разностная дельта поверх обработанного ink_rgb.
     Векторы сдвига детерминированы от seed (вместо захардкоженных +0.90/+0.35 и т.д.),
     поэтому разные seed дают разные направления расхождения пластин. */
  vec3 col_rgb = ink_rgb;
  if (misreg > 0.001 && color_mode > 0.001) {
    float ms = misreg * max(0.85, dpi_k * 0.7);
    float aR = rnd(seed, 301u) * 6.283185;
    float aG = aR + 2.1 + (rnd(seed, 307u) - 0.5) * 0.8;
    float aB = aR + 4.2 + (rnd(seed, 311u) - 0.5) * 0.8;
    vec2 vR = vec2(cos(aR), sin(aR));
    vec2 vG = vec2(cos(aG), sin(aG));
    vec2 vB = vec2(cos(aB), sin(aB));
    float r_sh = sample_src(p_ink + vR * ms * texel, texel).r - c0.r;
    float g_sh = sample_src(p_ink + vG * ms * texel, texel).g - c0.g;
    float b_sh = sample_src(p_ink + vB * ms * texel, texel).b - c0.b;
    float mw = smoothstep(0.0, 0.5, misreg) * min(color_mode, 1.0) * 0.85;
    col_rgb = clamp(col_rgb + vec3(r_sh, g_sh, b_sh) * mw, 0.0, 1.0);
  }

  /* Плавный режим цветности (0.0..2.0): ч/б <-> цвет <-> дуотон (ч/б + красный) */
  if (color_mode <= 1.0) {
    float g_val = luma709(col_rgb);
    ink_rgb = mix(vec3(g_val), col_rgb, clamp(color_mode, 0.0, 1.0));
  } else {
    float ms_spot = max(misreg, 0.5) * max(0.85, dpi_k * 0.7);
    vec3 c_spot = sample_src(p_ink + vec2(1.0, 0.55) * ms_spot * texel, texel);
    float k_base = 1.0 - luma709(col_rgb);
    float red_sig = clamp((c_spot.r - 0.5 * (c_spot.g + c_spot.b)) * 1.8 + smoothstep(0.18, 0.65, 1.0 - luma709(c_spot)) * 0.45, 0.0, 1.0);
    float k_black = smoothstep(0.45, 0.92, k_base) * k_base;
    vec3 spot_col = mix(vec3(1.0), vec3(0.84, 0.22, 0.14), red_sig * 0.85);
    vec3 duo_rgb = spot_col * (1.0 - k_black * 0.94);
    ink_rgb = mix(col_rgb, duo_rgb, clamp(color_mode - 1.0, 0.0, 1.0));
  }

  /* Насыщенность / плотность туши */
  vec3 ink_amt = clamp((1.0 - ink_rgb) * ink_dens, 0.0, 1.0);

  /* Потери печати: микропоры pinholes и проплешины валика выбивают краску только там, где она есть */
  if (void_m > 0.001) {
    ink_amt *= (1.0 - void_m * 0.88);
  }

  ink_rgb = clamp(1.0 - ink_amt, 0.0, 1.0);
  ink_k = clamp(1.0 - luma709(ink_rgb), 0.0, 1.0);

  /* Просвет обратной стороны листа (show-through) в глобальных UV всего листа */
  if (show_thr > 0.001) {
    vec2 guv = (p_tile.xy + uv * res) / full_res;
    float bsc = max(plate_a.w, 0.5);
    vec2 buv = vec2(1.0 - guv.x + plate_a.z, (guv.y - 0.5) / bsc + 0.5);
    if (buv.x >= 0.0 && buv.x <= 1.0 && buv.y >= 0.0 && buv.y <= 1.0) {
      vec2 btex = (p_rsv0.z > 0.5) ? (1.0 / full_res) : texel;
      vec2 bo = vec2(2.2 * max(1.0, dpi_k * 0.75)) * btex;
      vec3 b0;
      if (p_rsv0.z > 0.5) {
        b0 = (
          texture(u_back, clamp(buv, btex, 1.0 - btex)).rgb * 0.40 +
          texture(u_back, clamp(buv + vec2(bo.x, 0.0), btex, 1.0 - btex)).rgb * 0.15 +
          texture(u_back, clamp(buv - vec2(bo.x, 0.0), btex, 1.0 - btex)).rgb * 0.15 +
          texture(u_back, clamp(buv + vec2(0.0, bo.y), btex, 1.0 - btex)).rgb * 0.15 +
          texture(u_back, clamp(buv - vec2(0.0, bo.y), btex, 1.0 - btex)).rgb * 0.15
        );
      } else {
        b0 = (
          sample_src(buv, texel) * 0.40 +
          sample_src(buv + vec2(bo.x, 0.0), texel) * 0.15 +
          sample_src(buv - vec2(bo.x, 0.0), texel) * 0.15 +
          sample_src(buv + vec2(0.0, bo.y), texel) * 0.15 +
          sample_src(buv - vec2(0.0, bo.y), texel) * 0.15
        );
      }
      float back_k = clamp(1.0 - luma709(b0), 0.0, 1.0);
      float bleed_vis = back_k * show_thr * 0.125 * (1.0 - ink_k * 0.85);
      ink_rgb *= (1.0 - bleed_vis);
    }
  }

  frag_color = vec4(clamp(ink_rgb, 0.0, 1.0), ink_k);
}

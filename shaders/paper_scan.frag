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

float vnoise2(vec2 p, uint s, uint salt) {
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

  /* Глобальные координаты листа (для бесшовного тайлового рендера 2400 DPI 10000+ px) */
  vec2 tile_off = p_tile.xy;
  vec2 full_res = max(p_tile.zw, res);
  vec2 full_texel = 1.0 / full_res;
  float ref_k = clamp(min(full_res.x, full_res.y) / 1400.0, 0.45, 16.0);
  float dpi_k = clamp(sqrt(max(p_time.z, 150.0) / 600.0), 0.7, 2.2);
  float fscale = max(0.5, paper_a.w) * ref_k * dpi_k;
  vec2 gp = (tile_off + uv * res) / full_res;

  /* Геометрия скана: лёгкий перекос листа (skew) и изгиб страницы у корешка переплёта,
     плавно масштабируются по mix_amt для отсутствия двоения на 0 < mix < 1 */
  float skew_deg = clamp(scan_a.z, -2.5, 2.5) * mix_amt;
  if (abs(skew_deg) > 0.001) {
    float ang = skew_deg * 0.01745329;
    float ca = cos(ang);
    float sa = sin(ang);
    vec2 q = (gp - 0.5) * vec2(full_res.x / full_res.y, 1.0);
    vec2 rq = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca);
    gp = rq * vec2(full_res.y / full_res.x, 1.0) + 0.5;
  }

  float g_side = p_ctrl.z;
  float g_dist = (g_side > 0.2) ? (1.0 - gp.x) : ((g_side < -0.2) ? gp.x : min(gp.x, 1.0 - gp.x));
  float g_zone = 1.0 - smoothstep(0.0, 0.24, g_dist);
  float g_curl = clamp(scan_a.y, 0.0, 1.0) * mix_amt;
  if (g_curl > 0.001) {
    float sign_x = (g_side > 0.2) ? -1.0 : ((g_side < -0.2) ? 1.0 : ((gp.x < 0.5) ? 1.0 : -1.0));
    gp.x += sign_x * g_zone * g_zone * g_curl * 0.045;
    gp.y += (gp.y - 0.5) * g_zone * g_zone * g_curl * 0.035;
  }
  vec2 gp_geom = gp;

  /* Баги CIS-сканирования: горизонтальные швы сбоя шагового двигателя (сдвиг/сжатие строки + ступенька экспозиции) */
  float cis_bands = clamp(scan_c.y, 0.0, 1.0);
  float cis_seam_gain = 1.0;
  if (cis_bands > 0.001) {
    float band_px = max(1.6, 2.8 * min(2.2, max(0.85, dpi_k * 0.6)));
    for (int bi = 0; bi < 5; bi++) {
      uint bh = seed * 2654435761u ^ uint(bi + 1) * 374761393u;
      if (rnd(bh, 131u) < 0.25 + 0.75 * cis_bands) {
        float sy = 0.08 + 0.84 * rnd(bh, 137u);
        float dy = gp.y - sy;
        float bh_uv = band_px * full_texel.y * (0.7 + 0.9 * rnd(bh, 139u));
        float ady = abs(dy);
        if (ady < bh_uv * 2.2) {
          /* Резкий микро-скачок/поджатие строки по Y и боковой сдвиг каретки по X */
          float w_seam = exp(-0.5 * (ady / bh_uv) * (ady / bh_uv));
          float shear_dir = (rnd(bh, 149u) > 0.5) ? 1.0 : -1.0;
          float shear_px = (0.7 + 2.1 * cis_bands) * min(2.2, max(0.9, dpi_k * 0.55));
          gp.y -= sign(dy) * w_seam * bh_uv * (0.55 * cis_bands);
          gp.x += shear_dir * w_seam * shear_px * full_texel.x;
        }
        /* Лёгкий перепад экспозиции полосы по границе сбоя (как на реальном CIS-скане) */
        float step_w = smoothstep(-bh_uv * 1.2, bh_uv * 1.2, dy) * (1.0 - smoothstep(bh_uv * 1.2, 0.06 + bh_uv * 6.0, dy));
        float g_sign = (rnd(bh, 151u) > 0.5) ? 1.0 : -1.0;
        cis_seam_gain *= 1.0 + g_sign * step_w * cis_bands * 0.065;
      }
    }
  }

  /* Пикселизация датчика сканера (sensorPixel): квантование на дискретную сетку фотодиодов */
  float sensor_px = clamp(scan_c.z, 0.0, 16.0);
  bool pix_on = sensor_px > 1.01;
  vec2 gfrag = gp * full_res;
  vec2 cell_id = floor(gfrag);
  if (pix_on) {
    cell_id = floor(gfrag / sensor_px);
    gfrag = (cell_id + 0.5) * sensor_px;
    gp = gfrag / full_res;
  }

  vec2 p_loc = (gfrag - tile_off) / res;
  vec2 pc = clamp(p_loc, texel * 0.5, 1.0 - texel * 0.5);
  vec4 pmap = texture(u_paper, pc);
  if (pix_on) {
    /* Интегрирование площади апертуры одного фотодиода сканера (2×2 суб-выборка) */
    vec2 ao = vec2(sensor_px * 0.28) * texel;
    pmap = (
      texture(u_paper, clamp(pc + vec2(-ao.x, -ao.y), texel, 1.0 - texel)) +
      texture(u_paper, clamp(pc + vec2( ao.x, -ao.y), texel, 1.0 - texel)) +
      texture(u_paper, clamp(pc + vec2(-ao.x,  ao.y), texel, 1.0 - texel)) +
      texture(u_paper, clamp(pc + vec2( ao.x,  ao.y), texel, 1.0 - texel))
    ) * 0.25;
  }

  /* Двухмасштабный рельеф и 3D-тиснение бумаги (bumpLight + emboss) */
  float fstr = clamp(paper_a.z, 0.0, 1.0);
  float bump = clamp(paper_b.w, 0.0, 1.0);
  float emboss = clamp(paper_c.y, 0.0, 1.0);
  float dh = 0.0;
  vec2 emb_grad = vec2(0.0);
  if (bump > 0.001 || emboss > 0.001) {
    vec2 bo1 = max(1.0, max(fscale * 0.55, sensor_px * 0.5)) * texel;
    float hr1 = texture(u_paper, clamp(pc + vec2(bo1.x, 0.0), texel, 1.0 - texel)).r;
    float hl1 = texture(u_paper, clamp(pc - vec2(bo1.x, 0.0), texel, 1.0 - texel)).r;
    float hu1 = texture(u_paper, clamp(pc + vec2(0.0, bo1.y), texel, 1.0 - texel)).r;
    float hd1 = texture(u_paper, clamp(pc - vec2(0.0, bo1.y), texel, 1.0 - texel)).r;
    dh = (hr1 - hl1) * 0.72 + (hu1 - hd1) * 0.68;
    if (emboss > 0.001) {
      vec2 bo2 = max(2.0, max(fscale * 1.45, sensor_px * 0.9)) * texel;
      float hr2 = texture(u_paper, clamp(pc + vec2(bo2.x, 0.0), texel, 1.0 - texel)).r;
      float hl2 = texture(u_paper, clamp(pc - vec2(bo2.x, 0.0), texel, 1.0 - texel)).r;
      float hu2 = texture(u_paper, clamp(pc + vec2(0.0, bo2.y), texel, 1.0 - texel)).r;
      float hd2 = texture(u_paper, clamp(pc - vec2(0.0, bo2.y), texel, 1.0 - texel)).r;
      emb_grad = vec2((hr1 - hl1) * 0.55 + (hr2 - hl2) * 0.85, (hu1 - hd1) * 0.55 + (hu2 - hd2) * 0.85);
    }
  }

  /* Физическое смещение туши по склонам тиснёных волокон бумаги */
  vec2 pc_ink = pc;
  if (emboss > 0.001) {
    pc_ink = clamp(pc + emb_grad * emboss * 1.9 * min(1.85, max(0.85, dpi_k * 0.55)) * texel, texel * 0.5, 1.0 - texel * 0.5);
  }

  vec4 press = texture(u_src, pc_ink);
  if (pix_on) {
    vec2 ao = vec2(sensor_px * 0.28) * texel;
    press = (
      texture(u_src, clamp(pc_ink + vec2(-ao.x, -ao.y), texel, 1.0 - texel)) +
      texture(u_src, clamp(pc_ink + vec2( ao.x, -ao.y), texel, 1.0 - texel)) +
      texture(u_src, clamp(pc_ink + vec2(-ao.x,  ao.y), texel, 1.0 - texel)) +
      texture(u_src, clamp(pc_ink + vec2( ao.x,  ao.y), texel, 1.0 - texel))
    ) * 0.25;
  }
  vec4 blr = texture(u_blur, pc_ink);
  vec3 press_rgb = press.rgb;

  /* Оптическая PSF сканера поверх печати (бархатистый край без избыточного мыла) */
  float scan_soft = clamp(ink_a.x * 0.22 + ink_a.y * 0.18, 0.0, 0.45);
  if (scan_soft > 0.001) {
    vec2 so = vec2(max(1.0, min(1.6, ref_k * dpi_k * 0.6))) * texel;
    vec2 so7 = so * 0.7071;
    vec3 s_blur = (
      press_rgb * 0.24 +
      (texture(u_src, clamp(pc_ink + vec2(so.x, 0.0), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc_ink - vec2(so.x, 0.0), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc_ink + vec2(0.0, so.y), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc_ink - vec2(0.0, so.y), texel, 1.0 - texel)).rgb) * 0.12 +
      (texture(u_src, clamp(pc_ink + vec2( so7.x,  so7.y), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc_ink + vec2(-so7.x,  so7.y), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc_ink + vec2( so7.x, -so7.y), texel, 1.0 - texel)).rgb +
       texture(u_src, clamp(pc_ink + vec2(-so7.x, -so7.y), texel, 1.0 - texel)).rgb) * 0.07
    );
    press_rgb = mix(press_rgb, s_blur, scan_soft);
  }

  /* Локальное пятнистое размытие «как в движении» / потеря фокуса CIS при неплотном прижиме листа */
  float mot_blur = clamp(scan_c.x, 0.0, 1.0);
  if (mot_blur > 0.001) {
    /* Per-seed фазовый сдвиг карты пятен размытия + разброс диагонального дрейфа каретки */
    vec2 m_off = vec2(rnd(seed, 411u), rnd(seed, 413u)) * 24.0;
    float m_patch = vnoise2(gp * 5.2 + m_off, seed ^ 0x9e3779b9u, 163u) * 0.62
                  + vnoise2(gp * 13.5 + m_off * 1.7, seed ^ 0x85ebca6bu, 167u) * 0.38;
    float blur_zone = smoothstep(0.44, 0.82, m_patch) * mot_blur;
    if (blur_zone > 0.005) {
      /* Анизотропный смаз вдоль движения каретки (Y) с диагональным дрейфом от seed */
      float m_rad = (1.5 + 4.2 * blur_zone) * max(min(2.2, max(0.85, dpi_k * 0.56)), sensor_px * 0.55);
      float md_x = (rnd(seed, 407u) - 0.5) * 0.55;
      vec2 md = vec2(md_x, 0.95) * m_rad * texel;
      vec2 md_p = vec2(-0.45, 0.15) * (m_rad * 0.52) * texel;
      vec3 m_acc = (
        press_rgb * 0.18 +
        (texture(u_src, clamp(pc_ink + md * 0.35, texel, 1.0 - texel)).rgb +
         texture(u_src, clamp(pc_ink - md * 0.35, texel, 1.0 - texel)).rgb) * 0.16 +
        (texture(u_src, clamp(pc_ink + md * 0.85, texel, 1.0 - texel)).rgb +
         texture(u_src, clamp(pc_ink - md * 0.85, texel, 1.0 - texel)).rgb) * 0.12 +
        (texture(u_src, clamp(pc_ink + md * 1.35, texel, 1.0 - texel)).rgb +
         texture(u_src, clamp(pc_ink - md * 1.35, texel, 1.0 - texel)).rgb) * 0.07 +
        (texture(u_src, clamp(pc_ink + md_p, texel, 1.0 - texel)).rgb +
         texture(u_src, clamp(pc_ink - md_p, texel, 1.0 - texel)).rgb) * 0.06
      );
      press_rgb = mix(press_rgb, m_acc, clamp(blur_zone * 0.88, 0.0, 0.92));
    }
  }

  /* 2D хроматические аберрации CIS/оптики поверх пиксельной сетки датчика:
     деликатная оливково-зелёная кайма на белое→чёрное и приглушённо-пурпурная на чёрное→белое */
  float cis = clamp(scan_b.x, 0.0, 1.0);
  if (cis > 0.001) {
    float c_rad = max((0.55 + 1.10 * cis) * min(1.85, max(0.85, dpi_k * 0.50)), sensor_px * (0.28 + 0.35 * cis));
    /* Направление хроматической аберрации CIS/оптики: знак и разброс угла от seed */
    float ca_ang = (rnd(seed, 403u) - 0.5) * 0.7;
    float ca_sign = rnd(seed, 405u) > 0.5 ? 1.0 : -1.0;
    vec2 c_dir = vec2(cos(ca_ang), sin(ca_ang)) * ca_sign * c_rad * texel;
    float r_s = texture(u_src, clamp(pc_ink + c_dir * 1.15, texel, 1.0 - texel)).r;
    float g_s = texture(u_src, clamp(pc_ink - c_dir * 0.90, texel, 1.0 - texel)).g;
    float b_s = texture(u_src, clamp(pc_ink + c_dir * 0.60, texel, 1.0 - texel)).b;
    vec3 ca_rgb = vec3(r_s, g_s, b_s);
    float ca_l = dot(ca_rgb, vec3(0.2126, 0.7152, 0.0722));
    /* Приглушённая физическая насыщенность ХА (без неонового эффекта) */
    vec3 ca_muted = mix(vec3(ca_l), ca_rgb, 0.62);
    press_rgb = mix(press_rgb, ca_muted, cis * 0.28);
  }

  /* Цвет подложки бумаги, желтизна всего листа (paperYellow), старение краёв, щепа и рельеф/тиснение */
  vec3 p_col = paper_palette(paper_a.x) * clamp(paper_a.y, 0.5, 1.05);
  float p_yellow = clamp(paper_c.x, 0.0, 1.0);
  if (p_yellow > 0.001) {
    /* Органическое пожелтение лигнина по всему листу с лёгкой пятнистостью старения */
    float y_mottle = 0.84 + 0.32 * vnoise2(gp * 4.5, seed ^ 0x517cc1b7u, 173u);
    vec3 y_tint = mix(vec3(1.0), vec3(0.985, 0.885, 0.645), clamp(p_yellow * y_mottle, 0.0, 1.0));
    p_col *= y_tint;
  }
  float edge_y = clamp(paper_b.z, 0.0, 1.0);
  if (edge_y > 0.001) {
    vec2 ec = abs(gp - 0.5) * 2.0;
    float em = smoothstep(0.35, 1.0, max(ec.x, ec.y));
    vec3 aged = p_col * vec3(0.96, 0.87, 0.68);
    p_col = mix(p_col, aged, em * edge_y * 0.78);
  }
  if (pmap.a > 0.001) {
    /* Тёпло-рыжая древесная щепа и тёмные микро-волоконца в белой бумаге */
    p_col = mix(p_col, p_col * vec3(0.68, 0.46, 0.25), pmap.a * 0.78);
  }

  /* Направление света лампы определяется от seed вокруг основного угла сканера */
  float lamp_ang = 0.64 + (rnd(seed, 401u) - 0.5) * 0.9;
  vec2 lamp_dir = vec2(cos(lamp_ang), sin(lamp_ang));
  float emb_lit = (emb_grad.x * lamp_dir.x + emb_grad.y * lamp_dir.y);
  float fib_mod = 1.0 + (pmap.r - 0.49) * 0.46 * fstr + dh * 0.44 * bump + emb_lit * 0.60 * emboss;
  p_col = clamp(p_col * fib_mod, 0.0, 1.0);

  /* Эффект Юла–Нильсена (оптическая ловушка света в бумаге между плотными точками растра):
     темнит только просветы бумаги между точками, не трогая сплошные заливки */
  float trap_amt = clamp(ink_a.x * 0.78 + ink_b.w * 0.55, 0.0, 1.0);
  if (trap_amt > 0.001) {
    float local_trap = clamp(blr.a * (1.0 - press.a), 0.0, 1.0);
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

  /* Войлочная текстура волокон и 3D-тиснение поверх туши без искусственного засвета чёрного */
  if (fstr > 0.001 || bump > 0.001 || emboss > 0.001) {
    float ink_fib = (pmap.r - 0.50) * 0.032 * fstr + dh * 0.028 * bump + emb_lit * 0.038 * emboss;
    lin = max(lin * (1.0 + ink_fib * 2.0 * press.a) + vec3(1.0, 0.96, 0.92) * max(ink_fib, 0.0) * 0.30 * press.a, vec3(0.0));
  }
  /* Мелкая рыжая щепа частично заметна даже на поверхности тёмной краски (как на макро-скане) */
  if (pmap.a > 0.05 && press.a > 0.2) {
    lin = mix(lin, vec3(0.24, 0.09, 0.03), pmap.a * press.a * 0.42);
  }

  /* Ступенька экспозиции на горизонтальных швах CIS и вертикальные полосы датчика CIS */
  lin *= cis_seam_gain;
  if (cis_bands > 0.001) {
    for (int vi = 0; vi < 6; vi++) {
      uint vh = seed * 1597334677u ^ uint(vi + 1) * 668265263u;
      if (rnd(vh, 179u) < 0.25 + 0.75 * cis_bands) {
        float vx = 0.05 + 0.90 * rnd(vh, 181u);
        float vw = (0.9 + 1.8 * rnd(vh, 191u)) * max(1.0, max(dpi_k * 0.5, sensor_px * 0.6)) * full_texel.x;
        float dvx = abs(gp.x - vx);
        if (dvx < vw * 2.5) {
          float vm = exp(-0.5 * (dvx / vw) * (dvx / vw)) * cis_bands;
          vec3 tint = vec3(
            1.0 + (rnd(vh, 193u) - 0.5) * 0.22 * vm,
            1.0 + (rnd(vh, 197u) - 0.5) * 0.16 * vm,
            1.0 + (rnd(vh, 199u) - 0.5) * 0.22 * vm
          );
          lin *= tint;
        }
      }
    }
  }

  /* Тень корешка переплёта и неравномерность лампы планшетного сканера */
  float g_sh = clamp(scan_a.x, 0.0, 1.0);
  if (g_sh > 0.001 && g_zone > 0.0001) {
    lin *= 1.0 - g_sh * 0.68 * pow(g_zone, 1.65);
  }
  float lvig = clamp(scan_a.w, 0.0, 1.0);
  if (lvig > 0.001) {
    vec2 cc = gp * 2.0 - 1.0;
    lin *= 1.0 - lvig * 0.28 * smoothstep(0.25, 1.35, length(cc));
  }

  vec3 col = to_srgb(lin);

  /* Пылинки на стекле и вертикальные полосы калибровки CIS-датчика */
  float dust = clamp(scan_b.y, 0.0, 1.0);
  vec2 frag = pix_on ? gfrag : (tile_off + uv * res);
  if (dust > 0.001) {
    /* Три вертикальные полосы: 1-я активна всегда, 2-я и 3-я включаются при более высоком
       dust (rnd < 0.35 + 0.65 * dust), с разной шириной и полярностью
       (светлая пыль / тёмная царапина). */
    for (int si = 0; si < 3; si++) {
      uint st_s = seed ^ (0x45d9f3bu + uint(si) * 977u);
      bool strip_on = (si == 0) || (rnd(st_s, 17u) < (0.35 + 0.65 * dust));
      if (strip_on) {
        float sx = 0.08 + 0.84 * rnd(st_s, 13u);
        float sw = (1.0 + 0.55 * float(si)) * 1.1 * max(1.0, max(dpi_k * 0.5, sensor_px * 0.6)) * full_texel.x;
        float d_st = abs(gp.x - sx);
        if (d_st < sw * 2.5) {
          float sm = exp(-0.5 * (d_st / sw) * (d_st / sw)) * dust * 0.24;
          /* Полярность: светлая пыль на стекле / тёмная царапина линейки */
          vec3 strip_col = (si == 2) ? vec3(0.10, 0.09, 0.08) : vec3(0.88, 0.90, 0.92);
          col = mix(col, strip_col, sm);
        }
      }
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

  /* Шум АЦП датчика сканера (при включённой пикселизации — привязан к ячейке фотодиода!) */
  float sn = clamp(scan_b.z, 0.0, 1.0);
  if (sn > 0.001) {
    vec2 n_coord = pix_on ? cell_id : frag;
    uint pid = uint(max(n_coord.x, 0.0)) * 1973u ^ uint(max(n_coord.y, 0.0)) * 9277u ^ (seed * 1664525u);
    float yn = (rnd(pid, 41u) - 0.5) * sn * 0.09;
    vec3 cn = vec3(rnd(pid, 43u) - 0.5, (rnd(pid, 45u) - 0.5) * 0.6, rnd(pid, 47u) - 0.5) * sn * 0.045;
    col += yn + cn;
  }

  /* Контраст скана и фон под перекошенным краем листа */
  col = (col - 0.5) * clamp(scan_b.w, 0.5, 2.0) + 0.5;
  vec2 in_b = min(gp, 1.0 - gp);
  float sheet_mask = smoothstep(-0.001, 0.001, min(in_b.x, in_b.y));
  col = mix(vec3(0.14, 0.14, 0.15), col, sheet_mask);

  vec2 orig_uv = clamp((gp_geom * full_res - tile_off) / res, texel * 0.5, 1.0 - texel * 0.5);
  vec3 orig = texture(u_orig, orig_uv).rgb;
  col = mix(orig, col, mix_amt);
  frag_color = vec4(clamp(col, 0.0, 1.0), 1.0);
}

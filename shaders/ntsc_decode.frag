#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform Params {
  vec4 g_time;   // x=w  y=h  z=time  w=seed
  vec4 g_ctrl;   // x=mix  y=quality  z=bt709  w=chroma_vert
  vec4 vhs_a;    // x=noise  y=chroma_sub  z=chroma_shift  w=chroma_drift
  vec4 vhs_b;    // x=luma_ring  y=blur_h  z=bleed  w=dropout
  vec4 vhs_c;    // x=tracking  y=jitter  z=black_lift  w=saturation
  vec4 vhs_d;    // x=interlace  y=contrast  z=gain  w=head_switch
  vec4 crt_a;    // x=curvature  y=scanline  z=scan_count  w=mask_strength
  vec4 crt_b;    // x=mask_type  y=bloom  z=vignette  w=warm
  vec4 crt_c;    // x=bloom_threshold  y=bloom_radius  z=glow  w=crush
  vec4 rsv0;
  vec4 rsv1;   // x=aberration  y=dot_crawl  z=film_grain
  vec4 rsv2;   // x=film_damage  y=edge_blur  z=sync_pull  w=unused
};

uniform sampler2D u_src;
uniform sampler2D u_orig;

in vec2 v_uv;
layout(location = 0) out vec4 frag_color;

vec3 unpack_yiq(vec2 q, vec2 texel) {
  vec3 v = texture(u_src, clamp(q, texel, 1.0 - texel)).rgb;
  return vec3(v.x * 1.7 - 0.35, (v.yz - 0.5) * 2.4);
}

vec3 chroma_to_rgb(vec3 c, float bt709) {
  vec3 yiq = vec3(
    c.x + 0.9563 * c.y + 0.6210 * c.z,
    c.x - 0.2721 * c.y - 0.6474 * c.z,
    c.x - 1.1070 * c.y + 1.7046 * c.z
  );
  vec3 ycc = vec3(
    c.x + 1.5748 * c.z,
    c.x - 0.187324 * c.y - 0.468124 * c.z,
    c.x + 1.8556 * c.y
  );
  return mix(yiq, ycc, bt709);
}

/* Яркость из YIQ с режекторным ядром [1,2,2,2,1]/8 (гасит поднесущую pi/2 и pi),
   переходящим в горизонтальный ФНЧ под blurH и асимметричный хвост ленты. */
float filter_luma(vec2 uv, vec2 texel, float dx, float blur_h, float ring, float dcw) {
  float y0 = unpack_yiq(uv, texel).x;
  if (blur_h <= 0.001 && ring <= 0.001 && dcw <= 0.001) return y0;

  /* 5-точечный режектор поднесущей при dotCrawl > 0 */
  float ym2 = unpack_yiq(uv - vec2(2.0 * dx, 0.0), texel).x;
  float ym1 = unpack_yiq(uv - vec2(1.0 * dx, 0.0), texel).x;
  float yp1 = unpack_yiq(uv + vec2(1.0 * dx, 0.0), texel).x;
  float yp2 = unpack_yiq(uv + vec2(2.0 * dx, 0.0), texel).x;
  float y_notch = (ym2 + 2.0 * ym1 + 2.0 * y0 + 2.0 * yp1 + yp2) * 0.125;

  float y_base = mix(y0, y_notch, dcw);
  if (blur_h <= 0.001 && ring <= 0.001) return y_base;

  /* Горизонтальный ФНЧ для полосы яркости (SP/LP/EP) с лёгким причинным хвостом */
  float sig = max(0.35, blur_h * 1.15);
  float acc = 0.0;
  float wsum = 0.0;
  for (int k = -6; k <= 6; k++) {
    float fk = float(k);
    float d = fk < 0.0 ? -fk * 0.85 : fk * 1.15;
    float w = exp(-0.5 * (d / sig) * (d / sig));
    float s = (k == 0) ? y0 : unpack_yiq(uv + vec2(fk * dx, 0.0), texel).x;
    acc += s * w;
    wsum += w;
  }
  float y_lp = acc / wsum;
  float y_out = mix(y_base, y_lp, clamp(blur_h * 0.85, 0.0, 1.0));

  /* Предыскажения / звон (ringing): разница между более резкой и сглаженной кривой */
  if (ring > 0.001) {
    float bl = max(blur_h, 0.60) * dx;
    float yl = unpack_yiq(uv - vec2(bl, 0.0), texel).x;
    float yr = unpack_yiq(uv + vec2(bl, 0.0), texel).x;
    float soft = (yl + 2.0 * y0 + yr) * 0.25;
    y_out += ring * (2.0 * soft - yl - yr) * 0.65;
  }
  return y_out;
}

float chroma_g(int m, float bleed) {
  if (m < -6 || m > 6) return 0.0;
  if (bleed <= 0.001) return (m == 0) ? 1.0 : 0.0;
  float sig = 0.6 + bleed * 2.6;
  float fm = float(m);
  float d = (fm < 0.0) ? -fm * 0.65 : fm * 1.35;
  return exp(-0.5 * (d / sig) * (d / sig));
}

/* Цветность с низкочастотным горизонтальным FIR на сетке NTSC (dx):
   ядро свёрнуто с режектором [1,2,2,2,1]/8, поэтому несущая pi/2 и 2*pi
   гасится в ноль на гладких участках при любом bleed, а асимметрия тянет
   цветность вправо за контур. */
vec2 filter_chroma(vec2 cpos, vec2 texel, float dx, float bleed, float dcw) {
  if (bleed <= 0.001 && dcw <= 0.001) return unpack_yiq(cpos, texel).yz;

  vec2 acc = vec2(0.0);
  float wsum = 0.0;
  for (int k = -8; k <= 8; k++) {
    float g = (chroma_g(k - 2, bleed) + 2.0 * chroma_g(k - 1, bleed) +
               2.0 * chroma_g(k, bleed) + 2.0 * chroma_g(k + 1, bleed) +
               chroma_g(k + 2, bleed)) * 0.125;
    float w = mix(chroma_g(k, bleed), g, dcw);
    if (w > 0.0001) {
      vec2 iq = unpack_yiq(cpos + vec2(float(k) * dx, 0.0), texel).yz;
      acc += iq * w;
      wsum += w;
    }
  }
  return acc / max(wsum, 1e-5);
}

void main() {
  vec2 res = max(g_time.xy, vec2(1.0));
  vec2 uv = clamp(v_uv, 0.0, 1.0);
  vec2 texel = 1.0 / res;
  float bt709 = clamp(g_ctrl.z, 0.0, 1.0);
  float dcw = clamp(rsv1.y, 0.0, 1.0);
  float bleed = max(vhs_b.z, 0.0);
  float blur_h = max(vhs_b.y, 0.0);
  float ring = vhs_b.x;
  float sub = clamp(vhs_a.y, 0.0, 1.0);
  float cvert = clamp(g_ctrl.w, 0.0, 1.0);

  /* Полный обход на нейтральных настройках и при mix = 0 — ноль потерь от упаковки */
  bool bypass = (g_ctrl.x <= 0.0001) ||
    (dcw <= 0.001 && blur_h <= 0.001 && bleed <= 0.001 && ring <= 0.001 && vhs_b.w <= 0.001 &&
     sub <= 0.001 && g_ctrl.y <= 0.001 && abs(vhs_a.z) <= 0.001 && abs(vhs_a.w) <= 0.001 && cvert <= 0.001);
  if (bypass) {
    frag_color = vec4(texture(u_orig, uv).rgb, 1.0);
    return;
  }

  float sc = max(1.0, floor(res.y / 480.0));
  float dx = sc * texel.x;

  /* Задержка цветности вправо (знак минус: в точке uv берём хрому левее) */
  float chroma_drift = vhs_a.w * texel.x * (uv.x - 0.5) * 2.0;
  vec2 shiftv = vec2(vhs_a.z * texel.x + chroma_drift, 0.0);
  vec2 cpos = uv - shiftv;

  float y_out = filter_luma(uv, texel, dx, blur_h, ring, dcw);
  vec2 iq_out = filter_chroma(cpos, texel, dx, bleed, dcw);

  vec3 rgb = chroma_to_rgb(vec3(y_out, iq_out), bt709);
  frag_color = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}

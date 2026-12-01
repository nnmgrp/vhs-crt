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
  vec4 rsv2;     // x=film_damage  y=edge_blur  z=sync_pull  w=unused
};

uniform sampler2D u_src;

in vec2 v_uv;
layout(location = 0) out vec4 frag_color;

const float PI = 3.141592653589793;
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

/* BT.601 -> NTSC YIQ; BT.709 -> Rec.709 YCbCr (согласованная пара с ntsc_decode) */
vec3 rgb_to_chroma(vec3 c, float bt709) {
  vec3 yiq = vec3(
    dot(c, vec3(0.299, 0.587, 0.114)),
    dot(c, vec3(0.5959, -0.2744, -0.3216)),
    dot(c, vec3(0.2115, -0.5229, 0.3114))
  );
  vec3 ycc = vec3(
    dot(c, vec3(0.2126, 0.7152, 0.0722)),
    dot(c, vec3(-0.114572, -0.385428, 0.5)),
    dot(c, vec3(0.5, -0.454153, -0.045847))
  );
  return mix(yiq, ycc, bt709);
}

void main() {
  vec2 res = max(g_time.xy, vec2(1.0));
  vec2 uv = clamp(v_uv, 0.0, 1.0);
  vec2 texel = 1.0 / res;
  vec2 frag = uv * res;
  float t = g_time.z;
  float bt709 = clamp(g_ctrl.z, 0.0, 1.0);

  vec3 c = texture(u_src, clamp(uv, texel, 1.0 - texel)).rgb;
  vec3 yiq = rgb_to_chroma(c, bt709);

  /* Субдискретизация 4:2:0 и ошибка DVD-позиционирования (chromaSiting):
     смешивание целочисленных решёток 2×2 и 4×4 (без дробного шага и муара)
     и сдвиг цветности вправо/вниз при chromaSiting > 0 (работает и без chromaSub). */
  float sub = clamp(vhs_a.y, 0.0, 1.0);
  float site = clamp(g_ctrl.y, 0.0, 1.0);
  float sc = max(1.0, floor(res.y / 480.0));
  float sc_f = max(1.0, res.y / 480.0);
  if (sub > 0.001 || site > 0.001) {
    float sub_eff = 1.0 - pow(1.0 - sub, 2.5);
    float sub_blk = 1.0 - pow(1.0 - sub, 1.8);
    float site_e = pow(site, 0.72);
    vec2 shift_s = vec2(2.8, 2.2) * sc_f * site_e;
    float b2 = 2.0 * sc;
    vec2 cell2 = floor(frag / b2) * b2 + 0.5;
    vec2 iq2 = rgb_to_chroma(texture(u_src, clamp((cell2 + shift_s) * texel, texel, 1.0 - texel)).rgb, bt709).yz;
    float b4 = 4.0 * sc;
    vec2 cell4 = floor(frag / b4) * b4 + 0.5;
    vec2 iq4 = rgb_to_chroma(texture(u_src, clamp((cell4 + shift_s) * texel, texel, 1.0 - texel)).rgb, bt709).yz;
    vec2 iq420 = mix(iq2, iq4, sub_blk);
    yiq.yz = mix(yiq.yz, iq420, max(sub_eff, min(1.0, site * 2.0)));
  }

  /* Вертикальное сглаживание и стекание цветности (PAL delay-line / многопоколенный VHS):
     5-точечный вертикальный ФНЧ со смещением вниз, заметный даже при малом blurH. */
  float cvert = clamp(g_ctrl.w, 0.0, 1.0);
  if (cvert > 0.001) {
    float cv_e = 1.0 - pow(1.0 - cvert, 2.2);
    float dy = sc_f * (1.0 + 1.6 * cvert) * texel.y;
    vec2 v0 = yiq.yz;
    vec2 vm1 = rgb_to_chroma(texture(u_src, clamp(uv - vec2(0.0, 1.0 * dy), texel, 1.0 - texel)).rgb, bt709).yz;
    vec2 vm2 = rgb_to_chroma(texture(u_src, clamp(uv - vec2(0.0, 2.2 * dy), texel, 1.0 - texel)).rgb, bt709).yz;
    vec2 vm3 = rgb_to_chroma(texture(u_src, clamp(uv - vec2(0.0, 3.6 * dy), texel, 1.0 - texel)).rgb, bt709).yz;
    vec2 vp1 = rgb_to_chroma(texture(u_src, clamp(uv + vec2(0.0, 1.0 * dy), texel, 1.0 - texel)).rgb, bt709).yz;
    vec2 vavg = (v0 * 0.7 + vm1 * 1.1 + vm2 * 1.0 + vm3 * 0.8 + vp1 * 0.5) / 4.1;
    yiq.yz = mix(yiq.yz, vavg, cv_e);
  }

  /* Дропауты на самой ленте (до FIR-декодера, аберрации, сканов и маски):
     короткая потеря несущей с компенсацией предыдущей строкой, тёмно-белыми
     всплесками и падением цветности — дальше размывается и звенит вместе с трактом. */
  float drop = vhs_b.w;
  if (drop > 0.001) {
    uint seed = uint(max(g_time.w, 0.0)) + 1u;
    uint row = uint(floor(uv.y * res.y));
    uint rseed = seed ^ row * 2654435761u;
    uint dseed = rseed ^ (uint(floor(t * 29.97 + 0.001)) * 2246822519u);
    if (rnd(dseed, 17u) < drop * 0.11) {
      float dstart = rnd(dseed, 31u);
      float dlen = (0.014 + 0.048 * rnd(dseed, 37u)) * (0.55 + 0.45 * drop);
      float du = (uv.x - dstart) / max(dlen, 1e-4);
      if (du >= 0.0 && du <= 1.0) {
        uint pid = uint(frag.x) * 1973u ^ uint(frag.y) * 9277u ^ seed * 7919u ^ (uint(floor(t * 29.97 + 0.001)) * 40503u);
        float env = smoothstep(0.0, 0.14, du) * pow(1.0 - du, 1.25);
        float n1 = rnd(pid, 43u);
        float n2 = rnd(pid, 59u);
        vec3 prev = rgb_to_chroma(texture(u_src, clamp(uv - vec2(texel.x, texel.y), texel, 1.0 - texel)).rgb, bt709);
        /* Смесь яркой RF-вспышки и редкого тёмного провала в начале штриха */
        float spike = (du < 0.18 && rnd(dseed, 47u) < 0.45) ? (0.04 + 0.15 * n2) :
                      (n1 > 0.22 ? (0.68 + 0.34 * n2) : (0.12 + 0.25 * n2));
        float streak = env * (0.45 + 0.55 * n1);
        yiq.x = mix(yiq.x, mix(prev.x, spike, 0.72), streak * 0.88);
        yiq.yz = mix(yiq.yz, prev.yz * 0.25 + (vec2(n1, n2) - 0.5) * 0.16, streak * 0.88);
      }
    }
  }

  /* Модуляция поднесущей NTSC (4 отсчёта на цикл, сдвиг фазы по строке и 29.97 Гц)
     и перекрёстные помехи Y <-> IQ (dot crawl и rainbow) */
  float dcw = clamp(rsv1.y, 0.0, 1.0);
  float nx = frag.x / sc;
  float ny = floor(frag.y);
  float ph = PI * (mod(ny, 2.0) + mod(floor(t * 29.97 + 0.001), 2.0)) + nx * (PI * 0.5);
  float cm = cos(ph);
  float sm = sin(ph);

  float y_mod = yiq.x + dcw * 0.55 * (yiq.y * cm + yiq.z * sm);
  float i_mod = yiq.y * mix(1.0, 2.0 * cm * cm, dcw) + dcw * 0.45 * yiq.x * cm;
  float q_mod = yiq.z * mix(1.0, 2.0 * sm * sm, dcw) + dcw * 0.45 * yiq.x * sm;

  /* Упаковка знаковых YIQ в RGBA8: Y ∈ [-0.35, 1.35], I/Q ∈ [-1.2, 1.2] */
  frag_color = vec4(
    clamp((y_mod + 0.35) / 1.7, 0.0, 1.0),
    clamp(i_mod / 2.4 + 0.5, 0.0, 1.0),
    clamp(q_mod / 2.4 + 0.5, 0.0, 1.0),
    1.0
  );
}

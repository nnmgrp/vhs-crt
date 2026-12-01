#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform Params {
  vec4 g_time;
  vec4 g_ctrl;
  vec4 vhs_a;
  vec4 vhs_b;
  vec4 vhs_c;
  vec4 vhs_d;
  vec4 crt_a;
  vec4 crt_b;
  vec4 crt_c;
  vec4 rsv0;
  vec4 rsv1;
  vec4 rsv2;
};

uniform sampler2D u_src;

in vec2 v_uv;
layout(location = 0) out vec4 frag_color;

float to_linear1(float c) {
  return (c <= 0.04045) ? (c / 12.92) : pow((c + 0.055) / 1.055, 2.4);
}

vec3 to_linear(vec3 c) {
  return vec3(to_linear1(c.r), to_linear1(c.g), to_linear1(c.b));
}

void main() {
  vec2 uv = v_uv;
  vec2 st = rsv0.xy;

  vec3 c = (
    to_linear(texture(u_src, uv + vec2(-1.0, -1.0) * st * 0.5).rgb) +
    to_linear(texture(u_src, uv + vec2( 1.0, -1.0) * st * 0.5).rgb) +
    to_linear(texture(u_src, uv + vec2(-1.0,  1.0) * st * 0.5).rgb) +
    to_linear(texture(u_src, uv + vec2( 1.0,  1.0) * st * 0.5).rgb)
  ) * 0.25;

  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float peak = max(l, max(c.r, max(c.g, c.b)) * 0.72);
  float thr = to_linear1(clamp(crt_c.x, 0.0, 1.0));
  float w_bloom = smoothstep(thr, thr + 0.16, peak);
  /* Паразитное свечение люминофора (glow) захватывает любые светящиеся точки и цветные объекты */
  float w_glow = smoothstep(0.03, 0.36, peak) * clamp(crt_c.z * 0.50, 0.0, 0.72);
  float w = max(w_bloom, w_glow);

  frag_color = vec4(c * w, 1.0);
}

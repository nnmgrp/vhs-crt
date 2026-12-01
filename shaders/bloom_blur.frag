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

void main() {
  vec2 uv = v_uv;
  vec2 d = rsv0.xy;

  /* 13-точечный круговой 2D-Гаусс (убирает полосатость и даёт гладкий ореол вокруг точек) */
  vec3 acc = texture(u_src, uv).rgb * 0.16;
  acc += (texture(u_src, uv + vec2( d.x,  d.y) * 1.1).rgb +
          texture(u_src, uv + vec2(-d.x,  d.y) * 1.1).rgb +
          texture(u_src, uv + vec2( d.x, -d.y) * 1.1).rgb +
          texture(u_src, uv + vec2(-d.x, -d.y) * 1.1).rgb) * 0.10;
  acc += (texture(u_src, uv + vec2( d.x * 2.4, 0.0)).rgb +
          texture(u_src, uv + vec2(-d.x * 2.4, 0.0)).rgb +
          texture(u_src, uv + vec2(0.0,  d.y * 2.4)).rgb +
          texture(u_src, uv + vec2(0.0, -d.y * 2.4)).rgb) * 0.07;
  acc += (texture(u_src, uv + vec2( d.x,  d.y) * 3.4).rgb +
          texture(u_src, uv + vec2(-d.x,  d.y) * 3.4).rgb +
          texture(u_src, uv + vec2( d.x, -d.y) * 3.4).rgb +
          texture(u_src, uv + vec2(-d.x, -d.y) * 3.4).rgb) * 0.04;

  frag_color = vec4(acc, 1.0);
}

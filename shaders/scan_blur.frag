#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform PaperParams {
  vec4 p_time;
  vec4 p_ctrl;
  vec4 paper_a;
  vec4 paper_b;
  vec4 paper_c;
  vec4 ink_a;
  vec4 ink_b;
  vec4 plate_a;
  vec4 scan_a;
  vec4 scan_b;
  vec4 scan_c;
  vec4 p_tile;
  vec4 p_rsv0;
};

uniform sampler2D u_src;

in vec2 v_uv;
layout(location = 0) out vec4 frag_color;

void main() {
  vec2 uv = clamp(v_uv, 0.0, 1.0);
  vec2 d = p_rsv0.xy;

  /* 13-точечный круговой 2D-Гаусс для масляного ореола туши и рассеяния в бумаге */
  vec4 acc = texture(u_src, uv) * 0.16;
  acc += (texture(u_src, clamp(uv + vec2( d.x,  d.y) * 1.1, 0.0, 1.0)) +
          texture(u_src, clamp(uv + vec2(-d.x,  d.y) * 1.1, 0.0, 1.0)) +
          texture(u_src, clamp(uv + vec2( d.x, -d.y) * 1.1, 0.0, 1.0)) +
          texture(u_src, clamp(uv + vec2(-d.x, -d.y) * 1.1, 0.0, 1.0))) * 0.10;
  acc += (texture(u_src, clamp(uv + vec2( d.x * 2.4, 0.0), 0.0, 1.0)) +
          texture(u_src, clamp(uv + vec2(-d.x * 2.4, 0.0), 0.0, 1.0)) +
          texture(u_src, clamp(uv + vec2(0.0,  d.y * 2.4), 0.0, 1.0)) +
          texture(u_src, clamp(uv + vec2(0.0, -d.y * 2.4), 0.0, 1.0))) * 0.07;
  acc += (texture(u_src, clamp(uv + vec2( d.x,  d.y) * 3.4, 0.0, 1.0)) +
          texture(u_src, clamp(uv + vec2(-d.x,  d.y) * 3.4, 0.0, 1.0)) +
          texture(u_src, clamp(uv + vec2( d.x, -d.y) * 3.4, 0.0, 1.0)) +
          texture(u_src, clamp(uv + vec2(-d.x, -d.y) * 3.4, 0.0, 1.0))) * 0.04;

  frag_color = clamp(acc, 0.0, 1.0);
}

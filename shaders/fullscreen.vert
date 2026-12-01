#version 300 es
precision highp float;

/*
 * Полноэкранный треугольник: три вершины, никаких вычислений из gl_VertexID —
 * так вершинная стадия без правок принимается и WebGL2, и naga/wgpu.
 * Атрибут: vec2 в клиповых координатах, буфер из 3 вершин.
 */
layout(location = 0) in vec2 a_pos;

out vec2 v_uv;

void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}

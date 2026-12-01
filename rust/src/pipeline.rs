//! Тонкая обёртка пятипроходного пайплайна на wgpu.
//!
//! Пассы: ntsc_encode → ntsc_decode → bloom_pre (полуразрешение) → blur по X → composite.
//! Каждый пасс — полноэкранный треугольник (атрибут `a_pos` из `QUAD`).
//!
//! GLSL компилируется naga: `naga::front::glsl::Frontend` с языком `Glsl::V300Es`.
//! Один и тот же текст шейдера обслуживает и WebGL2-прототип, и wgpu.

use bytemuck::Pod;

/// Биндинги, которые даёт naga после адаптации семплеров (см. tests/wgsl_contract.rs).
pub const BINDING_PARAMS: u32 = 0;
pub const BINDING_TEX_SRC: u32 = 1;
pub const BINDING_TEX_BLOOM: u32 = 2;
pub const BINDING_SMP_SRC: u32 = 3;
pub const BINDING_SMP_BLOOM: u32 = 4;
pub const BINDING_TEX_ORIG: u32 = 5;
pub const BINDING_SMP_ORIG: u32 = 6;

/// Полноэкранный треугольник в клиповых координатах — тот же буфер, что в JS.
pub const QUAD: [[f32; 2]; 3] = [[-1.0, -1.0], [3.0, -1.0], [-1.0, 3.0]];

pub struct Pipeline {
    pub bind_group_layout: wgpu::BindGroupLayout,
    pub params_buffer: wgpu::Buffer,
    pub ntsc_encode: wgpu::RenderPipeline,
    pub ntsc_decode: wgpu::RenderPipeline,
    pub pre: wgpu::RenderPipeline,
    pub blur: wgpu::RenderPipeline,
    pub composite: wgpu::RenderPipeline,
    pub sampler: wgpu::Sampler,
}

pub struct Targets {
    pub ntsc_enc_tex: wgpu::Texture,
    pub ntsc_enc_view: wgpu::TextureView,
    pub ntsc_dec_tex: wgpu::Texture,
    pub ntsc_dec_view: wgpu::TextureView,
    pub pre_tex: wgpu::Texture,
    pub pre_view: wgpu::TextureView,
    pub blur_tex: wgpu::Texture,
    pub blur_view: wgpu::TextureView,
    pub full: (u32, u32),
    pub half: (u32, u32),
}

fn shader_from_glsl(
    device: &wgpu::Device,
    src: &str,
    label: &str,
    stage: wgpu::naga::ShaderStage,
) -> wgpu::ShaderModule {
    device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(label),
        source: wgpu::ShaderSource::Glsl {
            shader: src.into(),
            stage,
            defines: Default::default(),
        },
    })
}

impl Pipeline {
    /// `vert_glsl`, `pre_glsl`, `blur_glsl`, `composite_glsl` — содержимое файлов shaders/.
    pub fn new(
        device: &wgpu::Device,
        format: wgpu::TextureFormat,
        vert_glsl: &str,
        ntsc_enc_glsl: &str,
        ntsc_dec_glsl: &str,
        pre_glsl: &str,
        blur_glsl: &str,
        composite_glsl: &str,
    ) -> Self {
        let bind_group_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("vhs-crt params"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });

        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("vhs-crt layout"),
            bind_group_layouts: &[&bind_group_layout],
            push_constant_ranges: &[],
        });

        let params_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("vhs-crt params ubo"),
            size: std::mem::size_of::<crate::params::Params>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        let vert_module = shader_from_glsl(device, vert_glsl, "fullscreen", wgpu::naga::ShaderStage::Vertex);
        let ntsc_enc_module = shader_from_glsl(device, ntsc_enc_glsl, "ntsc_encode", wgpu::naga::ShaderStage::Fragment);
        let ntsc_dec_module = shader_from_glsl(device, ntsc_dec_glsl, "ntsc_decode", wgpu::naga::ShaderStage::Fragment);
        let pre_module = shader_from_glsl(device, pre_glsl, "bloom_pre", wgpu::naga::ShaderStage::Fragment);
        let blur_module = shader_from_glsl(device, blur_glsl, "bloom_blur", wgpu::naga::ShaderStage::Fragment);
        let comp_module = shader_from_glsl(device, composite_glsl, "composite", wgpu::naga::ShaderStage::Fragment);

        // Вершинная стадия: полноэкранный треугольник с атрибутом `a_pos` из `QUAD`.

        let make = |label: &str, vert: &wgpu::ShaderModule, module: &wgpu::ShaderModule| {
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(&layout),
                vertex: wgpu::VertexState {
                    module: vert,
                    entry_point: Some("main"),
                    compilation_options: Default::default(),
                    buffers: &[wgpu::VertexBufferLayout {
                        array_stride: 8,
                        step_mode: wgpu::VertexStepMode::Vertex,
                        attributes: &[wgpu::VertexAttribute {
                            format: wgpu::VertexFormat::Float32x2,
                            offset: 0,
                            shader_location: 0,
                        }],
                    }],
                },
                fragment: Some(wgpu::FragmentState {
                    module,
                    entry_point: Some("main"),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState {
                        format,
                        blend: None,
                        write_mask: wgpu::ColorWrites::ALL,
                    })],
                }),
                primitive: wgpu::PrimitiveState::default(),
                depth_stencil: None,
                multisample: wgpu::MultisampleState::default(),
                multiview: None,
                cache: None,
            })
        };

        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("vhs-crt sampler"),
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            address_mode_u: wgpu::AddressMode::ClampToEdge,
            address_mode_v: wgpu::AddressMode::ClampToEdge,
            ..Default::default()
        });

        Self {
            ntsc_encode: make("ntsc_encode", &vert_module, &ntsc_enc_module),
            ntsc_decode: make("ntsc_decode", &vert_module, &ntsc_dec_module),
            pre: make("bloom_pre", &vert_module, &pre_module),
            blur: make("bloom_blur", &vert_module, &blur_module),
            composite: make("composite", &vert_module, &comp_module),
            bind_group_layout,
            params_buffer,
            sampler,
        }
    }

    pub fn upload<P: Pod>(&self, queue: &wgpu::Queue, params: &P) {
        queue.write_buffer(&self.params_buffer, 0, bytemuck::bytes_of(params));
    }
}

pub fn make_targets(device: &wgpu::Device, w: u32, h: u32) -> Targets {
    let full = (w.max(1), h.max(1));
    let half = ((w / 2).max(1), (h / 2).max(1));
    let mk = |label: &str, size: (u32, u32)| {
        device.create_texture(&wgpu::TextureDescriptor {
            label: Some(label),
            size: wgpu::Extent3d {
                width: size.0,
                height: size.1,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        })
    };
    let ntsc_enc_tex = mk("ntsc_encode", full);
    let ntsc_dec_tex = mk("ntsc_decode", full);
    let pre_tex = mk("bloom_pre", half);
    let blur_tex = mk("bloom_blur", half);
    let ntsc_enc_view = ntsc_enc_tex.create_view(&Default::default());
    let ntsc_dec_view = ntsc_dec_tex.create_view(&Default::default());
    let pre_view = pre_tex.create_view(&Default::default());
    let blur_view = blur_tex.create_view(&Default::default());
    Targets {
        ntsc_enc_tex,
        ntsc_enc_view,
        ntsc_dec_tex,
        ntsc_dec_view,
        pre_tex,
        pre_view,
        blur_tex,
        blur_view,
        full,
        half,
    }
}

#[allow(unused_imports)]
use wgpu::util::DeviceExt as _;




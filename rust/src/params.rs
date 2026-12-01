//! vhs-crt — перенос пайплайна VHS/CRT в wgpu.
//!
//! Шейдеры берутся из тех же GLSL-файлов (naga переводит GLSL ES 3.00 → SPIR-V/WGSL),
//! параметры укладываются в один uniform-буфер ровно той же раскладкой, что и в JS:
//! 11 слотов × vec4, каждый параметр занимает свой слот целиком.

use bytemuck::{Pod, Zeroable};

/// Слоты uniform-блока Params. Порядок обязан совпадать со SLOT_ORDER в vhs-crt.js.
#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct Params {
    pub g_time: [f32; 4], // x=res.x y=res.y z=time w=seed
    pub g_ctrl: [f32; 4], // x=mix  y=chroma_siting z=bt709 w=chroma_vert
    pub vhs_a: [f32; 4],  // x=noise y=chroma_sub z=chroma_shift w=chroma_drift
    pub vhs_b: [f32; 4],  // x=luma_ring y=blur_h z=bleed w=dropout
    pub vhs_c: [f32; 4],  // x=tracking y=jitter z=black_lift w=saturation
    pub vhs_d: [f32; 4],  // x=interlace y=contrast z=gain w=head_switch
    pub crt_a: [f32; 4],  // x=curvature y=scanline z=scan_count w=mask_strength
    pub crt_b: [f32; 4],  // x=mask_type y=bloom z=vignette w=warm
    pub crt_c: [f32; 4],  // x=bloom_threshold y=bloom_radius z=glow w=crush
    pub rsv0: [f32; 4],   // x=texel.x y=texel.y z=ghost_echo w=shadow_tint
    pub rsv1: [f32; 4],   // x=aberration y=dot_crawl z=film_grain w=halation
    pub rsv2: [f32; 4],   // x=film_damage y=edge_blur z=sync_pull w=signal_loss
}

impl Default for Params {
    fn default() -> Self {
        Self {
            g_time: [1.0, 1.0, 0.0, 1337.0],
            g_ctrl: [1.0, 2.0, 0.0, 0.0],
            vhs_a: [0.16, 0.85, 2.2, 1.6],
            vhs_b: [0.30, 0.75, 0.42, 0.30],
            vhs_c: [0.30, 0.22, 0.07, 0.84],
            vhs_d: [0.35, 1.04, 0.96, 0.55],
            crt_a: [0.18, 0.10, 240.0, 0.12],
            crt_b: [1.0, 0.18, 0.28, 0.70],
            crt_c: [0.52, 1.8, 0.35, 1.10],
            rsv0: [0.0; 4],
            rsv1: [0.0; 4],
            rsv2: [0.0; 4],
        }
    }
}

/// Статическая проверка раскладки: 12 * 16 = 192 байта, как Float32Array(48) в JS.
const _: () = assert!(std::mem::size_of::<Params>() == 192);

impl Params {
    /// Раскладка, которую ждёт WebGL-версия: res берётся из размеров текстуры.
    pub fn with_resolution(mut self, w: u32, h: u32) -> Self {
        self.g_time[0] = w as f32;
        self.g_time[1] = h as f32;
        self.rsv0[0] = 1.0 / w as f32;
        self.rsv0[1] = 1.0 / h as f32;
        self
    }

    /// Пресет «vhs-аниме» — те же числа, что в JS.
    pub fn vhs_anime(w: u32, h: u32) -> Self {
        let mut p = Self::default();
        p.vhs_a = [0.18, 0.90, 2.6, 2.0];
        p.vhs_b = [0.22, 0.90, 0.50, 0.34];
        p.vhs_c = [0.26, 0.26, 0.09, 0.86];
        p.vhs_d = [0.50, 1.04, 0.96, 0.55];
        p.crt_a = [0.18, 0.10, 240.0, 0.12];
        p.crt_b = [1.0, 0.18, 0.28, 0.70];
        p.crt_c = [0.52, 1.8, 0.35, 1.10];
        p.with_resolution(w, h)
    }

    pub fn to_bytes(&self) -> &[u8] {
        bytemuck::bytes_of(self)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layout_matches_js() {
        assert_eq!(std::mem::size_of::<Params>(), 12 * 16);
        let p = Params::default().with_resolution(1280, 720);
        let bytes = p.to_bytes();
        // res лежит в начале первого vec4 — смещение 0, как в JS `d[0]`
        let w = f32::from_le_bytes(bytes[0..4].try_into().unwrap());
        assert_eq!(w, 1280.0);
    }
}

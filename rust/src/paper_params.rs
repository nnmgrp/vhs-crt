//! Раскладка uniform-блока `PaperParams` для пайплайна «Бумага и печать».
//!
//! 13 слотов × vec4 = 208 байт, порядок обязан совпадать с `PAPER_SLOT_ORDER` в `paper-print.js`.

use bytemuck::{Pod, Zeroable};

#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct PaperParams {
    pub p_time: [f32; 4],  // x=res.x y=res.y z=sim_dpi w=seed
    pub p_ctrl: [f32; 4],  // x=mix y=one_bit z=gutter_side w=color_mode
    pub paper_a: [f32; 4], // x=paper_tone y=paper_bright z=fiber_strength w=fiber_scale
    pub paper_b: [f32; 4], // x=grain_aniso y=pulp_flecks z=edge_yellow w=bump_light
    pub paper_c: [f32; 4], // x=paper_yellow y=emboss z=edge_chew w=wood_splinters
    pub ink_a: [f32; 4],   // x=dot_gain y=feather z=ink_density w=ink_lift
    pub ink_b: [f32; 4],   // x=pinholes y=roller_skips z=ink_pooling w=ink_halo
    pub plate_a: [f32; 4], // x=plate_misreg y=show_through z=back_offset_x w=back_scale
    pub scan_a: [f32; 4],  // x=gutter_shadow y=gutter_curl z=skew w=lamp_vignette
    pub scan_b: [f32; 4],  // x=cis_fringe y=scanner_dust z=scan_noise w=contrast
    pub scan_c: [f32; 4],  // x=motion_blur y=cis_bands z=sensor_pixel w=unused
    pub p_tile: [f32; 4],  // x=tile_ox y=tile_oy z=full_w w=full_h
    pub p_rsv0: [f32; 4],  // x=step.x y=step.y z=has_back_tex w=unused
}

impl Default for PaperParams {
    fn default() -> Self {
        Self {
            p_time: [1.0, 1.0, 600.0, 1337.0],
            p_ctrl: [1.0, 1.0, -1.0, 0.0],
            paper_a: [1.0, 0.96, 0.45, 1.0],
            paper_b: [0.55, 0.25, 0.22, 0.32],
            paper_c: [0.0, 0.30, 0.25, 0.20],
            ink_a: [0.35, 0.28, 1.0, 0.08],
            ink_b: [0.22, 0.14, 0.18, 0.15],
            plate_a: [0.0, 0.18, 0.02, 1.0],
            scan_a: [0.20, 0.12, 0.0, 0.14],
            scan_b: [0.10, 0.12, 0.10, 1.04],
            scan_c: [0.15, 0.0, 0.0, 0.0],
            p_tile: [0.0, 0.0, 1.0, 1.0],
            p_rsv0: [0.0; 4],
        }
    }
}

/// Статическая проверка раскладки: 13 * 16 = 208 байт, как Float32Array(52) в JS.
const _: () = assert!(std::mem::size_of::<PaperParams>() == 208);

impl PaperParams {
    pub fn with_resolution(mut self, w: u32, h: u32) -> Self {
        self.p_time[0] = w as f32;
        self.p_time[1] = h as f32;
        self.p_tile = [0.0, 0.0, w as f32, h as f32];
        self.p_rsv0[0] = 1.0 / w as f32;
        self.p_rsv0[1] = 1.0 / h as f32;
        self
    }

    pub fn to_bytes(&self) -> &[u8] {
        bytemuck::bytes_of(self)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paper_layout_matches_js() {
        assert_eq!(std::mem::size_of::<PaperParams>(), 13 * 16);
        let p = PaperParams::default().with_resolution(2400, 3200);
        let bytes = p.to_bytes();
        let w = f32::from_le_bytes(bytes[0..4].try_into().unwrap());
        assert_eq!(w, 2400.0);
    }
}

//! vhs-crt: деградация изображений под VHS-кассету и кинескоп.
//!
//! Один источник шейдеров — `../shaders/*.vert` и `../shaders/*.frag` (GLSL ES 3.00).
//! Тот же текст исполняет WebGL2-прототип в `build/vhs-crt.html`, а wgpu принимает его
//! через naga. `wgsl_contract` — тест, который проверяет, что naga действительно
//! переводит шейдеры и что раскладка uniform-блока совпадает с JS.

pub mod paper_params;
pub mod params;
pub mod pipeline;

/// Встроенные шейдеры: собираются build-скриптом в `OUT_DIR`, чтобы бинарник
/// не зависел от рабочего каталога.
pub const VERT_GLSL: &str = include_str!(concat!(env!("OUT_DIR"), "/fullscreen.vert"));
pub const NTSC_ENCODE_GLSL: &str = include_str!(concat!(env!("OUT_DIR"), "/ntsc_encode.frag"));
pub const NTSC_DECODE_GLSL: &str = include_str!(concat!(env!("OUT_DIR"), "/ntsc_decode.frag"));
pub const BLOOM_PRE_GLSL: &str = include_str!(concat!(env!("OUT_DIR"), "/bloom_pre.frag"));
pub const BLOOM_BLUR_GLSL: &str = include_str!(concat!(env!("OUT_DIR"), "/bloom_blur.frag"));
pub const COMPOSITE_GLSL: &str = include_str!(concat!(env!("OUT_DIR"), "/composite.frag"));
pub const PAPER_FIELD_GLSL: &str = include_str!(concat!(env!("OUT_DIR"), "/paper_field.frag"));
pub const INK_PRESS_GLSL: &str = include_str!(concat!(env!("OUT_DIR"), "/ink_press.frag"));
pub const SCAN_BLUR_GLSL: &str = include_str!(concat!(env!("OUT_DIR"), "/scan_blur.frag"));
pub const PAPER_SCAN_GLSL: &str = include_str!(concat!(env!("OUT_DIR"), "/paper_scan.frag"));

pub use paper_params::PaperParams;
pub use params::Params;
pub use pipeline::{make_targets, Pipeline, Targets};

//! Контракт переносимости: шейдеры из `shaders/` должны приниматься naga —
//! это и есть проверяемое определение «совместимо с Rust».
//!
//! Отличия GLSL ES 3.00 от того, что понимает naga, механические и собраны
//! в `to_naga_src` (см. ниже). Тела функций, хэши, порядок стадий и раскладка
//! uniform-блока переносятся байт-в-байт.

#[cfg(test)]
mod naga_contract {
    use vhs_crt::{
        BLOOM_BLUR_GLSL, BLOOM_PRE_GLSL, COMPOSITE_GLSL, INK_PRESS_GLSL, NTSC_DECODE_GLSL,
        NTSC_ENCODE_GLSL, PAPER_FIELD_GLSL, PAPER_SCAN_GLSL, SCAN_BLUR_GLSL, VERT_GLSL,
    };

    /// Единственная адаптация, которую требует naga 24:
    ///  1. `#version 300 es` -> `#version 450`;
    ///  2. явные `binding` у uniform-блока и семплеров;
    ///  3. `uniform sampler2D X` -> `texture2D X_tex` + `sampler X_smp`,
    ///     а `texture(X, uv)` -> `texture(sampler2D(X_tex, X_smp), uv)`.
    /// Пункт 3 — следствие того, что в GLSL ES текстура и семплер склеены,
    /// а в wgpu это два разных биндинга. WebGL2-версия работает без правок.
    fn to_naga_src(src: &str) -> String {
        let mut out = src.replace("#version 300 es", "#version 450");
        out = out.replace(
            "layout(std140) uniform Params {",
            "layout(std140, binding = 0) uniform Params {",
        );
        out = out.replace(
            "layout(std140) uniform PaperParams {",
            "layout(std140, binding = 0) uniform PaperParams {",
        );
        for (name, tex_binding, smp_binding) in [
            ("u_src", 1, 3),
            ("u_bloom", 2, 4),
            ("u_orig", 5, 6),
            ("u_paper", 7, 8),
            ("u_back", 9, 10),
            ("u_blur", 11, 12),
        ] {
            let decl = format!("uniform sampler2D {name};");
            let repl = format!(
                "layout(binding = {tex_binding}) uniform texture2D {name}_tex;\n\
                 layout(binding = {smp_binding}) uniform sampler {name}_smp;"
            );
            out = out.replace(&decl, &repl);

            let call = format!("texture({name},");
            let call_new = format!("texture(sampler2D({name}_tex, {name}_smp),");
            out = out.replace(&call, &call_new);
        }
        out
    }

    fn parse(src: &str, stage: naga::ShaderStage) -> Result<naga::Module, String> {
        let mut frontend = naga::front::glsl::Frontend::default();
        let opts = naga::front::glsl::Options {
            stage,
            defines: Default::default(),
        };
        frontend.parse(&opts, src).map_err(|e| format!("naga: {e:?}"))
    }

    fn validate(module: &naga::Module) -> Result<naga::valid::ModuleInfo, String> {
        let mut validator = naga::valid::Validator::new(
            naga::valid::ValidationFlags::all(),
            naga::valid::Capabilities::all(),
        );
        validator.validate(module).map_err(|e| format!("{e:?}"))
    }

    fn check(name: &str, src: &str, stage: naga::ShaderStage) {
        let prepared = to_naga_src(src);
        let m = parse(&prepared, stage).unwrap_or_else(|e| panic!("{name} parse: {e}"));
        validate(&m).unwrap_or_else(|e| panic!("{name} validate: {e}"));
    }

    #[test]
    fn vertex() {
        check("fullscreen.vert", VERT_GLSL, naga::ShaderStage::Vertex);
    }

    #[test]
    fn ntsc_encode() {
        check("ntsc_encode", NTSC_ENCODE_GLSL, naga::ShaderStage::Fragment);
    }

    #[test]
    fn ntsc_decode() {
        check("ntsc_decode", NTSC_DECODE_GLSL, naga::ShaderStage::Fragment);
    }

    #[test]
    fn bloom_pre() {
        check("bloom_pre", BLOOM_PRE_GLSL, naga::ShaderStage::Fragment);
    }

    #[test]
    fn bloom_blur() {
        check("bloom_blur", BLOOM_BLUR_GLSL, naga::ShaderStage::Fragment);
    }

    #[test]
    fn composite() {
        check("composite", COMPOSITE_GLSL, naga::ShaderStage::Fragment);
    }

    #[test]
    fn wgsl_emitted_and_layout_matches_rust() {
        let prepared = to_naga_src(COMPOSITE_GLSL);
        let m = parse(&prepared, naga::ShaderStage::Fragment).expect("parse");
        let info = validate(&m).expect("validate");

        let wgsl = naga::back::wgsl::write_string(&m, &info, naga::back::wgsl::WriterFlags::empty())
            .expect("wgsl");
        let fields = wgsl.matches("vec4<f32>").count();
        assert!(fields >= 12, "в Params ожидалось 12 vec4, получено {fields}");
        assert_eq!(std::mem::size_of::<vhs_crt::Params>(), 12 * 16);
    }

    #[test]
    fn paper_field() {
        check("paper_field", PAPER_FIELD_GLSL, naga::ShaderStage::Fragment);
    }

    #[test]
    fn ink_press() {
        check("ink_press", INK_PRESS_GLSL, naga::ShaderStage::Fragment);
    }

    #[test]
    fn scan_blur() {
        check("scan_blur", SCAN_BLUR_GLSL, naga::ShaderStage::Fragment);
    }

    #[test]
    fn paper_scan() {
        check("paper_scan", PAPER_SCAN_GLSL, naga::ShaderStage::Fragment);
    }

    #[test]
    fn paper_wgsl_emitted_and_layout_matches_rust() {
        let prepared = to_naga_src(PAPER_SCAN_GLSL);
        let m = parse(&prepared, naga::ShaderStage::Fragment).expect("parse");
        let info = validate(&m).expect("validate");

        let wgsl = naga::back::wgsl::write_string(&m, &info, naga::back::wgsl::WriterFlags::empty())
            .expect("wgsl");
        let fields = wgsl.matches("vec4<f32>").count();
        assert!(fields >= 10, "в PaperParams ожидалось 10 vec4, получено {fields}");
        assert_eq!(std::mem::size_of::<vhs_crt::PaperParams>(), 10 * 16);
    }
}

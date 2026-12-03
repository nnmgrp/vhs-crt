# AGENT HANDOFF: VHS / CRT и «Бумага и печать» (`vhs-crt`)

## 1. Среда и границы
- **Рабочая директория:** `d:\Documents\MultiTool\HomeChats\Chat-4\vhs-crt` (отдельно от открытого воркспейса `f:\Downloads\react-screentone-editor-implementation`).
- **Ветка и последний коммит:** `main` / ТЗ №1.5 («Анти-обои и живой рандом») выполнено: новый коммит поверх `804e0a8`.
- **Незакоммиченные файлы сейчас:** нет (`git status --short` пустой).
- **Запретные зоны / системные ограничения:**
  - Лицензия **Apache-2.0** — запрещено заимствовать GPL-код.
  - **Не смешивать вкладки:** выход `VHS / CRT` не передаётся на вход `Бумага и печать` (и наоборот).
  - При работе над «Бумага и печать» **не трогать** модуль VHS/CRT (`src/vhs-crt.js`, `shaders/ntsc_*.frag`, `shaders/bloom_*.frag`, `shaders/composite.frag`).
  - Итоговый `vhs-crt.html` обязан содержать **0 внешних ссылок** (проверяется через `build.cjs`).
  - Не ломать бинарную раскладку UBO `Params` (`12 × vec4` = 192 байта) и `PaperParams` (`13 × vec4` = 208 байт / 52 `float`): `PAPER_SLOT_ORDER` в `src/paper-print.js` обязан совпадать с `rust/src/paper_params.rs`.

## 2. Суть задачи и критерий готовности (Definition of Done)
- **Что именно строим/чиним:** автономное однофайловое WebGL2-приложение с двумя режимами деградации: `VHS / CRT` (NTSC/PAL + люминофор/16мм) и `Бумага и печать` (симуляция печати манги/иллюстраций и сканирования 2400 DPI: волокна бумаги, тиснение, ISO TVI растискивание, капиллярные потёки, обгрызанный край 1-bit, щепа, Юл–Нильсен, просвет оборота, смаз/баги CIS-сканера, пикселизация датчика и бесшовный тайловый экспорт PNG > 5000 px). ТЗ №1 (3 этапа: математика шейдеров, движок `PaperPrint`, пресеты/UI-фиксы/`P15–P17`) выполнено и выпущено в `v0.5.1`. **ТЗ №1.5 («Анти-обои и живой рандом») выполнено** — см. §3.
- **Как понять, что задача готова (для следующих правок):**
  1. `npm test` в `d:\Documents\MultiTool\HomeChats\Chat-4\vhs-crt` завершается с кодом `0` (сборка `build.cjs`, `eslint`, `html-validate`, все **78/78** WebGL/UI-замеров в `tests/measure.cjs`, все **14/14** Rust/Naga-тестов в `cargo test`).
  2. При изменениях в UI или шейдерах «Бумага и печать» сохраняется `0` внешних ссылок в `vhs-crt.html`, `mix = 0` даёт точный байпас (`max diff = 0`), а тайловый экспорт > 5000 px бесшовен (`seam <= 2`).

## 3. Что УЖЕ сделано и работает
- `shaders/paper_field.frag`, `shaders/ink_press.frag`, `shaders/scan_blur.frag`, `shaders/paper_scan.frag` — 4-проходной GLSL ES 3.00 пайплайн «Бумага и печать»:
  - Инвариантный масштаб (`ref_k = clamp(min(full_res) / 1400.0, 0.45, 16.0)`, `dpi_k = clamp(sqrt(max(simDpi, 150.0) / 600.0), 0.7, 2.2)`), глобальные координаты тайла через `p_tile`.
  - Защита Найквиста (`max(2.0, ...)` в `paper_field.frag`), 3-слойный войлок + cold-press морфология акварели, `woodSplinters` внутри ячеек, ISO TVI парабола `dotGain`, раздельный `edgeChew` для `1-bit` vs цветных градиентов, плавный `colorMode` (`0..2`), разностный `plateMisreg`, 9-tap PSF + Юл–Нильсен по просветам (`1 - press.a`), тёплый матовый графит `inkLift`, 3D-тиснение `emboss`, локальный `motionBlur`, 2D ХА `cisFringe`, швы/полосы `cisBands` и сетка фотодиодов `sensorPixel`.
- `src/paper-print.js` (`PaperPrint`, `PAPER_SLOT_ORDER`, `PAPER_PARAM_LAYOUT`, `PAPER_DEFAULTS`, `PAPER_PRESET_DEFS`) — предвычисленные смещения `PAPER_PARAM_OFFSETS`, очистка `WebGLShader` после линковки, 16-битный `RGBA16F` / `HALF_FLOAT` `fieldTex` (с фоллбэком на `RGBA8`), пошаговый `_downscaleClean()` (0.5×), `setCrop()` для 1:1 фрагмента, бесшовный тайловый `exportFullPng()` с `curlPad`, `CompressionStream('deflate')`, PNG Sub-фильтром (тип `1`) и чанком `pHYs`.
- `src/app.js`, `src/index.html`, `src/demo-scene.js` — вкладки `VHS / CRT` | `Бумага и печать`, плавный `colorMode` (`0.01`), `1:1 кроп` с `requestAnimationFrame`-троттлингом и авто-оборотом для `showThrough`, фикс залипания `Сравнить` (`Space`/`blur`/слайдеры), ленивый `origView`, валидация `importPresetJson`, атомарный Batch ZIP с флагом UTF-8 `0x0800`.
- `rust/src/paper_params.rs`, `rust/tests/wgsl_contract.rs` — `PaperParams` (208 байт) и контракт компиляции всех шейдеров в WGSL через `naga`.
- `tests/page-gen.cjs`, `tests/measure.cjs`, `tests/last-measure.json` — 78 WebGL/UI-проверок (`R1–R10`, `V1–V4`, `P1–P18`, UI-тесты, UTF-8 ZIP).
- **ТЗ №1.5 «Анти-обои и живой рандом» (выполнено):**
  - `paper_field.frag`: `fbm_rot` (3 октавы, поворот `(0.8,-0.6;0.6,0.8)`, масштаб `2.07`, фазовый сдвиг от `salt`, среднее строго 0.5); `cell_tooth` (Worley-подобные ячейки 3×3, высота `clamp(0.5 + (0.52 - d_min) * 1.25, 0, 1)`) вместо осевого `vnoise` в `cold_press` + макро-карта `macro_tooth` (`0.55..1.45`), считается только при `wc_morph > 0.01`; `grain_ang = mix(rnd(seed,3u)*6.2831853, (rnd(seed,4u)-0.5)*0.35, aniso)` + per-seed разброс углов/масштабов `f1/f2/f3`; клеточный спавн пор `pore_layer` в 3 слоя (`7/16/36 * fscale`) с кластер-маской `p_cluster`; полосы валика — 3 независимых salt-прохода с узким порогом `0.72..0.82` и наклоном проката ±3° от `seed`.
  - `ink_press.frag`: добавлены `hash_int`/`rnd`/`vnoise`/`rot2`/`fbm_rot2` и глобальные `frag = p_tile.xy + uv * res`; **хак `is_1bit * 3.6 * k * (1 - k)` удалён** (честный детектор `max(grad_l, grad_c*0.85) * 4.8`); геометрический `edgeChew` (сдвиг `p_ink` от `edge_chew`, повёрнут от `seed`, сгруппирован `chew_cluster`); макро-разводы `wash_mod` в `pooling`; векторы `plateMisreg` из 3 детерминированных от `seed` углов.
  - `paper_scan.frag`: угол лампы `emb_lit` (`lamp_ang = 0.64 + (rnd(seed,401u)-0.5)*0.9`), знак+разброс угла `cisFringe` (`ca_ang`, `ca_sign`), per-seed фаза `m_patch` и разброс дрейфа `md.x`, **3 полосы пыли** (`for si < 3`, 2-я и 3-я включаются при `rnd < 0.35 + 0.65*dust`, светлая пыль / тёмная царапина).
  - Тесты: `P15` теперь строгий `sdWc < 8 && sdMac < 8` (было `< 8 / < 11`); `P17` + проверка активности `plateMisreg: 2.0` (`> 5`); **новый `P18`** — монотонный спавн пор (`0.002 < f25 < f85 < 0.45`, `fresh > 50`, монотонность по всему диапазону `pin_amt`) и разница между seed `1337` vs `4242` (`> 3`).

## 4. Что НЕ сработало (Тупики — НЕ повторять!)
- **`min(ink_rgb, ...)` в `dotGain` (`ink_press.frag`):** давало ступенчатый двойной ореол вокруг мелких точек-песчинок. Заменено на плавный 2D-Гаусс.
- **`pow(max(d_k, 1e-5), g_exp) * step(0.002, d_k)` в `dotGain`:** давало бесконечный наклон у нуля и скачок яркости на `1/255` от белого. Заменено на гладкую ISO TVI параболу `d_k + gain_k * d_k * (1.0 - d_k)`.
- **`ilift * vec3(0.27, 0.245, 0.22)` в `paper_scan.frag`:** сжимало `inkLift = 0.14` в pitch-black `#0a0908` вместо матового графита `#2c2926`. Исправлено на `press_rgb * (1.0 - ilift) + ilift * vec3(1.0, 0.96, 0.91)`.
- **Инвертированный `smoothstep(0.24, 0.0, g_dist)` и `pow(0.0, 1.65)` в `paper_scan.frag`:** UB по спецификации GLSL ES 3.00 / риск NaN на драйверах. Заменено на `1.0 - smoothstep(0.0, 0.24, g_dist)` и гард `g_zone > 0.0001`.
- **`new Response(cs.readable).arrayBuffer()` в `exportFullPng()`:** приводил к deadlock при многополосной записи в `CompressionStream('deflate')` (тайловый тест зависал по таймауту). Исправлено параллельным циклом `reader.read()`.
- **`gl.NEAREST` на `srcTex` в уменьшенном превью и масштабирование `simDpi` на `previewScale`:** вызывало сильный муар 1-bit скринтонов на сканах 10K–20K px. Убрано через `_downscaleClean()`, `gl.LINEAR` в `render()` и `ref_k` по `p_tile.zw`.
- **`edgeChew` с безусловным `3.6 * k_now * (1.0 - k_now)`:** выгрызало плоские цветные полутона. Ограничено флагом `is_1bit = step(0.5, p_ctrl.y)`.
- **`plateMisreg` через `mix(ink_rgb, raw_src, 0.78)`:** давало резкий скачок при `0 -> 0.1` и затирало предыдущую обработку. Заменено на разностную дельту поверх `ink_rgb`.
- **Порог `P6` (`sd > 2 && dpiDiff > 2`) на `512×512`:** старый тест держался на субнайквистовом алиасинге `< 2 px`; после `max(2.0, ...)` и `ref_k = 0.45` порог скорректирован на `sd > 1.2 && dpiDiff > 0.4`.
- **PowerShell `try { npm test } finally { Pop-Location }`:** маскирует `$LASTEXITCODE`. Всегда сохранять `$rc = $LASTEXITCODE` до `Pop-Location`.
- **`html-validate`:** `<label for="x"><input id="x">` вызывает ошибку `no-redundant-for`.
- **Фиксированный порог полос валика `0.72..0.82` (ТЗ №1.5):** на низком `rollerSkips` порог не сдвигался, и полосы проступали на плоских заливках — `P15` SD макро-пресета взлетел с `8.57` до `16.44`. Исправлено: порог скользит вверх как `thr = 0.72 + 0.28 * (1.0 - skip_amt)` (при полном `skip_amt` — ровно `0.72..0.82`, при малом — почти ничего).
- **Среднее по фиксированному подпрямоугольнику для ЛОКАЛЬНЫХ эффектов (ТЗ №1.5):** `P12` (motionBlur) падал, когда фаза карты пятен смаза стала зависеть от `seed` — в измеряемом прямоугольнике могло не оказаться ни одного пятна. Исправлено: добавлен хелпер `maxDiff()`, проверка идёт по максимуму расхождения в регионе (`mx`), среднее (`md`) осталось для отчётности.

## 5. Технические контракты
- **Шейдеры:** GLSL ES 3.00 (`#version 300 es`), файлы `shaders/fullscreen.vert`, `shaders/paper_field.frag`, `shaders/ink_press.frag`, `shaders/scan_blur.frag`, `shaders/paper_scan.frag`. Запрещены `gl_FragCoord`, `gl_VertexID`, `dFdx`, `dFdy`, `fwidth`.
- **Uniform-блок `PaperParams` (`std140`, binding `0`):** `13 × vec4` = `208` байт (`52` float): `p_time, p_ctrl, paper_a, paper_b, paper_c, ink_a, ink_b, plate_a, scan_a, scan_b, scan_c, p_tile, p_rsv0`.
- **Цветовое пространство:** в `paper_scan.frag` композитинг бумаги и краски выполняется в `Linear RGB` (`to_linear` / `to_srgb`).
- **Валидация WGSL:** `rust/tests/wgsl_contract.rs` автоматически конвертирует `#version 300 es` → `#version 450` и проверяет парсинг, валидацию и генерацию WGSL через `naga`.

## 6. Очередь оставшихся шагов (строго по порядку)
1. **Шаг 1 (следующий):** ТЗ №1.5 выполнено. Дальше — по запросу пользователя: 3-колоночный UI и/или аудит VHS/CRT, либо новая калибровка из `TODO/calibration-and-reference-guide.md` | **Белый список файлов:** `TODO/calibration-and-reference-guide.md`, `src/index.html`, `src/app.js`, `src/paper-print.js`, `shaders/paper_*.frag`, `shaders/ink_press.frag` (строго по новому запросу) | **Команда проверки:** `npm test` в `d:\Documents\MultiTool\HomeChats\Chat-4\vhs-crt`.
2. **Шаг 2:** глазами проверить на арте с маками: (а) ушла ли «обоеобразная» сетка на сером шарфе в пресете «Тушь на акварельной бумаге» и появились ли мягкие живые разводы; (б) при прокрутке `Микропоры` (`pinholes`) от `0` до `1` поры должны реально сыпаться в новых местах, а при нажатии `Новый зонд` — меняться направления сдвига/света.

## 7. Команды запуска и проверки
- **Сборка:** `Push-Location "d:\Documents\MultiTool\HomeChats\Chat-4\vhs-crt"; node build.cjs; $rc = $LASTEXITCODE; Pop-Location; exit $rc`
- **Полный прогон тестов и валидации (`build` + `eslint` + `html-validate` + 78 WebGL/UI-замеров + 14 Rust/`naga` тестов):** `Push-Location "d:\Documents\MultiTool\HomeChats\Chat-4\vhs-crt"; npm test; $rc = $LASTEXITCODE; Pop-Location; exit $rc`

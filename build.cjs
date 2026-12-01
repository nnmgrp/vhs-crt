const fs = require('fs');
const path = require('path');

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

const tpl = read('src/index.html');
const shaders = {
  vert: read('shaders/fullscreen.vert'),
  ntscEnc: read('shaders/ntsc_encode.frag'),
  ntscDec: read('shaders/ntsc_decode.frag'),
  pre: read('shaders/bloom_pre.frag'),
  blur: read('shaders/bloom_blur.frag'),
  composite: read('shaders/composite.frag'),
};

for (const [k, v] of Object.entries(shaders)) {
  if (!v.startsWith('#version 300 es')) throw new Error(k + ': первая строка должна быть #version 300 es');
  if (/gl_FragColor|texture2D\(|dFdx|dFdy|fwidth/.test(v)) throw new Error(k + ': несовместимая с naga конструкция');
}

const block = 'const SHADERS = {\n' +
  Object.entries(shaders).map(([k, v]) => `  ${k}: \`${esc(v)}\`,`).join('\n') + '\n};\n';

const runtime = read('src/vhs-crt.js');
const demo = read('src/demo-scene.js');
const app = read('src/app.js');

const head = tpl.slice(0, tpl.indexOf('<script>') + '<script>'.length);
const tail = '\n</script>\n</body>\n</html>\n';
const bundle = '\n/* Сборка из shaders/ и src/ — не редактируйте вручную */\n' +
  '(function () {\n\'use strict\';\n' + block + '\n' + runtime + '\n' + demo + '\n' + app + '\n})();\n';

if (!fs.existsSync('build')) fs.mkdirSync('build');
const html = head + bundle + tail;
fs.writeFileSync('build/vhs-crt.html', html);
fs.writeFileSync('build/vhs-crt.mjs', 'export ' + block + '\n' + runtime);
fs.writeFileSync('vhs-crt.html', html);
console.log('built', (html.length / 1024).toFixed(1), 'KB -> build/vhs-crt.html, vhs-crt.html');

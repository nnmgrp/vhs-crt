import globals from 'globals';

/* Исходники склеиваются build.cjs в один скрипт, поэтому глобалы между файлами
   объявлены здесь явно. */
const shared = {
  SHADERS: 'readonly',
  VhsCrt: 'readonly', DEFAULTS: 'readonly', PRESETS: 'readonly', PRESET_GROUPS: 'readonly', PRESET_INFO: 'readonly', SCAN_LINES: 'readonly',
  PaperPrint: 'readonly', PAPER_DEFAULTS: 'readonly', PAPER_PRESETS: 'readonly', PAPER_PRESET_GROUPS: 'readonly', PAPER_PRESET_INFO: 'readonly',
};

export default [
  { ignores: ['node_modules/**', 'build/**', 'rust/**', 'tests/**', 'vhs-crt.html', '*.cjs', 'src/shaders/**'] },
  {
    files: ['src/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.browser } },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { vars: 'local', args: 'after-used' }],
      'no-redeclare': 'error',
      'no-unreachable': 'error',
      'eqeqeq': ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  { files: ['src/app.js'], languageOptions: { globals: { ...globals.browser, ...shared } } },
  { files: ['src/vhs-crt.js', 'src/paper-print.js'], languageOptions: { globals: { ...globals.browser, SHADERS: 'readonly' } } },
];

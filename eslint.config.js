import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['node_modules/**', 'coverage/**', '**/*.generated.*', '.cache/**', '.wrangler/**', 'data/private/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.node } } },
  {
    // Constitution III/IV and research R7: the engine is pure and deterministic.
    // 003: the reference-data package too (time is always a parameter, research R7).
    files: ['packages/rules-engine/src/**/*.ts', 'packages/refdata/src/**/*.ts'],
    rules: {
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-globals': ['error', { name: 'Function', message: 'No dynamic code (constitution III).' }],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'The engine must be deterministic (constitution IV).' },
        { object: 'Date', property: 'now', message: 'The engine must not read the clock (constitution IV).' },
        { property: 'localeCompare', message: 'Use code-unit comparison, not locale order (research R7).' },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: 'The engine must not read the clock (constitution IV).' },
      ],
    },
  },
);

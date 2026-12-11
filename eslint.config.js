import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'docs'] },
  ...tseslint.configs.recommended,
  {
    // domain, engine and rules must stay pure (CLAUDE.md architecture rule)
    files: ['src/domain/**', 'src/engine/**', 'src/rules/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['**/ui/**', '**/storage/**', 'react', 'react-dom'] }],
      'no-restricted-globals': ['error', 'window', 'document', 'localStorage', 'indexedDB'],
    },
  },
);

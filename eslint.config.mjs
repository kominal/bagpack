// @ts-check
import tseslint from 'typescript-eslint';
import nestjs from '../../tooling/eslint/nestjs.mjs';

export default tseslint.config(
  ...nestjs({
    tsconfigRootDir: import.meta.dirname,
    files: ['backend-core/**/*.ts'],
  }),
  {
    files: ['backend-core/**/*.ts'],
    rules: {
      // Numbers in log lines and URLs are fine.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // `value as T` is how this code narrows after a check; the style rule would turn it into `value!`, which no-non-null-assertion forbids.
      '@typescript-eslint/non-nullable-type-assertion-style': 'off',
    },
  },
);

// @ts-check
import tseslint from 'typescript-eslint';
import nestjs from '../../tooling/eslint/nestjs.mjs';

export default tseslint.config(
  ...nestjs({
    tsconfigRootDir: import.meta.dirname,
    files: ['backend-core/**/*.ts'],
  }),
);

import config from '@agent-wallet/config/eslint';

/** Tests use non-null assertions on fixtures they just created; the rules stay on for source. */
export default [
  ...config,
  {
    files: ['**/*.test.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/require-await': 'off',
    },
  },
];

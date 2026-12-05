import config from '@agent-wallet/config/eslint';

/** Tests use fixtures and non-null assertions on values they just created; source keeps every rule. */
export default [
  ...config,
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/require-await': 'off',
    },
  },
];

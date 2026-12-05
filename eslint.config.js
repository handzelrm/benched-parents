// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    rules: {
      // React Native <Text> shows apostrophes and quotes as written; this rule is for HTML.
      'react/no-unescaped-entities': 'off',
      // TypeScript checks namespace members (this rule misreads expo-notifications' re-exports).
      'import/namespace': 'off',
    },
  },
  {
    // Tests mock modules before importing them, so require() and late imports are expected there.
    files: ['src/__tests__/**'],
    rules: { '@typescript-eslint/no-require-imports': 'off', 'import/first': 'off' },
  },
]);

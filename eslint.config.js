// Lint runs in CI. For now it enforces only the rules of hooks: a hook after
// an early return crashed EventDetail ("Rendered fewer hooks than expected").
// And screens load through lazyScreen / lazyLayer, never plain React.lazy,
// which breaks when the page reloads onto a new build mid-load.
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['dist/**', 'android/**', 'ios/**', 'node_modules/**', 'supabase/**', 'landing/**', 'splash/**'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser },
    plugins: { 'react-hooks': reactHooks },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'no-restricted-syntax': [
        'error',
        ...["ImportDeclaration[source.value='react'] ImportSpecifier[imported.name='lazy']", "MemberExpression[object.name='React'][property.name='lazy']"].map(
          (selector) => ({ selector, message: 'Use lazyScreen or lazyLayer (src/app/components/ui/lazyLayer.tsx) instead of React.lazy.' }),
        ),
      ],
    },
  },
  { files: ['src/app/components/ui/lazyLayer.tsx'], rules: { 'no-restricted-syntax': 'off' } },
);

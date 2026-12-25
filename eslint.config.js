// ESLint for the rebuild: one rule, for now. Every exported function, class,
// interface, type alias, enum and const in a .ts file needs a TSDoc block
// (docs/rebuild/documentation.md). `npm run lint`; root `npm test` runs it first.
//
// Only .ts files: the .vue files' scripts are left to their own review. Tests'
// individual it() blocks need nothing (they export nothing); exported test
// helpers are checked like the rest.
import jsdoc from 'eslint-plugin-jsdoc';
import tseslint from 'typescript-eslint';

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      // The mobile app joins the workspaces in phase 8; its own rules then.
      'mobile/**',
      // The old site and its tools.
      'werewolf/**',
      'bin/**',
      // Phase 7.1 pages, still being built in another session; document them
      // and take them off this list when they settle.
      'web/src/views/**',
      'web/src/mock/**',
      'web/src/router.ts',
      'web/src/lib/footerLinks.ts',
      'web/src/lib/listGame.ts',
    ],
  },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser, sourceType: 'module' },
    plugins: { jsdoc },
    // Other tools' disable comments (no-control-regex) stay quiet.
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: true,
          // Exported arrow functions are checked as consts (VariableDeclaration);
          // functions inside an exported object (query keys) need no block each.
          require: { FunctionDeclaration: true, ClassDeclaration: true, ArrowFunctionExpression: false, FunctionExpression: false },
          contexts: ['TSInterfaceDeclaration', 'TSTypeAliasDeclaration', 'TSEnumDeclaration', 'VariableDeclaration'],
          checkConstructors: false,
          checkGetters: false,
          checkSetters: false,
        },
      ],
    },
  },
];

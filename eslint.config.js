// ESLint for the rebuild. `npm run lint`; root `npm test` runs it first.
//   1. Every exported function, class, interface, type alias, enum and const in
//      a .ts file needs a TSDoc block (docs/rebuild/documentation.md).
//   2. No SQL in server/ outside server/src/db/: Node reaches the database only
//      through callProc (stored procedures, src/db/callProc.ts), and only
//      src/db/ may import mysql2 or hold SQL text (the procedure deploy's).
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
  {
    files: ['server/src/**/*.ts'],
    ignores: ['server/src/db/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'mysql2', message: 'Only server/src/db/ talks to the database: call a procedure through callProc.' },
            { name: 'mysql2/promise', message: 'Only server/src/db/ talks to the database: call a procedure through callProc.' },
          ],
        },
      ],
      // A string or template that starts like an SQL statement (keywords in
      // capitals, as SQL is written here). Words in prose ("Select a game")
      // don't match.
      'no-restricted-syntax': [
        'error',
        {
          selector: String.raw`Literal[value=/^\s*(SELECT|INSERT\s+INTO|REPLACE\s+INTO|UPDATE\s+\S+\s+SET|DELETE\s+FROM|CALL\s+\w+|CREATE\s|DROP\s|ALTER\s|GRANT\s|REVOKE\s|TRUNCATE\s|SET\s+@)/]`,
          message: 'No SQL outside server/src/db/: add a stored procedure and call it through callProc.',
        },
        {
          selector: String.raw`TemplateElement[value.raw=/^\s*(SELECT|INSERT\s+INTO|REPLACE\s+INTO|UPDATE\s+\S+\s+SET|DELETE\s+FROM|CALL\s+\w+|CREATE\s|DROP\s|ALTER\s|GRANT\s|REVOKE\s|TRUNCATE\s|SET\s+@)/]`,
          message: 'No SQL outside server/src/db/: add a stored procedure and call it through callProc.',
        },
      ],
    },
  },
];

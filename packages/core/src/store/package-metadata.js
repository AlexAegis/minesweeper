// @ts-nocheck -- Runtime-only bridge typed by its sibling `package-metadata.d.ts`.
// Keeping the JSON import in a plain `.js` file shadowed by `.d.ts` lets tsc
// resolve the declaration without requiring `with { type: 'json' }` (which
// conflicts with consumer `es2022` + `verbatimModuleSyntax` settings), while
// Vite bundles the real root package.json values at build time.
import packageJson from '../../../../package.json';

export const packageMetadata = packageJson;

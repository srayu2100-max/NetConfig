// Lets a test script import a .ts file that imports its neighbours without an extension ("./measure"), as Vite does.
// Use: node --import ./scripts/_ts-resolve.mjs scripts/test-….mjs
import { registerHooks } from "node:module";
registerHooks({ resolve(spec, ctx, next) {
  try { return next(spec, ctx); } catch (e) { if (/^\.\.?\//.test(spec) && !/\.\w+$/.test(spec)) return next(spec + ".ts", ctx); throw e; } } });

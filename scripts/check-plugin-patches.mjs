// Compiles an installed plugin's client the way Paseo 0.19 does, runs this plugin's
// source patches over it with the same transform the patched Paseo carries, and
// prints, per part and per patch, whether it applied and how many places it hit.
//
//   node scripts/check-plugin-patches.mjs [--plugin better-paseo|genui]
//        [--dir <plugin checkout>] [--compiled <file>] [--esbuild <dir>] [--save <file>]
//        [--cut <file> [--window <chars>]] [--verbose]
//
// Needs no running Paseo. `--dir` defaults to the plugin installed under
// ~/.paseo/plugins; `--esbuild` to the one inside the newest Paseo that
// paseo-vibrancy has cached; `--compiled` skips the compile and checks a file
// as it is; `--cut` writes the stretches of the compiled source every patch touches, with
// `--window` characters either side, as the fixture the tests run the patches against
// (needs one `--plugin`). Exits 1 when any part is not applied.
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import vm from "node:vm";

import { PLUGIN_IDS, PLUGIN_PATCHES_GLOBAL, partSpecs } from "../shared/plugin-looks.ts";
import { GENUI_COMPONENT_PARTS, GENUI_STOCK_COMPONENTS, PLUGIN_PATCHES } from "../server/plugin-patches.ts";
import { STYLE_HOOKS } from "../server/plugin-looks-css.ts";
import { pluginSourcePrefix } from "../server/plugin-source.ts";

const args = process.argv.slice(2);
const option = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const verbose = args.includes("--verbose");

function newestPaseoEsbuild() {
  const cache = path.join(homedir(), "Library", "Caches", "paseo-vibrancy");
  const apps = existsSync(cache) ? readdirSync(cache).filter((name) => /^Paseo-.*\.app$/.test(name)) : [];
  apps.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const app = apps.at(-1);
  return app && path.join(cache, app, "Contents", "Resources", "app.asar.unpacked", "node_modules", "esbuild");
}

/** The directory holding `index.client.ts(x)`: the plugin itself, its `checkout`, or the package installed in it. */
function installedPluginDir(id) {
  const root = path.join(homedir(), ".paseo", "plugins", id);
  if (!existsSync(root)) return undefined;
  for (const slot of readdirSync(root)) {
    const candidates = [path.join(root, slot), path.join(root, slot, "checkout")];
    const modules = path.join(root, slot, "node_modules");
    if (existsSync(modules)) candidates.push(...readdirSync(modules).filter((n) => n.startsWith("paseo-plugin-")).map((n) => path.join(modules, n)));
    const found = candidates.find((dir) => ["index.client.ts", "index.client.tsx"].some((file) => existsSync(path.join(dir, file))));
    if (found) return found;
  }
  return undefined;
}

/** Paseo 0.19's `compileTarget` + `minifyClientBundle` for a plugin's client entry (identifiers are kept, whitespace is not). */
async function compileClient(esbuildDir, pluginDir) {
  const esbuild = createRequire(path.join(esbuildDir, "package.json"))(esbuildDir);
  const dir = realpathSync.native(pluginDir);
  const entry = ["index.client.ts", "index.client.tsx"].map((file) => path.join(dir, file)).find(existsSync);
  const built = await esbuild.build({
    absWorkingDir: dir, entryPoints: [entry], bundle: true, format: "cjs", jsx: "automatic",
    loader: { ".svg": "text" }, platform: "neutral", target: "es2020", mainFields: ["module", "main"],
    supported: { "async-await": false },
    external: ["@getpaseo/plugin", "@getpaseo/plugin/*", "@tanstack/react-query", "react", "react/jsx-runtime", "react-native", "zod"],
    treeShaking: true, write: false, logLevel: "silent",
  });
  const fixed = built.outputFiles[0].text.replaceAll("get: () => from[key]", "get: ((k) => () => from[k])(key)");
  const min = await esbuild.transform(fixed, {
    minifyWhitespace: true, minifySyntax: true, minifyIdentifiers: false, target: "es2020",
    supported: { "async-await": false }, charset: "ascii", legalComments: "inline",
  });
  return min.code;
}

/** The compiled source reduced to the stretches around every match of every entry and style hook, overlapping ones merged. */
function excerpts(id, source, window) {
  const spans = [...PLUGIN_PATCHES[id], ...STYLE_HOOKS[id]].flatMap((entry) => {
    const re = new RegExp(entry.pattern.source, entry.pattern.flags.includes("g") ? entry.pattern.flags : `${entry.pattern.flags}g`);
    return [...source.matchAll(re)].map((m) => [Math.max(0, m.index - window), Math.min(source.length, m.index + m[0].length + window)]);
  });
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else merged.push([...span]);
  }
  return merged.map(([from, to]) => source.slice(from, to)).join("\n/* … */\n");
}

/** Per-entry hit counts, applying entries in order exactly as the transform does. */
function entryReport(id, source) {
  let text = source;
  return PLUGIN_PATCHES[id].map((entry) => {
    const re = new RegExp(entry.pattern.source, entry.pattern.flags.includes("g") ? entry.pattern.flags : `${entry.pattern.flags}g`);
    const hits = (text.match(re) ?? []).length;
    if (hits === entry.expect) text = text.replace(re, entry.replacement);
    return { entry, hits };
  });
}

/**
 * Whether the patched source still parses, including code the plugin keeps in a string and builds with
 * `new Function` (better-paseo): that constructor is swapped for one that compiles its code and stops.
 */
function syntaxProblem(patched) {
  const compile = function (...parts) {
    new Function(...parts);
    return () => {};
  };
  try {
    const module = { exports: {} };
    new Function("require", "module", "exports", "Function", patched)(() => ({}), module, module.exports, compile);
  } catch (error) {
    if (error instanceof SyntaxError) return error.message;
  }
  return undefined;
}

/** Names of the top-level components whose body uses `colors.surface1` or `surface2`. */
function componentsWithSurfaces(source) {
  const starts = [...source.matchAll(/(?:^|[;}\n])\s*function ([A-Z][\w$]*)\s*\(/g)].map((m) => ({ name: m[1], at: m.index }));
  const names = new Set();
  for (const site of source.matchAll(/colors\.surface[12]\b/g)) {
    const owner = starts.findLast((start) => start.at <= site.index);
    if (owner) names.add(owner.name);
  }
  return [...names].sort();
}

function runTransform(id, source) {
  const context = vm.createContext({ document: { documentElement: { getAttribute: () => null } } });
  vm.runInContext(pluginSourcePrefix(PLUGIN_PATCHES), context);
  context.__input = source;
  const output = vm.runInContext(`__paseoPluginSource(${JSON.stringify(id)}, __input)`, context);
  const statuses = JSON.parse(vm.runInContext(`JSON.stringify(globalThis.${PLUGIN_PATCHES_GLOBAL})`, context));
  return { output, statuses: statuses[id] ?? {} };
}

let failed = false;
const wanted = option("plugin");
for (const id of PLUGIN_IDS.filter((candidate) => wanted === undefined || candidate === wanted)) {
  let source;
  let version = "";
  const compiled = option("compiled");
  if (compiled) {
    source = readFileSync(compiled, "utf8");
    version = compiled;
  } else {
    const dir = option("dir") ?? installedPluginDir(id);
    const esbuildDir = option("esbuild") ?? newestPaseoEsbuild();
    if (!dir || !esbuildDir) {
      console.log(`${id}: no installed plugin (${dir ?? "none found"}) or no esbuild (${esbuildDir ?? "none found"}); pass --dir, --esbuild or --compiled`);
      failed = true;
      continue;
    }
    source = await compileClient(esbuildDir, dir);
    version = existsSync(path.join(dir, "package.json")) ? JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")).version : "?";
    if (option("save")) writeFileSync(option("save"), source);
  }
  if (option("cut")) {
    writeFileSync(option("cut"), excerpts(id, source, Number(option("window") ?? 240)));
    console.log(`${id}: excerpts written to ${option("cut")}`);
  }
  const { output, statuses } = runTransform(id, source);
  const report = entryReport(id, source);
  const problem = syntaxProblem(output);
  if (problem) failed = true;
  console.log(`\n${id} ${version}  (${source.length} bytes compiled, ${output.length - source.length >= 0 ? "+" : ""}${output.length - source.length} bytes after patching)`);
  console.log(`  patched source ${problem ? `DOES NOT PARSE: ${problem}` : "parses"}`);
  for (const part of partSpecs(id)) {
    const status = statuses[part.key];
    if (part.kind === "floating") {
      console.log(`  ${part.key.padEnd(18)} style rule (no source patch)`);
      continue;
    }
    if (status !== "applied") failed = true;
    console.log(`  ${part.key.padEnd(18)} ${status ?? "no entry"}`);
    for (const { entry, hits } of report.filter(({ entry }) => entry.parts.includes(part.key))) {
      const ok = hits === entry.expect;
      if (verbose || !ok) console.log(`      ${ok ? "ok    " : "MISSED"} ${entry.label}: ${hits}/${entry.expect}`);
    }
  }
  const hooks = STYLE_HOOKS[id].map((hook) => ({ hook, hits: (source.match(hook.pattern) ?? []).length }));
  for (const { hook, hits } of hooks) {
    if (hits === 0) failed = true;
    if (verbose || hits === 0) console.log(`      ${hits === 0 ? "MISSED" : "ok    "} style hook (${hook.parts.join(", ")}): ${hook.label}: ${hits}`);
  }
  if (hooks.length > 0) console.log(`  style hooks: ${hooks.filter(({ hits }) => hits > 0).length}/${hooks.length} found in the compiled code`);
  if (id === "genui") {
    const unmapped = componentsWithSurfaces(source).filter((name) => !GENUI_COMPONENT_PARTS.has(name) && !GENUI_STOCK_COMPONENTS.includes(name));
    if (unmapped.length > 0) failed = true;
    console.log(
      unmapped.length > 0
        ? `  UNMAPPED components with a surface fill (neither in a part nor stock on purpose): ${unmapped.join(", ")}`
        : `  every component with a surface fill is in a part or stock on purpose (${GENUI_STOCK_COMPONENTS.join(", ")})`,
    );
  }
  const unclaimed = report.filter(({ entry }) => entry.parts.length === 0);
  for (const { entry, hits } of unclaimed) console.log(`  (no part) ${entry.label}: ${hits}/${entry.expect}`);
}
process.exit(failed ? 1 : 0);

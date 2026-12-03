import { PLUGIN_IDS, partId, partSpecs, partVariable } from "../shared/plugin-looks.ts";
import type { PartKey, PluginId } from "../shared/plugin-looks.ts";

/**
 * Paseo 0.19 evaluates every plugin's client code from a string, in
 * `runPluginClientBundle(entry, source, …)`. One build patch (`PLUGIN_BUNDLE_HOOK`)
 * passes that string through `__paseoPluginSource(pluginId, source)`, defined by
 * `PLUGIN_SOURCE_PREFIX` at the top of the renderer bundle. The vibrancy client
 * plugin could not do this itself: plugins load in catalog order, so
 * better-paseo and genui have already run by the time it does.
 */

/** One source patch of a plugin's own code. The replacement runs inside that code, so it has no quotes and no backslashes. */
export type PluginPatch<P extends PluginId = PluginId> = {
  /** Every part this entry serves; a part is "applied" once all its entries are. */
  readonly parts: readonly [PartKey<P>, ...PartKey<P>[]];
  readonly label: string;
  readonly pattern: RegExp;
  readonly replacement: string;
  readonly expect: number;
};

export type PluginPatchTables = { readonly [P in PluginId]: readonly PluginPatch<P>[] };

export const PLUGIN_BUNDLE_HOOK = {
  label: "plugin bundle hook",
  pattern: /runPluginClientBundle=function\(([A-Za-z_$][\w$]*),([A-Za-z_$][\w$]*),[A-Za-z_$][\w$]*,[A-Za-z_$][\w$]*=\(\)=>\{\}\)\{/g,
  replacement: "$&$2=__paseoPluginSource($1.pluginId,$2);",
  expect: 1,
  requires: "runPluginClientBundle",
} as const;

/** What `__paseoPluginPatches[plugin][part]` holds once a plugin's code has gone through the hook. */
export const PLUGIN_PATCH_STATUSES = ["applied", "partial", "missed", "skipped"] as const;
export type PluginPatchStatus = (typeof PLUGIN_PATCH_STATUSES)[number];

/** The global the screen reads the statuses from. */
export const PLUGIN_PATCHES_GLOBAL = "__paseoPluginPatches";

type SerialisedEntry = { parts: number[]; source: string; flags: string; replacement: string; expect: number };

/** The prefix for `tables`: tests drive it with their own, the build uses `PLUGIN_PATCHES`. */
export function pluginSourcePrefix(tables: PluginPatchTables): string {
  // Index = part id, so slot 0 stays empty.
  const parts: Array<{ plugin: PluginId; key: string; modes: readonly string[]; default: string; variable: string } | null> = [null];
  const serialised: Record<string, { parts: number[]; entries: SerialisedEntry[] }> = {};
  for (const plugin of PLUGIN_IDS) {
    // `tables[plugin]` is typed per plugin; its `parts` keys are that plugin's own.
    const entries: readonly PluginPatch[] = tables[plugin];
    const claimed = new Set<string>(entries.flatMap((entry) => entry.parts));
    for (const spec of partSpecs(plugin)) {
      parts.push({ plugin, key: spec.key, modes: spec.modes, default: spec.default, variable: partVariable(plugin, spec.key) });
    }
    serialised[plugin] = {
      // Only parts with a source patch have a status: the others are style rules and always apply.
      parts: partSpecs(plugin).filter((spec) => claimed.has(spec.key)).map((spec) => partId(plugin, spec.key)),
      entries: entries.map((entry) => ({
        parts: entry.parts.map((key) => partId(plugin, key)),
        source: entry.pattern.source,
        flags: entry.pattern.flags.includes("g") ? entry.pattern.flags : `${entry.pattern.flags}g`,
        replacement: entry.replacement,
        expect: entry.expect,
      })),
    };
  }
  return `var __paseoPluginParts=${JSON.stringify(parts)};
var __paseoPluginTables=${JSON.stringify(serialised)};
var ${PLUGIN_PATCHES_GLOBAL}=globalThis.${PLUGIN_PATCHES_GLOBAL}||(globalThis.${PLUGIN_PATCHES_GLOBAL}={});
var __paseoPluginAttr=function(name){try{return document.documentElement.getAttribute(name)}catch(e){return null}};
var __paseoPluginOn=function(plugin){return __paseoPluginAttr("data-pv-"+plugin)!=="off"};
var __paseoPluginMode=function(id){
var part=__paseoPluginParts[id];
if(!part||!__paseoPluginOn(part.plugin))return"stock";
var mode=__paseoPluginAttr("data-pv-"+part.plugin+"-"+part.key);
return part.modes.indexOf(mode)===-1?part.default:mode};
var __paseoPluginFill=function(id,colour){var part=__paseoPluginParts[id];return part?"var("+part.variable+", "+colour+")":colour};
var __paseoPluginBorder=function(id,colour){var part=__paseoPluginParts[id];return part?"var("+part.variable+"-border, "+colour+")":colour};
var __paseoPluginCard=function(id){return __paseoPluginMode(id)==="flat"?false:id};
var __paseoPluginApp=function(id,colour){return __paseoPluginMode(id)==="glass"?"color-mix(in srgb, "+colour+" 35%, transparent)":colour};
var __paseoPluginDerived=new WeakMap();
var __paseoPluginTheme=function(id,theme){
if(!theme||typeof theme!=="object"||!theme.colors)return theme;
var base=theme.__paseoBase||theme;
var byPart=__paseoPluginDerived.get(base);
if(!byPart){byPart={};__paseoPluginDerived.set(base,byPart)}
if(byPart[id])return byPart[id];
var colors=Object.create(base.colors);
["surface1","surface2"].forEach(function(name){Object.defineProperty(colors,name,{value:__paseoPluginFill(id,base.colors[name]),enumerable:true})});
var derived=Object.create(base);
Object.defineProperty(derived,"colors",{value:colors,enumerable:true});
Object.defineProperty(derived,"__paseoBase",{value:base});
return byPart[id]=derived};
var __paseoPluginRuntime=function(id,runtime){
if(!runtime||typeof runtime!=="object")return runtime;
var theme=__paseoPluginTheme(id,runtime.theme);
if(theme===runtime.theme)return runtime;
var byPart=__paseoPluginDerived.get(runtime);
if(!byPart){byPart={};__paseoPluginDerived.set(runtime,byPart)}
if(byPart[id])return byPart[id];
var derived=Object.create(runtime);
Object.defineProperty(derived,"theme",{value:theme,enumerable:true});
return byPart[id]=derived};
var __paseoPluginSource=function(plugin,src){
var table=__paseoPluginTables[plugin];
if(!table)return src;
var publish=function(results,fallback){
var seen={};
table.parts.forEach(function(id){
var part=__paseoPluginParts[id];
var result=results[id];
seen[part.key]=result?(result.bad===0?"applied":result.ok===0?"missed":"partial"):fallback
});
${PLUGIN_PATCHES_GLOBAL}[plugin]=seen};
try{
if(!__paseoPluginOn(plugin)){publish({},"skipped");return src}
var out=src;
var results={};
table.entries.forEach(function(entry){
var re=new RegExp(entry.source,entry.flags);
var found=out.match(re);
var ok=found!==null&&found.length===entry.expect;
if(ok)out=out.replace(re,entry.replacement);
entry.parts.forEach(function(id){
var result=results[id]||(results[id]={ok:0,bad:0});
if(ok)result.ok++;else result.bad++})});
publish(results,"missed");
return out}catch(e){
try{publish({},"missed")}catch(e2){}
return src}};
`;
}

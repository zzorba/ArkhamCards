#!/usr/bin/env node
/**
 * Finds circular imports in src/ and flags the ones that can actually break.
 *
 * A cycle is only dangerous when a module reads a value imported from another
 * module in the same cycle while it is still being evaluated (at the top level,
 * outside any function). Depending on which module Metro evaluates first, that
 * value is still `undefined`, e.g. DefaultCardFilterData.allFactions in
 * src/lib/filters.ts reading CARD_FACTION_CODES.
 *
 * Usage: node scripts/find-circular-imports.js [--all]
 *   --all  also list every cycle, not just the risky top-level reads.
 */
const path = require('path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const configPath = ts.findConfigFile(root, ts.sys.fileExists, 'tsconfig.json');
const { config } = ts.readConfigFile(configPath, ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(config, ts.sys, root);
const program = ts.createProgram(parsed.fileNames, parsed.options);
const checker = program.getTypeChecker();

const srcDir = path.join(root, 'src') + path.sep;
const isOurs = (f) => f.startsWith(srcDir) && !f.endsWith('.d.ts');
const rel = (f) => path.relative(root, f);

function resolve(spec, fromFile) {
  const r = ts.resolveModuleName(spec, fromFile, parsed.options, ts.sys).resolvedModule;
  return r && isOurs(path.resolve(r.resolvedFileName)) ? path.resolve(r.resolvedFileName) : undefined;
}

// True when the imported binding refers to something that exists at runtime.
function isValueImport(node) {
  const symbol = checker.getSymbolAtLocation(node);
  if (!symbol) {
    return false;
  }
  const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  return !!(target.flags & ts.SymbolFlags.Value);
}

// file -> { deps: Set<file>, locals: Map<localName, file> }
const graph = new Map();
for (const sf of program.getSourceFiles()) {
  const file = path.resolve(sf.fileName);
  if (!isOurs(file)) {
    continue;
  }
  const deps = new Set();
  const locals = new Map();
  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && !stmt.importClause?.isTypeOnly) {
      const target = resolve(stmt.moduleSpecifier.text, sf.fileName);
      const clause = stmt.importClause;
      if (!target) {
        continue;
      }
      if (!clause) {
        deps.add(target); // side-effect import
        continue;
      }
      let usesValue = false;
      if (clause.name && isValueImport(clause.name)) {
        usesValue = true;
        locals.set(clause.name.text, target);
      }
      const bindings = clause.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) {
        usesValue = true;
        locals.set(bindings.name.text, target);
      } else if (bindings) {
        for (const el of bindings.elements) {
          if (!el.isTypeOnly && isValueImport(el.name)) {
            usesValue = true;
            locals.set(el.name.text, target);
          }
        }
      }
      if (usesValue) {
        deps.add(target);
      }
    } else if (ts.isExportDeclaration(stmt) && stmt.moduleSpecifier && !stmt.isTypeOnly) {
      const target = resolve(stmt.moduleSpecifier.text, sf.fileName);
      if (target) {
        deps.add(target);
      }
    }
  }
  graph.set(file, { sf, deps, locals });
}

// Tarjan's strongly connected components.
let index = 0;
const stack = [];
const meta = new Map();
const sccs = [];
function strongConnect(v) {
  meta.set(v, { index, low: index, onStack: true });
  index += 1;
  stack.push(v);
  for (const w of graph.get(v).deps) {
    if (!graph.has(w)) {
      continue;
    }
    if (!meta.has(w)) {
      strongConnect(w);
      meta.get(v).low = Math.min(meta.get(v).low, meta.get(w).low);
    } else if (meta.get(w).onStack) {
      meta.get(v).low = Math.min(meta.get(v).low, meta.get(w).index);
    }
  }
  if (meta.get(v).low === meta.get(v).index) {
    const scc = [];
    let w;
    do {
      w = stack.pop();
      meta.get(w).onStack = false;
      scc.push(w);
    } while (w !== v);
    if (scc.length > 1) {
      sccs.push(scc);
    }
  }
}
for (const v of graph.keys()) {
  if (!meta.has(v)) {
    strongConnect(v);
  }
}

// Identifiers read at module top level, i.e. not inside a function body.
function topLevelReads(sf, locals) {
  const hits = [];
  function visit(node, inFunction) {
    if (ts.isFunctionLike(node) || ts.isClassStaticBlockDeclaration?.(node)) {
      inFunction = true;
    }
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      return;
    }
    if (!inFunction && ts.isIdentifier(node) && locals.has(node.text)) {
      const parent = node.parent;
      const isPropertyName = (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        (ts.isPropertyAssignment(parent) && parent.name === node);
      if (!isPropertyName) {
        const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
        hits.push({ name: node.text, line: line + 1, from: locals.get(node.text) });
      }
    }
    ts.forEachChild(node, (child) => visit(child, inFunction));
  }
  visit(sf, false);
  return hits;
}

const showAll = process.argv.includes('--all');
let risky = 0;
sccs.sort((a, b) => b.length - a.length);
sccs.forEach((scc, i) => {
  const members = new Set(scc);
  const findings = [];
  for (const file of scc) {
    const { sf, locals } = graph.get(file);
    const cycleLocals = new Map([...locals].filter(([, from]) => members.has(from)));
    for (const hit of topLevelReads(sf, cycleLocals)) {
      findings.push(`    ${rel(file)}:${hit.line} reads ${hit.name} (from ${rel(hit.from)}) at load time`);
    }
  }
  risky += findings.length;
  if (findings.length || showAll) {
    console.log(`Cycle ${i + 1}: ${scc.length} modules${findings.length ? '' : ' (no top-level reads)'}`);
    if (showAll) {
      scc.map(rel).sort().forEach((f) => console.log(`    - ${f}`));
    }
    findings.forEach((f) => console.log(f));
  }
});
console.log(`\n${sccs.length} cycle(s) among ${graph.size} modules; ${risky} top-level read(s) across a cycle.`);
process.exitCode = risky ? 1 : 0;

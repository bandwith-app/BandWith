// What a build of the app asks the database for: every RPC with the arguments
// it names, and every table column in its selects, writes and filters. Read
// from the code of one commit (git), so an old app can be checked against a
// new database (scripts/release-dry-run.mjs).
//   node scripts/app-db-contract.mjs <commit>     prints it
// The pages opened without signing in (src/quote.ts, deputy.ts, …) call with a
// plain fetch: their RPCs are in `publicRpcs`, for `anon`.
// Only what is written out in the code: a name or a list built at run time is
// listed in `unread`, never guessed; a call with some arguments not written out
// has a "+" among them.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const FILTERS = new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'is', 'in', 'like', 'ilike', 'contains', 'order', 'not']);
const WRITES = new Set(['insert', 'update', 'upsert']);

/** "id, gig:events!fk(title, x), meta->>a" → [[table, column], …]; an embedded table is read as its own. */
export function selectColumns(table, text) {
  const out = [];
  let depth = 0;
  let part = '';
  const parts = [];
  for (const c of text) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ',' && depth === 0) { parts.push(part); part = ''; } else part += c;
  }
  parts.push(part);
  for (const raw of parts) {
    const p = raw.trim();
    const embed = p.match(/^(?:\.\.\.)?(?:[\w$]+:)?([\w$]+)(?:![\w$]+)*\s*\(([\s\S]*)\)$/);
    if (embed) { if (embed[2].trim() && embed[2].trim() !== 'count') out.push(...selectColumns(`~${embed[1]}`, embed[2])); continue; }
    const name = p.replace(/^[\w$]+:(?!:)/, '').replace(/::.*$/, '').split('->')[0].trim();
    if (/^[a-z_][\w$]*$/i.test(name) && name !== 'count') out.push([table, name]);
  }
  return out;
}

/** The contract of a set of source files: [{ path, text }]. */
export function contractOf(files) {
  const rpcs = new Map();
  const publicRpcs = new Map();
  const reads = new Set();
  const writes = new Set();
  const unread = [];
  const skip = (n) => { const f = n.getSourceFile(); unread.push(`${f.fileName}: ${n.getText(f).replace(/\s+/g, ' ').slice(0, 100)}`); };
  // `const COLS = 'id, name'` can come from another file: looked up by the import, never by the name alone.
  const constants = new Map();
  let imported = new Map();
  const trees = files.map(({ path, text }) => ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  const bare = (n) => (n && (ts.isAsExpression(n) || ts.isParenthesizedExpression(n) || ts.isSatisfiesExpression?.(n) || ts.isNonNullExpression(n)) ? bare(n.expression) : n);
  const words = (node, local) => {
    const n = bare(node);
    if (!n) return null;
    if (ts.isStringLiteralLike(n)) return [n.text];
    if (ts.isConditionalExpression(n)) { const a = words(n.whenTrue, local), b = words(n.whenFalse, local); return a && b ? [...a, ...b] : null; }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) { const a = words(n.left, local), b = words(n.right, local); return a && b ? a.flatMap((x) => b.map((y) => x + y)) : null; }
    if (ts.isTemplateExpression(n)) {
      let all = [n.head.text];
      for (const s of n.templateSpans) { const v = words(s.expression, local); if (!v) return null; all = all.flatMap((x) => v.map((y) => x + y + s.literal.text)); }
      return all;
    }
    if (ts.isIdentifier(n)) return local.get(n.text) ?? constants.get(`${imported.get(n.text)} ${n.text}`) ?? null;
    return null;
  };
  const each = (node, f) => { f(node); node.forEachChild((c) => each(c, f)); };
  const file = (p) => p.replace(/^.*\//, '').replace(/\.(?:ts|tsx|js)$/, '');
  const importsOf = (tree) => new Map(tree.statements.filter((x) => ts.isImportDeclaration(x) && x.importClause?.namedBindings && ts.isNamedImports(x.importClause.namedBindings))
    .flatMap((x) => x.importClause.namedBindings.elements.map((e) => [e.name.text, file(x.moduleSpecifier.text)])));
  const locals = trees.map((tree) => { const local = new Map(); for (let i = 0; i < 2; i++) each(tree, (n) => { if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) { const v = words(n.initializer, local); if (v) { local.set(n.name.text, v); constants.set(`${file(tree.fileName)} ${n.name.text}`, v); } } }); return local; });
  const keys = (node) => {
    const n = bare(node);
    if (n && ts.isArrayLiteralExpression(n)) return n.elements.flatMap((e) => keys(e));
    if (n && ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'map' && n.arguments[0] && ts.isArrowFunction(n.arguments[0])) return keys(n.arguments[0].body);
    if (!n || !ts.isObjectLiteralExpression(n)) { skip(n ?? node); return ['+']; }
    return n.properties.flatMap((p) => {
      if (ts.isSpreadAssignment(p)) {
        const s = bare(p.expression);
        if (ts.isConditionalExpression(s)) return [s.whenTrue, s.whenFalse].flatMap((x) => (ts.isObjectLiteralExpression(bare(x)) ? keys(x).map((k) => (k === '+' ? k : `?${k.replace('?', '')}`)) : (skip(x), ['+'])));
        skip(p); return ['+'];
      }
      return p.name && (ts.isIdentifier(p.name) || ts.isStringLiteralLike(p.name)) ? [p.name.text] : (skip(p), ['+']);
    });
  };
  // rpc('a', x ? { p: 1 } : { q: 1 }): two calls.
  const calls = (into, names, arg) => {
    const n = bare(arg);
    if (n && ts.isConditionalExpression(n)) { calls(into, names, n.whenTrue); calls(into, names, n.whenFalse); return; }
    // An argument sent only at times, to one of several functions: which one takes it can't be read.
    const args = (n ? keys(n) : []).filter((k) => names.length === 1 || !k.startsWith('?')).map((k) => k.replace('?', ''));
    for (const name of names) { if (!into.has(name)) into.set(name, new Set()); into.get(name).add([...new Set(args)].sort().join(',')); }
  };
  trees.forEach((tree, i) => { imported = importsOf(tree); each(tree, (n) => {
    if (!ts.isCallExpression(n)) return;
    // A public page's own rpc('name', { … }), or fetch(`…/rest/v1/rpc/name`, { body: JSON.stringify({ … }) }).
    if (ts.isIdentifier(n.expression)) {
      if (n.expression.text === 'rpc' && tree.text.includes('/rest/v1/rpc/')) {
        const names = words(n.arguments[0], locals[i]);
        if (names) calls(publicRpcs, names, n.arguments[1]); else skip(n);
      }
      const url = n.expression.text === 'fetch' ? n.arguments[0]?.getText(tree).match(/\/rest\/v1\/rpc\/(\w+)[`'"]$/)?.[1] : null;
      if (url) {
        let body = null;
        each(n.arguments[1] ?? n, (x) => { if (ts.isCallExpression(x) && x.expression.getText(tree) === 'JSON.stringify') body ??= x.arguments[0]; });
        calls(publicRpcs, [url], body);
      }
      return;
    }
    if (!ts.isPropertyAccessExpression(n.expression)) return;
    const method = n.expression.name.text;
    if (method === 'rpc') {
      const names = words(n.arguments[0], locals[i]);
      if (names) calls(rpcs, names, n.arguments[1]); else skip(n);
      return;
    }
    if (method !== 'select' && !WRITES.has(method) && !FILTERS.has(method)) return;
    // Down the chain to .from('table'); storage.from('bucket') is not a table.
    let c = n.expression.expression;
    while (c && !(ts.isCallExpression(c) && ts.isPropertyAccessExpression(c.expression) && c.expression.name.text === 'from')) {
      if (ts.isCallExpression(c) && ts.isPropertyAccessExpression(c.expression)) { if (c.expression.name.text === 'rpc') return; c = c.expression.expression; } else if (ts.isPropertyAccessExpression(c) || ts.isParenthesizedExpression(c) || ts.isAsExpression(c) || ts.isNonNullExpression(c)) c = c.expression; else return;
    }
    if (!c || /storage$/.test(c.expression.expression.getText(tree))) return;
    const tables = words(c.arguments[0], locals[i]);
    if (!tables) { skip(n); return; }
    for (const t of tables) {
      let found;
      if (WRITES.has(method)) found = keys(n.arguments[0]).filter((k) => k !== '+').map((k) => [t, k.replace('?', '')]);
      else {
        const text = n.arguments[0] ? words(n.arguments[0], locals[i]) : ['*'];
        if (!text) { skip(n); continue; }
        found = method === 'select' ? text.flatMap((x) => selectColumns(t, x)) : text.filter((x) => /^[a-z_]\w*$/.test(x)).map((x) => [t, x]);
        reads.add(`${t}.`);
      }
      for (const [a, b] of found) (WRITES.has(method) ? writes : reads).add(`${a}.${b}`);
    }
  }); });
  const list = (m) => [...m].map(([name, sets]) => ({ name, calls: [...sets].sort() })).sort((a, b) => (a.name < b.name ? -1 : 1));
  return { rpcs: list(rpcs), publicRpcs: list(publicRpcs), columns: [...new Set([...reads, ...writes])].sort(), reads: [...reads].sort(), writes: [...writes].sort(), unread: [...new Set(unread)].sort() };
}

/** The contract of the app at a commit: src/, without tests and demo data. */
export function contractAt(repo, commit) {
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const list = git('grep', '-lE', "\\.(rpc|from)\\(|= *['\"`]", commit, '--', 'src/*.ts', 'src/*.tsx').trim().split('\n')
    .map((l) => l.slice(l.indexOf(':') + 1)).filter((p) => !/\.test\.|__tests__|\/demo\/|\/locales?\/|\.d\.ts$/.test(p));
  return contractOf(list.map((path) => ({ path, text: git('show', `${commit}:${path}`) })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const c = contractAt(fileURLToPath(new URL('..', import.meta.url)), process.argv[2] ?? 'HEAD');
  for (const r of c.rpcs) console.log(`rpc ${r.name}(${r.calls.join(' | ')})`);
  for (const r of c.publicRpcs) console.log(`public rpc ${r.name}(${r.calls.join(' | ')})`);
  for (const k of c.columns) console.log(`col ${k}`);
  console.error(`${c.rpcs.length} RPCs, ${c.publicRpcs.length} public ones, ${c.columns.length} columns, ${c.unread.length} built at run time`);
}

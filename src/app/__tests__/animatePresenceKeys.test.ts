// AnimatePresence tells its children apart by key, and a child without one
// counts as key "". Two of them side by side (DateHoldSheet and
// DraftPreviewSheet in AuthenticatedApp) made React warn "Encountered two
// children with the same key" on every render, and one could be dropped for
// the other. Every child of an AnimatePresence with siblings has its own key.
import { describe, it, expect } from 'vitest';
import ts from 'typescript';

// Every screen of the app, as text (tests left out).
const sources = import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

type El = ts.JsxElement | ts.JsxSelfClosingElement;
const opening = (n: El) => (ts.isJsxElement(n) ? n.openingElement : n);

/** The elements an AnimatePresence child can render: through `a && <X />`, `a ? <X /> : <Y />`, fragments. */
const elements = (n: ts.Node, out: El[] = []): El[] => {
  if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) out.push(n);
  else if (ts.isJsxExpression(n) && n.expression) elements(n.expression, out);
  else if (ts.isParenthesizedExpression(n)) elements(n.expression, out);
  else if (ts.isBinaryExpression(n)) elements(n.right, out);
  else if (ts.isConditionalExpression(n)) {
    elements(n.whenTrue, out);
    elements(n.whenFalse, out);
  } else if (ts.isJsxFragment(n)) n.children.forEach((c) => elements(c, out));
  return out;
};

/** "<file>:<line> <Tag>" of every child of a shared AnimatePresence that has no key, or repeats a literal one. */
const presenceKeyProblems = (file: string, source: string): string[] => {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const problems: string[] = [];
  const where = (n: ts.Node) => `${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1} <${opening(n as El).tagName.getText(sf)}>`;
  const visit = (n: ts.Node) => {
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText(sf) === 'AnimatePresence') {
      const kids = n.children.flatMap((c) => elements(c));
      if (kids.length > 1) {
        const seen = new Set<string>();
        for (const k of kids) {
          const attr = opening(k).attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText(sf) === 'key') as ts.JsxAttribute | undefined;
          if (!attr?.initializer) {
            problems.push(`${where(k)} has no key`);
            continue;
          }
          if (ts.isStringLiteral(attr.initializer)) {
            if (seen.has(attr.initializer.text)) problems.push(`${where(k)} repeats key "${attr.initializer.text}"`);
            seen.add(attr.initializer.text);
          }
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return problems;
};

describe('AnimatePresence: every sibling has its own key', () => {
  it('finds a child without a key and a repeated key', () => {
    const src = `const A = () => (<AnimatePresence>{a && <X key="x" />}<Y />{b ? <Z key="x" /> : null}</AnimatePresence>);`;
    expect(presenceKeyProblems('a.tsx', src)).toEqual(['a.tsx:1 <Y> has no key', 'a.tsx:1 <Z> repeats key "x"']);
    // A single child needs none.
    expect(presenceKeyProblems('b.tsx', `const B = () => (<AnimatePresence>{a && <X />}</AnimatePresence>);`)).toEqual([]);
  });

  it('holds in the whole app', () => {
    const files = Object.keys(sources);
    expect(files).toContain('/src/app/AuthenticatedApp.tsx');
    const problems = files.flatMap((f) => (sources[f].includes('AnimatePresence') ? presenceKeyProblems(f, sources[f]) : []));
    expect(problems).toEqual([]);
  });
});

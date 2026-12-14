/**
 * Keeps a label on the same line as the first number after it
 * ("Sales tax 8.875%"), while two numbers in a row ("8.875% $888.75") can
 * still wrap between them: binding the whole run made it wider than a narrow
 * phone's column, and the two-line clamp cut the amount (Codex on #587).
 */
export function glueLabelToNumber(text: string): string {
  return text.replace(/([^\s\d%.,]) (?=\S*\d)/g, '$1\u00a0');
}

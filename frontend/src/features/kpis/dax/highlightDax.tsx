import React from 'react';

const KEYWORDS = new Set(['SUM', 'SUMX', 'AVERAGE', 'AVERAGEX', 'COUNT', 'COUNTROWS', 'DISTINCTCOUNT', 'MIN', 'MAX', 'CALCULATE', 'DIVIDE', 'FILTER', 'ALL', 'VALUES', 'LASTNONBLANK', 'LASTDATE', 'MAXX', 'MINX', 'VAR', 'RETURN', 'IF', 'AND', 'OR', 'NOT', 'BLANK', 'YEAR', 'MONTH', 'QUARTER', 'DAY']);
const TOKEN = /('[^']*'|\[[^\]]*\]|"[^"]*"|\b[A-Za-z_][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b)/g;

/** DAX with its parts coloured: functions, table names, [columns], text and numbers. The text itself is untouched, only wrapped. */
export function highlightDax(code: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of code.matchAll(TOKEN)) {
    const at = match.index ?? 0;
    if (at > last) out.push(code.slice(last, at));
    const token = match[0];
    let className = '';
    if (token.startsWith("'")) className = 'text-fg-2';
    else if (token.startsWith('[')) className = 'text-fg underline decoration-dotted decoration-fg-subtle';
    else if (token.startsWith('"')) className = 'text-derived';
    else if (/^\d/.test(token)) className = 'text-derived';
    else if (KEYWORDS.has(token.toUpperCase())) className = 'text-primary font-semibold';
    out.push(className ? <span key={index++} className={className}>{token}</span> : token);
    last = at + token.length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}

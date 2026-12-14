/**
 * Zero-dependency mirror of `src/engine/glslGuard.ts` for `@glyphart/mcp-bridge`
 * (Piano v10 F2, ADR-018). Parity with the TypeScript module is verified by `src/__tests__/glslGuard.test.ts`.
 */

export const MAX_GLSL_BYTES = 32768;
export const MAX_LOOP_ITERATIONS = 256;
export const WARN_LOOP_ITERATIONS = 64;

const BANNED_DIRECTIVE_RE = /^\s*#\s*(extension|version|pragma)\b/i;
const FOR_START_RE = /\bfor\s*\(/g;
const FUNC_DEF_RE =
  /(?:^|[^\w])(?:(?:lowp|mediump|highp)\s+)?(?:void|bool|int|float|vec[234]|ivec[234]|bvec[234]|mat[234])\s+([A-Za-z_]\w*)\s*\([^;{}]*\)\s*\{/g;
const POW_CALL_RE = /\bpow\s*\(/g;
const CONST_NUM_RE = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const CAST_CONST_RE = /^(?:int|float)\s*\((.+)\)$/;

const FLIPPED_OP = Object.freeze({
  '<': '>',
  '<=': '>=',
  '>': '<',
  '>=': '<=',
  '!=': '!=',
});

/** Returns the UTF-8 byte length of a string. */
export function utf8ByteLength(source) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(source).byteLength;
  }
  return Buffer.byteLength(source, 'utf8');
}

/**
 * Strips `//` and `/* ... *\/` GLSL comments while preserving exact 1-based line numbers
 * (every newline inside a block comment is preserved; non-newline comment bytes become spaces).
 */
export function stripGlslComments(source) {
  const out = [];
  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';
    if (ch === '/' && next === '/') {
      out.push('  ');
      i += 2;
      while (i < len && source[i] !== '\n') {
        out.push(' ');
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      out.push('  ');
      i += 2;
      while (i < len) {
        if (source[i] === '*' && i + 1 < len && source[i + 1] === '/') {
          out.push('  ');
          i += 2;
          break;
        }
        out.push(source[i] === '\n' ? '\n' : ' ');
        i += 1;
      }
      continue;
    }
    out.push(ch);
    i += 1;
  }
  return out.join('');
}

function lineAtOffset(text, offset) {
  let line = 1;
  const limit = Math.min(offset, text.length);
  for (let i = 0; i < limit; i++) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function extractBalancedGroup(text, openIndex, openChar, closeChar) {
  if (text[openIndex] !== openChar) return null;
  let depth = 0;
  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i];
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) {
        return { content: text.slice(openIndex + 1, i), endIndex: i };
      }
    }
  }
  return null;
}

function splitTopLevel(expr, delimiter) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === delimiter && depth === 0) {
      parts.push(expr.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(expr.slice(start));
  return parts;
}

function unwrapOuterParens(raw) {
  let s = raw.trim();
  while (s.startsWith('(') && s.endsWith(')')) {
    const group = extractBalancedGroup(s, 0, '(', ')');
    if (!group || group.endIndex !== s.length - 1) break;
    s = group.content.trim();
  }
  return s;
}

function parseConstantNumber(raw) {
  const trimmed = unwrapOuterParens(raw);
  if (!trimmed) return null;
  if (CONST_NUM_RE.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  }
  const cast = CAST_CONST_RE.exec(trimmed);
  if (cast) {
    return parseConstantNumber(cast[1]);
  }
  return null;
}

function parseForInit(initRaw) {
  const s = initRaw.trim();
  const declMatch = /^(?:(?:lowp|mediump|highp)\s+)?(?:int|float)\s+([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(s);
  const assignMatch = declMatch ?? /^([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(s);
  if (!assignMatch) return null;
  const start = parseConstantNumber(assignMatch[2]);
  if (start === null) return null;
  return { varName: assignMatch[1], start };
}

function parseForCond(condRaw, varName) {
  const s = unwrapOuterParens(condRaw);
  const match = /^(.+?)\s*(<=|>=|!=|<|>)\s*(.+)$/.exec(s);
  if (!match) return null;
  const lhs = unwrapOuterParens(match[1]);
  const op = match[2];
  const rhs = unwrapOuterParens(match[3]);
  if (lhs === varName) {
    const bound = parseConstantNumber(rhs);
    return bound === null ? null : { op, bound };
  }
  if (rhs === varName) {
    const bound = parseConstantNumber(lhs);
    return bound === null ? null : { op: FLIPPED_OP[op], bound };
  }
  return null;
}

function parseForStep(stepRaw, varName) {
  const s = unwrapOuterParens(stepRaw).replace(/\s+/g, ' ').trim();
  if (s === `${varName}++` || s === `++${varName}`) return 1;
  if (s === `${varName}--` || s === `--${varName}`) return -1;

  const compound = /^([A-Za-z_]\w*)\s*(\+=|-=)\s*(.+)$/.exec(s);
  if (compound && compound[1] === varName) {
    const k = parseConstantNumber(compound[3]);
    if (k === null) return null;
    return compound[2] === '+=' ? k : -k;
  }

  const assign = /^([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(s);
  if (!assign || assign[1] !== varName) return null;
  const rhs = unwrapOuterParens(assign[2]);
  const addSub = /^([A-Za-z_]\w*)\s*([+-])\s*(.+)$/.exec(rhs);
  if (addSub && addSub[1] === varName) {
    const k = parseConstantNumber(addSub[3]);
    if (k === null) return null;
    return addSub[2] === '+' ? k : -k;
  }
  const commAdd = /^(.+?)\s*\+\s*([A-Za-z_]\w*)$/.exec(rhs);
  if (commAdd && commAdd[2] === varName) {
    return parseConstantNumber(commAdd[1]);
  }
  return null;
}

function estimateIterations(parsed) {
  const { start, op, bound, delta } = parsed;
  if (!Number.isFinite(delta) || delta === 0) return null;
  if (op === '<' || op === '<=') {
    if (op === '<' ? start >= bound : start > bound) return 0;
    if (delta <= 0) return null;
    const span = bound - start;
    return op === '<' ? Math.ceil(span / delta) : Math.floor(span / delta) + 1;
  }
  if (op === '>' || op === '>=') {
    if (op === '>' ? start <= bound : start < bound) return 0;
    if (delta >= 0) return null;
    const span = start - bound;
    const step = -delta;
    return op === '>' ? Math.ceil(span / step) : Math.floor(span / step) + 1;
  }
  if (start === bound) return 0;
  const steps = (bound - start) / delta;
  if (steps <= 0) return null;
  const rounded = Math.round(steps);
  if (Math.abs(steps - rounded) > 1e-9) return null;
  return rounded;
}

function checkBannedDirectives(lines) {
  for (let idx = 0; idx < lines.length; idx++) {
    const match = BANNED_DIRECTIVE_RE.exec(lines[idx]);
    if (match) {
      return {
        error: `Preprocessor directive "#${match[1].toLowerCase()}" is not allowed in custom shaders.`,
        line: idx + 1,
      };
    }
  }
  return null;
}

function checkUnboundedLoops(stripped) {
  const whileMatch = /\bwhile\s*\(/.exec(stripped);
  const doMatch = /\bdo\b/.exec(stripped);
  let earliestIdx = -1;
  let kind = null;
  if (whileMatch) {
    earliestIdx = whileMatch.index;
    kind = 'while';
  }
  if (doMatch && (earliestIdx === -1 || doMatch.index < earliestIdx)) {
    earliestIdx = doMatch.index;
    kind = 'do';
  }
  if (kind === null) return null;
  const label = kind === 'while' ? 'while' : 'do-while';
  return {
    error: `Unbounded ${label} loops are not allowed in custom shaders; use a constant-bounded for loop (<= ${MAX_LOOP_ITERATIONS} iterations).`,
    line: lineAtOffset(stripped, earliestIdx),
  };
}

function validateSingleForLoop(stripped, matchIndex, openParenIndex) {
  const line = lineAtOffset(stripped, matchIndex);
  const group = extractBalancedGroup(stripped, openParenIndex, '(', ')');
  if (!group) {
    return { ok: false, error: 'Malformed for loop header (unclosed parenthesis).', line };
  }
  const clauses = splitTopLevel(group.content, ';');
  if (clauses.length !== 3) {
    return {
      ok: false,
      error: 'For loop must have explicit constant init, condition, and step clauses.',
      line,
    };
  }
  const init = parseForInit(clauses[0]);
  if (!init) {
    return {
      ok: false,
      error: 'For loop initializer must assign a constant numeric value to a loop variable.',
      line,
    };
  }
  const cond = parseForCond(clauses[1], init.varName);
  if (!cond) {
    return {
      ok: false,
      error: `For loop condition must compare "${init.varName}" against a constant numeric bound.`,
      line,
    };
  }
  const delta = parseForStep(clauses[2], init.varName);
  if (delta === null) {
    return {
      ok: false,
      error: `For loop step must update "${init.varName}" by a non-zero constant.`,
      line,
    };
  }
  const iterations = estimateIterations({
    varName: init.varName,
    start: init.start,
    op: cond.op,
    bound: cond.bound,
    delta,
  });
  if (iterations === null) {
    return {
      ok: false,
      error: `For loop over "${init.varName}" does not converge toward its bound.`,
      line,
    };
  }
  if (iterations > MAX_LOOP_ITERATIONS) {
    return {
      ok: false,
      error: `For loop exceeds the maximum of ${MAX_LOOP_ITERATIONS} iterations (estimated ${iterations}).`,
      line,
    };
  }
  const warnings = [];
  if (iterations > WARN_LOOP_ITERATIONS) {
    warnings.push(
      `Line ${line}: for loop runs ~${iterations} iterations (> ${WARN_LOOP_ITERATIONS}); may impact GPU frame rate.`
    );
  }
  return { ok: true, warnings };
}

function checkForLoops(stripped) {
  const warnings = [];
  FOR_START_RE.lastIndex = 0;
  let match;
  while ((match = FOR_START_RE.exec(stripped)) !== null) {
    const openParenIndex = match.index + match[0].length - 1;
    const res = validateSingleForLoop(stripped, match.index, openParenIndex);
    if (!res.ok) return res;
    warnings.push(...res.warnings);
  }
  return { ok: true, warnings };
}

function collectFunctionDefs(stripped) {
  const defs = [];
  FUNC_DEF_RE.lastIndex = 0;
  let match;
  while ((match = FUNC_DEF_RE.exec(stripped)) !== null) {
    const openBraceIdx = match.index + match[0].length - 1;
    const bodyGroup = extractBalancedGroup(stripped, openBraceIdx, '{', '}');
    if (!bodyGroup) continue;
    const name = match[1];
    const nameOffset = match.index + match[0].indexOf(name);
    defs.push({
      name,
      line: lineAtOffset(stripped, nameOffset),
      body: bodyGroup.content,
    });
  }
  return defs;
}

function checkRecursion(stripped) {
  const defs = collectFunctionDefs(stripped);
  if (defs.length === 0) return null;

  const lineByName = new Map();
  const graph = new Map();
  for (const def of defs) {
    if (!lineByName.has(def.name)) lineByName.set(def.name, def.line);
    if (!graph.has(def.name)) graph.set(def.name, new Set());
  }

  for (const def of defs) {
    const callees = graph.get(def.name);
    const callRe = /\b([A-Za-z_]\w*)\s*\(/g;
    let m;
    while ((m = callRe.exec(def.body)) !== null) {
      if (graph.has(m[1])) callees.add(m[1]);
    }
  }

  const state = new Map();
  const stack = [];

  const dfs = (node) => {
    state.set(node, 1);
    stack.push(node);
    for (const callee of graph.get(node) ?? []) {
      if (callee === node) {
        return {
          error: `Direct recursion detected in function "${node}".`,
          line: lineByName.get(node) ?? 1,
        };
      }
      const calleeState = state.get(callee) ?? 0;
      if (calleeState === 1) {
        const cycleStart = stack.indexOf(callee);
        const cycle = [...stack.slice(cycleStart), callee];
        return {
          error: `Mutual recursion detected: ${cycle.join(' -> ')}.`,
          line: lineByName.get(callee) ?? 1,
        };
      }
      if (calleeState === 0) {
        const hit = dfs(callee);
        if (hit) return hit;
      }
    }
    stack.pop();
    state.set(node, 2);
    return null;
  };

  for (const name of graph.keys()) {
    if ((state.get(name) ?? 0) === 0) {
      const hit = dfs(name);
      if (hit) return hit;
    }
  }
  return null;
}

function collectPowWarnings(stripped) {
  const warnings = [];
  POW_CALL_RE.lastIndex = 0;
  let match;
  while ((match = POW_CALL_RE.exec(stripped)) !== null) {
    const openParenIndex = match.index + match[0].length - 1;
    const group = extractBalancedGroup(stripped, openParenIndex, '(', ')');
    if (!group) continue;
    const args = splitTopLevel(group.content, ',');
    if (args.length < 2) continue;
    const base = args[0].trim();
    const numericBase = parseConstantNumber(base);
    if (numericBase !== null && numericBase > 0) continue;
    if (/\b(?:max|abs|clamp)\s*\(/.test(base)) continue;
    const line = lineAtOffset(stripped, match.index);
    warnings.push(
      `Line ${line}: unguarded pow(x, y) is undefined in WebGL1 when x <= 0.0; guard with pow(max(x, 0.0001), y) or use x * x.`
    );
  }
  return warnings;
}

/**
 * Validates custom GLSL shader source against static safety caps before compilation.
 * @param {string} code
 * @returns {{ ok: boolean, error: string | null, line: number | null, warnings: string[] }}
 */
export function validateGlslSource(code) {
  if (typeof code !== 'string' || code.trim().length === 0) {
    return { ok: false, error: 'GLSL shader source cannot be empty.', line: 1, warnings: [] };
  }
  if (utf8ByteLength(code) > MAX_GLSL_BYTES) {
    return {
      ok: false,
      error: `GLSL shader source exceeds the 32 KB (${MAX_GLSL_BYTES} bytes) size limit.`,
      line: 1,
      warnings: [],
    };
  }

  const stripped = stripGlslComments(code);
  const lines = stripped.split('\n');

  const directiveErr = checkBannedDirectives(lines);
  if (directiveErr) {
    return { ok: false, error: directiveErr.error, line: directiveErr.line, warnings: [] };
  }

  const unboundedErr = checkUnboundedLoops(stripped);
  if (unboundedErr) {
    return { ok: false, error: unboundedErr.error, line: unboundedErr.line, warnings: [] };
  }

  const forRes = checkForLoops(stripped);
  if (!forRes.ok) {
    return { ok: false, error: forRes.error, line: forRes.line, warnings: [] };
  }

  const recursionErr = checkRecursion(stripped);
  if (recursionErr) {
    return { ok: false, error: recursionErr.error, line: recursionErr.line, warnings: [] };
  }

  const warnings = [...forRes.warnings, ...collectPowWarnings(stripped)];
  return { ok: true, error: null, line: null, warnings };
}

/**
 * Extracts a 1-based user source line number from a WebGL shader info log,
 * adjusted for injected header lines.
 * @param {string} infoLog
 * @param {number} [headerLineOffset=0]
 * @returns {number | null}
 */
export function parseGlslInfoLogLine(infoLog, headerLineOffset = 0) {
  if (typeof infoLog !== 'string' || infoLog.length === 0) return null;
  const match =
    /ERROR:\s*\d+:(\d+)/i.exec(infoLog) ||
    /\b\d+\s*\(\s*(\d+)\s*\)/.exec(infoLog) ||
    /\b\d+:(\d+)\s*[:(]/.exec(infoLog) ||
    /\bline\s+(\d+)/i.exec(infoLog);
  if (!match) return null;
  const rawLine = Number.parseInt(match[1], 10);
  if (!Number.isFinite(rawLine) || rawLine < 1) return null;
  const offset = Number.isFinite(headerLineOffset) ? Math.max(0, Math.floor(headerLineOffset)) : 0;
  return Math.max(1, rawLine - offset);
}

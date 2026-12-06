/* Мини-интерпретатор Python для интерактивного задания 16.
   Поддерживает базовое подмножество: переменные, арифметику, списки,
   for/while, if/elif/else, print и основные встроенные функции.
   Полноценный Python в браузере без внешних библиотек невозможен. */
(function () {
  'use strict';

  const MAX_STEPS = 300000;
  const MAX_RANGE = 100000;
  const MAX_OUTPUT = 30000;

  function PyError(message, line, kind) {
    this.name = 'PyError';
    this.message = message;
    this.line = line == null ? null : line;
    this.kind = kind || 'runtime';
  }
  PyError.prototype = Object.create(Error.prototype);
  PyError.prototype.constructor = PyError;

  function syntax(message, line) {
    return new PyError(message, line, 'syntax');
  }

  function runtime(message, line) {
    return new PyError(message, line, 'runtime');
  }

  /* ── Лексер выражений ─────────────────────────────────────── */
  function tokenizeExpr(src, line) {
    const tokens = [];
    let i = 0;

    while (i < src.length) {
      const ch = src[i];

      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if (ch === '#') break;

      if (/[0-9]/.test(ch)) {
        let j = i;
        while (j < src.length && /[0-9.]/.test(src[j])) j++;
        const text = src.slice(i, j);
        if ((text.match(/\./g) || []).length > 1) {
          throw syntax('Некорректное число: ' + text, line);
        }
        tokens.push({ type: 'number', value: Number(text) });
        i = j;
        continue;
      }

      if (ch === '"' || ch === "'") {
        const quote = ch;
        let j = i + 1;
        let value = '';
        let closed = false;
        const escapes = { n: '\n', t: '\t', r: '\r', '\\': '\\', '"': '"', "'": "'" };

        while (j < src.length) {
          const c = src[j];
          if (c === '\\') {
            const next = src[j + 1];
            value += escapes[next] !== undefined ? escapes[next] : next;
            j += 2;
            continue;
          }
          if (c === quote) {
            closed = true;
            j++;
            break;
          }
          value += c;
          j++;
        }
        if (!closed) throw syntax('Незакрытая строка', line);
        tokens.push({ type: 'string', value });
        i = j;
        continue;
      }

      if (/[A-Za-zА-Яа-я_]/.test(ch)) {
        let j = i + 1;
        while (j < src.length && /[A-Za-zА-Яа-я0-9_]/.test(src[j])) j++;
        tokens.push({ type: 'name', value: src.slice(i, j) });
        i = j;
        continue;
      }

      const two = src.slice(i, i + 2);
      if (['==', '!=', '<=', '>=', '//', '**'].includes(two)) {
        tokens.push({ type: 'op', value: two });
        i += 2;
        continue;
      }

      if ('+-*/%<>()[],:.='.includes(ch)) {
        tokens.push({ type: 'op', value: ch });
        i++;
        continue;
      }

      throw syntax('Непонятный символ: ' + ch, line);
    }

    tokens.push({ type: 'eof', value: '' });
    return tokens;
  }

  /* ── Парсер выражений ─────────────────────────────────────── */
  function parseExprTokens(tokens, line) {
    let pos = 0;

    function peek() { return tokens[pos]; }
    function next() { return tokens[pos++]; }

    function matchOp(value) {
      if (peek().type === 'op' && peek().value === value) {
        pos++;
        return true;
      }
      return false;
    }

    function matchName(value) {
      if (peek().type === 'name' && peek().value === value) {
        pos++;
        return true;
      }
      return false;
    }

    function parseOr() {
      let node = parseAnd();
      while (matchName('or')) {
        node = { type: 'or', left: node, right: parseAnd() };
      }
      return node;
    }

    function parseAnd() {
      let node = parseNot();
      while (matchName('and')) {
        node = { type: 'and', left: node, right: parseNot() };
      }
      return node;
    }

    function parseNot() {
      if (matchName('not')) return { type: 'not', operand: parseNot() };
      return parseComparison();
    }

    function parseComparison() {
      const left = parseAdd();
      const ops = [];
      const rights = [];

      while (true) {
        const t = peek();
        if (t.type === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(t.value)) {
          next();
          ops.push(t.value);
          rights.push(parseAdd());
        } else if (t.type === 'name' && t.value === 'in') {
          next();
          ops.push('in');
          rights.push(parseAdd());
        } else if (
          t.type === 'name' && t.value === 'not' &&
          tokens[pos + 1] && tokens[pos + 1].type === 'name' && tokens[pos + 1].value === 'in'
        ) {
          pos += 2;
          ops.push('not in');
          rights.push(parseAdd());
        } else {
          break;
        }
      }

      if (!ops.length) return left;
      return { type: 'compare', left, ops, rights };
    }

    function parseAdd() {
      let node = parseMul();
      while (true) {
        if (matchOp('+')) node = { type: 'bin', op: '+', left: node, right: parseMul() };
        else if (matchOp('-')) node = { type: 'bin', op: '-', left: node, right: parseMul() };
        else break;
      }
      return node;
    }

    function parseMul() {
      let node = parseUnary();
      while (true) {
        if (matchOp('*')) node = { type: 'bin', op: '*', left: node, right: parseUnary() };
        else if (matchOp('/')) node = { type: 'bin', op: '/', left: node, right: parseUnary() };
        else if (matchOp('//')) node = { type: 'bin', op: '//', left: node, right: parseUnary() };
        else if (matchOp('%')) node = { type: 'bin', op: '%', left: node, right: parseUnary() };
        else break;
      }
      return node;
    }

    function parseUnary() {
      if (matchOp('-')) return { type: 'unary', op: '-', operand: parseUnary() };
      if (matchOp('+')) return { type: 'unary', op: '+', operand: parseUnary() };
      if (matchName('not')) return { type: 'not', operand: parseUnary() };
      return parsePower();
    }

    function parsePower() {
      const base = parseAtom();
      if (matchOp('**')) {
        return { type: 'bin', op: '**', left: base, right: parseUnary() };
      }
      return base;
    }

    function parseAtom() {
      const t = next();
      let node;

      if (t.type === 'number' || t.type === 'string') {
        node = { type: 'literal', value: t.value };
      } else if (t.type === 'name') {
        if (t.value === 'True') node = { type: 'literal', value: true };
        else if (t.value === 'False') node = { type: 'literal', value: false };
        else if (t.value === 'None') node = { type: 'literal', value: null };
        else node = { type: 'name', name: t.value };
      } else if (t.type === 'op' && t.value === '(') {
        node = parseOr();
        if (!matchOp(')')) throw syntax('Ожидается ")"', line);
        return node;
      } else if (t.type === 'op' && t.value === '[') {
        const items = [];
        if (!matchOp(']')) {
          do {
            items.push(parseOr());
          } while (matchOp(','));
          if (!matchOp(']')) throw syntax('Ожидается "]"', line);
        }
        return { type: 'list', items };
      } else {
        throw syntax('Неожиданный элемент: ' + (t.value || 'конец выражения'), line);
      }

      while (true) {
        if (matchOp('(')) {
          const args = [];
          if (!matchOp(')')) {
            do {
              args.push(parseOr());
            } while (matchOp(','));
            if (!matchOp(')')) throw syntax('Ожидается ")"', line);
          }
          node = { type: 'call', callee: node, args };
        } else if (matchOp('[')) {
          const index = parseOr();
          if (!matchOp(']')) throw syntax('Ожидается "]"', line);
          node = { type: 'index', object: node, index };
        } else {
          break;
        }
      }

      return node;
    }

    const result = parseOr();
    if (peek().type !== 'eof') {
      throw syntax('Лишний текст: ' + peek().value, line);
    }
    return result;
  }

  function parseExprText(text, line) {
    try {
      return parseExprTokens(tokenizeExpr(text, line), line);
    } catch (e) {
      if (e instanceof PyError && e.line == null) e.line = line;
      throw e;
    }
  }

  /* ── Разбор программы по строкам и отступам ───────────────── */
  function stripComment(line) {
    let quote = null;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quote) {
        if (ch === '\\') {
          i++;
          continue;
        }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '#') return line.slice(0, i);
    }
    return line;
  }

  function preprocess(code) {
    const raw = String(code == null ? '' : code).replace(/\r\n?/g, '\n').split('\n');
    const lines = [];

    raw.forEach((rawLine, index) => {
      const withoutComment = stripComment(rawLine);
      if (!withoutComment.trim()) return;

      const indentText = withoutComment.match(/^[ \t]*/)[0];
      let indent = 0;
      for (const ch of indentText) indent += ch === '\t' ? 4 : 1;

      const text = withoutComment.slice(indentText.length).replace(/\s+$/, '');
      lines.push({ text, indent, line: index + 1 });
    });

    return lines;
  }

  function splitTopLevelColon(text, line) {
    let quote = null;
    let depth = 0;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (ch === '\\') {
          i++;
          continue;
        }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') depth--;
      else if (ch === ':' && depth === 0) {
        return [text.slice(0, i), text.slice(i + 1)];
      }
    }

    throw syntax('Ожидается ":"', line);
  }

  function parseSimple(text, line) {
    const t = text.trim();

    if (t === 'break') return { type: 'break', line };
    if (t === 'continue') return { type: 'continue', line };
    if (t === 'pass') return { type: 'pass', line };

    const assign = t.match(
      /^([A-Za-zА-Яа-я_][A-Za-zА-Яа-я0-9_]*)\s*(\*\*=|\/\/=|\+=|-=|\*=|\/=|%=|=)\s*(.+)$/
    );

    if (assign) {
      const name = assign[1];
      const op = assign[2];
      const exprText = assign[3].trim();
      if (!exprText) throw syntax('Пустое выражение', line);
      return {
        type: 'assign',
        name,
        op,
        expr: parseExprText(exprText, line),
        line
      };
    }

    if (/^(for|while|if|elif|else)\b/.test(t)) {
      throw syntax('Блочную конструкцию нельзя записать в одну строку без тела', line);
    }

    return { type: 'expr', expr: parseExprText(t, line), line };
  }

  function parseBody(lines, start, parentIndent, inline, lineNo) {
    if (inline && inline.trim()) {
      return { body: [parseSimple(inline.trim(), lineNo)], next: start };
    }

    if (start >= lines.length || lines[start].indent <= parentIndent) {
      throw syntax('Ожидается блок с отступом', lineNo);
    }

    const block = parseBlock(lines, start, lines[start].indent);
    return { body: block.statements, next: block.index };
  }

  function parseStatement(lines, i) {
    const line = lines[i];
    const text = line.text;

    if (/^if\b/.test(text)) {
      const branches = [];
      let current = i;

      const first = splitTopLevelColon(lines[current].text, lines[current].line);
      const conditionText = first[0].replace(/^if\b/, '').trim();
      if (!conditionText) throw syntax('Пустое условие', lines[current].line);

      const firstBody = parseBody(lines, current + 1, lines[current].indent, first[1], lines[current].line);
      branches.push({
        condition: parseExprText(conditionText, lines[current].line),
        body: firstBody.body
      });
      current = firstBody.next;

      while (current < lines.length && lines[current].indent === line.indent) {
        const currentText = lines[current].text;

        if (/^elif\b/.test(currentText)) {
          const parts = splitTopLevelColon(currentText, lines[current].line);
          const elifCondition = parts[0].replace(/^elif\b/, '').trim();
          if (!elifCondition) throw syntax('Пустое условие', lines[current].line);

          const elifBody = parseBody(lines, current + 1, lines[current].indent, parts[1], lines[current].line);
          branches.push({
            condition: parseExprText(elifCondition, lines[current].line),
            body: elifBody.body
          });
          current = elifBody.next;
          continue;
        }

        if (/^else\b/.test(currentText)) {
          const parts = splitTopLevelColon(currentText, lines[current].line);
          if (parts[0].trim() !== 'else') throw syntax('Неверная запись else', lines[current].line);

          const elseBody = parseBody(lines, current + 1, lines[current].indent, parts[1], lines[current].line);
          return {
            statement: { type: 'if', branches, elseBody: elseBody.body, line: line.line },
            next: elseBody.next
          };
        }

        break;
      }

      return {
        statement: { type: 'if', branches, elseBody: null, line: line.line },
        next: current
      };
    }

    if (/^for\b/.test(text)) {
      const parts = splitTopLevelColon(text, line.line);
      const match = parts[0].match(
        /^for\s+([A-Za-zА-Яа-я_][A-Za-zА-Яа-я0-9_]*)\s+in\s+(.+)$/
      );
      if (!match) throw syntax('Ожидается: for имя in ...:', line.line);

      const body = parseBody(lines, i + 1, line.indent, parts[1], line.line);
      return {
        statement: {
          type: 'for',
          name: match[1],
          iterable: parseExprText(match[2], line.line),
          body: body.body,
          line: line.line
        },
        next: body.next
      };
    }

    if (/^while\b/.test(text)) {
      const parts = splitTopLevelColon(text, line.line);
      const condition = parts[0].replace(/^while\b/, '').trim();
      if (!condition) throw syntax('Пустое условие', line.line);

      const body = parseBody(lines, i + 1, line.indent, parts[1], line.line);
      return {
        statement: {
          type: 'while',
          condition: parseExprText(condition, line.line),
          body: body.body,
          line: line.line
        },
        next: body.next
      };
    }

    return { statement: parseSimple(text, line.line), next: i + 1 };
  }

  function parseBlock(lines, start, indent) {
    const statements = [];
    let i = start;

    while (i < lines.length) {
      const line = lines[i];
      if (line.indent < indent) break;
      if (line.indent > indent) throw syntax('Неожиданный отступ', line.line);

      const parsed = parseStatement(lines, i);
      statements.push(parsed.statement);
      i = parsed.next;
    }

    return { statements, index: i };
  }

  function parseProgram(code) {
    const lines = preprocess(code);
    if (!lines.length) return [];
    const result = parseBlock(lines, 0, lines[0].indent);
    if (result.index < lines.length) {
      throw syntax('Неожиданный отступ', lines[result.index].line);
    }
    return result.statements;
  }

  /* ── Значения и преобразования ────────────────────────────── */
  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function typeName(value) {
    if (value === null) return 'None';
    if (Array.isArray(value)) return 'список';
    if (value && value.__range) return 'range';
    if (typeof value === 'number') return 'число';
    if (typeof value === 'string') return 'строка';
    if (typeof value === 'boolean') return 'логическое значение';
    return 'объект';
  }

  function pyStr(value) {
    if (value === null) return 'None';
    if (value === true) return 'True';
    if (value === false) return 'False';
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return '[' + value.map(pyRepr).join(', ') + ']';
    if (value && value.__range) return 'range(' + value.start + ', ' + value.stop + ', ' + value.step + ')';
    return String(value);
  }

  function pyRepr(value) {
    if (typeof value === 'string') {
      return "'" + value.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
    }
    return pyStr(value);
  }

  function truthy(value) {
    if (value === null || value === false) return false;
    if (value === true) return true;
    if (typeof value === 'number') return value !== 0;
    if (typeof value === 'string') return value.length > 0;
    if (Array.isArray(value)) return value.length > 0;
    return true;
  }

  function asNumber(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'boolean') return value ? 1 : 0;
    return null;
  }

  function pyEqual(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        if (!pyEqual(a[i], b[i])) return false;
      }
      return true;
    }
    if (typeof a === 'number' || typeof a === 'boolean') {
      const na = asNumber(a);
      const nb = asNumber(b);
      if (nb !== null) return na === nb;
    }
    return a === b;
  }

  function iterValues(value, ctx) {
    if (Array.isArray(value)) return value.slice();
    if (typeof value === 'string') return Array.from(value);

    if (value && value.__range) {
      const result = [];
      const step = value.step;
      if (step > 0) {
        for (let i = value.start; i < value.stop; i += step) {
          result.push(i);
          if (result.length > MAX_RANGE) {
            throw runtime('Слишком большой range — уменьшите количество повторений', ctx.line);
          }
        }
      } else {
        for (let i = value.start; i > value.stop; i += step) {
          result.push(i);
          if (result.length > MAX_RANGE) {
            throw runtime('Слишком большой range — уменьшите количество повторений', ctx.line);
          }
        }
      }
      return result;
    }

    throw runtime('Объект типа «' + typeName(value) + '» нельзя перебрать в цикле', ctx.line);
  }

  function rangeLength(value) {
    if (value.step > 0) {
      if (value.start >= value.stop) return 0;
      return Math.floor((value.stop - value.start - 1) / value.step) + 1;
    }
    if (value.start <= value.stop) return 0;
    return Math.floor((value.start - value.stop - 1) / (-value.step)) + 1;
  }

  function pyAdd(a, b, ctx) {
    if (typeof a === 'string' && typeof b === 'string') return a + b;
    if (Array.isArray(a) && Array.isArray(b)) return a.concat(b);
    const na = asNumber(a);
    const nb = asNumber(b);
    if (na !== null && nb !== null) return na + nb;
    throw runtime('Нельзя сложить ' + typeName(a) + ' и ' + typeName(b), ctx.line);
  }

  function pyMul(a, b, ctx) {
    if (typeof a === 'string' && typeof asNumber(b) === 'number') {
      return a.repeat(Math.max(0, Math.trunc(asNumber(b))));
    }
    if (typeof b === 'string' && typeof asNumber(a) === 'number') {
      return b.repeat(Math.max(0, Math.trunc(asNumber(a))));
    }
    if (Array.isArray(a) && typeof asNumber(b) === 'number') {
      const result = [];
      const count = Math.max(0, Math.trunc(asNumber(b)));
      for (let i = 0; i < count; i++) result.push.apply(result, a);
      return result;
    }
    if (Array.isArray(b) && typeof asNumber(a) === 'number') {
      return pyMul(b, a, ctx);
    }
    const na = asNumber(a);
    const nb = asNumber(b);
    if (na !== null && nb !== null) return na * nb;
    throw runtime('Нельзя умножить ' + typeName(a) + ' на ' + typeName(b), ctx.line);
  }

  function pyDiv(a, b, ctx) {
    const na = asNumber(a);
    const nb = asNumber(b);
    if (na === null || nb === null) {
      throw runtime('Деление возможно только для чисел', ctx.line);
    }
    if (nb === 0) throw runtime('Деление на ноль', ctx.line);
    return na / nb;
  }

  function pyFloorDiv(a, b, ctx) {
    const na = asNumber(a);
    const nb = asNumber(b);
    if (na === null || nb === null) {
      throw runtime('Целочисленное деление возможно только для чисел', ctx.line);
    }
    if (nb === 0) throw runtime('Деление на ноль', ctx.line);
    return Math.floor(na / nb);
  }

  function pyMod(a, b, ctx) {
    const na = asNumber(a);
    const nb = asNumber(b);
    if (na === null || nb === null) {
      throw runtime('Остаток можно найти только у чисел', ctx.line);
    }
    if (nb === 0) throw runtime('Деление на ноль', ctx.line);
    let result = na % nb;
    if (result !== 0 && (result < 0) !== (nb < 0)) result += nb;
    return result;
  }

  function pyPow(a, b, ctx) {
    const na = asNumber(a);
    const nb = asNumber(b);
    if (na === null || nb === null) {
      throw runtime('Возведение в степень возможно только для чисел', ctx.line);
    }
    const result = Math.pow(na, nb);
    if (!isFinite(result)) throw runtime('Слишком большое число', ctx.line);
    return result;
  }

  function applyBinary(op, a, b, ctx) {
    switch (op) {
      case '+': return pyAdd(a, b, ctx);
      case '-': {
        const na = asNumber(a);
        const nb = asNumber(b);
        if (na === null || nb === null) throw runtime('Вычитание возможно только для чисел', ctx.line);
        return na - nb;
      }
      case '*': return pyMul(a, b, ctx);
      case '/': return pyDiv(a, b, ctx);
      case '//': return pyFloorDiv(a, b, ctx);
      case '%': return pyMod(a, b, ctx);
      case '**': return pyPow(a, b, ctx);
      default: throw runtime('Неизвестная операция ' + op, ctx.line);
    }
  }

  function compareValues(op, a, b, ctx) {
    if (op === '==') return pyEqual(a, b);
    if (op === '!=') return !pyEqual(a, b);

    if (op === 'in' || op === 'not in') {
      let found;
      if (Array.isArray(b)) {
        found = b.some(function (item) { return pyEqual(item, a); });
      } else if (typeof b === 'string') {
        if (typeof a !== 'string') throw runtime('Искать в строке можно только строку', ctx.line);
        found = b.indexOf(a) !== -1;
      } else if (b && b.__range) {
        const values = iterValues(b, ctx);
        found = values.some(function (item) { return pyEqual(item, a); });
      } else {
        throw runtime('Операция in не поддерживается для ' + typeName(b), ctx.line);
      }
      return op === 'in' ? found : !found;
    }

    const na = asNumber(a);
    const nb = asNumber(b);
    let left;
    let right;

    if (na !== null && nb !== null) {
      left = na;
      right = nb;
    } else if (typeof a === 'string' && typeof b === 'string') {
      left = a;
      right = b;
    } else {
      throw runtime('Нельзя сравнить ' + typeName(a) + ' и ' + typeName(b), ctx.line);
    }

    switch (op) {
      case '<': return left < right;
      case '<=': return left <= right;
      case '>': return left > right;
      case '>=': return left >= right;
      default: throw runtime('Неизвестное сравнение ' + op, ctx.line);
    }
  }

  function indexValue(object, index, ctx) {
    const number = asNumber(index);
    if (number === null || !Number.isInteger(number)) {
      throw runtime('Индекс должен быть целым числом', ctx.line);
    }

    if (Array.isArray(object) || typeof object === 'string') {
      let position = number;
      if (position < 0) position += object.length;
      if (position < 0 || position >= object.length) {
        throw runtime('Индекс ' + number + ' вне диапазона', ctx.line);
      }
      return object[position];
    }

    throw runtime('Индексы можно брать у списка или строки', ctx.line);
  }

  /* ── Встроенные функции ───────────────────────────────────── */
  function checkArgs(name, args, min, max, ctx) {
    if (args.length < min || args.length > max) {
      const expected = min === max ? String(min) : min + '–' + max;
      throw runtime('Функция ' + name + '() ожидает ' + expected + ' аргумент(ов)', ctx.line);
    }
  }

  function toInteger(value, ctx) {
    const number = asNumber(value);
    if (number === null || !Number.isInteger(number)) {
      throw runtime('Ожидается целое число', ctx.line);
    }
    return number;
  }

  const BUILTINS = {
    print: function (args, ctx) {
      const line = args.map(pyStr).join(' ');
      ctx.outputSize += line.length + 1;
      if (ctx.outputSize > MAX_OUTPUT) {
        throw runtime('Слишком много вывода — программа выводит бесконечно?', ctx.line);
      }
      ctx.output.push(line);
      return null;
    },

    range: function (args, ctx) {
      checkArgs('range', args, 1, 3, ctx);
      let start = 0;
      let stop;
      let step = 1;

      if (args.length === 1) {
        stop = toInteger(args[0], ctx);
      } else {
        start = toInteger(args[0], ctx);
        stop = toInteger(args[1], ctx);
        if (args.length === 3) step = toInteger(args[2], ctx);
      }

      if (step === 0) throw runtime('Шаг range() не может быть нулём', ctx.line);
      return { __range: true, start: start, stop: stop, step: step };
    },

    len: function (args, ctx) {
      checkArgs('len', args, 1, 1, ctx);
      const value = args[0];
      if (Array.isArray(value) || typeof value === 'string') return value.length;
      if (value && value.__range) return rangeLength(value);
      throw runtime('len() не работает для ' + typeName(value), ctx.line);
    },

    sum: function (args, ctx) {
      checkArgs('sum', args, 1, 1, ctx);
      const values = iterValues(args[0], ctx);
      let total = 0;
      values.forEach(function (value) {
        const number = asNumber(value);
        if (number === null) throw runtime('sum() работает только с числами', ctx.line);
        total += number;
      });
      return total;
    },

    min: function (args, ctx) {
      const values = args.length === 1 ? iterValues(args[0], ctx) : args;
      if (!values.length) throw runtime('min() от пустой последовательности', ctx.line);
      let best = values[0];
      for (let i = 1; i < values.length; i++) {
        if (compareValues('<', values[i], best, ctx)) best = values[i];
      }
      return best;
    },

    max: function (args, ctx) {
      const values = args.length === 1 ? iterValues(args[0], ctx) : args;
      if (!values.length) throw runtime('max() от пустой последовательности', ctx.line);
      let best = values[0];
      for (let i = 1; i < values.length; i++) {
        if (compareValues('>', values[i], best, ctx)) best = values[i];
      }
      return best;
    },

    abs: function (args, ctx) {
      checkArgs('abs', args, 1, 1, ctx);
      const number = asNumber(args[0]);
      if (number === null) throw runtime('abs() работает только с числами', ctx.line);
      return Math.abs(number);
    },

    int: function (args, ctx) {
      checkArgs('int', args, 1, 1, ctx);
      const value = args[0];
      if (typeof value === 'number') return Math.trunc(value);
      if (typeof value === 'boolean') return value ? 1 : 0;
      if (typeof value === 'string') {
        const text = value.trim();
        if (!/^[+-]?\d+$/.test(text)) {
          throw runtime('Нельзя преобразовать «' + value + '» в целое число', ctx.line);
        }
        return parseInt(text, 10);
      }
      throw runtime('Нельзя преобразовать ' + typeName(value) + ' в целое число', ctx.line);
    },

    float: function (args, ctx) {
      checkArgs('float', args, 1, 1, ctx);
      const value = args[0];
      if (typeof value === 'number') return value;
      if (typeof value === 'boolean') return value ? 1 : 0;
      if (typeof value === 'string') {
        const number = Number(value.trim().replace(',', '.'));
        if (value.trim() === '' || !isFinite(number)) {
          throw runtime('Нельзя преобразовать «' + value + '» в число', ctx.line);
        }
        return number;
      }
      throw runtime('Нельзя преобразовать ' + typeName(value) + ' в число', ctx.line);
    },

    str: function (args, ctx) {
      checkArgs('str', args, 1, 1, ctx);
      return pyStr(args[0]);
    },

    bool: function (args, ctx) {
      checkArgs('bool', args, 1, 1, ctx);
      return truthy(args[0]);
    },

    round: function (args, ctx) {
      checkArgs('round', args, 1, 2, ctx);
      const number = asNumber(args[0]);
      if (number === null) throw runtime('round() работает только с числами', ctx.line);

      if (args.length === 2) {
        const digits = toInteger(args[1], ctx);
        const factor = Math.pow(10, digits);
        const scaled = number * factor;
        const rounded = Math.round(scaled);
        return rounded / factor;
      }

      const floor = Math.floor(number);
      const fraction = number - floor;
      if (fraction === 0.5) return floor % 2 === 0 ? floor : floor + 1;
      return Math.round(number);
    },

    sorted: function (args, ctx) {
      checkArgs('sorted', args, 1, 1, ctx);
      const values = iterValues(args[0], ctx);
      values.sort(function (a, b) {
        if (compareValues('<', a, b, ctx)) return -1;
        if (compareValues('>', a, b, ctx)) return 1;
        return 0;
      });
      return values;
    },

    list: function (args, ctx) {
      checkArgs('list', args, 0, 1, ctx);
      if (!args.length) return [];
      return iterValues(args[0], ctx);
    },

    reversed: function (args, ctx) {
      checkArgs('reversed', args, 1, 1, ctx);
      return iterValues(args[0], ctx).reverse();
    },

    enumerate: function (args, ctx) {
      checkArgs('enumerate', args, 1, 2, ctx);
      const values = iterValues(args[0], ctx);
      const start = args.length === 2 ? toInteger(args[1], ctx) : 0;
      return values.map(function (value, index) { return [start + index, value]; });
    },

    chr: function (args, ctx) {
      checkArgs('chr', args, 1, 1, ctx);
      const code = toInteger(args[0], ctx);
      if (code < 0 || code > 0x10ffff) throw runtime('Недопустимый код символа', ctx.line);
      return String.fromCodePoint(code);
    },

    ord: function (args, ctx) {
      checkArgs('ord', args, 1, 1, ctx);
      const value = args[0];
      if (typeof value !== 'string' || value.length !== 1) {
        throw runtime('ord() ожидает строку из одного символа', ctx.line);
      }
      return value.codePointAt(0);
    }
  };

  /* ── Исполнение ───────────────────────────────────────────── */
  function tick(ctx, line) {
    ctx.steps += 1;
    if (ctx.steps > MAX_STEPS) {
      throw runtime('Программа выполняется слишком долго — проверьте циклы', line);
    }
  }

  function lookup(env, name, ctx) {
    if (hasOwn(env, name)) return env[name];
    throw runtime('Имя «' + name + '» не определено', ctx.line);
  }

  function evalNode(node, env, ctx) {
    tick(ctx, ctx.line);

    switch (node.type) {
      case 'literal':
        return node.value;

      case 'name':
        return lookup(env, node.name, ctx);

      case 'list':
        return node.items.map(function (item) { return evalNode(item, env, ctx); });

      case 'unary': {
        const value = evalNode(node.operand, env, ctx);
        if (node.op === '-') {
          const number = asNumber(value);
          if (number === null) throw runtime('Унарный минус работает только с числами', ctx.line);
          return -number;
        }
        return value;
      }

      case 'not':
        return !truthy(evalNode(node.operand, env, ctx));

      case 'and': {
        const left = evalNode(node.left, env, ctx);
        if (!truthy(left)) return left;
        return evalNode(node.right, env, ctx);
      }

      case 'or': {
        const left = evalNode(node.left, env, ctx);
        if (truthy(left)) return left;
        return evalNode(node.right, env, ctx);
      }

      case 'bin': {
        const left = evalNode(node.left, env, ctx);
        const right = evalNode(node.right, env, ctx);
        return applyBinary(node.op, left, right, ctx);
      }

      case 'compare': {
        let left = evalNode(node.left, env, ctx);
        for (let i = 0; i < node.ops.length; i++) {
          const right = evalNode(node.rights[i], env, ctx);
          if (!compareValues(node.ops[i], left, right, ctx)) return false;
          left = right;
        }
        return true;
      }

      case 'index': {
        const object = evalNode(node.object, env, ctx);
        const index = evalNode(node.index, env, ctx);
        return indexValue(object, index, ctx);
      }

      case 'call': {
        const args = node.args.map(function (arg) { return evalNode(arg, env, ctx); });

        if (node.callee.type !== 'name') {
          throw runtime('Можно вызывать только встроенные функции', ctx.line);
        }

        const name = node.callee.name;
        if (hasOwn(env, name)) {
          throw runtime('Вызов собственных функций пока не поддерживается', ctx.line);
        }

        const builtin = BUILTINS[name];
        if (!builtin) throw runtime('Функция «' + name + '» не найдена', ctx.line);
        return builtin(args, ctx);
      }

      default:
        throw runtime('Неизвестное выражение', ctx.line);
    }
  }

  function execBlock(statements, env, ctx) {
    for (let i = 0; i < statements.length; i++) {
      execStatement(statements[i], env, ctx);
    }
  }

  function execStatement(node, env, ctx) {
    ctx.line = node.line == null ? ctx.line : node.line;
    tick(ctx, ctx.line);

    switch (node.type) {
      case 'expr':
        evalNode(node.expr, env, ctx);
        return;

      case 'assign': {
        let value = evalNode(node.expr, env, ctx);

        if (node.op !== '=') {
          const current = lookup(env, node.name, ctx);
          value = applyBinary(node.op.slice(0, -1), current, value, ctx);
        }

        env[node.name] = value;
        return;
      }

      case 'if': {
        for (let i = 0; i < node.branches.length; i++) {
          const branch = node.branches[i];
          if (truthy(evalNode(branch.condition, env, ctx))) {
            execBlock(branch.body, env, ctx);
            return;
          }
        }
        if (node.elseBody) execBlock(node.elseBody, env, ctx);
        return;
      }

      case 'while': {
        let iterations = 0;
        while (truthy(evalNode(node.condition, env, ctx))) {
          iterations += 1;
          if (iterations > MAX_RANGE) {
            throw runtime('Слишком много повторений — проверьте условие цикла', node.line);
          }
          try {
            execBlock(node.body, env, ctx);
          } catch (signal) {
            if (signal && signal.__signal === 'break') break;
            if (signal && signal.__signal === 'continue') continue;
            throw signal;
          }
        }
        return;
      }

      case 'for': {
        const iterable = evalNode(node.iterable, env, ctx);
        const values = iterValues(iterable, ctx);

        for (let i = 0; i < values.length; i++) {
          env[node.name] = values[i];
          try {
            execBlock(node.body, env, ctx);
          } catch (signal) {
            if (signal && signal.__signal === 'break') break;
            if (signal && signal.__signal === 'continue') continue;
            throw signal;
          }
        }
        return;
      }

      case 'break':
        throw { __signal: 'break', line: node.line };

      case 'continue':
        throw { __signal: 'continue', line: node.line };

      case 'pass':
        return;

      default:
        throw runtime('Неизвестная инструкция', node.line);
    }
  }

  function formatError(error) {
    const where = error.line == null ? '' : ' (строка ' + error.line + ')';
    const prefix = error.kind === 'syntax' ? 'Синтаксическая ошибка' : 'Ошибка выполнения';
    return prefix + where + ': ' + error.message;
  }

  function runPython(code) {
    const ctx = {
      steps: 0,
      line: 1,
      output: [],
      outputSize: 0
    };

    try {
      const program = parseProgram(code);
      execBlock(program, Object.create(null), ctx);
      return { ok: true, output: ctx.output.join('\n'), error: null, line: null, kind: null };
    } catch (error) {
      let pyError;

      if (error instanceof PyError) {
        pyError = error;
      } else if (error && error.__signal) {
        pyError = runtime('«' + error.__signal + '» можно использовать только внутри цикла', error.line);
      } else if (error instanceof RangeError) {
        pyError = runtime('Слишком глубокая или долгая операция', ctx.line);
      } else {
        pyError = runtime(error && error.message ? String(error.message) : 'Неизвестная ошибка', ctx.line);
      }

      return {
        ok: false,
        output: ctx.output.join('\n'),
        error: formatError(pyError),
        line: pyError.line,
        kind: pyError.kind
      };
    }
  }

  window.runPython = runPython;
})();

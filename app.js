const ALL_TASKS = TASKS.concat(FIPI_TASKS);

const state = {
  topic: 'all',
  pool: [],
  pos: 0,
  answered: 0,
  correct: 0,
  currentDone: false,
  code: {}
};

const els = {
  topics: document.getElementById('topics'),
  badge: document.getElementById('topicBadge'),
  counter: document.getElementById('counter'),
  progress: document.getElementById('progressBar'),
  question: document.getElementById('question'),
  questionHtml: document.getElementById('questionHtml'),
  code: document.getElementById('code'),
  codeWorkspace: document.getElementById('codeWorkspace'),
  options: document.getElementById('options'),
  form: document.getElementById('answerForm'),
  input: document.getElementById('answerInput'),
  checkBtn: document.getElementById('checkBtn'),
  feedback: document.getElementById('feedback'),
  nextBtn: document.getElementById('nextBtn'),
  solved: document.getElementById('statSolved'),
  right: document.getElementById('statRight'),
  accuracy: document.getElementById('statAccuracy'),
  reset: document.getElementById('resetBtn')
};

function shuffle(array) {
  const a = array.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function normalize(value) {
  const subs = '₀₁₂₃₄₅₆₇₈₉';
  return String(value)
    .toLowerCase()
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (ch) => String(subs.indexOf(ch)))
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/\\/g, '/');
}

function topicLabel(topic) {
  if (topic === 'all') return 'Все темы';
  if (topic === 'fipi') return 'Банк ФИПИ';
  return topic;
}

function buildTopics() {
  const topics = ['all', 'fipi', ...new Set(ALL_TASKS.map((t) => t.topic))];
  els.topics.innerHTML = '';
  topics.forEach((topic) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip' + (topic === state.topic ? ' active' : '');
    btn.textContent = topicLabel(topic);
    btn.addEventListener('click', () => {
      if (state.topic === topic) return;
      state.topic = topic;
      buildTopics();
      resetPool();
    });
    els.topics.appendChild(btn);
  });
}

function resetPool() {
  let source;
  if (state.topic === 'all') {
    source = ALL_TASKS;
  } else if (state.topic === 'fipi') {
    source = ALL_TASKS.filter((t) => t.fipi);
  } else {
    source = ALL_TASKS.filter((t) => t.topic === state.topic);
  }
  state.pool = shuffle(source);
  state.pos = 0;
  renderTask();
}

function currentTask() {
  return state.pool[state.pos];
}

function updateStats() {
  els.solved.textContent = state.answered;
  els.right.textContent = state.correct;
  const percent = state.answered ? Math.round((state.correct / state.answered) * 100) : 0;
  els.accuracy.textContent = percent + '%';
}

/* ── Задание 16: редактор кода и терминал ────────────────────── */
function usesEditor(task) {
  return !!task && (task.fipi === 16 || task.interactive === true);
}

function runProgram(code) {
  if (typeof window.runPython !== 'function') {
    return {
      ok: false,
      output: '',
      error: 'Интерпретатор Python не загружен. Обновите страницу.'
    };
  }
  return window.runPython(code);
}

function lastOutputLine(result) {
  if (!result || !result.ok) return '';
  const lines = String(result.output || '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  return lines.length ? lines[lines.length - 1] : '';
}

function codeAnswerCorrect(task, result) {
  if (!result || !result.ok) return false;
  const value = lastOutputLine(result);
  return !!value && task.answer.some((answer) => normalize(answer) === normalize(value));
}

function showProgramResult(terminal, result) {
  terminal.classList.remove('terminal-empty', 'terminal-error');

  if (!result.ok) {
    const prefix = result.output ? result.output + '\n' : '';
    terminal.textContent = prefix + (result.error || 'Ошибка выполнения');
    terminal.classList.add('terminal-error');
    return;
  }

  if (!result.output) {
    terminal.textContent = 'Программа завершилась без вывода.';
    terminal.classList.add('terminal-empty');
    return;
  }

  terminal.textContent = result.output;
}

function createCodeWorkspace(options) {
  const config = options || {};
  const wrap = document.createElement('div');
  wrap.className = 'code-workspace';

  const label = document.createElement('label');
  label.className = 'code-label';
  label.textContent = 'Ваш код на Python';

  const editor = document.createElement('textarea');
  editor.className = 'code-editor';
  editor.spellcheck = false;
  editor.autocomplete = 'off';
  editor.autocapitalize = 'off';
  editor.setAttribute('aria-label', 'Редактор кода на Python');
  editor.placeholder = '# Напишите программу на Python\n# Например:\n# s = 0\n# for x in [1, 2, 3]:\n#     s += x\n# print(s)';
  editor.value = config.value || '';

  label.htmlFor = 'code-editor-' + Math.random().toString(36).slice(2, 8);
  editor.id = label.htmlFor;

  const terminalHead = document.createElement('div');
  terminalHead.className = 'terminal-head';

  const terminalTitle = document.createElement('span');
  terminalTitle.textContent = 'Терминал';

  const terminalHint = document.createElement('span');
  terminalHint.className = 'terminal-hint';
  terminalHint.textContent = 'Ctrl+Enter — запустить';

  terminalHead.append(terminalTitle, terminalHint);

  const terminal = document.createElement('pre');
  terminal.className = 'terminal terminal-empty';
  terminal.setAttribute('aria-live', 'polite');
  terminal.textContent = config.terminalText || 'Здесь появится вывод программы.';

  const buttons = document.createElement('div');
  buttons.className = 'code-buttons';

  const runBtn = document.createElement('button');
  runBtn.type = 'button';
  runBtn.className = 'btn';
  runBtn.textContent = 'Запустить';

  let checkBtn = null;

  const notifyInput = () => {
    if (config.onInput) config.onInput(editor.value);
  };

  const run = () => {
    const result = runProgram(editor.value);
    showProgramResult(terminal, result);
    if (config.onRun) config.onRun(result);
    return result;
  };

  runBtn.addEventListener('click', run);

  buttons.appendChild(runBtn);

  if (config.onCheck) {
    checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'btn ghost';
    checkBtn.textContent = 'Проверить';
    checkBtn.addEventListener('click', () => {
      const result = run();
      config.onCheck(result);
    });
    buttons.appendChild(checkBtn);
  }

  editor.addEventListener('input', notifyInput);

  editor.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      editor.value = editor.value.slice(0, start) + '    ' + editor.value.slice(end);
      editor.selectionStart = editor.selectionEnd = start + 4;
      notifyInput();
      return;
    }

    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      run();
    }
  });

  wrap.append(label, editor, terminalHead, terminal, buttons);

  return { wrap, editor, terminal, runBtn, checkBtn, run };
}

function renderTask() {
  const task = currentTask();
  state.currentDone = false;

  els.badge.textContent = task.fipi
    ? `№${task.fipi} ФИПИ · ${task.topic}`
    : task.topic;
  els.counter.textContent = `Задание ${state.pos + 1} из ${state.pool.length}`;
  els.progress.style.width = `${((state.pos + 1) / state.pool.length) * 100}%`;

  if (task.html) {
    els.question.hidden = true;
    els.questionHtml.hidden = false;
    els.questionHtml.innerHTML = task.html;
  } else {
    els.question.hidden = false;
    els.questionHtml.hidden = true;
    els.questionHtml.innerHTML = '';
    els.question.textContent = task.q;
  }

  const editorTask = usesEditor(task);
  els.code.hidden = !task.code || editorTask;
  els.code.textContent = editorTask ? '' : (task.code || '');

  els.feedback.hidden = true;
  els.feedback.className = 'feedback';
  els.nextBtn.hidden = true;

  els.options.innerHTML = '';
  els.form.hidden = true;
  els.options.hidden = true;
  els.codeWorkspace.hidden = true;
  els.codeWorkspace.innerHTML = '';

  if (editorTask) {
    els.codeWorkspace.hidden = false;

    const panel = createCodeWorkspace({
      value: state.code[task.id] || '',
      terminalText: 'Нажмите «Запустить», чтобы увидеть вывод программы.',
      onInput: (value) => {
        state.code[task.id] = value;
      },
      onCheck: (result) => {
        if (state.currentDone) return;
        if (!result.ok) return;

        const isRight = codeAnswerCorrect(task, result);
        panel.editor.disabled = true;
        panel.runBtn.disabled = true;
        if (panel.checkBtn) panel.checkBtn.disabled = true;
        finish(task, isRight);
      }
    });

    els.codeWorkspace.appendChild(panel.wrap);
    panel.editor.focus();
    return;
  }

  if (task.options) {
    els.options.hidden = false;
    const letters = ['А', 'Б', 'В', 'Г', 'Д'];
    task.options.forEach((option, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option';
      btn.innerHTML = `<span class="letter">${letters[index]}</span><span class="option-text"></span>`;
      btn.querySelector('.option-text').textContent = option;
      btn.addEventListener('click', () => chooseOption(index, btn));
      els.options.appendChild(btn);
    });
  } else {
    els.form.hidden = false;
    els.input.value = '';
    els.input.disabled = false;
    els.checkBtn.disabled = false;
    els.input.focus();
  }
}

function chooseOption(index, btn) {
  if (state.currentDone) return;
  const task = currentTask();
  const buttons = [...els.options.querySelectorAll('.option')];
  buttons.forEach((b, i) => {
    b.disabled = true;
    if (i === task.correct) b.classList.add('correct');
  });
  if (index !== task.correct) btn.classList.add('wrong');
  finish(task, index === task.correct);
}

function submitAnswer(event) {
  event.preventDefault();
  if (state.currentDone) return;
  const task = currentTask();
  const value = els.input.value;
  if (!value.trim()) return;

  const isRight = task.answer.some((a) => normalize(a) === normalize(value));
  els.input.disabled = true;
  els.checkBtn.disabled = true;
  finish(task, isRight);
}

function finish(task, isRight) {
  state.currentDone = true;
  state.answered += 1;
  if (isRight) state.correct += 1;
  updateStats();

  els.feedback.hidden = false;
  els.feedback.classList.add(isRight ? 'ok' : 'bad');
  els.feedback.innerHTML = '';

  const title = document.createElement('div');
  title.className = 'feedback-title';
  title.textContent = isRight ? 'Верно!' : 'Неверно. Правильный ответ: ' + correctAnswerText(task);
  els.feedback.appendChild(title);

  const explain = document.createElement('div');
  explain.className = 'feedback-text';
  explain.textContent = task.explain;
  els.feedback.appendChild(explain);

  if (usesEditor(task) && task.code) {
    const refTitle = document.createElement('div');
    refTitle.className = 'feedback-code-title';
    refTitle.textContent = 'Пример решения:';

    const refCode = document.createElement('pre');
    refCode.className = 'code';
    refCode.textContent = task.code;

    els.feedback.append(refTitle, refCode);
  }

  els.nextBtn.hidden = false;
  els.nextBtn.focus();
}

function correctAnswerText(task) {
  if (task.options) return task.options[task.correct];
  return task.answer[0];
}

function nextTask() {
  state.pos += 1;
  if (state.pos >= state.pool.length) {
    state.pool = shuffle(state.pool);
    state.pos = 0;
  }
  renderTask();
}

els.form.addEventListener('submit', submitAnswer);
els.nextBtn.addEventListener('click', nextTask);
els.reset.addEventListener('click', () => {
  state.answered = 0;
  state.correct = 0;
  updateStats();
  resetPool();
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || els.nextBtn.hidden) return;

  const tag = event.target && event.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;

  event.preventDefault();
  nextTask();
});

/* ── Вкладки ─────────────────────────────────────────────────── */
const tabs = [...document.querySelectorAll('.tab')];
const views = {
  trainer: document.getElementById('trainerView'),
  exam: document.getElementById('examView'),
  reference: document.getElementById('referenceView')
};

const refEls = {
  list: document.getElementById('referenceList'),
  search: document.getElementById('refSearch'),
  count: document.getElementById('refCount'),
  empty: document.getElementById('refEmpty')
};

function stripHtml(html) {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
}

function plural(count, one, few, many) {
  const n10 = count % 10;
  const n100 = count % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

function renderReference(query = '') {
  const q = query.trim().toLowerCase();
  refEls.list.innerHTML = '';
  let found = 0;

  REFERENCE.forEach((topic) => {
    const sections = topic.sections.filter((section) => {
      if (!q) return true;
      const haystack = `${topic.title} ${section.title} ${stripHtml(section.html)}`.toLowerCase();
      return haystack.includes(q);
    });
    if (!sections.length) return;

    const topicEl = document.createElement('section');
    topicEl.className = 'ref-topic';

    const heading = document.createElement('h2');
    heading.className = 'ref-topic-title';
    heading.textContent = `${topic.icon} ${topic.title}`;
    topicEl.appendChild(heading);

    sections.forEach((section) => {
      const details = document.createElement('details');
      details.className = 'ref-section';
      details.open = true;

      const summary = document.createElement('summary');
      summary.textContent = section.title;
      details.appendChild(summary);

      const body = document.createElement('div');
      body.className = 'ref-body';
      body.innerHTML = section.html;
      details.appendChild(body);

      topicEl.appendChild(details);
      found += 1;
    });

    refEls.list.appendChild(topicEl);
  });

  refEls.empty.hidden = found > 0;
  refEls.count.textContent = found
    ? `${found} ${plural(found, 'раздел', 'раздела', 'разделов')}`
    : '';
}

function activateView(view) {
  tabs.forEach((tab) => {
    const active = tab.dataset.view === view;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  Object.entries(views).forEach(([name, el]) => {
    el.hidden = name !== view;
  });

  if (view === 'reference') {
    renderReference(refEls.search.value);
  }

  try {
    if (view === 'reference' || view === 'exam') {
      location.hash = view;
    } else if (location.hash) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  } catch (e) {
    /* file:// может запрещать замену истории — просто убираем хеш */
    if (view === 'trainer') {
      location.hash = '';
    }
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

tabs.forEach((tab) => {
  tab.addEventListener('click', () => activateView(tab.dataset.view));
});

refEls.search.addEventListener('input', () => renderReference(refEls.search.value));

/* ── Полный вариант ОГЭ ─────────────────────────────────────── */
const EXAM_MINUTES = 150;
const EXAM_TASK_COUNT = 16;

const exam = {
  started: false,
  finished: false,
  tasks: [],
  answers: {},
  code: {},
  pos: 0,
  startedAt: 0,
  endsAt: 0,
  timerId: null
};

const examEls = {
  start: document.getElementById('examStart'),
  startBtn: document.getElementById('examStartBtn'),
  play: document.getElementById('examPlay'),
  result: document.getElementById('examResult'),
  timer: document.getElementById('examTimer'),
  progress: document.getElementById('examProgress'),
  finishTop: document.getElementById('examFinishTop'),
  nav: document.getElementById('examNav'),
  card: document.getElementById('examCard'),
  prev: document.getElementById('examPrev'),
  next: document.getElementById('examNext')
};

function examPoints(task) {
  return task.points || FIPI_POINTS[task.fipi] || 1;
}

function isAnswered(task) {
  if (usesEditor(task)) {
    return String(exam.code[task.fipi] || '').trim() !== '';
  }

  const value = exam.answers[task.fipi];
  return value !== undefined && String(value).trim() !== '';
}

function isExamCorrect(task) {
  if (usesEditor(task)) {
    return codeAnswerCorrect(task, runProgram(exam.code[task.fipi] || ''));
  }

  const value = exam.answers[task.fipi];
  if (value === undefined || value === '') return false;
  if (task.options) return value === task.correct;
  return task.answer.some((a) => normalize(a) === normalize(value));
}

function makeExamVariant() {
  const picked = [];
  for (let n = 1; n <= EXAM_TASK_COUNT; n++) {
    const pool = FIPI_TASKS.filter((task) => task.fipi === n);
    if (!pool.length) {
      throw new Error('Нет заданий для №' + n);
    }
    picked.push(pool[Math.floor(Math.random() * pool.length)]);
  }
  return picked;
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function startExam() {
  exam.tasks = makeExamVariant();
  exam.answers = {};
  exam.code = {};
  exam.pos = 0;
  exam.started = true;
  exam.finished = false;
  exam.startedAt = Date.now();
  exam.endsAt = exam.startedAt + EXAM_MINUTES * 60 * 1000;

  examEls.start.hidden = true;
  examEls.result.hidden = true;
  examEls.result.innerHTML = '';
  examEls.play.hidden = false;
  examEls.timer.classList.remove('low');

  renderExamNav();
  renderExamTask();
  updateExamProgress();
  tickExam();

  clearInterval(exam.timerId);
  exam.timerId = setInterval(tickExam, 1000);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function tickExam() {
  if (!exam.started || exam.finished) return;
  const left = Math.max(0, Math.ceil((exam.endsAt - Date.now()) / 1000));
  examEls.timer.textContent = formatTime(left);
  examEls.timer.classList.toggle('low', left <= 300);
  if (left <= 0) {
    finishExam(true);
  }
}

function examGo(delta) {
  const next = exam.pos + delta;
  if (next < 0 || next >= exam.tasks.length) return;
  exam.pos = next;
  renderExamTask();
  renderExamNav();
}

function renderExamNav() {
  examEls.nav.innerHTML = '';
  exam.tasks.forEach((task, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'exam-nav-btn';
    btn.textContent = task.fipi;
    btn.classList.toggle('answered', isAnswered(task));
    btn.classList.toggle('current', index === exam.pos);
    btn.addEventListener('click', () => {
      exam.pos = index;
      renderExamTask();
      renderExamNav();
    });
    examEls.nav.appendChild(btn);
  });
}

function updateExamProgress() {
  const done = exam.tasks.filter(isAnswered).length;
  examEls.progress.textContent = `Отвечено ${done} из ${exam.tasks.length}`;
}

function renderExamTask() {
  const task = exam.tasks[exam.pos];
  if (!task) return;

  const card = examEls.card;
  card.innerHTML = '';

  const top = document.createElement('div');
  top.className = 'card-top';

  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = `Задание ${task.fipi}`;

  const points = document.createElement('span');
  points.className = 'counter';
  points.textContent = `${examPoints(task)} ${plural(examPoints(task), 'балл', 'балла', 'баллов')}`;

  top.append(badge, points);
  card.appendChild(top);

  if (task.html) {
    const body = document.createElement('div');
    body.className = 'question-html';
    body.innerHTML = task.html;
    card.appendChild(body);
  } else {
    const title = document.createElement('h2');
    title.className = 'question';
    title.textContent = task.q;
    card.appendChild(title);
  }

  if (task.code && !usesEditor(task)) {
    const code = document.createElement('pre');
    code.className = 'code';
    code.textContent = task.code;
    card.appendChild(code);
  }

  if (usesEditor(task)) {
    const panel = createCodeWorkspace({
      value: exam.code[task.fipi] || '',
      terminalText: 'Нажмите «Запустить», чтобы увидеть вывод программы. Проверка — после завершения варианта.',
      onInput: (value) => {
        exam.code[task.fipi] = value;
        updateExamProgress();
        renderExamNav();
      }
    });

    card.appendChild(panel.wrap);

    const hint = document.createElement('div');
    hint.className = 'exam-save';
    hint.textContent = 'Код сохраняется автоматически. Итоговый код будет проверен после завершения варианта.';
    card.appendChild(hint);
  } else if (task.options) {
    const wrap = document.createElement('div');
    wrap.className = 'options';
    const letters = ['А', 'Б', 'В', 'Г', 'Д'];

    task.options.forEach((option, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option';
      if (exam.answers[task.fipi] === index) {
        btn.classList.add('selected');
      }
      btn.innerHTML = `<span class="letter">${letters[index]}</span><span class="option-text"></span>`;
      btn.querySelector('.option-text').textContent = option;
      btn.addEventListener('click', () => {
        exam.answers[task.fipi] = index;
        [...wrap.querySelectorAll('.option')].forEach((item, i) => {
          item.classList.toggle('selected', i === index);
        });
        updateExamProgress();
        renderExamNav();
      });
      wrap.appendChild(btn);
    });

    card.appendChild(wrap);
  } else {
    const form = document.createElement('form');
    form.className = 'answer-row';
    form.addEventListener('submit', (event) => event.preventDefault());

    const input = document.createElement('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = 'Введите ответ';
    input.setAttribute('aria-label', 'Ответ');
    input.value = exam.answers[task.fipi] || '';
    input.addEventListener('input', () => {
      exam.answers[task.fipi] = input.value;
      updateExamProgress();
      renderExamNav();
    });

    form.appendChild(input);
    card.appendChild(form);

    const hint = document.createElement('div');
    hint.className = 'exam-save';
    hint.textContent = 'Ответ сохраняется автоматически. Проверка — после завершения варианта.';
    card.appendChild(hint);
  }

  examEls.prev.disabled = exam.pos === 0;
  examEls.next.disabled = exam.pos === exam.tasks.length - 1;
}

function finishExam(timeUp = false) {
  if (!exam.started || exam.finished) return;

  if (!timeUp) {
    const unanswered = exam.tasks.filter((task) => !isAnswered(task)).length;
    if (unanswered > 0) {
      const ok = confirm(
        `Без ответа: ${unanswered} ${plural(unanswered, 'задание', 'задания', 'заданий')}. Завершить вариант?`
      );
      if (!ok) return;
    }
  }

  exam.finished = true;
  exam.started = false;
  clearInterval(exam.timerId);
  exam.timerId = null;

  const elapsed = Math.min(
    EXAM_MINUTES * 60,
    Math.max(0, Math.floor((Date.now() - exam.startedAt) / 1000))
  );

  renderExamResult(elapsed, timeUp);
  examEls.play.hidden = true;
  examEls.result.hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderExamResult(elapsed, timeUp) {
  const maxScore = exam.tasks.reduce((sum, task) => sum + examPoints(task), 0);
  let score = 0;
  let rightCount = 0;

  const rows = exam.tasks.map((task) => {
    let ok;
    let codeResult = null;

    if (usesEditor(task)) {
      codeResult = runProgram(exam.code[task.fipi] || '');
      ok = codeAnswerCorrect(task, codeResult);
    } else {
      ok = isExamCorrect(task);
    }

    if (ok) {
      score += examPoints(task);
      rightCount += 1;
    }
    return { task, ok, codeResult };
  });

  const percent = maxScore ? Math.round((score / maxScore) * 100) : 0;

  examEls.result.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'exam-result-head';

  const scoreBox = document.createElement('div');
  scoreBox.className = 'exam-score';
  scoreBox.innerHTML = `<span class="score-value">${score}</span><span class="score-max">/ ${maxScore}</span>`;

  const meta = document.createElement('div');
  meta.className = 'exam-result-meta';
  const lines = [
    `Правильно: ${rightCount} из ${exam.tasks.length}`,
    `Первичный балл: ${score} из ${maxScore}`,
    `Время: ${formatTime(elapsed)}`,
    timeUp ? 'Время вышло — вариант завершён автоматически.' : `Процент выполнения: ${percent}%`
  ];
  lines.forEach((line) => {
    const p = document.createElement('p');
    p.textContent = line;
    meta.appendChild(p);
  });

  head.append(scoreBox, meta);
  examEls.result.appendChild(head);

  const note = document.createElement('div');
  note.className = 'ref-note';
  note.textContent =
    'Первичный балл можно сопоставить с отметкой по шкале, действующей в вашем регионе в 2026 году. ' +
    'Задания 13–15 в веб-версии проверяются по итоговому ответу, а задание 16 — запуском итогового кода.';
  examEls.result.appendChild(note);

  const title = document.createElement('h3');
  title.textContent = 'Результаты по заданиям';
  examEls.result.appendChild(title);

  const wrap = document.createElement('div');
  wrap.className = 'result-table-wrap';
  const table = document.createElement('table');
  table.className = 'result-table';

  const thead = document.createElement('thead');
  thead.innerHTML = '<tr><th>№</th><th>Тема</th><th>Ваш ответ</th><th>Верный ответ</th><th>Баллы</th></tr>';
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  rows.forEach(({ task, ok, codeResult }) => {
    const tr = document.createElement('tr');
    tr.className = ok ? 'row-ok' : 'row-bad';

    const answerValue = exam.answers[task.fipi];
    let userAnswer;

    if (usesEditor(task)) {
      userAnswer = codeResult && codeResult.ok
        ? (lastOutputLine(codeResult) || '—')
        : 'ошибка';
    } else {
      userAnswer = task.options
        ? (answerValue !== undefined && answerValue !== '' ? task.options[answerValue] : '—')
        : (answerValue || '—');
    }

    const cells = [
      task.fipi,
      task.topic,
      userAnswer,
      correctAnswerText(task),
      `${ok ? examPoints(task) : 0} / ${examPoints(task)}`
    ];

    cells.forEach((value) => {
      const td = document.createElement('td');
      td.textContent = value;
      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  wrap.appendChild(table);
  examEls.result.appendChild(wrap);

  const reviewTitle = document.createElement('h3');
  reviewTitle.textContent = 'Разбор заданий';
  examEls.result.appendChild(reviewTitle);

  rows.forEach(({ task, ok, codeResult }) => {
    const details = document.createElement('details');
    details.className = 'review-item';

    const summary = document.createElement('summary');
    summary.textContent = `Задание ${task.fipi} · ${task.topic} — ${ok ? 'верно' : 'ошибка'}`;
    details.appendChild(summary);

    const body = document.createElement('div');
    body.className = 'review-body';

    const explain = document.createElement('p');
    explain.textContent = task.explain;
    body.appendChild(explain);

    if (!ok) {
      const answer = document.createElement('p');
      answer.className = 'review-answer';
      answer.textContent = `Правильный ответ: ${correctAnswerText(task)}`;
      body.appendChild(answer);
    }

    if (usesEditor(task)) {
      const codeTitle = document.createElement('div');
      codeTitle.className = 'review-label';
      codeTitle.textContent = 'Ваш код:';
      const userCode = document.createElement('pre');
      userCode.className = 'code';
      userCode.textContent = exam.code[task.fipi] || '(код не введён)';

      const outputTitle = document.createElement('div');
      outputTitle.className = 'review-label';
      outputTitle.textContent = 'Вывод программы:';
      const output = document.createElement('pre');
      output.className = 'code';

      if (codeResult && codeResult.ok) {
        output.textContent = codeResult.output || '(программа ничего не вывела)';
      } else if (codeResult) {
        output.textContent = (codeResult.output ? codeResult.output + '\n' : '') + codeResult.error;
        output.classList.add('terminal-error');
      } else {
        output.textContent = '(программа не запускалась)';
      }

      body.append(codeTitle, userCode, outputTitle, output);

      if (task.code) {
        const refTitle = document.createElement('div');
        refTitle.className = 'review-label';
        refTitle.textContent = 'Пример решения:';
        const refCode = document.createElement('pre');
        refCode.className = 'code';
        refCode.textContent = task.code;
        body.append(refTitle, refCode);
      }
    } else if (task.code) {
      const code = document.createElement('pre');
      code.className = 'code';
      code.textContent = task.code;
      body.appendChild(code);
    }

    details.appendChild(body);
    examEls.result.appendChild(details);
  });

  const actions = document.createElement('div');
  actions.className = 'exam-actions';

  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'btn';
  again.textContent = 'Пройти новый вариант';
  again.addEventListener('click', startExam);

  const toTrainer = document.createElement('button');
  toTrainer.type = 'button';
  toTrainer.className = 'btn ghost';
  toTrainer.textContent = 'К тренажёру';
  toTrainer.addEventListener('click', () => activateView('trainer'));

  actions.append(again, toTrainer);
  examEls.result.appendChild(actions);
}

examEls.startBtn.addEventListener('click', startExam);
examEls.finishTop.addEventListener('click', () => finishExam(false));
examEls.prev.addEventListener('click', () => examGo(-1));
examEls.next.addEventListener('click', () => examGo(1));

buildTopics();
resetPool();
updateStats();

if (location.hash === '#reference') {
  activateView('reference');
} else if (location.hash === '#exam') {
  activateView('exam');
}

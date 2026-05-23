/**
 * Quiz Engine for Hebrew Civics Study App
 * Pure vanilla JavaScript, exposes only window.Quiz
 *
 * Inputs (read from globals):
 *   window.CIVICS_CONTENT.chapters: [{ id, title, icon, ... }]
 *   window.QUIZ_DATA.questions: [{ id, chapterId, question, options, correctIndex, explanation, difficulty }]
 *
 * Output:
 *   window.Quiz = { renderChapterQuiz(el, chapterId), renderFinalTest(el) }
 */
(function () {
  'use strict';

  // ---------- Config ----------
  const DEFAULT_CHAPTER_QUESTION_CAP = 15;
  const FINAL_TEST_SIZE = 20;

  // ---------- Storage keys ----------
  const KEY_CHAPTER_BEST = (id) => `quiz-best-${id}`;
  const KEY_CHAPTER_LAST = (id) => `quiz-last-${id}`;
  const KEY_FINAL_BEST = 'final-test-best';
  const KEY_FINAL_HISTORY = 'final-test-history';

  // ---------- Helpers ----------
  const shuffleInPlace = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const safeGetAllQuestions = () => {
    const data = window.QUIZ_DATA;
    if (!data || !Array.isArray(data.questions)) return null;
    return data.questions;
  };

  const getChapters = () => {
    const c = window.CIVICS_CONTENT;
    if (!c || !Array.isArray(c.chapters)) return [];
    return c.chapters;
  };

  const filterByChapter = (questions, chapterId) =>
    questions.filter((q) => q && q.chapterId === chapterId);

  /**
   * Stratified sample: try to pick roughly n/k from each chapter.
   * Redistributes leftovers when a chapter has fewer questions.
   */
  const stratifiedSample = (questions, n) => {
    const chapters = getChapters();
    const k = Math.max(1, chapters.length);
    const baseSize = Math.floor(n / k);

    // Group by chapter
    const byChapter = new Map();
    chapters.forEach((ch) => byChapter.set(ch.id, []));
    questions.forEach((q) => {
      if (byChapter.has(q.chapterId)) byChapter.get(q.chapterId).push(q);
    });

    // Shuffle each bucket
    byChapter.forEach((arr) => shuffleInPlace(arr));

    // Take base sample from each
    const picked = [];
    const leftover = new Map();
    byChapter.forEach((arr, chId) => {
      const take = arr.splice(0, baseSize);
      picked.push(...take);
      leftover.set(chId, arr);
    });

    // Fill remaining slots from any chapter that has spares
    let remaining = n - picked.length;
    const pools = Array.from(leftover.values()).filter((a) => a.length > 0);
    while (remaining > 0 && pools.some((p) => p.length > 0)) {
      for (const p of pools) {
        if (remaining <= 0) break;
        if (p.length > 0) {
          picked.push(p.shift());
          remaining--;
        }
      }
    }

    return shuffleInPlace(picked);
  };

  const scoreMessage = (pct) => {
    if (pct >= 90) return 'מעולה! את שולטת בחומר 🎉';
    if (pct >= 75) return 'כל הכבוד! עוד קצת ואת שם 💪';
    if (pct >= 60) return 'ממשיכים! חזרי על הפרק ותריצי שוב';
    if (pct >= 40) return 'צריך עוד תרגול. קראי את הסיכום וחזרי לחידון';
    return 'אל דאגה! התחילי מהסיכומים ואחר כך חידון';
  };

  // ---------- Storage helpers ----------
  const readNumber = (key) => {
    try {
      const v = localStorage.getItem(key);
      if (v == null) return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    } catch (e) {
      return null;
    }
  };

  const writeNumber = (key, n) => {
    try {
      localStorage.setItem(key, String(n));
    } catch (e) {
      /* quota or disabled — ignore */
    }
  };

  const readJSON = (key, fallback) => {
    try {
      const v = localStorage.getItem(key);
      if (v == null) return fallback;
      return JSON.parse(v);
    } catch (e) {
      return fallback;
    }
  };

  const writeJSON = (key, obj) => {
    try {
      localStorage.setItem(key, JSON.stringify(obj));
    } catch (e) {
      /* ignore */
    }
  };

  // ---------- DOM helpers ----------
  const el = (tag, opts = {}) => {
    const node = document.createElement(tag);
    if (opts.className) node.className = opts.className;
    if (opts.text != null) node.textContent = opts.text;
    if (opts.html != null) node.innerHTML = opts.html;
    if (opts.attrs) {
      Object.entries(opts.attrs).forEach(([k, v]) => {
        if (v === true) node.setAttribute(k, '');
        else if (v === false || v == null) {
          /* skip */
        } else node.setAttribute(k, String(v));
      });
    }
    return node;
  };

  const clear = (container) => {
    while (container.firstChild) container.removeChild(container.firstChild);
  };

  const showMessage = (container, msg, includeBack = false) => {
    clear(container);
    const wrap = el('div', { className: 'quiz-empty' });
    wrap.appendChild(el('p', { text: msg }));
    if (includeBack) {
      const btn = el('button', {
        className: 'btn-home',
        text: 'חזרה לדף הבית',
        attrs: { type: 'button' },
      });
      btn.addEventListener('click', () => {
        if (typeof window.navigateHome === 'function') window.navigateHome();
        else window.location.hash = '';
      });
      wrap.appendChild(btn);
    }
    container.appendChild(wrap);
  };

  // ---------- Core quiz runner ----------
  /**
   * Run a quiz session.
   * @param {HTMLElement} container
   * @param {Array} questions   already-sampled, in display order
   * @param {Object} opts       { onFinish(score, total, pct), onRetry(), title? }
   */
  const runQuiz = (container, questions, opts) => {
    const total = questions.length;
    let idx = 0;
    let score = 0;
    let answered = false;

    const progressFill = el('div', { className: 'progress-fill' });
    const progressBar = el('div', { className: 'progress-bar' });
    progressBar.appendChild(progressFill);
    const progressText = el('span', { className: 'progress-text' });
    const progressWrap = el('div', { className: 'quiz-progress' });
    progressWrap.appendChild(progressBar);
    progressWrap.appendChild(progressText);

    const qWrap = el('div', { className: 'quiz-question' });

    clear(container);
    if (opts && opts.title) {
      const title = el('h2', { className: 'quiz-title', text: opts.title });
      container.appendChild(title);
    }
    container.appendChild(progressWrap);
    container.appendChild(qWrap);

    const updateProgress = () => {
      const displayed = Math.min(idx + 1, total);
      const pct = total ? (displayed / total) * 100 : 0;
      progressFill.style.width = `${pct}%`;
      progressText.textContent = `${displayed} / ${total}`;
    };

    const renderResult = () => {
      const pct = total ? Math.round((score / total) * 100) : 0;
      clear(qWrap);
      const wrap = el('div', { className: 'quiz-result' });
      wrap.appendChild(el('div', { className: 'score', text: `${score} / ${total}` }));
      wrap.appendChild(el('div', { className: 'score-percent', text: `${pct}%` }));
      wrap.appendChild(el('p', { className: 'score-message', text: scoreMessage(pct) }));
      const retry = el('button', {
        className: 'btn-retry',
        text: 'סבב נוסף 🔄',
        attrs: { type: 'button' },
      });
      retry.addEventListener('click', () => {
        if (opts && typeof opts.onRetry === 'function') opts.onRetry();
      });
      wrap.appendChild(retry);
      qWrap.appendChild(wrap);

      if (opts && typeof opts.onFinish === 'function') {
        try {
          opts.onFinish(score, total, pct);
        } catch (e) {
          // swallow; UI already rendered
        }
      }
    };

    const renderQuestion = () => {
      answered = false;
      updateProgress();
      clear(qWrap);

      const q = questions[idx];
      const explanationText = (q && q.explanation) || '';

      qWrap.appendChild(el('h3', { className: 'q-text', text: q.question || '' }));

      const optionsWrap = el('div', { className: 'q-options' });
      const optionButtons = [];
      const opts4 = Array.isArray(q.options) ? q.options : [];
      opts4.forEach((opt, i) => {
        const btn = el('button', {
          className: 'option',
          text: opt,
          attrs: { type: 'button', 'data-idx': String(i) },
        });
        btn.addEventListener('click', () => onAnswer(i));
        optionsWrap.appendChild(btn);
        optionButtons.push(btn);
      });
      qWrap.appendChild(optionsWrap);

      const feedback = el('div', { className: 'q-feedback', attrs: { hidden: true } });
      feedback.appendChild(el('strong', { text: 'הסבר:' }));
      feedback.appendChild(el('p', { text: explanationText }));
      qWrap.appendChild(feedback);

      const nextLabel = idx === total - 1 ? 'סיום ←' : 'לשאלה הבאה ←';
      const nextBtn = el('button', {
        className: 'btn-next',
        text: nextLabel,
        attrs: { type: 'button', hidden: true },
      });
      nextBtn.addEventListener('click', () => {
        idx += 1;
        if (idx >= total) renderResult();
        else renderQuestion();
      });
      qWrap.appendChild(nextBtn);

      const onAnswer = (chosenIdx) => {
        if (answered) return;
        answered = true;

        const correctIdx = Number.isInteger(q.correctIndex) ? q.correctIndex : -1;
        optionButtons.forEach((b) => {
          b.disabled = true;
        });

        if (chosenIdx === correctIdx) {
          score += 1;
          if (optionButtons[chosenIdx]) optionButtons[chosenIdx].classList.add('correct');
        } else {
          if (optionButtons[chosenIdx]) optionButtons[chosenIdx].classList.add('wrong');
          if (optionButtons[correctIdx]) optionButtons[correctIdx].classList.add('correct');
        }

        feedback.removeAttribute('hidden');
        nextBtn.removeAttribute('hidden');
      };
    };

    renderQuestion();
  };

  // ---------- Public: chapter quiz ----------
  const renderChapterQuiz = (container, chapterId) => {
    if (!container || !(container instanceof HTMLElement)) {
      console.warn('Quiz.renderChapterQuiz: invalid container');
      return;
    }

    const all = safeGetAllQuestions();
    if (all == null) {
      console.warn('Quiz: QUIZ_DATA is missing or malformed');
      showMessage(container, 'החידון לא נטען');
      return;
    }

    const chapterQuestions = filterByChapter(all, chapterId);
    if (chapterQuestions.length === 0) {
      showMessage(container, 'אין שאלות בפרק זה', true);
      return;
    }

    const chapter = getChapters().find((c) => c.id === chapterId);
    const titleText = chapter ? `חידון: ${chapter.title}` : 'חידון';

    const start = () => {
      const pool = chapterQuestions.slice();
      shuffleInPlace(pool);
      const cap = Math.min(DEFAULT_CHAPTER_QUESTION_CAP, pool.length);
      const sample = pool.slice(0, cap);

      runQuiz(container, sample, {
        title: titleText,
        onFinish: (score, total, pct) => {
          writeNumber(KEY_CHAPTER_LAST(chapterId), pct);
          const prevBest = readNumber(KEY_CHAPTER_BEST(chapterId));
          if (prevBest == null || pct > prevBest) {
            writeNumber(KEY_CHAPTER_BEST(chapterId), pct);
          }
        },
        onRetry: start,
      });
    };

    start();
  };

  // ---------- Public: final test ----------
  const renderFinalTest = (container) => {
    if (!container || !(container instanceof HTMLElement)) {
      console.warn('Quiz.renderFinalTest: invalid container');
      return;
    }

    const all = safeGetAllQuestions();
    if (all == null) {
      console.warn('Quiz: QUIZ_DATA is missing or malformed');
      showMessage(container, 'החידון לא נטען');
      return;
    }

    if (all.length === 0) {
      showMessage(container, 'אין שאלות במאגר', true);
      return;
    }

    const start = () => {
      const sample = stratifiedSample(all, Math.min(FINAL_TEST_SIZE, all.length));
      runQuiz(container, sample, {
        title: 'מבחן סיכום',
        onFinish: (score, total, pct) => {
          const prevBest = readNumber(KEY_FINAL_BEST);
          if (prevBest == null || pct > prevBest) {
            writeNumber(KEY_FINAL_BEST, pct);
          }
          const history = readJSON(KEY_FINAL_HISTORY, []);
          const entry = { score: pct, date: new Date().toISOString() };
          const arr = Array.isArray(history) ? history : [];
          arr.push(entry);
          while (arr.length > 10) arr.shift();
          writeJSON(KEY_FINAL_HISTORY, arr);
        },
        onRetry: start,
      });
    };

    start();
  };

  // ---------- Expose ----------
  window.Quiz = {
    renderChapterQuiz,
    renderFinalTest,
  };
})();

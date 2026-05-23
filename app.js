/*
 * Lenny Civics — main app router/orchestrator
 * Pure vanilla JS, no frameworks.
 * Binds the home/summary/flashcards/quiz/final-test/progress views,
 * manages routing via URL hash, and reads/writes localStorage progress.
 */
(function () {
  'use strict';

  // ---------- helpers ----------
  const qs = (sel, root = document) => root.querySelector(sel);
  const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const safeReadJSON = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      return JSON.parse(raw);
    } catch (_e) {
      return fallback;
    }
  };

  const readNum = (key) => {
    const raw = localStorage.getItem(key);
    if (raw == null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };

  // ---------- view + route config ----------
  const VIEWS = {
    home:         { id: 'view-home',        title: 'אזרחות',           hash: '' },
    summary:      { id: 'view-summary',     title: 'סיכומים',           hash: 'summary' },
    flashcards:   { id: 'view-flashcards',  title: 'כרטיסיות',          hash: 'flashcards' },
    quiz:         { id: 'view-quiz',        title: 'חידון',             hash: 'quiz' },
    'final-test': { id: 'view-final-test',  title: 'מבחן סופי',         hash: 'final-test' },
    progress:     { id: 'view-progress',    title: 'ההתקדמות שלך',     hash: 'progress' }
  };

  // map .mode-card / .nav-btn data-action values to internal view keys
  const ACTION_TO_VIEW = {
    'summaries':  'summary',
    'flashcards': 'flashcards',
    'quiz':       'quiz',
    'final-test': 'final-test'
  };

  // Track currently-selected chapter per mode so re-entry restores it
  const state = {
    currentView: 'home',
    selectedChapter: {
      summary:    null,
      flashcards: null,
      quiz:       null
    }
  };

  // ---------- content access ----------
  const getChapters = () => {
    const c = window.CIVICS_CONTENT && Array.isArray(window.CIVICS_CONTENT.chapters)
      ? window.CIVICS_CONTENT.chapters
      : [];
    return c;
  };

  const getChapter = (id) => getChapters().find((ch) => ch.id === id) || null;

  const firstChapterId = () => {
    const chs = getChapters();
    return chs.length ? chs[0].id : null;
  };

  // Short title used for chapter-picker pills (room is tight)
  const shortTitle = (title) => {
    if (!title) return '';
    // take first two words for compactness
    const parts = title.split(/\s+/);
    return parts.length <= 2 ? title : parts.slice(0, 2).join(' ');
  };

  // ---------- view switching ----------
  const showView = (viewKey) => {
    const cfg = VIEWS[viewKey];
    if (!cfg) return;
    qsa('.view').forEach((el) => el.classList.remove('active'));
    const target = document.getElementById(cfg.id);
    if (target) target.classList.add('active');

    const titleEl = qs('#page-title');
    if (titleEl) titleEl.textContent = cfg.title;

    state.currentView = viewKey;

    // sync URL hash without scroll jump
    const desired = cfg.hash ? `#${cfg.hash}` : '';
    if (window.location.hash !== desired) {
      // use replaceState so back button doesn't accumulate every nav
      try {
        history.replaceState(null, '', window.location.pathname + window.location.search + desired);
      } catch (_e) {
        window.location.hash = desired;
      }
    }

    window.scrollTo(0, 0);

    // sync bottom-nav active state
    qsa('.nav-btn').forEach((btn) => {
      const action = btn.getAttribute('data-action');
      const matchedView = ACTION_TO_VIEW[action];
      btn.classList.toggle('active', matchedView === viewKey);
    });
  };

  // ---------- chapter pickers ----------
  // mode: 'summary' | 'flashcards' | 'quiz'
  const renderChapterPicker = (containerSelector, mode, activeId) => {
    const container = qs(containerSelector);
    if (!container) return;
    const chapters = getChapters();
    container.innerHTML = '';
    chapters.forEach((ch) => {
      const btn = document.createElement('button');
      btn.className = 'chapter-pill';
      btn.setAttribute('data-chapter-id', ch.id);
      if (ch.id === activeId) btn.classList.add('active');
      btn.textContent = `${ch.icon || ''} ${shortTitle(ch.title)}`.trim();
      btn.addEventListener('click', () => selectChapter(mode, ch.id));
      container.appendChild(btn);
    });
  };

  const selectChapter = (mode, chapterId) => {
    state.selectedChapter[mode] = chapterId;
    try { localStorage.setItem(`last-chapter-${mode}`, chapterId); } catch (_e) {}

    if (mode === 'summary') {
      renderChapterPicker('#summary-chapter-picker', 'summary', chapterId);
      renderSummary(chapterId);
    } else if (mode === 'flashcards') {
      renderChapterPicker('#flashcards-chapter-picker', 'flashcards', chapterId);
      renderFlashcards(chapterId);
    } else if (mode === 'quiz') {
      renderChapterPicker('#quiz-chapter-picker', 'quiz', chapterId);
      renderQuiz(chapterId);
    }
  };

  // ---------- summary view ----------
  const renderSummary = (chapterId) => {
    const out = qs('#summary-content');
    if (!out) return;
    const ch = getChapter(chapterId);
    if (!ch) {
      out.innerHTML = '<p>הפרק לא נמצא.</p>';
      return;
    }
    const parts = [];
    parts.push(`<h2>${ch.icon || ''} ${ch.title || ''}</h2>`);

    (ch.sections || []).forEach((sec) => {
      parts.push('<div class="section">');
      if (sec.heading) parts.push(`<h3>${sec.heading}</h3>`);
      (sec.paragraphs || []).forEach((p) => {
        parts.push(`<p>${p}</p>`);
      });
      if (Array.isArray(sec.bullets) && sec.bullets.length) {
        parts.push('<ul>');
        sec.bullets.forEach((b) => parts.push(`<li>${b}</li>`));
        parts.push('</ul>');
      }
      parts.push('</div>');
    });

    if (Array.isArray(ch.keyTerms) && ch.keyTerms.length) {
      parts.push('<div class="key-terms">');
      parts.push('<h3>מושגי מפתח</h3>');
      ch.keyTerms.forEach((kt) => {
        parts.push(`<div class="term"><strong>${kt.term || ''}</strong>: ${kt.definition || ''}</div>`);
      });
      parts.push('</div>');
    }

    if (Array.isArray(ch.mnemonics) && ch.mnemonics.length) {
      parts.push('<div class="mnemonics">');
      parts.push('<h3>ראשי תיבות לזיכרון</h3>');
      ch.mnemonics.forEach((m) => {
        parts.push('<div class="mnemonic">');
        if (m.acronym)     parts.push(`<h4>${m.acronym}</h4>`);
        if (m.meaning)     parts.push(`<p class="meaning">${m.meaning}</p>`);
        if (m.explanation) parts.push(`<p class="explain">${m.explanation}</p>`);
        parts.push('</div>');
      });
      parts.push('</div>');
    }

    out.innerHTML = parts.join('');
  };

  // ---------- flashcards / quiz delegations ----------
  const renderFlashcards = (chapterId) => {
    const container = qs('#flashcards-container');
    if (!container) return;
    if (window.Flashcards && typeof window.Flashcards.render === 'function') {
      window.Flashcards.render(container, chapterId);
    } else {
      container.innerHTML = '<p>מודול הכרטיסיות לא נטען.</p>';
    }
  };

  const renderQuiz = (chapterId) => {
    const container = qs('#quiz-container');
    if (!container) return;
    if (window.Quiz && typeof window.Quiz.renderChapterQuiz === 'function') {
      window.Quiz.renderChapterQuiz(container, chapterId);
    } else {
      container.innerHTML = '<p>מודול החידון לא נטען.</p>';
    }
  };

  const renderFinalTest = () => {
    const container = qs('#final-test-container');
    if (!container) return;
    if (window.Quiz && typeof window.Quiz.renderFinalTest === 'function') {
      window.Quiz.renderFinalTest(container);
    } else {
      container.innerHTML = '<p>מודול המבחן הסופי לא נטען.</p>';
    }
  };

  // ---------- home chapter preview ----------
  const renderChaptersPreview = () => {
    const wrap = qs('#chapters-preview');
    if (!wrap) return;
    const chapters = getChapters();
    wrap.innerHTML = '';
    chapters.forEach((ch) => {
      const best = readNum(`quiz-best-${ch.id}`);
      const btn = document.createElement('button');
      btn.className = 'chapter-preview-card';
      btn.setAttribute('data-chapter-id', ch.id);
      let html = '';
      html += `<span class="cp-icon">${ch.icon || ''}</span>`;
      html += `<span class="cp-title">${ch.title || ''}</span>`;
      if (best != null) {
        html += `<span class="cp-score">${best}% ✓</span>`;
      }
      btn.innerHTML = html;
      btn.addEventListener('click', () => {
        selectChapter('summary', ch.id);
        showView('summary');
      });
      wrap.appendChild(btn);
    });
  };

  // ---------- progress view ----------
  const renderProgress = () => {
    const out = qs('#progress-content');
    if (!out) return;
    const chapters = getChapters();

    // Overall = average of best chapter quiz scores that exist
    const bests = [];
    chapters.forEach((ch) => {
      const b = readNum(`quiz-best-${ch.id}`);
      if (b != null) bests.push(b);
    });
    const overall = bests.length
      ? Math.round(bests.reduce((a, b) => a + b, 0) / bests.length)
      : null;

    const finalBest = readNum('final-test-best');
    const finalHistory = safeReadJSON('final-test-history', []);
    const recentFinal = Array.isArray(finalHistory) ? finalHistory.slice(-5).reverse() : [];

    const parts = [];

    parts.push('<div class="progress-overall">');
    if (overall != null) {
      parts.push(`<h3>ציון כולל: ${overall}%</h3>`);
      parts.push('<div class="progress-bar"><div class="progress-fill" style="width:' + overall + '%"></div></div>');
    } else {
      parts.push('<h3>טרם התחלת</h3>');
    }
    parts.push('</div>');

    parts.push('<div class="progress-final">');
    parts.push('<h3>מבחן סופי</h3>');
    if (finalBest != null) {
      parts.push(`<p>הציון הטוב ביותר: <strong>${finalBest}%</strong></p>`);
    } else {
      parts.push('<p>טרם בוצע</p>');
    }
    if (recentFinal.length) {
      parts.push('<h4>5 ניסיונות אחרונים</h4>');
      parts.push('<ul class="final-history">');
      recentFinal.forEach((row) => {
        const score = row && row.score != null ? row.score : '?';
        const date  = row && row.date ? row.date : '';
        parts.push(`<li>${date}: ${score}%</li>`);
      });
      parts.push('</ul>');
    }
    parts.push('</div>');

    parts.push('<div class="progress-chapters">');
    parts.push('<h3>לפי פרקים</h3>');
    chapters.forEach((ch) => {
      const best = readNum(`quiz-best-${ch.id}`);
      const last = readNum(`quiz-last-${ch.id}`);
      const pct  = best != null ? best : 0;
      parts.push('<div class="progress-chapter-card">');
      parts.push(`<div class="pc-head"><span>${ch.icon || ''}</span> <span>${ch.title || ''}</span></div>`);
      parts.push(`<div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>`);
      const bestText = best != null ? `${best}%` : 'אין';
      const lastText = last != null ? `${last}%` : 'אין';
      parts.push(`<div class="pc-stats">הטוב ביותר: ${bestText} | אחרון: ${lastText}</div>`);
      parts.push('</div>');
    });
    parts.push('</div>');

    out.innerHTML = parts.join('');
  };

  // ---------- reset progress ----------
  // Removes only keys this app owns (leaves unrelated localStorage intact)
  const resetProgress = () => {
    if (!window.confirm('לאפס את כל ההתקדמות?')) return;
    const chapters = getChapters();
    const keys = ['final-test-best', 'final-test-history'];
    chapters.forEach((ch) => {
      keys.push(`quiz-best-${ch.id}`);
      keys.push(`quiz-last-${ch.id}`);
      keys.push(`flashcards-progress-${ch.id}`);
    });
    ['summary', 'flashcards', 'quiz'].forEach((m) => keys.push(`last-chapter-${m}`));
    keys.forEach((k) => {
      try { localStorage.removeItem(k); } catch (_e) {}
    });
    state.selectedChapter.summary = null;
    state.selectedChapter.flashcards = null;
    state.selectedChapter.quiz = null;
    renderProgress();
    renderChaptersPreview();
  };

  // ---------- action routing (from .mode-card / .nav-btn) ----------
  const handleAction = (action) => {
    if (action === 'summaries') {
      const id = state.selectedChapter.summary
        || localStorage.getItem('last-chapter-summary')
        || firstChapterId();
      showView('summary');
      if (id) selectChapter('summary', id);
      return;
    }
    if (action === 'flashcards') {
      const id = state.selectedChapter.flashcards
        || localStorage.getItem('last-chapter-flashcards')
        || firstChapterId();
      showView('flashcards');
      if (id) selectChapter('flashcards', id);
      return;
    }
    if (action === 'quiz') {
      const id = state.selectedChapter.quiz
        || localStorage.getItem('last-chapter-quiz')
        || firstChapterId();
      showView('quiz');
      if (id) selectChapter('quiz', id);
      return;
    }
    if (action === 'final-test') {
      showView('final-test');
      renderFinalTest();
      return;
    }
  };

  // ---------- initial routing from URL hash ----------
  const viewKeyFromHash = () => {
    const h = (window.location.hash || '').replace(/^#/, '');
    if (!h) return 'home';
    // valid hashes map to view keys
    if (VIEWS[h]) return h;
    return 'home';
  };

  const restoreFromHash = () => {
    const key = viewKeyFromHash();
    if (key === 'home') {
      showView('home');
    } else if (key === 'summary') {
      handleAction('summaries');
    } else if (key === 'flashcards') {
      handleAction('flashcards');
    } else if (key === 'quiz') {
      handleAction('quiz');
    } else if (key === 'final-test') {
      handleAction('final-test');
    } else if (key === 'progress') {
      showView('progress');
      renderProgress();
    } else {
      showView('home');
    }
  };

  // ---------- wiring ----------
  const wireEvents = () => {
    const btnHome = qs('#btn-home');
    if (btnHome) btnHome.addEventListener('click', () => showView('home'));

    const btnProgress = qs('#btn-progress');
    if (btnProgress) {
      btnProgress.addEventListener('click', () => {
        showView('progress');
        renderProgress();
      });
    }

    // mode cards (home grid)
    qsa('.mode-card').forEach((card) => {
      card.addEventListener('click', () => {
        const action = card.getAttribute('data-action');
        if (action) handleAction(action);
      });
    });

    // bottom nav
    qsa('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-action');
        if (action) handleAction(action);
      });
    });

    const btnReset = qs('#btn-reset-progress');
    if (btnReset) btnReset.addEventListener('click', resetProgress);

    // respond to back/forward navigation
    window.addEventListener('hashchange', restoreFromHash);
  };

  // ---------- boot ----------
  const init = () => {
    if (!window.CIVICS_CONTENT || !Array.isArray(window.CIVICS_CONTENT.chapters)) {
      console.warn('[app] window.CIVICS_CONTENT missing or malformed.');
    }
    if (!window.QUIZ_DATA) {
      console.warn('[app] window.QUIZ_DATA missing.');
    }
    if (!window.Flashcards || typeof window.Flashcards.render !== 'function') {
      console.warn('[app] window.Flashcards.render missing.');
    }
    if (!window.Quiz || typeof window.Quiz.renderChapterQuiz !== 'function' || typeof window.Quiz.renderFinalTest !== 'function') {
      console.warn('[app] window.Quiz missing required methods.');
    }

    // seed last-selected chapter from storage so first nav lands somewhere sensible
    ['summary', 'flashcards', 'quiz'].forEach((m) => {
      const saved = localStorage.getItem(`last-chapter-${m}`);
      if (saved && getChapter(saved)) state.selectedChapter[m] = saved;
    });

    wireEvents();
    renderChaptersPreview();
    restoreFromHash();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

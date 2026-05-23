/**
 * Flashcards engine for Hebrew civics study app.
 * Pure vanilla JS, no frameworks. RTL-aware.
 * Exposes: window.Flashcards
 */
(function () {
  'use strict';

  // Internal state per active deck instance.
  const state = {
    container: null,
    chapterId: null,
    deck: [],
    index: 0,
    flipped: false,
  };

  /**
   * Fisher-Yates shuffle. Returns a new shuffled array (non-destructive).
   * @param {Array} arr
   */
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  /** Storage key per chapter. */
  const storageKey = (chapterId) => `flashcards-progress-${chapterId}`;

  /** Persist current index for this deck. */
  const saveProgress = () => {
    try {
      localStorage.setItem(
        storageKey(state.chapterId),
        JSON.stringify({ index: state.index })
      );
    } catch (e) {
      // Storage unavailable, ignore.
    }
  };

  /** Load previously saved index for this chapter, or 0. */
  const loadProgress = () => {
    try {
      const raw = localStorage.getItem(storageKey(state.chapterId));
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      const i = parseInt(parsed.index, 10);
      return Number.isFinite(i) && i >= 0 ? i : 0;
    } catch (e) {
      return 0;
    }
  };

  /** Build the deck array from content based on chapterId. */
  const buildDeck = (chapterId) => {
    const content = window.CIVICS_CONTENT;
    if (!content || !Array.isArray(content.chapters)) return [];

    if (chapterId === 'all') {
      return content.chapters.reduce((acc, ch) => {
        if (Array.isArray(ch.keyTerms)) acc.push(...ch.keyTerms);
        return acc;
      }, []);
    }

    const chapter = content.chapters.find((c) => c.id === chapterId);
    if (!chapter || !Array.isArray(chapter.keyTerms)) return [];
    return chapter.keyTerms.slice();
  };

  /** Render the empty-state message. */
  const renderEmpty = () => {
    state.container.innerHTML =
      '<div class="flashcards-empty">אין כרטיסיות בפרק זה</div>';
  };

  /** Render the "done" screen with restart button. */
  const renderDone = () => {
    state.container.innerHTML = `
      <div class="flashcards-done">
        <div class="done-text">סיימת!</div>
        <button class="fc-btn-restart" type="button">התחילי מחדש</button>
      </div>
    `;
    const btn = state.container.querySelector('.fc-btn-restart');
    if (btn) {
      btn.addEventListener('click', () => {
        state.index = 0;
        state.flipped = false;
        saveProgress();
        renderCard();
      });
    }
  };

  /** Render the current card and controls. */
  const renderCard = () => {
    if (state.index >= state.deck.length) {
      renderDone();
      return;
    }

    const card = state.deck[state.index];
    const term = (card && card.term) || '';
    const def = (card && card.definition) || '';
    const total = state.deck.length;
    const current = state.index + 1;
    const flippedAttr = state.flipped ? 'true' : 'false';

    state.container.innerHTML = `
      <div class="flashcard-stage">
        <div class="flashcard" data-flipped="${flippedAttr}">
          <div class="flashcard-face front">
            <div class="term-text"></div>
          </div>
          <div class="flashcard-face back">
            <div class="def-text"></div>
          </div>
        </div>
      </div>
      <div class="flashcard-controls">
        <button class="fc-btn fc-prev" type="button" aria-label="קודם">→</button>
        <span class="fc-counter">${current} / ${total}</span>
        <button class="fc-btn fc-next" type="button" aria-label="הבא">←</button>
      </div>
      <div class="flashcard-actions">
        <button class="fc-btn-shuffle" type="button">🔀 ערבוב</button>
        <button class="fc-btn-flip" type="button">סובבי</button>
      </div>
    `;

    // Set text content safely (avoid HTML injection from data).
    const termEl = state.container.querySelector('.term-text');
    const defEl = state.container.querySelector('.def-text');
    if (termEl) termEl.textContent = term;
    if (defEl) defEl.textContent = def;

    wireCardEvents();
  };

  /** Attach event listeners after rendering a card. */
  const wireCardEvents = () => {
    const cardEl = state.container.querySelector('.flashcard');
    const prevBtn = state.container.querySelector('.fc-prev');
    const nextBtn = state.container.querySelector('.fc-next');
    const flipBtn = state.container.querySelector('.fc-btn-flip');
    const shuffleBtn = state.container.querySelector('.fc-btn-shuffle');

    if (cardEl) cardEl.addEventListener('click', flip);
    if (flipBtn) flipBtn.addEventListener('click', flip);
    if (prevBtn) prevBtn.addEventListener('click', prev);
    if (nextBtn) nextBtn.addEventListener('click', next);
    if (shuffleBtn) shuffleBtn.addEventListener('click', doShuffle);
  };

  /** Flip the visible card. */
  const flip = () => {
    state.flipped = !state.flipped;
    const cardEl = state.container.querySelector('.flashcard');
    if (cardEl) {
      cardEl.setAttribute('data-flipped', state.flipped ? 'true' : 'false');
    }
  };

  /** Advance to next card (or done screen). */
  const next = () => {
    if (state.index < state.deck.length) {
      state.index += 1;
      state.flipped = false;
      saveProgress();
      renderCard();
    }
  };

  /** Go to previous card. */
  const prev = () => {
    if (state.index > 0) {
      state.index -= 1;
      state.flipped = false;
      saveProgress();
      renderCard();
    }
  };

  /** Shuffle the deck and reset to the first card. */
  const doShuffle = () => {
    state.deck = shuffle(state.deck);
    state.index = 0;
    state.flipped = false;
    saveProgress();
    renderCard();
  };

  /**
   * Global keyboard handler. RTL-aware:
   * right arrow visually = previous, left arrow visually = next.
   */
  const onKeyDown = (e) => {
    if (!state.container || !document.body.contains(state.container)) return;
    if (state.index >= state.deck.length) return;

    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      flip();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      prev();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      next();
    }
  };

  let keyHandlerAttached = false;
  const attachKeyHandler = () => {
    if (keyHandlerAttached) return;
    document.addEventListener('keydown', onKeyDown);
    keyHandlerAttached = true;
  };

  /**
   * Render flashcards deck into the given container.
   * @param {HTMLElement} containerEl
   * @param {string} chapterId  one of the chapter ids, or "all"
   */
  const render = (containerEl, chapterId) => {
    if (!containerEl) {
      console.warn('Flashcards.render: missing container');
      return;
    }
    if (!window.CIVICS_CONTENT) {
      console.warn('Flashcards.render: window.CIVICS_CONTENT not loaded');
      containerEl.innerHTML = '';
      return;
    }

    state.container = containerEl;
    state.chapterId = chapterId;
    state.deck = buildDeck(chapterId);
    state.flipped = false;

    if (state.deck.length === 0) {
      renderEmpty();
      return;
    }

    const saved = loadProgress();
    state.index = saved < state.deck.length ? saved : 0;

    attachKeyHandler();
    renderCard();
  };

  // Public API.
  window.Flashcards = {
    render,
    shuffle,
  };
})();

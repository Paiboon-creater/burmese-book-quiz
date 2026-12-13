// 🦉 ฝึกคำศัพท์พม่า 24 บท (291 คำตามหนังสือ) — Main Game Engine
(function () {
  const STORAGE_KEY = "mm_book_quiz_player_v1";
  const TIME_LIMIT_MS = 10000;
  const AVATARS = ["🦉", "🐱", "🐼", "🐰", "🦊", "🐥", "🐸", "🐻"];

  const state = {
    view: "welcome", // "welcome" | "home" | "study" | "quiz" | "result"
    homeTab: "chapters", // "chapters" | "dictionary" | "mistakes"
    player: null,
    timerEnabled: true,
    studyChapterNo: 1,
    dictFilterChapter: 0,
    dictSearch: "",
    speakingSeqIdx: -1,
    quiz: null,
    welcomeAvatar: "🦉",
  };

  let timerHandle = null;

  function getChapters() {
    return Array.isArray(window.BOOK_CHAPTERS) ? window.BOOK_CHAPTERS : [];
  }

  function getAllWords() {
    return getChapters().flatMap((ch) =>
      ch.words.map((w) => ({ ...w, chapter: ch.chapter, chapterTitle: ch.title }))
    );
  }

  function getPassThreshold(total) {
    return Math.ceil(total * 0.6); // 60% ขึ้นไปผ่านบท (เช่น 8/12 หรือ 9/15)
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function loadPlayer() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === "object") {
          return {
            name: p.name || "",
            avatar: p.avatar || "🦉",
            hasNamed: Boolean(p.hasNamed),
            unlockedChapter: Math.max(1, Number(p.unlockedChapter) || 1),
            passedChapters: Array.isArray(p.passedChapters) ? p.passedChapters : [],
            bestScores: p.bestScores && typeof p.bestScores === "object" ? p.bestScores : {},
            mistakes: Array.isArray(p.mistakes) ? p.mistakes : [],
            totalCorrect: Number(p.totalCorrect) || 0,
            totalAnswered: Number(p.totalAnswered) || 0,
          };
        }
      }
    } catch {}
    return {
      name: "",
      avatar: "🦉",
      hasNamed: false,
      unlockedChapter: 1,
      passedChapters: [],
      bestScores: {},
      mistakes: [],
      totalCorrect: 0,
      totalAnswered: 0,
    };
  }

  function savePlayer(pl) {
    state.player = pl;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pl));
    } catch {}
  }

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function startTimer() {
    stopTimer();
    const qz = state.quiz;
    if (!qz || qz.answered || !state.timerEnabled) return;

    qz.timeLeftMs = TIME_LIMIT_MS;
    qz.lastTickSec = 10;
    const startTs = Date.now();

    timerHandle = setInterval(() => {
      if (state.view !== "quiz" || !state.quiz || state.quiz.answered || !state.timerEnabled) {
        stopTimer();
        return;
      }
      const remain = Math.max(0, TIME_LIMIT_MS - (Date.now() - startTs));
      state.quiz.timeLeftMs = remain;
      const secCeil = Math.ceil(remain / 1000);
      const pct = Math.max(0, Math.min(100, (remain / TIME_LIMIT_MS) * 100));

      if (secCeil <= 3 && secCeil >= 1 && secCeil !== state.quiz.lastTickSec) {
        state.quiz.lastTickSec = secCeil;
        window.SoundFX.tick();
      }

      const badge = document.getElementById("quizTimerBadge");
      const bar = document.getElementById("quizTimerBar");
      const cls = secCeil <= 3 ? "danger" : secCeil <= 5 ? "warn" : "";
      if (badge) {
        badge.textContent = `⏱️ ${(remain / 1000).toFixed(1)} วิ`;
        badge.className = `timer-badge ${cls}`;
      }
      if (bar) {
        bar.style.width = `${pct}%`;
        bar.className = `timer-bar-fill ${cls}`;
      }

      if (remain <= 0) {
        stopTimer();
        handleTimeout();
      }
    }, 100);
  }

  function handleTimeout() {
    const qz = state.quiz;
    if (!qz || qz.answered) return;
    const cur = qz.questions[qz.currentIndex];
    qz.answered = true;
    qz.timedOut = true;
    qz.selectedIndex = -1;
    qz.lastCorrect = false;
    qz.mascotMood = "oops";
    qz.answeredLog.push({ no: qz.currentIndex + 1, word: cur.word, status: "timeout" });

    const p = { ...state.player };
    p.totalAnswered = (p.totalAnswered || 0) + 1;
    const mSet = new Set(p.mistakes || []);
    mSet.add(cur.word.id);
    p.mistakes = Array.from(mSet);
    savePlayer(p);

    window.SoundFX.timeout();
    render();
    setTimeout(() => {
      if (state.view === "quiz" && state.quiz && state.quiz.answered) {
        window.SoundFX.speakBurmese(cur.word.mm);
      }
    }, 300);
  }

  function buildChoices(targetWord) {
    const all = getAllWords();
    const usedTh = new Set([targetWord.th.trim().toLowerCase()]);
    const sameChapter = shuffle(
      all.filter(
        (w) =>
          w.id !== targetWord.id &&
          w.chapter === targetWord.chapter &&
          !usedTh.has(w.th.trim().toLowerCase())
      )
    );
    const distractors = [];
    for (const w of sameChapter) {
      const k = w.th.trim().toLowerCase();
      if (!usedTh.has(k)) {
        usedTh.add(k);
        distractors.push(w);
        if (distractors.length === 3) break;
      }
    }
    if (distractors.length < 3) {
      for (const w of shuffle(all)) {
        const k = w.th.trim().toLowerCase();
        if (w.id !== targetWord.id && !usedTh.has(k)) {
          usedTh.add(k);
          distractors.push(w);
          if (distractors.length === 3) break;
        }
      }
    }
    return shuffle([targetWord, ...distractors]).map((w) => ({
      id: w.id,
      th: w.th,
      isCorrect: w.id === targetWord.id,
    }));
  }

  function startChapterQuiz(chapterNo) {
    const ch = getChapters().find((c) => c.chapter === chapterNo);
    if (!ch) return;
    stopTimer();
    window.SoundFX.stopSpeech();
    window.SoundFX.ensureBgm();
    window.SoundFX.pop();
    state.speakingSeqIdx = -1;

    const wordsWithMeta = ch.words.map((w) => ({
      ...w,
      chapter: ch.chapter,
      chapterTitle: ch.title,
    }));
    const questions = shuffle(wordsWithMeta).map((word) => ({
      word,
      options: buildChoices(word),
    }));

    state.quiz = {
      mode: "chapter",
      chapterNo: ch.chapter,
      title: ch.title,
      questions,
      currentIndex: 0,
      score: 0,
      answered: false,
      timedOut: false,
      selectedIndex: -1,
      lastCorrect: false,
      answeredLog: [],
      mascotMood: "happy",
      newlyUnlocked: false,
      timeLeftMs: TIME_LIMIT_MS,
      lastTickSec: 10,
    };
    state.view = "quiz";
    render();
    startTimer();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startMistakeQuiz() {
    const byId = new Map(getAllWords().map((w) => [w.id, w]));
    const list = (state.player.mistakes || []).map((id) => byId.get(id)).filter(Boolean);
    if (list.length === 0) return;

    stopTimer();
    window.SoundFX.stopSpeech();
    window.SoundFX.ensureBgm();
    window.SoundFX.pop();
    state.speakingSeqIdx = -1;

    const picked = shuffle(list).slice(0, 12);
    const questions = picked.map((word) => ({
      word,
      options: buildChoices(word),
    }));

    state.quiz = {
      mode: "review",
      chapterNo: null,
      title: `ทบทวนคำผิด (${picked.length} คำ)`,
      questions,
      currentIndex: 0,
      score: 0,
      answered: false,
      timedOut: false,
      selectedIndex: -1,
      lastCorrect: false,
      answeredLog: [],
      mascotMood: "happy",
      clearedCount: 0,
      timeLeftMs: TIME_LIMIT_MS,
      lastTickSec: 10,
    };
    state.view = "quiz";
    render();
    startTimer();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function answerChoice(idx) {
    const qz = state.quiz;
    if (!qz || qz.answered) return;
    stopTimer();

    const cur = qz.questions[qz.currentIndex];
    const opt = cur.options[idx];
    if (!opt) return;

    qz.answered = true;
    qz.timedOut = false;
    qz.selectedIndex = idx;
    qz.lastCorrect = opt.isCorrect;

    const p = { ...state.player };
    p.totalAnswered = (p.totalAnswered || 0) + 1;
    const mSet = new Set(p.mistakes || []);

    if (opt.isCorrect) {
      qz.score += 1;
      qz.mascotMood = "cheer";
      qz.answeredLog.push({ no: qz.currentIndex + 1, word: cur.word, status: "correct" });
      p.totalCorrect = (p.totalCorrect || 0) + 1;
      if (qz.mode === "review" && mSet.has(cur.word.id)) {
        mSet.delete(cur.word.id);
        qz.clearedCount = (qz.clearedCount || 0) + 1;
      }
      window.SoundFX.correct();
    } else {
      qz.mascotMood = "oops";
      qz.answeredLog.push({ no: qz.currentIndex + 1, word: cur.word, status: "wrong" });
      mSet.add(cur.word.id);
      window.SoundFX.wrong();
    }

    p.mistakes = Array.from(mSet);
    savePlayer(p);
    render();

    setTimeout(() => {
      if (state.view === "quiz" && state.quiz && state.quiz.answered) {
        window.SoundFX.speakBurmese(cur.word.mm);
      }
    }, 260);
  }

  function nextQuestion() {
    const qz = state.quiz;
    if (!qz || !qz.answered) return;
    stopTimer();
    window.SoundFX.stopSpeech();
    state.speakingSeqIdx = -1;
    window.SoundFX.pop();

    if (qz.currentIndex + 1 < qz.questions.length) {
      qz.currentIndex += 1;
      qz.answered = false;
      qz.timedOut = false;
      qz.selectedIndex = -1;
      qz.lastCorrect = false;
      qz.mascotMood = "happy";
      qz.timeLeftMs = TIME_LIMIT_MS;
      qz.lastTickSec = 10;
      render();
      startTimer();
      return;
    }

    const total = qz.questions.length;
    const passMin = getPassThreshold(total);
    const totalChapters = getChapters().length;

    if (qz.mode === "chapter") {
      const p = { ...state.player };
      const prev = Number((p.bestScores || {})[qz.chapterNo] || 0);
      p.bestScores = { ...(p.bestScores || {}), [qz.chapterNo]: Math.max(prev, qz.score) };
      const passed = qz.score >= passMin;

      if (passed) {
        const set = new Set(p.passedChapters || []);
        set.add(qz.chapterNo);
        p.passedChapters = Array.from(set).sort((a, b) => a - b);
        if (qz.chapterNo >= p.unlockedChapter && qz.chapterNo < totalChapters) {
          p.unlockedChapter = qz.chapterNo + 1;
          qz.newlyUnlocked = true;
        }
        qz.mascotMood = "party";
        window.SoundFX.fanfare();
        setTimeout(() => window.MascotUI.launchConfetti(), 110);
      } else {
        qz.mascotMood = "oops";
        window.SoundFX.tryAgain();
      }
      savePlayer(p);
    } else {
      qz.mascotMood = qz.score === total ? "party" : "happy";
      if (qz.score === total) {
        window.SoundFX.fanfare();
        setTimeout(() => window.MascotUI.launchConfetti(), 110);
      }
    }

    state.view = "result";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderTopBar() {
    const p = state.player;
    const sfxOn = window.SoundFX.isEnabled();
    const bgmOn = window.SoundFX.isBgmEnabled();
    return `
      <header class="top-bar">
        <button class="brand-btn" data-action="go-home" type="button">
          <div class="brand-badge">🦉</div>
          <div>
            <div class="brand-title">คำศัพท์พม่า 24 บท!</div>
            <div class="brand-sub">เกมทายศัพท์ตามหนังสือ • 291 คำ + เสียงพม่าแท้</div>
          </div>
        </button>

        <div class="top-actions">
          ${
            p.hasNamed
              ? `<button class="btn btn-sm btn-sky" data-action="edit-name" type="button">${escapeHtml(p.avatar)} ${escapeHtml(p.name)}</button>`
              : ""
          }
          <button class="btn btn-sm ${bgmOn ? "btn-pink" : ""}" data-action="toggle-bgm" type="button">
            ${bgmOn ? "🎵 เพลงเปิด" : "🎵 ปิดเพลง"}
          </button>
          <button class="btn btn-sm ${sfxOn ? "btn-yellow" : ""}" data-action="toggle-sfx" type="button">
            ${sfxOn ? "🔊 เสียงเปิด" : "🔇 ปิดเสียง"}
          </button>
        </div>
      </header>
    `;
  }

  function renderWelcome() {
    const p = state.player;
    return `
      <section class="card card-yellow" style="max-width:480px; margin:16px auto; text-align:center;">
        <div>${window.MascotUI.renderMascotSVG("happy")}</div>
        <div class="speech-bubble">มิงกะลาบา! มาทายคำศัพท์พม่าตามหนังสือ 24 บทกันเถอะ 🦉✨</div>
        <h1 style="margin:6px 0 6px; font-size:22px; font-weight:900;">ฝึกคำศัพท์พม่า 24 บท (291 คำ)</h1>
        <p style="margin:0 0 16px; font-size:13.5px; font-weight:700; color:#334155;">
          เรียงครบตามหมวดสระและตัวสะกด • มีโหมดท่องศัพท์ + เสียงพม่าแท้ + เกมทาย 4 ตัวเลือก!
        </p>

        <form id="welcomeForm" style="text-align:left;">
          <label for="welcomeNameInput" style="display:block; font-size:13.5px; font-weight:900; margin-bottom:6px;">
            ✏️ พิมพ์ชื่อผู้เล่น (ชื่อเล่น):
          </label>
          <input
            id="welcomeNameInput"
            class="input-field"
            type="text"
            maxlength="24"
            value="${escapeHtml(p.name)}"
            placeholder="เช่น น้องมิน, พี่บอม..."
            autocomplete="off"
            required
          />
          <div style="font-size:13.5px; font-weight:900; margin:14px 0 6px;">🎨 เลือกตัวการ์ตูน:</div>
          <div class="avatar-picker">
            ${AVATARS.map(
              (av) => `
              <button type="button" class="avatar-option ${av === state.welcomeAvatar ? "selected" : ""}" data-action="pick-avatar" data-avatar="${av}">
                ${av}
              </button>
            `
            ).join("")}
          </div>
          <button type="submit" class="btn btn-lg btn-mint" style="width:100%;">
            🚀 เริ่มเรียนและเล่นเกมเลย!
          </button>
        </form>
      </section>
    `;
  }

  function renderHome() {
    const chapters = getChapters();
    const allWords = getAllWords();
    const p = state.player;
    const passedCount = (p.passedChapters || []).length;
    const currentChNo = Math.min(p.unlockedChapter || 1, chapters.length);
    const currentCh = chapters.find((c) => c.chapter === currentChNo) || chapters[0];
    const mistakeCount = (p.mistakes || []).length;
    const accuracy = p.totalAnswered > 0 ? Math.round((p.totalCorrect / p.totalAnswered) * 100) : 0;

    let tabBody = "";

    if (state.homeTab === "chapters") {
      tabBody = `
        <div class="chapter-grid">
          ${chapters
            .map((ch) => {
              const isPassed = (p.passedChapters || []).includes(ch.chapter);
              const isUnlocked = ch.chapter <= (p.unlockedChapter || 1);
              const best = Number((p.bestScores || {})[ch.chapter] || 0);
              const total = ch.words.length;
              const cls = isPassed ? "passed" : isUnlocked ? "current" : "locked";
              const statusTxt = isPassed
                ? best >= total
                  ? `⭐ เต็ม ${total}/${total}`
                  : `✅ ผ่านแล้ว (${best}/${total})`
                : isUnlocked
                ? best > 0
                  ? `🔓 สูงสุด ${best}/${total}`
                  : "🔓 พร้อมเล่น"
                : "🔒 ล็อก (ผ่านบทก่อนหน้า)";

              return `
                <div class="chapter-card ${cls}">
                  <div>
                    <div class="chapter-title">${ch.icon} ${escapeHtml(ch.title)}</div>
                    <div class="chapter-meta">${total} คำ • ${statusTxt}</div>
                  </div>
                  <div style="display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm btn-sky" style="flex:1;" data-action="open-study" data-chapter="${ch.chapter}">
                      📖 ท่องศัพท์
                    </button>
                    ${
                      isUnlocked
                        ? `<button type="button" class="btn btn-sm ${isPassed ? "btn-mint" : "btn-yellow"}" style="flex:1;" data-action="start-quiz" data-chapter="${ch.chapter}">
                            🎮 ทายศัพท์
                          </button>`
                        : `<button type="button" class="btn btn-sm" style="flex:1;" disabled>🔒 ล็อก</button>`
                    }
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    } else if (state.homeTab === "dictionary") {
      const q = state.dictSearch.trim().toLowerCase();
      const filtered = allWords.filter((w) => {
        if (state.dictFilterChapter > 0 && w.chapter !== state.dictFilterChapter) return false;
        if (!q) return true;
        return (
          w.mm.toLowerCase().includes(q) ||
          w.th.toLowerCase().includes(q) ||
          w.pron.toLowerCase().includes(q)
        );
      });

      tabBody = `
        <div class="card card-sky">
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
            <input
              id="dictSearchInput"
              class="input-field"
              style="flex:1; min-width:180px;"
              type="text"
              value="${escapeHtml(state.dictSearch)}"
              placeholder="ค้นหาคำไทย / คำอ่าน / พม่า..."
            />
            <select id="dictChapterSelect" class="input-field" style="width:auto; min-width:180px;">
              <option value="0" ${state.dictFilterChapter === 0 ? "selected" : ""}>ทุกบท (${allWords.length} คำ)</option>
              ${chapters
                .map(
                  (ch) =>
                    `<option value="${ch.chapter}" ${state.dictFilterChapter === ch.chapter ? "selected" : ""}>${escapeHtml(ch.title)}</option>`
                )
                .join("")}
            </select>
          </div>
          <div style="font-size:12.5px; font-weight:800; color:#334155; margin-bottom:8px;">
            พบคำศัพท์ ${filtered.length} คำ (กด 🔊 เพื่อฟังเสียงภาษาพม่า)
          </div>
          <div style="max-height:460px; overflow-y:auto; padding-right:4px;">
            ${filtered
              .map(
                (w, idx) => `
                <div class="word-row">
                  <div style="display:flex; align-items:center; gap:10px;">
                    <span class="num-pill">${idx + 1}</span>
                    <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(w.mm)}" data-rate="1">🔊</button>
                    <div>
                      <div class="myanmar-text" style="font-size:21px; font-weight:800;">${escapeHtml(w.mm)}</div>
                      <div style="font-size:12.5px; font-weight:800; color:#1e40af;">🗣️ ${escapeHtml(w.pron)}</div>
                    </div>
                  </div>
                  <div style="text-align:right;">
                    <div style="font-size:15px; font-weight:900;">${escapeHtml(w.th)}</div>
                    <div style="font-size:11px; font-weight:700; color:#475569;">บทที่ ${w.chapter}</div>
                  </div>
                </div>
              `
              )
              .join("")}
          </div>
        </div>
      `;
    } else if (state.homeTab === "mistakes") {
      const byId = new Map(allWords.map((w) => [w.id, w]));
      const items = (p.mistakes || []).map((id) => byId.get(id)).filter(Boolean);
      if (items.length === 0) {
        tabBody = `
          <div class="card card-mint" style="text-align:center; padding:26px;">
            <div style="font-size:44px; margin-bottom:6px;">🌟</div>
            <h3 style="margin:0 0 6px; font-size:18px; font-weight:900;">ยังไม่มีคำที่ตอบผิดเลย!</h3>
            <p style="margin:0; font-size:13.5px; font-weight:700; color:#334155;">คำไหนที่ตอบผิดหรือหมดเวลาจะถูกรวมไว้ที่นี่เพื่อทบทวนครับ</p>
          </div>
        `;
      } else {
        tabBody = `
          <div class="card card-pink">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
              <div>
                <h3 style="margin:0; font-size:17px; font-weight:900;">📝 คลังคำผิด (${items.length} คำ)</h3>
                <div style="font-size:12.5px; font-weight:700; color:#334155;">ตอบถูกในโหมดทบทวนเพื่อปลดออกจากรายการคำผิด</div>
              </div>
              <button type="button" class="btn btn-yellow" data-action="start-review">🎯 เริ่มทบทวนทันที</button>
            </div>
            ${items
              .map(
                (w, idx) => `
                <div class="word-row recap-bad">
                  <div style="display:flex; align-items:center; gap:10px;">
                    <span class="num-pill">${idx + 1}</span>
                    <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(w.mm)}" data-rate="1">🔊</button>
                    <div>
                      <div class="myanmar-text" style="font-size:21px; font-weight:800;">${escapeHtml(w.mm)}</div>
                      <div style="font-size:12.5px; font-weight:800; color:#1e40af;">🗣️ ${escapeHtml(w.pron)}</div>
                    </div>
                  </div>
                  <div style="text-align:right;">
                    <div style="font-size:15px; font-weight:900;">${escapeHtml(w.th)}</div>
                    <div style="font-size:11px; font-weight:700; color:#475569;">บทที่ ${w.chapter}</div>
                  </div>
                </div>
              `
              )
              .join("")}
          </div>
        `;
      }
    }

    return `
      <section class="card card-yellow">
        <div style="display:flex; align-items:center; gap:16px; flex-wrap:wrap;">
          <div style="margin:0 auto;">${window.MascotUI.renderMascotSVG("happy")}</div>
          <div style="flex:1; min-width:220px;">
            <div class="speech-bubble">มิงกะลาบา คุณ${escapeHtml(p.name)}! พร้อมลุยบทที่ ${currentChNo} หรือยัง 🦉</div>
            <h1 style="margin:4px 0 4px; font-size:21px; font-weight:900;">${currentCh.icon} ${escapeHtml(currentCh.title)}</h1>
            <p style="margin:0 0 12px; font-size:13px; font-weight:700; color:#334155;">
              คลังคำศัพท์ครบ <strong>24 บท (${allWords.length} คำ)</strong> จากหนังสือเรียน • ทำได้ตั้งแต่ <strong>60% ขึ้นไป</strong> ผ่านปลดล็อกบทถัดไปทันที!
            </p>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-mint" data-action="start-quiz" data-chapter="${currentChNo}">
                🎮 เล่นบทที่ ${currentChNo} เลย!
              </button>
              <button type="button" class="btn btn-sky" data-action="open-study" data-chapter="${currentChNo}">
                📖 ท่องศัพท์บทที่ ${currentChNo} ก่อน
              </button>
            </div>
          </div>
        </div>
      </section>

      <section class="stats-grid">
        <div class="stat-box bg-yellow">
          <div class="stat-value">บท ${currentChNo}</div>
          <div class="stat-label">ปลดล็อก / ${chapters.length}</div>
        </div>
        <div class="stat-box bg-mint">
          <div class="stat-value">${passedCount} บท</div>
          <div class="stat-label">ผ่านแล้วทั้งหมด</div>
        </div>
        <div class="stat-box bg-sky">
          <div class="stat-value">${accuracy}%</div>
          <div class="stat-label">ความแม่นยำ</div>
        </div>
        <div class="stat-box bg-coral">
          <div class="stat-value">${mistakeCount}</div>
          <div class="stat-label">คำรอทบทวน</div>
        </div>
      </section>

      <div class="nav-tabs">
        <button type="button" class="nav-tab ${state.homeTab === "chapters" ? "active" : ""}" data-action="set-tab" data-tab="chapters">
          🗺️ แผนที่ 24 บท
        </button>
        <button type="button" class="nav-tab ${state.homeTab === "dictionary" ? "active" : ""}" data-action="set-tab" data-tab="dictionary">
          📖 คลัง 291 คำ
        </button>
        <button type="button" class="nav-tab ${state.homeTab === "mistakes" ? "active" : ""}" data-action="set-tab" data-tab="mistakes">
          📝 คำผิด (${mistakeCount})
        </button>
      </div>

      ${tabBody}
    `;
  }

  function renderStudy() {
    const ch = getChapters().find((c) => c.chapter === state.studyChapterNo) || getChapters()[0];
    const isUnlocked = ch.chapter <= (state.player.unlockedChapter || 1);
    const isReadingAll = state.speakingSeqIdx >= 0;

    return `
      <div class="card card-sky">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
          <button type="button" class="btn btn-sm" data-action="go-home">← กลับแผนที่</button>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm ${isReadingAll ? "btn-coral" : "btn-yellow"}" data-action="${isReadingAll ? "stop-seq" : "speak-study-all"}">
              ${isReadingAll ? "⏹️ หยุดอ่าน" : `🔊 อ่านออกเสียงทั้งบท (${ch.words.length} คำ)`}
            </button>
            ${
              isUnlocked
                ? `<button type="button" class="btn btn-sm btn-mint" data-action="start-quiz" data-chapter="${ch.chapter}">🎮 พร้อมแล้ว! เริ่มทายศัพท์บทนี้</button>`
                : ""
            }
          </div>
        </div>

        <h2 style="margin:0 0 12px; font-size:19px; font-weight:900;">${ch.icon} ท่องศัพท์ ${escapeHtml(ch.title)}</h2>

        ${ch.words
          .map(
            (w, idx) => `
            <div class="word-row ${state.speakingSeqIdx === idx ? "speaking-now" : ""}">
              <div style="display:flex; align-items:center; gap:10px;">
                <span class="num-pill">${idx + 1}</span>
                <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(w.mm)}" data-rate="1" title="ฟังปกติ">🔊</button>
                <button type="button" class="btn btn-sm btn-yellow" data-action="speak-word" data-mm="${escapeHtml(w.mm)}" data-rate="0.75" title="ฟังช้าๆ">🐢</button>
                <div>
                  <div class="myanmar-text" style="font-size:23px; font-weight:800;">${escapeHtml(w.mm)}</div>
                  <div style="font-size:13px; font-weight:800; color:#1e40af;">🗣️ คำอ่าน: ${escapeHtml(w.pron)}</div>
                </div>
              </div>
              <div style="font-size:16px; font-weight:900; text-align:right;">${escapeHtml(w.th)}</div>
            </div>
          `
          )
          .join("")}
      </div>
    `;
  }

  function renderQuiz() {
    const qz = state.quiz;
    const total = qz.questions.length;
    const cur = qz.questions[qz.currentIndex];
    const progressPct = Math.round(((qz.currentIndex + (qz.answered ? 1 : 0)) / total) * 100);
    const letters = ["ก", "ข", "ค", "ง"];
    const remain = typeof qz.timeLeftMs === "number" ? qz.timeLeftMs : TIME_LIMIT_MS;
    const secCeil = Math.ceil(remain / 1000);
    const timerPct = Math.max(0, Math.min(100, (remain / TIME_LIMIT_MS) * 100));
    const timerCls = secCeil <= 3 ? "danger" : secCeil <= 5 ? "warn" : "";

    return `
      <div class="card">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" data-action="go-home">← แผนที่</button>
            <span class="btn btn-sm btn-lavender" style="cursor:default;">${escapeHtml(qz.title)}</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm ${state.timerEnabled ? "btn-yellow" : ""}" data-action="toggle-timer" title="เปิด/ปิดตัวจับเวลา 10 วินาที">
              ⏱️ จับเวลา: ${state.timerEnabled ? "เปิด" : "ปิด"}
            </button>
            <span class="btn btn-sm" style="cursor:default;">ข้อ ${qz.currentIndex + 1}/${total}</span>
            <span class="btn btn-sm btn-mint" style="cursor:default;">⭐ ${qz.score}</span>
          </div>
        </div>

        <div class="progress-track">
          <div class="progress-fill" style="width:${progressPct}%;"></div>
        </div>

        ${
          state.timerEnabled
            ? `
              <div class="timer-row">
                <span id="quizTimerBadge" class="timer-badge ${timerCls}">
                  ${qz.answered ? (qz.timedOut ? "⏰ หมดเวลา" : `⏱️ ${(remain / 1000).toFixed(1)} วิ`) : `⏱️ ${(remain / 1000).toFixed(1)} วิ`}
                </span>
                <div class="timer-bar-track">
                  <div id="quizTimerBar" class="timer-bar-fill ${timerCls}" style="width:${timerPct}%;"></div>
                </div>
              </div>
            `
            : ""
        }

        <div class="question-box">
          <div style="display:flex; align-items:center; justify-content:center; gap:14px; flex-wrap:wrap;">
            <div style="width:78px; height:78px; flex-shrink:0;">
              ${window.MascotUI.renderMascotSVG(qz.mascotMood).replace('class="mascot-svg', 'style="width:78px;height:78px;" class="mascot-svg')}
            </div>
            <div style="min-width:200px;">
              <div style="font-size:12.5px; font-weight:800; color:#475569;">คำศัพท์พม่านี้แปลว่าอะไร?</div>
              <div class="burmese-word-big myanmar-text">${escapeHtml(cur.word.mm)}</div>
              ${
                qz.answered
                  ? `
                    <div style="display:flex; align-items:center; justify-content:center; gap:8px; flex-wrap:wrap; margin-top:6px;">
                      <span class="pron-pill">🗣️ คำอ่าน: ${escapeHtml(cur.word.pron)}</span>
                      <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(cur.word.mm)}" data-rate="1">🔊 ฟังเสียงพม่า</button>
                    </div>
                  `
                  : ""
              }
            </div>
          </div>
        </div>

        <div class="options-grid">
          ${cur.options
            .map((opt, idx) => {
              let extra = "";
              if (qz.answered) {
                if (opt.isCorrect) extra = "correct";
                else if (idx === qz.selectedIndex) extra = "wrong";
                else extra = "dimmed";
              }
              return `
                <button type="button" class="option-btn ${extra}" data-action="choose-opt" data-index="${idx}" ${qz.answered ? "disabled" : ""}>
                  <span class="option-letter">${letters[idx]}</span>
                  <span>${escapeHtml(opt.th)}</span>
                </button>
              `;
            })
            .join("")}
        </div>

        ${
          qz.answered
            ? `
              <div class="feedback-banner ${qz.lastCorrect ? "ok" : "bad"}">
                <div>
                  <div style="font-size:16px; font-weight:900;">
                    ${qz.lastCorrect ? "✅ ถูกต้อง เก่งมาก!" : qz.timedOut ? "⏰ หมดเวลา 10 วินาทีแล้ว!" : "❌ ยังไม่ถูกนะ จำคำนี้ไว้!"}
                  </div>
                  <div style="font-size:13.5px; font-weight:700; color:#1e293b;">
                    ความหมาย: <strong>${escapeHtml(cur.word.th)}</strong> • คำอ่าน: <strong>${escapeHtml(cur.word.pron)}</strong>
                  </div>
                </div>
                <button type="button" class="btn btn-yellow" data-action="next-q">
                  ${qz.currentIndex + 1 < total ? "คำต่อไป ➜" : "ดูผลคะแนน 🎉"}
                </button>
              </div>
            `
            : `<div style="text-align:center; font-size:12.5px; font-weight:700; color:#475569;">เลือกคำแปลภาษาไทยที่ถูกต้อง (ผ่านเกณฑ์ ${getPassThreshold(total)}/${total} ปลดล็อกบทถัดไป)</div>`
        }

        ${
          qz.answeredLog.length > 0
            ? `
              <div style="margin-top:14px; padding:12px; border-radius:16px; background:#f8fafc; border:2px solid #1e293b;">
                <div style="font-size:13px; font-weight:900; margin-bottom:8px;">📚 คำอ่านและคำแปลที่ผ่านมา (${qz.answeredLog.length}/${total}):</div>
                <div style="max-height:220px; overflow-y:auto;">
                  ${qz.answeredLog
                    .slice()
                    .reverse()
                    .map((it) => {
                      const ok = it.status === "correct";
                      return `
                        <div class="word-row ${ok ? "recap-ok" : "recap-bad"}">
                          <div style="display:flex; align-items:center; gap:8px;">
                            <span class="num-pill">#${it.no}</span>
                            <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(it.word.mm)}" data-rate="1">🔊</button>
                            <div>
                              <div class="myanmar-text" style="font-size:19px; font-weight:800;">${escapeHtml(it.word.mm)}</div>
                              <div style="font-size:12px; font-weight:800; color:#1e40af;">🗣️ ${escapeHtml(it.word.pron)}</div>
                            </div>
                          </div>
                          <div style="text-align:right;">
                            <div style="font-size:14px; font-weight:900;">${escapeHtml(it.word.th)}</div>
                            <div style="font-size:11px; font-weight:800;">${ok ? "✅ ถูก" : it.status === "timeout" ? "⏰ หมดเวลา" : "❌ ผิด"}</div>
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>
              </div>
            `
            : ""
        }
      </div>
    `;
  }

  function renderResult() {
    const qz = state.quiz;
    const total = qz.questions.length;
    const passMin = getPassThreshold(total);
    const passed = qz.mode === "chapter" && qz.score >= passMin;
    const totalChapters = getChapters().length;
    const canNext =
      qz.mode === "chapter" &&
      qz.chapterNo < totalChapters &&
      (passed || (state.player.unlockedChapter || 1) > qz.chapterNo);
    const isReadingAll = state.speakingSeqIdx >= 0;

    const title =
      qz.mode === "review"
        ? "👏 ทบทวนคำผิดเรียบร้อย!"
        : qz.score === total
        ? `⭐ สุดยอดเต็ม ${total}/${total}! ผ่านบทที่ ${qz.chapterNo}!`
        : passed
        ? `🎉 ผ่านบทที่ ${qz.chapterNo} แล้ว! (ปลดล็อกบทที่ ${Math.min(qz.chapterNo + 1, totalChapters)})`
        : `💪 อีกนิดเดียว! ต้องได้อย่างน้อย ${passMin}/${total} เพื่อผ่านบทนี้`;

    return `
      <div class="card ${passed ? "card-mint" : "card-yellow"}" style="text-align:center;">
        <div>${window.MascotUI.renderMascotSVG(qz.mascotMood)}</div>
        <h2 style="margin:6px 0 4px; font-size:21px; font-weight:900;">${title}</h2>
        <div style="font-size:44px; font-weight:900; margin:4px 0;">${qz.score} / ${total}</div>

        <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap; margin:14px 0 18px;">
          ${
            canNext
              ? `<button type="button" class="btn btn-lg btn-mint" data-action="start-quiz" data-chapter="${qz.chapterNo + 1}">🚀 ไปบทที่ ${qz.chapterNo + 1} เลย!</button>`
              : ""
          }
          ${
            qz.mode === "chapter"
              ? `<button type="button" class="btn btn-lg btn-yellow" data-action="start-quiz" data-chapter="${qz.chapterNo}">🔄 เล่นบทที่ ${qz.chapterNo} อีกครั้ง</button>`
              : ""
          }
          <button type="button" class="btn btn-lg btn-sky" data-action="go-home">🗺️ กลับหน้าแผนที่</button>
        </div>

        <div style="text-align:left; border-top:2px dashed #94a3b8; padding-top:14px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
            <strong style="font-size:15px;">📖 เฉลยคำศัพท์และออกเสียงครบทั้ง ${qz.answeredLog.length} คำ:</strong>
            <button type="button" class="btn btn-sm ${isReadingAll ? "btn-coral" : "btn-sky"}" data-action="${isReadingAll ? "stop-seq" : "speak-result-all"}">
              ${isReadingAll ? "⏹️ หยุดอ่าน" : `🔊 อ่านออกเสียงครบทั้ง ${qz.answeredLog.length} คำ`}
            </button>
          </div>
          ${qz.answeredLog
            .map((it, idx) => {
              const ok = it.status === "correct";
              return `
                <div class="word-row ${ok ? "recap-ok" : "recap-bad"} ${state.speakingSeqIdx === idx ? "speaking-now" : ""}">
                  <div style="display:flex; align-items:center; gap:9px;">
                    <span class="num-pill">${it.no}</span>
                    <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(it.word.mm)}" data-rate="1">🔊</button>
                    <div>
                      <div class="myanmar-text" style="font-size:21px; font-weight:800;">${escapeHtml(it.word.mm)}</div>
                      <div style="font-size:12.5px; font-weight:800; color:#1e40af;">🗣️ คำอ่าน: ${escapeHtml(it.word.pron)}</div>
                    </div>
                  </div>
                  <div style="text-align:right;">
                    <div style="font-size:15px; font-weight:900;">${escapeHtml(it.word.th)}</div>
                    <div style="font-size:11.5px; font-weight:800;">${ok ? "✅ ตอบถูก" : it.status === "timeout" ? "⏰ หมดเวลา" : "❌ ตอบผิด"}</div>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  function render() {
    const root = document.getElementById("app");
    if (!root) return;
    let body = "";
    if (state.view === "welcome") body = renderWelcome();
    else if (state.view === "study") body = renderStudy();
    else if (state.view === "quiz" && state.quiz) body = renderQuiz();
    else if (state.view === "result" && state.quiz) body = renderResult();
    else body = renderHome();

    root.innerHTML = renderTopBar() + body;

    const searchInp = document.getElementById("dictSearchInput");
    if (searchInp) {
      searchInp.addEventListener("input", (ev) => {
        state.dictSearch = ev.target.value;
        const pos = ev.target.selectionStart;
        render();
        const nextInp = document.getElementById("dictSearchInput");
        if (nextInp) {
          nextInp.focus();
          nextInp.setSelectionRange(pos, pos);
        }
      });
    }
    const chSel = document.getElementById("dictChapterSelect");
    if (chSel) {
      chSel.addEventListener("change", (ev) => {
        state.dictFilterChapter = Number(ev.target.value || 0);
        render();
      });
    }
  }

  document.addEventListener("submit", (e) => {
    if (e.target && e.target.id === "welcomeForm") {
      e.preventDefault();
      const inp = document.getElementById("welcomeNameInput");
      const name = inp ? inp.value.trim() : "";
      if (!name) return;
      savePlayer({
        ...state.player,
        name,
        avatar: state.welcomeAvatar,
        hasNamed: true,
      });
      window.SoundFX.ensureBgm();
      window.SoundFX.correct();
      state.view = "home";
      render();
    }
  });

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.getAttribute("data-action");

    if (action === "go-home") {
      stopTimer();
      window.SoundFX.stopSpeech();
      state.speakingSeqIdx = -1;
      state.quiz = null;
      window.SoundFX.pop();
      state.view = state.player.hasNamed ? "home" : "welcome";
      render();
    } else if (action === "edit-name") {
      stopTimer();
      window.SoundFX.stopSpeech();
      state.welcomeAvatar = state.player.avatar || "🦉";
      state.view = "welcome";
      render();
    } else if (action === "toggle-sfx") {
      window.SoundFX.toggle();
      render();
    } else if (action === "toggle-bgm") {
      window.SoundFX.toggleBgm();
      render();
    } else if (action === "pick-avatar") {
      state.welcomeAvatar = btn.getAttribute("data-avatar") || "🦉";
      document.querySelectorAll(".avatar-option").forEach((el) => el.classList.remove("selected"));
      btn.classList.add("selected");
      window.SoundFX.pop();
    } else if (action === "set-tab") {
      window.SoundFX.stopSpeech();
      state.speakingSeqIdx = -1;
      state.homeTab = btn.getAttribute("data-tab") || "chapters";
      window.SoundFX.pop();
      render();
    } else if (action === "open-study") {
      window.SoundFX.stopSpeech();
      state.speakingSeqIdx = -1;
      state.studyChapterNo = Number(btn.getAttribute("data-chapter") || 1);
      state.view = "study";
      window.SoundFX.pop();
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (action === "start-quiz") {
      startChapterQuiz(Number(btn.getAttribute("data-chapter") || 1));
    } else if (action === "start-review") {
      startMistakeQuiz();
    } else if (action === "toggle-timer") {
      state.timerEnabled = !state.timerEnabled;
      stopTimer();
      window.SoundFX.pop();
      render();
      if (state.timerEnabled && state.view === "quiz" && state.quiz && !state.quiz.answered) {
        startTimer();
      }
    } else if (action === "choose-opt") {
      answerChoice(Number(btn.getAttribute("data-index")));
    } else if (action === "next-q") {
      nextQuestion();
    } else if (action === "speak-word") {
      const mm = btn.getAttribute("data-mm") || "";
      const rate = Number(btn.getAttribute("data-rate") || 1);
      state.speakingSeqIdx = -1;
      window.SoundFX.speakBurmese(mm, rate);
    } else if (action === "speak-study-all") {
      const ch = getChapters().find((c) => c.chapter === state.studyChapterNo);
      if (!ch) return;
      window.SoundFX.speakSequence(
        ch.words.map((w) => w.mm),
        0.95,
        (idx) => { state.speakingSeqIdx = idx; render(); },
        () => { state.speakingSeqIdx = -1; render(); }
      );
    } else if (action === "speak-result-all") {
      if (!state.quiz) return;
      window.SoundFX.speakSequence(
        state.quiz.answeredLog.map((it) => it.word.mm),
        0.95,
        (idx) => { state.speakingSeqIdx = idx; render(); },
        () => { state.speakingSeqIdx = -1; render(); }
      );
    } else if (action === "stop-seq") {
      window.SoundFX.stopSpeech();
      state.speakingSeqIdx = -1;
      render();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (state.view !== "quiz" || !state.quiz) return;
    if (!state.quiz.answered) {
      if (["1", "2", "3", "4"].includes(e.key)) answerChoice(Number(e.key) - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      nextQuestion();
    }
  });

  window.addEventListener("DOMContentLoaded", () => {
    state.player = loadPlayer();
    state.welcomeAvatar = state.player.avatar || "🦉";
    state.view = state.player.hasNamed ? "home" : "welcome";
    render();
  });
})();

// 🦉 ฝึกคำศัพท์พม่า 24 บท (291 คำตามหนังสือ) — Main Game Engine
(function () {
  const STORAGE_KEY = "mm_book_quiz_player_v1";
  const AUTH_STORAGE_KEY = "mm_book_quiz_auth_v1";
  const AUTH_SALT = "mm_book_quiz_salt_2026:";
  const AUTH_HASH = "57d8b7a4f27541cff8f102b4ee3ca3a4533031c778305fc2b211d917c3fe5598";
  const AUTH_TOKEN = AUTH_HASH.slice(0, 16);
  const TIME_LIMIT_MS = 10000;
  const AVATARS = ["🦉", "🐱", "🐼", "🐰", "🦊", "🐥", "🐸", "🐻"];

  const state = {
    view: "auth", // "auth" | "welcome" | "home" | "study" | "quiz" | "result" | "speaking" | "speaking-result" | "writing" | "writing-result"
    isAuthenticated: false,
    authError: "",
    authChecking: false,
    showAuthPassword: false,
    homeTab: "chapters", // "chapters" | "speaking" | "writing" | "dictionary" | "mistakes"
    player: null,
    timerEnabled: true,
    showSpeakingPron: true,
    studyChapterNo: 1,
    dictFilterChapter: 0,
    dictSearch: "",
    speakingSeqIdx: -1,
    quiz: null,
    speaking: null,
    writing: null,
    welcomeAvatar: "🦉",
  };

  async function sha256HexBrowser(str) {
    if (window.crypto && window.crypto.subtle) {
      const data = new TextEncoder().encode(str);
      const buf = await window.crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    return "";
  }

  function persistAuthSession(token) {
    const val = token || AUTH_TOKEN;
    try { localStorage.setItem(AUTH_STORAGE_KEY, val); } catch {}
    try { sessionStorage.setItem(AUTH_STORAGE_KEY, val); } catch {}
    try {
      document.cookie = `${AUTH_STORAGE_KEY}=${encodeURIComponent(val)}; max-age=2592000; path=/; SameSite=Lax`;
    } catch {}
  }

  function clearAuthSession() {
    try { localStorage.removeItem(AUTH_STORAGE_KEY); } catch {}
    try { sessionStorage.removeItem(AUTH_STORAGE_KEY); } catch {}
    try {
      document.cookie = `${AUTH_STORAGE_KEY}=; max-age=0; path=/; SameSite=Lax`;
    } catch {}
  }

  function hasValidAuthSession() {
    try {
      if (localStorage.getItem(AUTH_STORAGE_KEY) === AUTH_TOKEN) return true;
    } catch {}
    try {
      if (sessionStorage.getItem(AUTH_STORAGE_KEY) === AUTH_TOKEN) {
        persistAuthSession(AUTH_TOKEN);
        return true;
      }
    } catch {}
    try {
      const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${AUTH_STORAGE_KEY}=([^;]+)`));
      if (m && decodeURIComponent(m[1]) === AUTH_TOKEN) {
        persistAuthSession(AUTH_TOKEN);
        return true;
      }
    } catch {}
    return false;
  }

  async function verifyAccessPassword(rawInput) {
    const clean = String(rawInput || "").trim();
    if (!clean) return { ok: false, error: "กรุณากรอกรหัสผ่านก่อนเข้าใช้งาน" };

    const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
    if (isHttp) {
      try {
        const res = await fetch("/api/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: clean }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json && json.ok) {
          return { ok: true, token: json.token || AUTH_TOKEN };
        }
        return { ok: false, error: (json && json.error) || "รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง" };
      } catch {
        // Fallback to local SHA-256 check if offline/static preview
      }
    }

    const digest = await sha256HexBrowser(AUTH_SALT + clean);
    if (digest && digest === AUTH_HASH) {
      return { ok: true, token: AUTH_TOKEN };
    }
    return { ok: false, error: "รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง" };
  }

  const SPEAK_PASS_SCORE = 30;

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
            speakingPassedChapters: Array.isArray(p.speakingPassedChapters) ? p.speakingPassedChapters : [],
            speakingBestScores: p.speakingBestScores && typeof p.speakingBestScores === "object" ? p.speakingBestScores : {},
            writingPassedChapters: Array.isArray(p.writingPassedChapters) ? p.writingPassedChapters : [],
            writingBestScores: p.writingBestScores && typeof p.writingBestScores === "object" ? p.writingBestScores : {},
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
      speakingPassedChapters: [],
      speakingBestScores: {},
      writingPassedChapters: [],
      writingBestScores: {},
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

  // ============================================================================
  // 🎙️ Speaking Practice Game Engine (24 Chapters — Native Burmese Pronunciation)
  // ============================================================================
  function stopSpeakingHelpers() {
    if (window.BurmeseSpeech) {
      window.BurmeseSpeech.stopListening();
      if (window.BurmeseSpeech.isRecordingSelf()) {
        window.BurmeseSpeech.toggleSelfRecord({});
      }
      window.BurmeseSpeech.clearRecordedAudio();
    }
  }

  function startSpeakingChapter(chapterNo) {
    const ch = getChapters().find((c) => c.chapter === chapterNo);
    if (!ch) return;
    stopTimer();
    stopSpeakingHelpers();
    window.SoundFX.stopSpeech();
    window.SoundFX.ensureBgm();
    window.SoundFX.pop();
    state.speakingSeqIdx = -1;

    const words = ch.words.map((w) => ({
      ...w,
      chapter: ch.chapter,
      chapterTitle: ch.title,
    }));

    state.speaking = {
      chapterNo: ch.chapter,
      icon: ch.icon,
      title: ch.title,
      words,
      currentIndex: 0,
      isListening: false,
      isRecordingSelf: false,
      recordedUrl: null,
      showSelfRecorder: !(window.BurmeseSpeech && window.BurmeseSpeech.isSupported),
      interimText: "",
      spokenText: "",
      lastScore: null, // null | 0..100
      bestCurrentScore: 0,
      passedCurrent: false,
      errorMsg: "",
      mascotMood: "happy",
      log: [], // [{ no, word, score, status: "passed" | "self" | "skipped" }]
    };

    state.view = "speaking";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function getSpeakingRating(score) {
    if (score >= 85) return { label: "🌟 เป๊ะเหมือนเจ้าของภาษา!", tone: "ok" };
    if (score >= 60) return { label: "✨ ออกเสียงชัดเจนมาก!", tone: "ok" };
    if (score >= SPEAK_PASS_SCORE) return { label: "✅ ผ่าน! ออกเสียงใกล้เคียงแล้ว เก่งมาก!", tone: "ok" };
    return { label: "🔄 ลองฟังเจ้าของภาษาแล้วพูดใหม่อีกครั้งนะ", tone: "bad" };
  }

  function toggleSpeakingMic() {
    const sp = state.speaking;
    if (!sp || !window.BurmeseSpeech) return;

    if (sp.isListening) {
      window.BurmeseSpeech.stopListening();
      sp.isListening = false;
      render();
      return;
    }

    if (!window.BurmeseSpeech.isSupported) {
      sp.showSelfRecorder = true;
      sp.errorMsg = "เบราว์เซอร์นี้ไม่รองรับตรวจเสียงอัตโนมัติ (แนะนำ Chrome บน Android/PC) สามารถใช้ปุ่มอัดเสียงตัวเองด้านล่างเพื่อฟังเทียบกับเจ้าของภาษาได้เลยครับ";
      render();
      return;
    }

    window.SoundFX.stopSpeech();
    sp.errorMsg = "";
    sp.interimText = "";
    sp.isListening = true;
    sp.mascotMood = "happy";
    render();

    const curWord = sp.words[sp.currentIndex];
    let handledFinal = false;

    window.BurmeseSpeech.startListening({
      onInterim(text) {
        if (!state.speaking || state.view !== "speaking") return;
        state.speaking.interimText = text;
        const liveEl = document.getElementById("speakingLiveHeard");
        if (liveEl) liveEl.textContent = text;
      },
      onResult(finalText, alternatives) {
        if (!state.speaking || state.view !== "speaking" || handledFinal) return;
        handledFinal = true;
        const { score, bestText } = window.BurmeseSpeech.evaluateAlternatives(
          curWord.mm,
          finalText,
          alternatives
        );
        state.speaking.isListening = false;
        state.speaking.interimText = "";
        state.speaking.spokenText = bestText || finalText;
        state.speaking.lastScore = score;
        state.speaking.bestCurrentScore = Math.max(state.speaking.bestCurrentScore || 0, score);

        if (score >= SPEAK_PASS_SCORE) {
          state.speaking.passedCurrent = true;
          state.speaking.mascotMood = score >= 90 ? "party" : "cheer";
          window.SoundFX.correct();
        } else {
          state.speaking.mascotMood = "oops";
          window.SoundFX.wrong();
        }
        render();
      },
      onError(err) {
        if (!state.speaking || state.view !== "speaking") return;
        state.speaking.isListening = false;
        state.speaking.interimText = "";
        const inApp = Boolean(window.BurmeseSpeech && window.BurmeseSpeech.isInAppBrowser());
        if (err === "not-allowed" || err === "service-not-allowed") {
          state.speaking.errorMsg = inApp
            ? "แอปแชท (LINE / Messenger / Facebook) บล็อกไมโครโฟน กรุณากดปุ่ม 'คัดลอกลิงก์' ด้านล่างแล้วไปเปิดในแอป Chrome หรือกดจุด 3 จุดมุมขวาบนเลือก 'เปิดในเบราว์เซอร์' ครับ"
            : "ไม่ได้รับสิทธิ์ไมโครโฟน: กรุณาเปิดลิงก์นี้ในแอป Chrome (อย่าเปิดผ่านแชท LINE/Messenger) หรือกดปุ่ม 'ขอสิทธิ์ไมโครโฟน' ด้านล่าง / เปิดสิทธิ์ไมโครโฟนในการตั้งค่าเว็บครับ";
          state.speaking.isPermError = true;
        } else if (err === "no-speech") {
          state.speaking.errorMsg = "ไม่ได้ยินเสียงพูด ลองกดปุ่มไมค์แล้วพูดให้ดังชัดเจนใกล้ไมโครโฟนอีกครั้งครับ";
          state.speaking.isPermError = false;
        } else if (err === "network") {
          state.speaking.errorMsg = "เชื่อมต่อระบบตรวจเสียงไม่สำเร็จ กรุณาเช็กอินเทอร์เน็ต หรือใช้โหมดอัดเสียงเทียบเองด้านล่างครับ";
          state.speaking.showSelfRecorder = true;
          state.speaking.isPermError = false;
        } else {
          state.speaking.errorMsg = "ตรวจเสียงไม่สำเร็จ ลองกดพูดอีกครั้ง หรือใช้ปุ่มอัดเสียงเทียบเองด้านล่างได้ครับ";
          state.speaking.showSelfRecorder = true;
          state.speaking.isPermError = false;
        }
        render();
      },
      onEnd() {
        if (!state.speaking || state.view !== "speaking") return;
        if (state.speaking.isListening) {
          state.speaking.isListening = false;
          render();
        }
      },
    });
  }

  function toggleSelfVoiceRecord() {
    const sp = state.speaking;
    if (!sp || !window.BurmeseSpeech) return;
    window.SoundFX.stopSpeech();
    if (sp.isListening) {
      window.BurmeseSpeech.stopListening();
      sp.isListening = false;
    }
    sp.errorMsg = "";
    window.BurmeseSpeech.toggleSelfRecord({
      onStateChange(rec) {
        if (!state.speaking) return;
        state.speaking.isRecordingSelf = rec;
        render();
      },
      onRecorded(url) {
        if (!state.speaking) return;
        state.speaking.recordedUrl = url;
        window.SoundFX.pop();
        render();
      },
      onError(msg) {
        if (!state.speaking) return;
        state.speaking.errorMsg = msg;
        render();
      },
    });
  }

  function confirmSelfSpeakingPass() {
    const sp = state.speaking;
    if (!sp) return;
    sp.passedCurrent = true;
    if (!sp.bestCurrentScore || sp.bestCurrentScore < 80) {
      sp.bestCurrentScore = 80;
    }
    sp.lastScore = sp.bestCurrentScore;
    sp.mascotMood = "cheer";
    window.SoundFX.correct();
    nextSpeakingWord("self");
  }

  function nextSpeakingWord(forcedStatus) {
    const sp = state.speaking;
    if (!sp) return;
    stopSpeakingHelpers();
    window.SoundFX.stopSpeech();
    window.SoundFX.pop();

    const curWord = sp.words[sp.currentIndex];
    const status = forcedStatus || (sp.passedCurrent ? "passed" : "skipped");
    const recordedScore = status === "skipped" ? Math.max(0, sp.bestCurrentScore || 0) : Math.max(SPEAK_PASS_SCORE, sp.bestCurrentScore || 80);

    sp.log.push({
      no: sp.currentIndex + 1,
      word: curWord,
      score: recordedScore,
      status,
    });

    if (sp.currentIndex + 1 < sp.words.length) {
      sp.currentIndex += 1;
      sp.isListening = false;
      sp.isRecordingSelf = false;
      sp.recordedUrl = null;
      sp.interimText = "";
      sp.spokenText = "";
      sp.lastScore = null;
      sp.bestCurrentScore = 0;
      sp.passedCurrent = false;
      sp.errorMsg = "";
      sp.mascotMood = "happy";
      render();
      return;
    }

    // Finish chapter speaking game
    const total = sp.words.length;
    const passedCount = sp.log.filter((it) => it.status === "passed" || it.status === "self").length;
    const avgScore = total > 0 ? Math.round(sp.log.reduce((acc, it) => acc + it.score, 0) / total) : 0;
    const passMin = getPassThreshold(total);
    const chapterPassed = passedCount >= passMin;

    const p = { ...state.player };
    const prevRec = (p.speakingBestScores || {})[sp.chapterNo] || { passed: 0, total, avgScore: 0 };
    const better =
      passedCount > prevRec.passed ||
      (passedCount === prevRec.passed && avgScore > prevRec.avgScore);
    p.speakingBestScores = {
      ...(p.speakingBestScores || {}),
      [sp.chapterNo]: better ? { passed: passedCount, total, avgScore } : prevRec,
    };

    if (chapterPassed) {
      const set = new Set(p.speakingPassedChapters || []);
      set.add(sp.chapterNo);
      p.speakingPassedChapters = Array.from(set).sort((a, b) => a - b);
      sp.mascotMood = "party";
      window.SoundFX.fanfare();
      setTimeout(() => window.MascotUI.launchConfetti(), 110);
    } else {
      sp.mascotMood = "oops";
      window.SoundFX.tryAgain();
    }
    savePlayer(p);

    sp.summary = { passedCount, total, avgScore, chapterPassed };
    state.view = "speaking-result";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ============================================================================
  // ✍️ Dictation Writing Game Engine (24 Chapters — Touch Handwriting to Burmese)
  // ============================================================================
  function startWritingChapter(chapterNo) {
    const ch = getChapters().find((c) => c.chapter === chapterNo);
    if (!ch) return;
    stopTimer();
    stopSpeakingHelpers();
    window.SoundFX.stopSpeech();
    window.SoundFX.ensureBgm();
    window.SoundFX.pop();
    state.speakingSeqIdx = -1;
    if (window.BurmeseHandwriting) window.BurmeseHandwriting.clear();

    const words = ch.words.map((w) => ({
      ...w,
      chapter: ch.chapter,
      chapterTitle: ch.title,
    }));

    state.writing = {
      chapterNo: ch.chapter,
      icon: ch.icon,
      title: ch.title,
      words,
      currentIndex: 0,
      inputMode: "canvas", // "canvas" | "keyboard"
      typedValue: "",
      strokeCount: 0,
      showGhost: false,
      checking: false,
      candidates: [],
      recognizedText: "",
      lastScore: null,
      passedCurrent: false,
      errorMsg: "",
      mascotMood: "happy",
      log: [], // [{ no, word, recognized, status: "passed" | "skipped" }]
    };

    state.view = "writing";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => {
      if (state.view === "writing" && state.writing && state.writing.words[0]) {
        window.SoundFX.speakBurmese(state.writing.words[0].mm, 0.95);
      }
    }, 350);
  }

  async function checkHandwritingNow() {
    const wr = state.writing;
    if (!wr || wr.checking || !window.BurmeseHandwriting) return;
    const cur = wr.words[wr.currentIndex];
    if (!cur) return;

    wr.checking = true;
    wr.errorMsg = "";
    render();

    const res = await window.BurmeseHandwriting.recognize();
    if (!state.writing || state.view !== "writing") return;
    state.writing.checking = false;

    if (!res.ok) {
      state.writing.errorMsg = res.error || "แปลงลายมือไม่สำเร็จ กรุณาลองเขียนใหม่อีกครั้ง";
      window.SoundFX.wrong();
      render();
      return;
    }

    const evalRes = window.BurmeseHandwriting.evaluateWrittenAnswer(cur.mm, res.candidates);
    state.writing.candidates = evalRes.candidates;
    state.writing.recognizedText = evalRes.matchedText || res.best || "";
    state.writing.lastScore = evalRes.score;

    if (evalRes.exact) {
      state.writing.passedCurrent = true;
      state.writing.mascotMood = "cheer";
      window.SoundFX.correct();
    } else {
      state.writing.mascotMood = "oops";
      window.SoundFX.wrong();
    }
    render();
  }

  function checkTypedWriting(rawText) {
    const wr = state.writing;
    if (!wr || !window.BurmeseHandwriting) return;
    const cur = wr.words[wr.currentIndex];
    const clean = String(rawText || "").trim();
    if (!clean) {
      wr.errorMsg = "กรุณาพิมพ์คำภาษาพม่าก่อนกดตรวจครับ";
      render();
      return;
    }
    wr.typedValue = clean;
    wr.errorMsg = "";
    const evalRes = window.BurmeseHandwriting.evaluateWrittenAnswer(cur.mm, [clean]);
    wr.candidates = [clean];
    wr.recognizedText = clean;
    wr.lastScore = evalRes.score;
    if (evalRes.exact) {
      wr.passedCurrent = true;
      wr.mascotMood = "cheer";
      window.SoundFX.correct();
    } else {
      wr.mascotMood = "oops";
      window.SoundFX.wrong();
    }
    render();
  }

  function nextWritingWord(forcedStatus) {
    const wr = state.writing;
    if (!wr) return;
    window.SoundFX.stopSpeech();
    window.SoundFX.pop();
    if (window.BurmeseHandwriting) window.BurmeseHandwriting.clear();

    const cur = wr.words[wr.currentIndex];
    const status = forcedStatus || (wr.passedCurrent ? "passed" : "skipped");
    wr.log.push({
      no: wr.currentIndex + 1,
      word: cur,
      recognized: wr.recognizedText || "",
      status,
    });

    if (wr.currentIndex + 1 < wr.words.length) {
      wr.currentIndex += 1;
      wr.typedValue = "";
      wr.strokeCount = 0;
      wr.showGhost = false;
      wr.checking = false;
      wr.candidates = [];
      wr.recognizedText = "";
      wr.lastScore = null;
      wr.passedCurrent = false;
      wr.errorMsg = "";
      wr.mascotMood = "happy";
      render();
      const nextWord = wr.words[wr.currentIndex];
      setTimeout(() => {
        if (state.view === "writing" && state.writing && nextWord) {
          window.SoundFX.speakBurmese(nextWord.mm, 0.95);
        }
      }, 300);
      return;
    }

    const total = wr.words.length;
    const passedCount = wr.log.filter((it) => it.status === "passed").length;
    const passMin = getPassThreshold(total);
    const chapterPassed = passedCount >= passMin;

    const p = { ...state.player };
    const prevRec = (p.writingBestScores || {})[wr.chapterNo] || { passed: 0, total };
    p.writingBestScores = {
      ...(p.writingBestScores || {}),
      [wr.chapterNo]: passedCount > prevRec.passed ? { passed: passedCount, total } : prevRec,
    };
    if (chapterPassed) {
      const set = new Set(p.writingPassedChapters || []);
      set.add(wr.chapterNo);
      p.writingPassedChapters = Array.from(set).sort((a, b) => a - b);
      wr.mascotMood = "party";
      window.SoundFX.fanfare();
      setTimeout(() => window.MascotUI.launchConfetti(), 110);
    } else {
      wr.mascotMood = "oops";
      window.SoundFX.tryAgain();
    }
    savePlayer(p);

    wr.summary = { passedCount, total, chapterPassed };
    state.view = "writing-result";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderTopBar() {
    const p = state.player;
    const sfxOn = window.SoundFX.isEnabled();
    const bgmOn = window.SoundFX.isBgmEnabled();
    const bgmInfo = window.SoundFX.getBgmTrackInfo ? window.SoundFX.getBgmTrackInfo() : { index: 1, total: 5, name: "" };
    return `
      <header class="top-bar">
        <button class="brand-btn" data-action="go-home" type="button">
          <div class="brand-badge">🦉</div>
          <div>
            <div class="brand-title">คำศัพท์พม่า 24 บท!</div>
            <div class="brand-sub">ทายศัพท์ • ฝึกออกเสียง • เขียนตามคำบอก (291 คำ)</div>
          </div>
        </button>

        <div class="top-actions">
          ${
            state.isAuthenticated && state.view !== "home" && state.view !== "welcome" && state.view !== "auth"
              ? `<button class="btn btn-sm btn-coral" data-action="go-home" type="button">🏠 ยกเลิก / หน้า HOME</button>`
              : ""
          }
          ${
            state.isAuthenticated && p.hasNamed && state.view === "home"
              ? `<button class="btn btn-sm btn-sky" data-action="edit-name" type="button">${escapeHtml(p.avatar)} ${escapeHtml(p.name)}</button>`
              : ""
          }
          <button class="btn btn-sm ${bgmOn ? "btn-pink" : ""}" data-action="toggle-bgm" type="button" title="${escapeHtml(bgmInfo.name)}">
            ${bgmOn ? `🎵 เพลง ${bgmInfo.index}/${bgmInfo.total}` : "🎵 ปิดเพลง"}
          </button>
          ${bgmOn ? `<button class="btn btn-sm btn-sky" data-action="next-bgm" type="button" title="เปลี่ยนเพลงถัดไป (สุ่ม 5 เพลงไม่ซ้ำ)">⏭️</button>` : ""}
          <button class="btn btn-sm ${sfxOn ? "btn-yellow" : ""}" data-action="toggle-sfx" type="button">
            ${sfxOn ? "🔊 เสียงเปิด" : "🔇 ปิดเสียง"}
          </button>
          ${
            state.isAuthenticated && state.view === "home"
              ? `<button class="btn btn-sm" data-action="lock-app" type="button" title="ล็อกแอปเพื่อให้กรอกรหัสผ่านใหม่">🔐 ล็อกแอป</button>`
              : ""
          }
        </div>
      </header>
    `;
  }

  function renderAuthGate() {
    return `
      <section class="card card-lavender" style="max-width:460px; margin:20px auto; text-align:center;">
        <div>${window.MascotUI.renderMascotSVG(state.authError ? "oops" : "happy")}</div>
        <div class="speech-bubble">🔐 กรุณาใส่รหัสผ่านเพื่อเข้าสู่บทเรียนพม่า 24 บทครับ 🦉</div>
        <h1 style="margin:6px 0 6px; font-size:21px; font-weight:900;">เข้าสู่ระบบเรียนคำศัพท์พม่า 24 บท</h1>
        <p style="margin:0 0 16px; font-size:13px; font-weight:700; color:#334155;">
          ปลดล็อกครบทุกบท (291 คำ) • เลือกทายศัพท์ ท่องศัพท์ หรือฝึกออกเสียงบทไหนก็ได้ทันที!
        </p>

        <form id="authForm" style="text-align:left;">
          <label for="authPasswordInput" style="display:block; font-size:13.5px; font-weight:900; margin-bottom:6px;">
            🔑 รหัสผ่านเข้าใช้งาน:
          </label>
          <div style="display:flex; gap:8px; align-items:center;">
            <input
              id="authPasswordInput"
              class="input-field"
              style="flex:1;"
              type="${state.showAuthPassword ? "text" : "password"}"
              placeholder="กรอกรหัสผ่านเข้าใช้งาน..."
              autocomplete="current-password"
              required
              ${state.authChecking ? "disabled" : ""}
            />
            <button
              type="button"
              class="btn btn-sm"
              data-action="toggle-auth-eye"
              title="แสดง/ซ่อนรหัสผ่าน"
            >
              ${state.showAuthPassword ? "🙈 ซ่อน" : "👁️ ดู"}
            </button>
          </div>

          ${
            state.authError
              ? `<div class="feedback-banner bad" style="margin-top:10px; padding:10px 12px;">
                  <div style="font-size:13px; font-weight:900;">❌ ${escapeHtml(state.authError)}</div>
                </div>`
              : ""
          }

          <button
            type="submit"
            class="btn btn-lg btn-mint"
            style="width:100%; margin-top:14px;"
            ${state.authChecking ? "disabled" : ""}
          >
            ${state.authChecking ? "⏳ กำลังตรวจสอบรหัสผ่าน..." : "🔓 ยืนยันรหัสผ่านเข้าสู่เกม"}
          </button>
        </form>
      </section>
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
          เรียงครบตามหมวดสระและตัวสะกด • ทายคำศัพท์ 4 ตัวเลือก + เกมฝึกออกเสียงเทียบเจ้าของภาษา!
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
              const best = Number((p.bestScores || {})[ch.chapter] || 0);
              const total = ch.words.length;
              const cls = isPassed ? "passed" : "current";
              const statusTxt = isPassed
                ? best >= total
                  ? `⭐ เต็ม ${total}/${total}`
                  : `✅ ผ่านแล้ว (${best}/${total})`
                : best > 0
                ? `🔓 สูงสุด ${best}/${total}`
                : "🔓 เล่นได้เลย";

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
                    <button type="button" class="btn btn-sm ${isPassed ? "btn-mint" : "btn-yellow"}" style="flex:1;" data-action="start-quiz" data-chapter="${ch.chapter}">
                      🎮 ทายศัพท์
                    </button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    } else if (state.homeTab === "speaking") {
      const spPassedCount = (p.speakingPassedChapters || []).length;
      tabBody = `
        <div class="card card-lavender" style="margin-bottom:14px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
            <div>
              <h2 style="margin:0 0 4px; font-size:18px; font-weight:900;">🎙️ เกมฝึกอ่านออกเสียงภาษาพม่า 24 บท (291 คำ)</h2>
              <p style="margin:0; font-size:13px; font-weight:700; color:#334155;">
                ฟังเสียงเจ้าของภาษาแล้วกดไมค์พูดตาม ระบบตรวจความแม่นยำเป็น % (ได้ตั้งแต่ <strong>${SPEAK_PASS_SCORE}%</strong> ผ่านคำนั้นทันที • เลือกฝึกได้ครบทุกบท!)
              </p>
            </div>
            <span class="btn btn-sm btn-mint" style="cursor:default;">🎙️ ผ่านแล้ว ${spPassedCount}/${chapters.length} บท</span>
          </div>
        </div>

        <div class="chapter-grid">
          ${chapters
            .map((ch) => {
              const isSpPassed = (p.speakingPassedChapters || []).includes(ch.chapter);
              const bestObj = (p.speakingBestScores || {})[ch.chapter];
              const total = ch.words.length;
              const cls = isSpPassed ? "passed" : "speaking-ready";
              const statusTxt = bestObj
                ? bestObj.passed >= total
                  ? `⭐ ออกเสียงผ่านครบ ${total}/${total} (เฉลี่ย ${bestObj.avgScore}%)`
                  : isSpPassed
                  ? `✅ ผ่านแล้ว ${bestObj.passed}/${total} (เฉลี่ย ${bestObj.avgScore}%)`
                  : `🎙️ สูงสุด ${bestObj.passed}/${total} (เฉลี่ย ${bestObj.avgScore}%)`
                : "🎙️ พร้อมฝึกออกเสียง";

              return `
                <div class="chapter-card ${cls}">
                  <div>
                    <div class="chapter-title">${ch.icon} ${escapeHtml(ch.title)}</div>
                    <div class="chapter-meta">${total} คำ • ${statusTxt}</div>
                  </div>
                  <div style="display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm btn-sky" style="flex:1;" data-action="open-study" data-chapter="${ch.chapter}">
                      📖 ฟังก่อน
                    </button>
                    <button type="button" class="btn btn-sm ${isSpPassed ? "btn-mint" : "btn-lavender"}" style="flex:1.25;" data-action="start-speaking" data-chapter="${ch.chapter}">
                      🎙️ ฝึกออกเสียง
                    </button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    } else if (state.homeTab === "writing") {
      const wrPassedCount = (p.writingPassedChapters || []).length;
      tabBody = `
        <div class="card card-mint" style="margin-bottom:14px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
            <div>
              <h2 style="margin:0 0 4px; font-size:18px; font-weight:900;">✍️ เกมเขียนตามคำบอกภาษาพม่า 24 บท (291 คำ)</h2>
              <p style="margin:0; font-size:13px; font-weight:700; color:#334155;">
                ฟังเสียงพม่า + ดูความหมาย แล้วใช้นิ้วเขียนตัวอักษรพม่าบนจอมือถือ ระบบจะแปลงลายมือเป็นตัวพิมพ์และตรวจคำตอบให้อัตโนมัติ!
              </p>
            </div>
            <span class="btn btn-sm btn-yellow" style="cursor:default;">✍️ ผ่านแล้ว ${wrPassedCount}/${chapters.length} บท</span>
          </div>
        </div>

        <div class="chapter-grid">
          ${chapters
            .map((ch) => {
              const isWrPassed = (p.writingPassedChapters || []).includes(ch.chapter);
              const bestObj = (p.writingBestScores || {})[ch.chapter];
              const total = ch.words.length;
              const cls = isWrPassed ? "passed" : "writing-ready";
              const statusTxt = bestObj
                ? bestObj.passed >= total
                  ? `⭐ เขียนถูกครบ ${total}/${total}`
                  : isWrPassed
                  ? `✅ ผ่านแล้ว ${bestObj.passed}/${total}`
                  : `✍️ สูงสุด ${bestObj.passed}/${total}`
                : "✍️ พร้อมฝึกเขียนตามคำบอก";

              return `
                <div class="chapter-card ${cls}">
                  <div>
                    <div class="chapter-title">${ch.icon} ${escapeHtml(ch.title)}</div>
                    <div class="chapter-meta">${total} คำ • ${statusTxt}</div>
                  </div>
                  <div style="display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm btn-sky" style="flex:1;" data-action="open-study" data-chapter="${ch.chapter}">
                      📖 ดูตัวเขียน
                    </button>
                    <button type="button" class="btn btn-sm ${isWrPassed ? "btn-mint" : "btn-pink"}" style="flex:1.3;" data-action="start-writing" data-chapter="${ch.chapter}">
                      ✍️ เขียนตามคำบอก
                    </button>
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
              ปลดล็อกครบทั้ง <strong>24 บท (${allWords.length} คำ)</strong> แล้ว! เลือกเรียน ทายศัพท์ หรือฝึกออกเสียงบทไหนก่อนก็ได้ทันที!
            </p>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-mint" data-action="start-quiz" data-chapter="${currentChNo}">
                🎮 ทายศัพท์บทที่ ${currentChNo}
              </button>
              <button type="button" class="btn btn-lavender" data-action="start-speaking" data-chapter="${currentChNo}">
                🎙️ ฝึกออกเสียง
              </button>
              <button type="button" class="btn btn-pink" data-action="start-writing" data-chapter="${currentChNo}">
                ✍️ เขียนตามคำบอก
              </button>
              <button type="button" class="btn btn-sky" data-action="open-study" data-chapter="${currentChNo}">
                📖 ท่องศัพท์ก่อน
              </button>
            </div>
          </div>
        </div>
      </section>

      <section class="stats-grid">
        <div class="stat-box bg-yellow">
          <div class="stat-value">ครบ ${chapters.length}</div>
          <div class="stat-label">ปลดล็อกทุกบทแล้ว</div>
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

      <div class="nav-tabs nav-tabs-5">
        <button type="button" class="nav-tab ${state.homeTab === "chapters" ? "active" : ""}" data-action="set-tab" data-tab="chapters">
          🎮 ทายศัพท์
        </button>
        <button type="button" class="nav-tab ${state.homeTab === "speaking" ? "active active-speaking" : ""}" data-action="set-tab" data-tab="speaking">
          🎙️ ฝึกออกเสียง
        </button>
        <button type="button" class="nav-tab ${state.homeTab === "writing" ? "active active-writing" : ""}" data-action="set-tab" data-tab="writing">
          ✍️ เขียนตามคำบอก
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
    const isReadingAll = state.speakingSeqIdx >= 0;

    return `
      <div class="card card-sky">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
          <button type="button" class="btn btn-sm btn-coral" data-action="go-home">🏠 กลับหน้า HOME</button>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm ${isReadingAll ? "btn-coral" : "btn-yellow"}" data-action="${isReadingAll ? "stop-seq" : "speak-study-all"}">
              ${isReadingAll ? "⏹️ หยุดอ่าน" : `🔊 อ่านออกเสียงทั้งบท (${ch.words.length} คำ)`}
            </button>
            <button type="button" class="btn btn-sm btn-lavender" data-action="start-speaking" data-chapter="${ch.chapter}">🎙️ ฝึกออกเสียง</button>
            <button type="button" class="btn btn-sm btn-pink" data-action="start-writing" data-chapter="${ch.chapter}">✍️ เขียนตามคำบอก</button>
            <button type="button" class="btn btn-sm btn-mint" data-action="start-quiz" data-chapter="${ch.chapter}">🎮 ทายศัพท์บทนี้</button>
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
            <button type="button" class="btn btn-sm btn-coral" data-action="go-home">🏠 ยกเลิก / กลับหน้า HOME</button>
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
    const canNext = qz.mode === "chapter" && qz.chapterNo < totalChapters;
    const isReadingAll = state.speakingSeqIdx >= 0;

    const title =
      qz.mode === "review"
        ? "👏 ทบทวนคำผิดเรียบร้อย!"
        : qz.score === total
        ? `⭐ สุดยอดเต็ม ${total}/${total}! ผ่านบทที่ ${qz.chapterNo}!`
        : passed
        ? `🎉 ผ่านบทที่ ${qz.chapterNo} แล้ว! เก่งมาก!`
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

  function renderSpeaking() {
    const sp = state.speaking;
    const total = sp.words.length;
    const cur = sp.words[sp.currentIndex];
    const progressPct = Math.round(((sp.currentIndex + (sp.passedCurrent ? 1 : 0)) / total) * 100);
    const passedSoFar = sp.log.filter((it) => it.status === "passed" || it.status === "self").length + (sp.passedCurrent ? 1 : 0);
    const hasScore = typeof sp.lastScore === "number";
    const rating = hasScore ? getSpeakingRating(sp.lastScore) : null;
    const meterCls = !hasScore ? "" : sp.lastScore >= 85 ? "great" : sp.lastScore >= SPEAK_PASS_SCORE ? "ok" : "low";
    const asrSupported = Boolean(window.BurmeseSpeech && window.BurmeseSpeech.isSupported);
    const inAppBrowser = Boolean(window.BurmeseSpeech && window.BurmeseSpeech.isInAppBrowser());

    return `
      <div class="card card-lavender">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-coral" data-action="go-speaking-home">🏠 ยกเลิก / กลับหน้า HOME</button>
            <span class="btn btn-sm btn-yellow" style="cursor:default;">${sp.icon} ${escapeHtml(sp.title)}</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="btn btn-sm" style="cursor:default;">คำที่ ${sp.currentIndex + 1}/${total}</span>
            <span class="btn btn-sm btn-mint" style="cursor:default;">✅ ผ่าน ${passedSoFar}</span>
          </div>
        </div>

        <div class="progress-track">
          <div class="progress-fill" style="width:${progressPct}%;"></div>
        </div>

        <div class="question-box speaking-stage-box">
          <div style="display:flex; align-items:center; justify-content:center; gap:14px; flex-wrap:wrap;">
            <div style="width:76px; height:76px; flex-shrink:0;">
              ${window.MascotUI.renderMascotSVG(sp.mascotMood).replace('class="mascot-svg', 'style="width:76px;height:76px;" class="mascot-svg')}
            </div>
            <div style="min-width:210px;">
              <div style="font-size:12.5px; font-weight:800; color:#475569;">อ่านออกเสียงคำภาษาพม่านี้ด้วยตัวเอง:</div>
              <div class="burmese-word-big myanmar-text">${escapeHtml(cur.mm)}</div>
              ${
                sp.passedCurrent
                  ? `
                    <div style="font-size:16px; font-weight:900; color:#0f172a; margin-top:4px;">
                      ความหมาย: ${escapeHtml(cur.th)}
                    </div>
                    <div style="margin-top:6px;"><span class="pron-pill">🗣️ คำอ่าน: ${escapeHtml(cur.pron)}</span></div>
                  `
                  : ""
              }
            </div>
          </div>

          <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap; margin-top:16px;">
            <button type="button" class="btn btn-sky" data-action="speak-word" data-mm="${escapeHtml(cur.mm)}" data-rate="1">
              🔊 ฟังเสียงเจ้าของภาษา
            </button>
            <button type="button" class="btn btn-yellow" data-action="speak-word" data-mm="${escapeHtml(cur.mm)}" data-rate="0.75">
              🐢 ฟังแบบช้าๆ
            </button>
          </div>
        </div>

        <div class="mic-panel">
          ${
            inAppBrowser
              ? `
                <div class="feedback-banner" style="background:#fef9c3; margin-bottom:10px; display:block;">
                  <div style="font-size:13px; font-weight:900; margin-bottom:6px;">
                    📱 คุณกำลังเปิดเว็บในแอปแชท (LINE / Messenger / Facebook) ซึ่งไม่อนุญาตให้ใช้ไมโครโฟน
                  </div>
                  <div style="font-size:12.5px; font-weight:700; color:#1e293b; margin-bottom:8px;">
                    วิธีแก้: กดจุด 3 จุดมุมขวาบน ➔ เลือก <strong>"เปิดในเบราว์เซอร์ / Chrome"</strong> หรือกดปุ่มด้านล่างเพื่อคัดลอกลิงก์ไปวางใน Chrome ครับ
                  </div>
                  <button type="button" class="btn btn-sm btn-sky" data-action="copy-app-url">
                    📋 ${sp.copiedUrl ? "คัดลอกลิงก์แล้ว! ไปวางใน Chrome ได้เลย" : "คัดลอกลิงก์ไปเปิดใน Chrome"}
                  </button>
                </div>
              `
              : ""
          }
          ${
            asrSupported
              ? `
                <button
                  type="button"
                  class="mic-big-btn ${sp.isListening ? "listening" : sp.passedCurrent ? "passed" : ""}"
                  data-action="toggle-mic"
                >
                  <span class="mic-icon">${sp.isListening ? "⏹️" : "🎙️"}</span>
                  <span>
                    ${
                      sp.isListening
                        ? "กำลังฟัง... พูดคำภาษาพม่าได้เลย! (กดอีกครั้งเพื่อหยุด)"
                        : sp.passedCurrent
                        ? "พูดอีกครั้งเพื่อทำคะแนนให้สูงขึ้น"
                        : "กดแล้วพูดคำนี้เป็นภาษาพม่า"
                    }
                  </span>
                </button>
              `
              : `
                <div class="feedback-banner" style="background:#fef9c3; margin-bottom:10px;">
                  <div style="font-size:13px; font-weight:800;">
                    ℹ️ เบราว์เซอร์นี้ไม่รองรับตรวจเสียงอัตโนมัติภาษาพม่า (แนะนำเปิดใน Chrome บน Android/PC) — คุณสามารถใช้โหมด <strong>อัดเสียงตัวเองฟังเทียบกับเจ้าของภาษา</strong> ด้านล่างได้เลยครับ!
                  </div>
                </div>
              `
          }

          ${
            sp.isListening
              ? `
                <div class="heard-live-box">
                  <div style="font-size:12px; font-weight:800; color:#991b1b;">🔴 กำลังฟังเสียงพูดของคุณ...</div>
                  <div id="speakingLiveHeard" class="myanmar-text" style="font-size:22px; font-weight:800; margin-top:4px; min-height:28px;">
                    ${escapeHtml(sp.interimText || "กำลังฟัง... อ่านออกเสียงได้เลย")}
                  </div>
                </div>
              `
              : ""
          }

          ${
            sp.errorMsg
              ? `
                <div class="feedback-banner bad" style="margin-top:10px; display:block;">
                  <div style="font-size:13px; font-weight:800;">⚠️ ${escapeHtml(sp.errorMsg)}</div>
                  ${
                    sp.isPermError
                      ? `
                        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
                          <button type="button" class="btn btn-sm btn-yellow" data-action="request-mic-perm">
                            🔓 ขอสิทธิ์ไมโครโฟนอีกครั้ง
                          </button>
                          <button type="button" class="btn btn-sm btn-sky" data-action="copy-app-url">
                            📋 ${sp.copiedUrl ? "คัดลอกลิงก์แล้ว!" : "คัดลอกลิงก์ไปเปิดใน Chrome"}
                          </button>
                        </div>
                      `
                      : ""
                  }
                </div>
              `
              : ""
          }

          ${
            hasScore
              ? `
                <div class="score-result-box ${rating.tone}">
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                    <div>
                      <div style="font-size:12px; font-weight:800; color:#334155;">สิ่งที่ระบบได้ยิน:</div>
                      <div class="myanmar-text" style="font-size:24px; font-weight:800; color:#0f172a;">
                        ${escapeHtml(sp.spokenText || "-")}
                      </div>
                    </div>
                    <div class="score-pct-badge ${meterCls}">${sp.lastScore}%</div>
                  </div>
                  <div class="accuracy-track">
                    <div class="accuracy-fill ${meterCls}" style="width:${sp.lastScore}%;"></div>
                  </div>
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-top:10px;">
                    <div style="font-size:14.5px; font-weight:900;">${rating.label}</div>
                    ${
                      sp.passedCurrent
                        ? `<button type="button" class="btn btn-yellow" data-action="next-speaking">
                            ${sp.currentIndex + 1 < total ? "คำต่อไป ➜" : "ดูผลสรุปการออกเสียง 🎉"}
                          </button>`
                        : ""
                    }
                  </div>
                </div>
              `
              : ""
          }

          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-top:12px;">
            <button type="button" class="btn btn-sm" data-action="toggle-self-box">
              🎧 ${sp.showSelfRecorder ? "ซ่อนโหมดอัดเสียงเทียบเอง" : "อัดเสียงตัวเองฟังเทียบ"}
            </button>
            ${
              !sp.passedCurrent
                ? `<button type="button" class="btn btn-sm" data-action="skip-speaking">ข้ามคำนี้ ⏭️</button>`
                : `<button type="button" class="btn btn-sm btn-mint" data-action="next-speaking">
                    ${sp.currentIndex + 1 < total ? "ไปคำต่อไป ➜" : "สรุปผลบทนี้ 🎉"}
                  </button>`
            }
          </div>

          ${
            sp.showSelfRecorder
              ? `
                <div class="self-record-box">
                  <div style="font-size:13px; font-weight:900; margin-bottom:8px;">
                    🎧 โหมดอัดเสียงตัวเองฟังเทียบกับเจ้าของภาษา:
                  </div>
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm ${sp.isRecordingSelf ? "btn-coral" : "btn-pink"}" data-action="toggle-self-rec">
                      ${sp.isRecordingSelf ? "⏹️ หยุดอัดเสียง" : "🔴 กดอัดเสียงตัวเอง"}
                    </button>
                    <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(cur.mm)}" data-rate="1">
                      🔊 ฟังเจ้าของภาษาเทียบ
                    </button>
                    <button type="button" class="btn btn-sm btn-mint" data-action="confirm-self-pass">
                      ✅ ฉันออกเสียงเหมือนแล้ว (ผ่านคำนี้)
                    </button>
                  </div>
                  ${
                    sp.recordedUrl
                      ? `<audio controls src="${sp.recordedUrl}" style="width:100%; margin-top:10px; height:38px;"></audio>`
                      : ""
                  }
                </div>
              `
              : ""
          }
        </div>

        ${
          sp.log.length > 0
            ? `
              <div style="margin-top:14px; padding:12px; border-radius:16px; background:#ffffff; border:2px solid #1e293b;">
                <div style="font-size:13px; font-weight:900; margin-bottom:8px;">🎙️ คำที่ฝึกออกเสียงไปแล้ว (${sp.log.length}/${total}):</div>
                <div style="max-height:220px; overflow-y:auto;">
                  ${sp.log
                    .slice()
                    .reverse()
                    .map((it) => {
                      const ok = it.status === "passed" || it.status === "self";
                      return `
                        <div class="word-row ${ok ? "recap-ok" : "recap-bad"}">
                          <div style="display:flex; align-items:center; gap:8px;">
                            <span class="num-pill">#${it.no}</span>
                            <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(it.word.mm)}" data-rate="1">🔊</button>
                            <div>
                              <div class="myanmar-text" style="font-size:19px; font-weight:800;">${escapeHtml(it.word.mm)}</div>
                              <div style="font-size:12px; font-weight:800; color:#1e40af;">🗣️ ${escapeHtml(it.word.pron)} • ${escapeHtml(it.word.th)}</div>
                            </div>
                          </div>
                          <div style="text-align:right;">
                            <div style="font-size:14px; font-weight:900;">${it.status === "self" ? "🎧 ฟังเทียบเอง" : `${it.score}%`}</div>
                            <div style="font-size:11px; font-weight:800;">${ok ? "✅ ผ่าน" : "⏭️ ข้าม"}</div>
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

  function renderSpeakingResult() {
    const sp = state.speaking;
    const sum = sp.summary || { passedCount: 0, total: sp.words.length, avgScore: 0, chapterPassed: false };
    const totalChapters = getChapters().length;
    const isReadingAll = state.speakingSeqIdx >= 0;
    const canQuiz = true;

    const title =
      sum.passedCount === sum.total
        ? `🌟 ออกเสียงผ่านครบ ${sum.total}/${sum.total} คำ! สุดยอดมาก!`
        : sum.chapterPassed
        ? `🎉 ผ่านฝึกออกเสียงบทที่ ${sp.chapterNo} แล้ว! (เฉลี่ย ${sum.avgScore}%)`
        : `💪 ฝึกอีกนิดนะ! ผ่าน ${sum.passedCount}/${sum.total} คำ (เฉลี่ย ${sum.avgScore}%)`;

    return `
      <div class="card ${sum.chapterPassed ? "card-mint" : "card-lavender"}" style="text-align:center;">
        <div>${window.MascotUI.renderMascotSVG(sp.mascotMood)}</div>
        <h2 style="margin:6px 0 4px; font-size:21px; font-weight:900;">${title}</h2>
        <div style="display:flex; justify-content:center; gap:14px; flex-wrap:wrap; margin:8px 0 12px;">
          <div class="stat-box bg-mint" style="min-width:130px;">
            <div class="stat-value">${sum.passedCount} / ${sum.total}</div>
            <div class="stat-label">คำที่ออกเสียงผ่าน</div>
          </div>
          <div class="stat-box bg-yellow" style="min-width:130px;">
            <div class="stat-value">${sum.avgScore}%</div>
            <div class="stat-label">ความแม่นยำเฉลี่ย</div>
          </div>
        </div>

        <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap; margin:12px 0 18px;">
          ${
            sp.chapterNo < totalChapters
              ? `<button type="button" class="btn btn-lg btn-mint" data-action="start-speaking" data-chapter="${sp.chapterNo + 1}">🚀 ฝึกออกเสียงบทที่ ${sp.chapterNo + 1} ต่อ!</button>`
              : ""
          }
          <button type="button" class="btn btn-lg btn-lavender" data-action="start-speaking" data-chapter="${sp.chapterNo}">
            🔄 ฝึกออกเสียงบทนี้ใหม่
          </button>
          ${
            canQuiz
              ? `<button type="button" class="btn btn-lg btn-yellow" data-action="start-quiz" data-chapter="${sp.chapterNo}">🎮 ลองทายคำศัพท์บทนี้</button>`
              : ""
          }
          <button type="button" class="btn btn-lg btn-sky" data-action="go-speaking-home">🗺️ กลับแท็บฝึกออกเสียง</button>
        </div>

        <div style="text-align:left; border-top:2px dashed #94a3b8; padding-top:14px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
            <strong style="font-size:15px;">🎙️ สรุปผลการออกเสียงครบทั้ง ${sp.log.length} คำ:</strong>
            <button type="button" class="btn btn-sm ${isReadingAll ? "btn-coral" : "btn-sky"}" data-action="${isReadingAll ? "stop-seq" : "speak-speaking-result-all"}">
              ${isReadingAll ? "⏹️ หยุดอ่าน" : `🔊 ฟังเจ้าของภาษาอ่านครบ ${sp.log.length} คำ`}
            </button>
          </div>
          ${sp.log
            .map((it, idx) => {
              const ok = it.status === "passed" || it.status === "self";
              return `
                <div class="word-row ${ok ? "recap-ok" : "recap-bad"} ${state.speakingSeqIdx === idx ? "speaking-now" : ""}">
                  <div style="display:flex; align-items:center; gap:9px;">
                    <span class="num-pill">${it.no}</span>
                    <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(it.word.mm)}" data-rate="1">🔊</button>
                    <div>
                      <div class="myanmar-text" style="font-size:21px; font-weight:800;">${escapeHtml(it.word.mm)}</div>
                      <div style="font-size:12.5px; font-weight:800; color:#1e40af;">🗣️ ${escapeHtml(it.word.pron)} • ${escapeHtml(it.word.th)}</div>
                    </div>
                  </div>
                  <div style="text-align:right;">
                    <div style="font-size:15px; font-weight:900;">${it.status === "self" ? "🎧 ฟังเทียบเอง" : `${it.score}%`}</div>
                    <div style="font-size:11.5px; font-weight:800;">${ok ? "✅ ผ่าน" : "⏭️ ข้าม"}</div>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  function renderWriting() {
    const wr = state.writing;
    const total = wr.words.length;
    const cur = wr.words[wr.currentIndex];
    const progressPct = Math.round(((wr.currentIndex + (wr.passedCurrent ? 1 : 0)) / total) * 100);
    const passedSoFar = wr.log.filter((it) => it.status === "passed").length + (wr.passedCurrent ? 1 : 0);
    const hasResult = typeof wr.lastScore === "number";

    return `
      <div class="card card-pink">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-coral" data-action="go-writing-home">🏠 ยกเลิก / กลับหน้า HOME</button>
            <span class="btn btn-sm btn-yellow" style="cursor:default;">${wr.icon} ${escapeHtml(wr.title)}</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="btn btn-sm" style="cursor:default;">คำที่ ${wr.currentIndex + 1}/${total}</span>
            <span class="btn btn-sm btn-mint" style="cursor:default;">✅ ถูก ${passedSoFar}</span>
          </div>
        </div>

        <div class="progress-track">
          <div class="progress-fill" style="width:${progressPct}%;"></div>
        </div>

        <div class="question-box speaking-stage-box">
          <div style="display:flex; align-items:center; justify-content:center; gap:14px; flex-wrap:wrap;">
            <div style="width:70px; height:70px; flex-shrink:0;">
              ${window.MascotUI.renderMascotSVG(wr.mascotMood).replace('class="mascot-svg', 'style="width:70px;height:70px;" class="mascot-svg')}
            </div>
            <div style="min-width:200px;">
              <div style="font-size:12.5px; font-weight:800; color:#475569;">ฟังเสียงแล้วเขียนตัวอักษรพม่าให้ถูกต้อง:</div>
              <div style="font-size:clamp(22px, 5.5vw, 30px); font-weight:900; color:#0f172a; margin:4px 0;">
                ${escapeHtml(cur.th)}
              </div>
              ${
                wr.passedCurrent
                  ? `
                    <div class="myanmar-text" style="font-size:32px; font-weight:800; color:#065f46; margin-top:4px;">
                      ${escapeHtml(cur.mm)}
                    </div>
                    <div style="margin-top:4px;"><span class="pron-pill">🗣️ คำอ่าน: ${escapeHtml(cur.pron)}</span></div>
                  `
                  : wr.showGhost
                  ? `<div style="font-size:12px; font-weight:800; color:#1e40af; margin-top:4px;">👻 เปิดเส้นประช่วยคัดในกระดานอยู่ • คำอ่าน: ${escapeHtml(cur.pron)}</div>`
                  : `<div style="font-size:12px; font-weight:800; color:#64748b; margin-top:2px;">(กดฟังเสียงแล้วเขียนอักษรพม่าลงบนกระดานด้านล่าง)</div>`
              }
            </div>
          </div>

          <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap; margin-top:12px;">
            <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(cur.mm)}" data-rate="1">
              🔊 ฟังคำบอก (ปกติ)
            </button>
            <button type="button" class="btn btn-sm btn-yellow" data-action="speak-word" data-mm="${escapeHtml(cur.mm)}" data-rate="0.72">
              🐢 ฟังช้าๆ ชัดๆ
            </button>
            <button type="button" class="btn btn-sm ${wr.showGhost ? "btn-lavender" : ""}" data-action="writing-toggle-ghost">
              👻 ${wr.showGhost ? "ซ่อนเส้นประ" : "เส้นประช่วยคัด"}
            </button>
            <button type="button" class="btn btn-sm" data-action="writing-toggle-input">
              ${wr.inputMode === "canvas" ? "⌨️ พิมพ์คีย์บอร์ด" : "✍️ กลับกระดานเขียน"}
            </button>
          </div>
        </div>

        <div class="mic-panel">
          ${
            wr.inputMode === "canvas"
              ? `
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;">
                  <span style="font-size:12.5px; font-weight:900; color:#334155;">✍️ ใช้นิ้วหรือปากกาเขียนตัวอักษรพม่าในกรอบนี้:</span>
                  <span id="writingStrokeBadge" style="font-size:11.5px; font-weight:800; color:#475569;">${wr.strokeCount > 0 ? `วาดแล้ว ${wr.strokeCount} เส้น` : "กระดานว่าง"}</span>
                </div>
                <div class="writing-pad-wrap">
                  <canvas id="handwritingCanvas" class="writing-canvas"></canvas>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
                  <button type="button" class="btn btn-sm" data-action="writing-undo" ${wr.checking ? "disabled" : ""}>
                    ↩️ ย้อนเส้น
                  </button>
                  <button type="button" class="btn btn-sm btn-coral" data-action="writing-clear" ${wr.checking ? "disabled" : ""}>
                    🧹 ล้างกระดาน
                  </button>
                  <button type="button" class="btn btn-mint" style="flex:1; min-width:190px;" data-action="writing-check" ${wr.checking ? "disabled" : ""}>
                    ${wr.checking ? "⏳ กำลังแปลงลายมือเป็นอักษรพม่า..." : "🔍 แปลงลายมือและตรวจคำตอบ"}
                  </button>
                </div>
              `
              : `
                <form id="writingTypedForm" style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                  <input
                    id="writingTypedInput"
                    class="input-field myanmar-text"
                    style="flex:1; min-width:190px; font-size:24px; font-weight:800; text-align:center;"
                    type="text"
                    value="${escapeHtml(wr.typedValue)}"
                    placeholder="พิมพ์อักษรพม่า หรือใช้คีย์บอร์ดลายมือ Gboard..."
                    autocomplete="off"
                  />
                  <button type="submit" class="btn btn-mint">🔍 ตรวจคำตอบ</button>
                </form>
              `
          }

          ${
            wr.errorMsg
              ? `<div class="feedback-banner bad" style="margin-top:10px;"><div style="font-size:13px; font-weight:800;">⚠️ ${escapeHtml(wr.errorMsg)}</div></div>`
              : ""
          }

          ${
            hasResult
              ? `
                <div class="score-result-box ${wr.passedCurrent ? "ok" : "bad"}">
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                    <div>
                      <div style="font-size:12px; font-weight:800; color:#334155;">ตัวพิมพ์พม่าที่ระบบแปลงจากลายมือได้:</div>
                      <div class="myanmar-text" style="font-size:28px; font-weight:800; color:#0f172a;">
                        ${escapeHtml(wr.recognizedText || "-")}
                      </div>
                    </div>
                    <div class="score-pct-badge ${wr.passedCurrent ? "great" : "low"}">
                      ${wr.passedCurrent ? "✅ ถูก!" : `${wr.lastScore}%`}
                    </div>
                  </div>

                  ${
                    wr.candidates && wr.candidates.length > 1
                      ? `
                        <div style="margin-top:8px;">
                          <div style="font-size:11.5px; font-weight:800; color:#334155; margin-bottom:4px;">
                            ตัวเลือกอักษรพม่าที่ระบบอ่านได้ใกล้เคียง (แตะเพื่อเลือกตรวจได้):
                          </div>
                          <div class="candidate-chips">
                            ${wr.candidates
                              .map(
                                (cand) => `
                                <button type="button" class="candidate-chip myanmar-text" data-action="writing-pick-candidate" data-cand="${escapeHtml(cand)}">
                                  ${escapeHtml(cand)}
                                </button>
                              `
                              )
                              .join("")}
                          </div>
                        </div>
                      `
                      : ""
                  }

                  <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-top:10px;">
                    <div style="font-size:14px; font-weight:900;">
                      ${
                        wr.passedCurrent
                          ? `🎉 เยี่ยมมาก! เขียนคำว่า "${escapeHtml(cur.mm)}" ได้ถูกต้องเป๊ะ!`
                          : "🔄 ยังไม่ตรงกับคำเฉลย ลองล้างกระดานเขียนใหม่ หรือกด '👻 เส้นประช่วยคัด' เพื่อฝึกเขียนตามได้นะ"
                      }
                    </div>
                    ${
                      wr.passedCurrent
                        ? `<button type="button" class="btn btn-yellow" data-action="writing-next">
                            ${wr.currentIndex + 1 < total ? "คำต่อไป ➜" : "ดูผลสรุปการเขียน 🎉"}
                          </button>`
                        : `<button type="button" class="btn btn-sm btn-lavender" data-action="writing-toggle-ghost">
                            👁️ ${wr.showGhost ? "ซ่อนเส้นประ" : "เปิดเส้นประช่วยคัด"}
                          </button>`
                    }
                  </div>
                </div>
              `
              : ""
          }

          <div style="display:flex; align-items:center; justify-content:flex-end; gap:8px; flex-wrap:wrap; margin-top:10px;">
            ${
              !wr.passedCurrent
                ? `<button type="button" class="btn btn-sm" data-action="writing-skip">ข้ามคำนี้ (ดูเฉลย) ⏭️</button>`
                : `<button type="button" class="btn btn-sm btn-mint" data-action="writing-next">
                    ${wr.currentIndex + 1 < total ? "ไปคำต่อไป ➜" : "สรุปผลบทนี้ 🎉"}
                  </button>`
            }
          </div>
        </div>

        ${
          wr.log.length > 0
            ? `
              <div style="margin-top:14px; padding:12px; border-radius:16px; background:#ffffff; border:2px solid #1e293b;">
                <div style="font-size:13px; font-weight:900; margin-bottom:8px;">✍️ คำที่เขียนตามคำบอกไปแล้ว (${wr.log.length}/${total}):</div>
                <div style="max-height:220px; overflow-y:auto;">
                  ${wr.log
                    .slice()
                    .reverse()
                    .map((it) => {
                      const ok = it.status === "passed";
                      return `
                        <div class="word-row ${ok ? "recap-ok" : "recap-bad"}">
                          <div style="display:flex; align-items:center; gap:8px;">
                            <span class="num-pill">#${it.no}</span>
                            <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(it.word.mm)}" data-rate="1">🔊</button>
                            <div>
                              <div class="myanmar-text" style="font-size:19px; font-weight:800;">${escapeHtml(it.word.mm)}</div>
                              <div style="font-size:12px; font-weight:800; color:#1e40af;">🗣️ ${escapeHtml(it.word.pron)} • ${escapeHtml(it.word.th)}</div>
                            </div>
                          </div>
                          <div style="text-align:right;">
                            <div style="font-size:12.5px; font-weight:900;">${ok ? "✅ เขียนถูก" : "⏭️ ข้าม"}</div>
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

  function renderWritingResult() {
    const wr = state.writing;
    const sum = wr.summary || { passedCount: 0, total: wr.words.length, chapterPassed: false };
    const totalChapters = getChapters().length;
    const isReadingAll = state.speakingSeqIdx >= 0;

    const title =
      sum.passedCount === sum.total
        ? `🌟 เขียนถูกครบทั้ง ${sum.total}/${sum.total} คำ! สุดยอดมาก!`
        : sum.chapterPassed
        ? `🎉 ผ่านเขียนตามคำบอกบทที่ ${wr.chapterNo} แล้ว! (${sum.passedCount}/${sum.total})`
        : `💪 ฝึกคัดอีกนิดนะ! เขียนถูก ${sum.passedCount}/${sum.total} คำ`;

    return `
      <div class="card ${sum.chapterPassed ? "card-mint" : "card-pink"}" style="text-align:center;">
        <div>${window.MascotUI.renderMascotSVG(wr.mascotMood)}</div>
        <h2 style="margin:6px 0 4px; font-size:21px; font-weight:900;">${title}</h2>
        <div style="font-size:44px; font-weight:900; margin:4px 0;">${sum.passedCount} / ${sum.total}</div>

        <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap; margin:12px 0 18px;">
          ${
            wr.chapterNo < totalChapters
              ? `<button type="button" class="btn btn-lg btn-mint" data-action="start-writing" data-chapter="${wr.chapterNo + 1}">🚀 เขียนบทที่ ${wr.chapterNo + 1} ต่อ!</button>`
              : ""
          }
          <button type="button" class="btn btn-lg btn-pink" data-action="start-writing" data-chapter="${wr.chapterNo}">
            🔄 เขียนตามคำบอกบทนี้ใหม่
          </button>
          <button type="button" class="btn btn-lg btn-lavender" data-action="start-speaking" data-chapter="${wr.chapterNo}">
            🎙️ ลองฝึกออกเสียงบทนี้
          </button>
          <button type="button" class="btn btn-lg btn-sky" data-action="go-writing-home">🗺️ กลับแท็บเขียนตามคำบอก</button>
        </div>

        <div style="text-align:left; border-top:2px dashed #94a3b8; padding-top:14px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
            <strong style="font-size:15px;">✍️ สรุปคำศัพท์เขียนตามคำบอกครบทั้ง ${wr.log.length} คำ:</strong>
            <button type="button" class="btn btn-sm ${isReadingAll ? "btn-coral" : "btn-sky"}" data-action="${isReadingAll ? "stop-seq" : "speak-writing-result-all"}">
              ${isReadingAll ? "⏹️ หยุดอ่าน" : `🔊 ฟังเสียงพม่าครบ ${wr.log.length} คำ`}
            </button>
          </div>
          ${wr.log
            .map((it, idx) => {
              const ok = it.status === "passed";
              return `
                <div class="word-row ${ok ? "recap-ok" : "recap-bad"} ${state.speakingSeqIdx === idx ? "speaking-now" : ""}">
                  <div style="display:flex; align-items:center; gap:9px;">
                    <span class="num-pill">${it.no}</span>
                    <button type="button" class="btn btn-sm btn-sky" data-action="speak-word" data-mm="${escapeHtml(it.word.mm)}" data-rate="1">🔊</button>
                    <div>
                      <div class="myanmar-text" style="font-size:21px; font-weight:800;">${escapeHtml(it.word.mm)}</div>
                      <div style="font-size:12.5px; font-weight:800; color:#1e40af;">🗣️ ${escapeHtml(it.word.pron)} • ${escapeHtml(it.word.th)}</div>
                    </div>
                  </div>
                  <div style="text-align:right;">
                    <div style="font-size:12px; font-weight:900;">${ok ? "✅ เขียนถูก" : "⏭️ ข้าม"}</div>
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
    if (!state.isAuthenticated || state.view === "auth") body = renderAuthGate();
    else if (state.view === "welcome") body = renderWelcome();
    else if (state.view === "study") body = renderStudy();
    else if (state.view === "quiz" && state.quiz) body = renderQuiz();
    else if (state.view === "result" && state.quiz) body = renderResult();
    else if (state.view === "speaking" && state.speaking) body = renderSpeaking();
    else if (state.view === "speaking-result" && state.speaking) body = renderSpeakingResult();
    else if (state.view === "writing" && state.writing) body = renderWriting();
    else if (state.view === "writing-result" && state.writing) body = renderWritingResult();
    else body = renderHome();

    root.innerHTML = renderTopBar() + body;

    // Mount mobile handwriting canvas preserving current strokes across UI re-renders
    if (state.view === "writing" && state.writing && state.writing.inputMode === "canvas" && window.BurmeseHandwriting) {
      const curWord = state.writing.words[state.writing.currentIndex];
      window.BurmeseHandwriting.mount("handwritingCanvas", {
        preserveStrokes: true,
        ghostWord: state.writing.showGhost && curWord ? curWord.mm : "",
        onStrokesChange(cnt) {
          if (state.writing) state.writing.strokeCount = cnt;
          const badge = document.getElementById("writingStrokeBadge");
          if (badge) badge.textContent = cnt > 0 ? `วาดแล้ว ${cnt} เส้น` : "กระดานว่าง";
        },
      });
    }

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

  document.addEventListener("submit", async (e) => {
    if (e.target && e.target.id === "authForm") {
      e.preventDefault();
      if (state.authChecking) return;
      const inp = document.getElementById("authPasswordInput");
      const pwd = inp ? inp.value : "";
      state.authChecking = true;
      state.authError = "";
      render();

      const res = await verifyAccessPassword(pwd);
      state.authChecking = false;
      if (res.ok) {
        state.isAuthenticated = true;
        state.authError = "";
        persistAuthSession(res.token || AUTH_TOKEN);
        window.SoundFX.ensureBgm();
        window.SoundFX.correct();
        state.view = state.player.hasNamed ? "home" : "welcome";
        render();
      } else {
        state.authError = res.error || "รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง";
        window.SoundFX.wrong();
        render();
        const nextInp = document.getElementById("authPasswordInput");
        if (nextInp) {
          nextInp.value = pwd;
          nextInp.focus();
        }
      }
      return;
    }

    if (e.target && e.target.id === "writingTypedForm") {
      e.preventDefault();
      const inp = document.getElementById("writingTypedInput");
      checkTypedWriting(inp ? inp.value : "");
      return;
    }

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

    if (action === "toggle-auth-eye") {
      const inp = document.getElementById("authPasswordInput");
      const curVal = inp ? inp.value : "";
      state.showAuthPassword = !state.showAuthPassword;
      render();
      const nextInp = document.getElementById("authPasswordInput");
      if (nextInp) {
        nextInp.value = curVal;
        nextInp.focus();
      }
      return;
    } else if (action === "lock-app") {
      if (!window.confirm("ต้องการล็อกแอป (ต้องกรอกรหัสผ่านใหม่เมื่อเข้าอีกครั้ง) ใช่ไหม?")) {
        return;
      }
      stopTimer();
      stopSpeakingHelpers();
      window.SoundFX.stopSpeech();
      clearAuthSession();
      state.isAuthenticated = false;
      state.authError = "";
      state.quiz = null;
      state.speaking = null;
      state.writing = null;
      state.view = "auth";
      window.SoundFX.pop();
      render();
      return;
    }

    if (!state.isAuthenticated && action !== "toggle-sfx" && action !== "toggle-bgm" && action !== "next-bgm") {
      return;
    }

    if (action === "go-home") {
      stopTimer();
      stopSpeakingHelpers();
      window.SoundFX.stopSpeech();
      state.speakingSeqIdx = -1;
      state.quiz = null;
      state.speaking = null;
      state.writing = null;
      window.SoundFX.pop();
      state.view = state.player.hasNamed ? "home" : "welcome";
      render();
    } else if (action === "go-speaking-home") {
      stopTimer();
      stopSpeakingHelpers();
      window.SoundFX.stopSpeech();
      state.speakingSeqIdx = -1;
      state.quiz = null;
      state.speaking = null;
      state.writing = null;
      state.homeTab = "speaking";
      window.SoundFX.pop();
      state.view = state.player.hasNamed ? "home" : "welcome";
      render();
    } else if (action === "go-writing-home") {
      stopTimer();
      stopSpeakingHelpers();
      window.SoundFX.stopSpeech();
      state.speakingSeqIdx = -1;
      state.quiz = null;
      state.speaking = null;
      state.writing = null;
      state.homeTab = "writing";
      window.SoundFX.pop();
      state.view = state.player.hasNamed ? "home" : "welcome";
      render();
    } else if (action === "edit-name") {
      stopTimer();
      stopSpeakingHelpers();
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
    } else if (action === "next-bgm") {
      if (window.SoundFX.nextBgmTrack) window.SoundFX.nextBgmTrack();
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
    } else if (action === "start-speaking") {
      startSpeakingChapter(Number(btn.getAttribute("data-chapter") || 1));
    } else if (action === "start-writing") {
      startWritingChapter(Number(btn.getAttribute("data-chapter") || 1));
    } else if (action === "writing-undo") {
      if (window.BurmeseHandwriting) {
        window.BurmeseHandwriting.undo();
        window.SoundFX.pop();
      }
    } else if (action === "writing-clear") {
      if (window.BurmeseHandwriting) window.BurmeseHandwriting.clear();
      if (state.writing) {
        state.writing.strokeCount = 0;
        state.writing.errorMsg = "";
        state.writing.candidates = [];
        state.writing.recognizedText = "";
        state.writing.lastScore = null;
        window.SoundFX.pop();
        render();
      }
    } else if (action === "writing-check") {
      checkHandwritingNow();
    } else if (action === "writing-toggle-ghost") {
      if (state.writing) {
        state.writing.showGhost = !state.writing.showGhost;
        window.SoundFX.pop();
        render();
      }
    } else if (action === "writing-toggle-input") {
      if (state.writing) {
        state.writing.inputMode = state.writing.inputMode === "canvas" ? "keyboard" : "canvas";
        state.writing.errorMsg = "";
        window.SoundFX.pop();
        render();
      }
    } else if (action === "writing-pick-candidate") {
      const cand = btn.getAttribute("data-cand") || "";
      if (cand) checkTypedWriting(cand);
    } else if (action === "writing-next") {
      nextWritingWord();
    } else if (action === "writing-skip") {
      nextWritingWord("skipped");
    } else if (action === "speak-writing-result-all") {
      if (!state.writing) return;
      window.SoundFX.speakSequence(
        state.writing.log.map((it) => it.word.mm),
        0.95,
        (idx) => { state.speakingSeqIdx = idx; render(); },
        () => { state.speakingSeqIdx = -1; render(); }
      );
    } else if (action === "toggle-speak-pron") {
      state.showSpeakingPron = !state.showSpeakingPron;
      window.SoundFX.pop();
      render();
    } else if (action === "toggle-mic") {
      toggleSpeakingMic();
    } else if (action === "request-mic-perm") {
      if (state.speaking && window.BurmeseSpeech && window.BurmeseSpeech.requestMicPermission) {
        window.BurmeseSpeech.requestMicPermission().then((res) => {
          if (!state.speaking) return;
          if (res.ok) {
            state.speaking.errorMsg = "";
            state.speaking.isPermError = false;
            window.SoundFX.correct();
            render();
            toggleSpeakingMic();
          } else {
            state.speaking.errorMsg =
              "ยังเปิดไมโครโฟนไม่ได้ — กรุณากดปุ่ม 'คัดลอกลิงก์' แล้วนำไปวางเปิดในแอป Google Chrome โดยตรง (หรือเปิดสิทธิ์ไมค์ในการตั้งค่าของแอป Chrome บนมือถือ) ครับ";
            state.speaking.isPermError = true;
            render();
          }
        });
      }
    } else if (action === "copy-app-url") {
      const url = window.location.href;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).catch(() => {});
      }
      if (state.speaking) {
        state.speaking.copiedUrl = true;
        window.SoundFX.pop();
        render();
      }
    } else if (action === "toggle-self-box") {
      if (state.speaking) {
        state.speaking.showSelfRecorder = !state.speaking.showSelfRecorder;
        window.SoundFX.pop();
        render();
      }
    } else if (action === "toggle-self-rec") {
      toggleSelfVoiceRecord();
    } else if (action === "confirm-self-pass") {
      confirmSelfSpeakingPass();
    } else if (action === "next-speaking") {
      nextSpeakingWord();
    } else if (action === "skip-speaking") {
      nextSpeakingWord("skipped");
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
    } else if (action === "speak-speaking-result-all") {
      if (!state.speaking) return;
      window.SoundFX.speakSequence(
        state.speaking.log.map((it) => it.word.mm),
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
    state.isAuthenticated = hasValidAuthSession();
    state.view = !state.isAuthenticated
      ? "auth"
      : state.player.hasNamed
      ? "home"
      : "welcome";
    render();
  });
})();

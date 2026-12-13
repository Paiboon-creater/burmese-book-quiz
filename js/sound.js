// Cartoon Sound Effects + Gentle Background Music + Burmese TTS Pronunciation
(function (global) {
  const SOUND_KEY = "mm_book_sfx_v1";
  const BGM_KEY = "mm_book_bgm_v1";

  let audioCtx = null;
  let sfxEnabled = true;
  let bgmEnabled = true;
  let bgmTimer = null;
  let bgmStep = 0;

  const speechAudio = typeof Audio !== "undefined" ? new Audio() : null;
  if (speechAudio) speechAudio.preload = "auto";
  const ttsCache = new Map();
  let isSpeaking = false;
  let micActive = false;
  let seqToken = 0;

  try {
    const s = localStorage.getItem(SOUND_KEY);
    if (s !== null) sfxEnabled = s === "true";
    const b = localStorage.getItem(BGM_KEY);
    if (b !== null) bgmEnabled = b === "true";
  } catch {}

  function getCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function playTone(freq, dur, type = "triangle", peak = 0.16, delay = 0, ignoreSfx = false) {
    if (!ignoreSfx && !sfxEnabled) return;
    const ctx = getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  const BGM_MELODY = [
    523.25, 0, 659.25, 587.33, 659.25, 0, 783.99, 0,
    880.0, 783.99, 659.25, 0, 587.33, 659.25, 523.25, 0,
    440.0, 0, 523.25, 587.33, 659.25, 0, 523.25, 0,
    587.33, 659.25, 783.99, 659.25, 587.33, 0, 523.25, 0,
  ];
  const BGM_BASS = [
    261.63, 0, 0, 0, 196.0, 0, 0, 0,
    220.0, 0, 0, 0, 196.0, 0, 0, 0,
    174.61, 0, 0, 0, 261.63, 0, 0, 0,
    196.0, 0, 0, 0, 261.63, 0, 0, 0,
  ];

  function startBgm() {
    if (!bgmEnabled || bgmTimer) return;
    if (!getCtx()) return;
    bgmTimer = setInterval(() => {
      if (!bgmEnabled || document.hidden || micActive) return;
      if (audioCtx && audioCtx.state === "suspended") return;
      const idx = bgmStep % BGM_MELODY.length;
      const mel = BGM_MELODY[idx];
      const bass = BGM_BASS[idx];
      bgmStep++;
      const duck = isSpeaking ? 0.35 : 1;
      if (mel > 0) playTone(mel, 0.24, "sine", 0.035 * duck, 0, true);
      if (bass > 0) playTone(bass, 0.45, "triangle", 0.022 * duck, 0, true);
    }, 280);
  }

  function stopBgm() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  function unlock() {
    if (bgmEnabled) {
      getCtx();
      startBgm();
    }
  }
  document.addEventListener("pointerdown", unlock, { once: true });
  document.addEventListener("keydown", unlock, { once: true });

  function canUseApi() {
    try {
      return window.location.protocol === "http:" || window.location.protocol === "https:";
    } catch {
      return false;
    }
  }

  function speakFallback(text, rate = 1.0) {
    return new Promise((resolve) => {
      try {
        if (!("speechSynthesis" in window)) return resolve(false);
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "my-MM";
        u.rate = rate;
        u.onend = () => resolve(true);
        u.onerror = () => resolve(false);
        window.speechSynthesis.speak(u);
      } catch {
        resolve(false);
      }
    });
  }

  async function playOnce(text, rate = 1.0) {
    const clean = String(text || "").trim();
    if (!clean) return false;
    isSpeaking = true;
    try {
      if (speechAudio && canUseApi()) {
        let blobUrl = ttsCache.get(clean);
        if (!blobUrl) {
          const res = await fetch(`/api/tts?text=${encodeURIComponent(clean)}`);
          if (res.ok) {
            const blob = await res.blob();
            if (blob.size > 100) {
              blobUrl = URL.createObjectURL(blob);
              ttsCache.set(clean, blobUrl);
            }
          }
        }
        if (blobUrl) {
          return await new Promise((resolve) => {
            speechAudio.pause();
            speechAudio.currentTime = 0;
            speechAudio.src = blobUrl;
            speechAudio.playbackRate = rate;
            const done = (ok) => {
              speechAudio.onended = null;
              speechAudio.onerror = null;
              resolve(ok);
            };
            speechAudio.onended = () => done(true);
            speechAudio.onerror = () => done(false);
            const p = speechAudio.play();
            if (p && typeof p.catch === "function") p.catch(() => done(false));
          });
        }
      }
      return await speakFallback(clean, rate);
    } finally {
      isSpeaking = false;
    }
  }

  function stopSpeech() {
    seqToken++;
    isSpeaking = false;
    if (speechAudio) {
      try {
        speechAudio.pause();
        speechAudio.currentTime = 0;
      } catch {}
    }
    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    } catch {}
  }

  global.SoundFX = {
    isEnabled: () => sfxEnabled,
    isBgmEnabled: () => bgmEnabled,
    toggle() {
      sfxEnabled = !sfxEnabled;
      try { localStorage.setItem(SOUND_KEY, String(sfxEnabled)); } catch {}
      if (sfxEnabled) this.pop();
      return sfxEnabled;
    },
    toggleBgm() {
      bgmEnabled = !bgmEnabled;
      try { localStorage.setItem(BGM_KEY, String(bgmEnabled)); } catch {}
      if (bgmEnabled) { getCtx(); startBgm(); } else { stopBgm(); }
      return bgmEnabled;
    },
    ensureBgm() { if (bgmEnabled) { getCtx(); startBgm(); } },
    setMicActive(active) { micActive = Boolean(active); },
    pop() {
      playTone(540, 0.08, "sine", 0.12, 0);
      playTone(720, 0.07, "sine", 0.1, 0.04);
    },
    tick() { playTone(880, 0.05, "sine", 0.07, 0); },
    correct() {
      playTone(523.25, 0.11, "triangle", 0.18, 0);
      playTone(659.25, 0.11, "triangle", 0.18, 0.08);
      playTone(783.99, 0.18, "triangle", 0.2, 0.16);
    },
    wrong() {
      playTone(300, 0.14, "sawtooth", 0.1, 0);
      playTone(220, 0.22, "sawtooth", 0.11, 0.11);
    },
    timeout() {
      playTone(380, 0.12, "triangle", 0.14, 0);
      playTone(280, 0.14, "triangle", 0.14, 0.12);
      playTone(210, 0.26, "sawtooth", 0.1, 0.24);
    },
    fanfare() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
      const times = [0, 0.1, 0.2, 0.32, 0.48, 0.6];
      const durs = [0.1, 0.1, 0.12, 0.16, 0.12, 0.38];
      notes.forEach((n, i) => playTone(n, durs[i], "triangle", 0.2, times[i]));
    },
    tryAgain() {
      playTone(440, 0.14, "sine", 0.14, 0);
      playTone(392, 0.14, "sine", 0.14, 0.13);
      playTone(349.23, 0.26, "sine", 0.15, 0.26);
    },
    speakBurmese(text, rate = 1.0) {
      stopSpeech();
      return playOnce(text, rate);
    },
    stopSpeech,
    async speakSequence(list, rate, onStep, onDone) {
      stopSpeech();
      const myToken = ++seqToken;
      for (let i = 0; i < list.length; i++) {
        if (myToken !== seqToken) return;
        if (typeof onStep === "function") onStep(i);
        await playOnce(list[i], rate || 1.0);
        if (myToken !== seqToken) return;
        await new Promise((r) => setTimeout(r, 650));
      }
      if (myToken === seqToken && typeof onDone === "function") onDone();
    },
  };
})(window);

// Cartoon Sound Effects + Gentle Background Music + Burmese TTS Pronunciation
(function (global) {
  const SOUND_KEY = "mm_book_sfx_v1";
  const BGM_KEY = "mm_book_bgm_v1";

  let audioCtx = null;
  let bgmFilter = null;
  let sfxEnabled = true;
  let bgmEnabled = true;
  let bgmTimer = null;
  let bgmStep = 0;
  let bgmLoopCount = 0;
  let bgmBag = [];
  let bgmTrackIdx = -1;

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
    if (!bgmFilter) {
      bgmFilter = audioCtx.createBiquadFilter();
      bgmFilter.type = "lowpass";
      bgmFilter.frequency.value = 1850;
      bgmFilter.Q.value = 0.7;
      bgmFilter.connect(audioCtx.destination);
    }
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

  const BGM_TRACKS = [
    {
      name: "☀️ Morning Music Box",
      stepMs: 255,
      filterHz: 2100,
      melType: "sine",
      shimmer: true,
      melVol: 0.038,
      chordVol: 0.013,
      bassVol: 0.024,
      melody: [
        659.25, 0, 783.99, 880.0, 783.99, 0, 659.25, 523.25,
        587.33, 0, 783.99, 0, 987.77, 880.0, 783.99, 0,
        880.0, 0, 659.25, 783.99, 659.25, 0, 523.25, 587.33,
        659.25, 587.33, 523.25, 0, 587.33, 659.25, 783.99, 0,
      ],
      chords: [
        [261.63, 329.63, 392.0],
        [196.0, 246.94, 293.66],
        [220.0, 261.63, 329.63],
        [174.61, 220.0, 261.63],
      ],
      bass: [
        130.81, 0, 0, 0, 196.0, 0, 0, 0,
        196.0, 0, 0, 0, 146.83, 0, 0, 0,
        220.0, 0, 0, 0, 164.81, 0, 0, 0,
        174.61, 0, 0, 0, 196.0, 0, 0, 0,
      ],
    },
    {
      name: "🌴 Breezy Kalimba",
      stepMs: 265,
      filterHz: 1850,
      melType: "triangle",
      shimmer: false,
      melVol: 0.038,
      chordVol: 0.012,
      bassVol: 0.024,
      melody: [
        493.88, 587.33, 783.99, 0, 739.99, 587.33, 493.88, 0,
        440.0, 587.33, 739.99, 0, 659.25, 587.33, 440.0, 0,
        392.0, 493.88, 659.25, 0, 587.33, 493.88, 392.0, 440.0,
        493.88, 523.25, 659.25, 783.99, 739.99, 659.25, 587.33, 0,
      ],
      chords: [
        [196.0, 246.94, 293.66],
        [146.83, 220.0, 293.66],
        [164.81, 196.0, 246.94],
        [261.63, 329.63, 392.0],
      ],
      bass: [
        196.0, 0, 0, 0, 146.83, 0, 0, 0,
        146.83, 0, 0, 0, 220.0, 0, 0, 0,
        164.81, 0, 0, 0, 246.94, 0, 0, 0,
        130.81, 0, 0, 0, 146.83, 0, 0, 0,
      ],
    },
    {
      name: "🌸 Sakura Lullaby",
      stepMs: 300,
      filterHz: 1700,
      melType: "sine",
      shimmer: true,
      melVol: 0.038,
      chordVol: 0.014,
      bassVol: 0.023,
      melody: [
        440.0, 0, 523.25, 587.33, 698.46, 0, 523.25, 0,
        783.99, 0, 698.46, 659.25, 523.25, 0, 392.0, 0,
        440.0, 0, 587.33, 698.46, 880.0, 0, 783.99, 698.46,
        587.33, 0, 698.46, 783.99, 659.25, 0, 523.25, 0,
      ],
      chords: [
        [174.61, 220.0, 261.63],
        [261.63, 329.63, 392.0],
        [146.83, 174.61, 220.0],
        [233.08, 293.66, 349.23],
      ],
      bass: [
        174.61, 0, 0, 0, 130.81, 0, 0, 0,
        130.81, 0, 0, 0, 196.0, 0, 0, 0,
        146.83, 0, 0, 0, 220.0, 0, 0, 0,
        233.08, 0, 0, 0, 130.81, 0, 0, 0,
      ],
    },
    {
      name: "🎈 Happy Quiz Walk",
      stepMs: 235,
      filterHz: 1950,
      melType: "triangle",
      shimmer: false,
      melVol: 0.036,
      chordVol: 0.012,
      bassVol: 0.023,
      melody: [
        739.99, 0, 587.33, 659.25, 739.99, 880.0, 739.99, 0,
        659.25, 0, 554.37, 587.33, 659.25, 880.0, 659.25, 0,
        587.33, 0, 493.88, 587.33, 739.99, 659.25, 587.33, 493.88,
        493.88, 587.33, 783.99, 739.99, 659.25, 587.33, 659.25, 0,
      ],
      chords: [
        [146.83, 220.0, 293.66],
        [220.0, 277.18, 329.63],
        [246.94, 293.66, 369.99],
        [196.0, 246.94, 293.66],
      ],
      bass: [
        146.83, 0, 0, 0, 220.0, 0, 0, 0,
        220.0, 0, 0, 0, 164.81, 0, 0, 0,
        246.94, 0, 0, 0, 185.0, 0, 0, 0,
        196.0, 0, 0, 0, 220.0, 0, 0, 0,
      ],
    },
    {
      name: "🌙 Starlight Lo-Fi Rhodes",
      stepMs: 315,
      filterHz: 1450,
      melType: "sine",
      shimmer: false,
      melVol: 0.038,
      chordVol: 0.013,
      bassVol: 0.023,
      melody: [
        659.25, 0, 0, 523.25, 440.0, 0, 523.25, 659.25,
        587.33, 0, 0, 493.88, 392.0, 0, 493.88, 587.33,
        523.25, 0, 440.0, 0, 349.23, 440.0, 523.25, 659.25,
        783.99, 0, 659.25, 0, 587.33, 523.25, 493.88, 0,
      ],
      chords: [
        [174.61, 220.0, 261.63, 329.63],
        [164.81, 196.0, 246.94, 293.66],
        [146.83, 174.61, 220.0, 261.63],
        [261.63, 329.63, 392.0, 493.88],
      ],
      bass: [
        174.61, 0, 0, 0, 130.81, 0, 0, 0,
        164.81, 0, 0, 0, 246.94, 0, 0, 0,
        146.83, 0, 0, 0, 220.0, 0, 0, 0,
        130.81, 0, 0, 0, 196.0, 0, 0, 0,
      ],
    },
  ];

  function drawNextBgmTrack() {
    if (bgmBag.length === 0) {
      const indices = [0, 1, 2, 3, 4];
      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
      if (indices.length > 1 && indices[0] === bgmTrackIdx) {
        const swap = 1 + Math.floor(Math.random() * (indices.length - 1));
        [indices[0], indices[swap]] = [indices[swap], indices[0]];
      }
      bgmBag = indices;
    }
    bgmTrackIdx = bgmBag.shift();
    bgmStep = 0;
    bgmLoopCount = 0;
    if (bgmFilter && audioCtx) {
      bgmFilter.frequency.setTargetAtTime(BGM_TRACKS[bgmTrackIdx].filterHz, audioCtx.currentTime, 0.15);
    }
    return bgmTrackIdx;
  }

  function playBgmNote(freq, dur, type, peak, delay) {
    const ctx = getCtx();
    if (!ctx || !bgmFilter || freq <= 0) return;
    const now = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0006, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.022);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + dur);
    osc.connect(gain);
    gain.connect(bgmFilter);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  function scheduleBgmStep() {
    if (!bgmEnabled) {
      stopBgm();
      return;
    }
    if (bgmTrackIdx < 0) drawNextBgmTrack();
    const track = BGM_TRACKS[bgmTrackIdx] || BGM_TRACKS[0];

    if (!document.hidden && !micActive && audioCtx && audioCtx.state === "running") {
      const idx = bgmStep % track.melody.length;
      const mel = track.melody[idx];
      const bass = track.bass[idx];
      const duck = isSpeaking ? 0.25 : 1;

      if (mel > 0) {
        playBgmNote(mel, track.stepMs * 0.00145, track.melType, track.melVol * duck, 0);
        if (track.shimmer) {
          playBgmNote(mel * 2, track.stepMs * 0.0009, "sine", track.melVol * 0.22 * duck, 0.01);
        }
      }
      if (bass > 0) {
        playBgmNote(bass, track.stepMs * 0.0032, "triangle", track.bassVol * duck, 0);
      }
      if (idx % 8 === 0) {
        const chord = track.chords[Math.floor(idx / 8) % track.chords.length];
        if (chord) {
          chord.forEach((f, ci) => {
            playBgmNote(f, track.stepMs * 0.0065, "sine", track.chordVol * duck, ci * 0.028);
          });
        }
      }

      bgmStep++;
      if (bgmStep >= track.melody.length) {
        bgmStep = 0;
        bgmLoopCount++;
        if (bgmLoopCount >= 2) {
          drawNextBgmTrack();
        }
      }
    }

    const nextTrack = BGM_TRACKS[bgmTrackIdx] || track;
    bgmTimer = setTimeout(scheduleBgmStep, nextTrack.stepMs);
  }

  function startBgm() {
    if (!bgmEnabled || bgmTimer) return;
    if (!getCtx()) return;
    if (bgmTrackIdx < 0) drawNextBgmTrack();
    scheduleBgmStep();
  }

  function stopBgm() {
    if (bgmTimer) {
      clearTimeout(bgmTimer);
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
    nextBgmTrack() {
      if (!bgmEnabled) {
        bgmEnabled = true;
        try { localStorage.setItem(BGM_KEY, "true"); } catch {}
      }
      getCtx();
      drawNextBgmTrack();
      stopBgm();
      scheduleBgmStep();
      return this.getBgmTrackInfo();
    },
    getBgmTrackInfo() {
      const idx = bgmTrackIdx >= 0 ? bgmTrackIdx : 0;
      return { index: idx + 1, total: BGM_TRACKS.length, name: BGM_TRACKS[idx].name };
    },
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

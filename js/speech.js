// 🎙️ Burmese Word Speech Recognition (my-MM) + Smart Word-Level Scorer + Self-Recording Fallback
(function (global) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  let recognition = null;
  let isListening = false;

  // Voice self-recorder fallback state
  let mediaRecorder = null;
  let recordedChunks = [];
  let recordedAudioUrl = null;
  let isRecordingSelf = false;

  function normalizeBurmese(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[၊။.,!?'"“”‘’()\-/\s\u200B-\u200D\uFEFF]+/g, "")
      .trim();
  }

  // Tone-relaxed form (removes Burmese creaky/visarga tone marks ့ / း)
  // Useful because ASR on single short Burmese words often varies tone marks
  function stripBurmeseTones(str) {
    return normalizeBurmese(str).replace(/[\u1037\u1038]/g, "");
  }

  // Extract Myanmar base consonants (U+1000..U+1021)
  function extractConsonants(str) {
    return normalizeBurmese(str).replace(/[^\u1000-\u1021]/g, "");
  }

  // Group closely related Burmese consonant sounds (e.g. aspirated/unaspirated pairs)
  // so learners speaking close Burmese sounds get fair credit
  function phoneticGroupBurmese(str) {
    return stripBurmeseTones(str)
      .replace(/[ကခဂဃ]/g, "K")
      .replace(/[စဆဇဈ]/g, "S")
      .replace(/[တထဒဓဋဌဍဎ]/g, "T")
      .replace(/[ပဖဗဘ]/g, "P")
      .replace(/[နဏ]/g, "N")
      .replace(/[ရယ]/g, "Y")
      .replace(/[လဠ]/g, "L")
      .replace(/[ာါ]/g, "A")
      .replace(/[ိီ]/g, "I")
      .replace(/[ုူ]/g, "U")
      .replace(/[ေဲ]/g, "E");
  }

  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    let prev = Array.from({ length: n + 1 }, (_, i) => i);
    let curr = new Array(n + 1);
    for (let i = 1; i <= m; i++) {
      curr[0] = i;
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      }
      [prev, curr] = [curr, prev];
    }
    return prev[n];
  }

  function bigramDice(a, b) {
    if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
    const mapA = new Map();
    for (let i = 0; i < a.length - 1; i++) {
      const bg = a.slice(i, i + 2);
      mapA.set(bg, (mapA.get(bg) || 0) + 1);
    }
    let inter = 0;
    for (let i = 0; i < b.length - 1; i++) {
      const bg = b.slice(i, i + 2);
      const c = mapA.get(bg) || 0;
      if (c > 0) {
        inter++;
        mapA.set(bg, c - 1);
      }
    }
    return (2 * inter) / (a.length - 1 + (b.length - 1));
  }

  function scoreSingle(expectedMm, spokenText) {
    const exp = normalizeBurmese(expectedMm);
    const spk = normalizeBurmese(spokenText);
    if (!exp || !spk) return 0;
    if (exp === spk) return 100;

    // Exact match ignoring tone marks (e.g., နား vs နာ) -> 90%
    const expNoTone = stripBurmeseTones(expectedMm);
    const spkNoTone = stripBurmeseTones(spokenText);
    if (expNoTone && expNoTone === spkNoTone) return 90;

    // If ASR heard the exact target word inside a slightly longer utterance
    if (spk.includes(exp) && spk.length <= exp.length + 4) return 92;
    if (expNoTone.length >= 2 && spkNoTone.includes(expNoTone) && spkNoTone.length <= expNoTone.length + 4) {
      return 84;
    }

    const maxLen = Math.max(exp.length, spk.length);
    const levStrict = Math.max(0, 1 - levenshtein(exp, spk) / maxLen);

    const maxLenNT = Math.max(expNoTone.length, spkNoTone.length) || 1;
    const levRelaxed = Math.max(0, 1 - levenshtein(expNoTone, spkNoTone) / maxLenNT);

    const expCons = extractConsonants(expectedMm);
    const spkCons = extractConsonants(spokenText);
    const maxCons = Math.max(expCons.length, spkCons.length) || 1;
    const consSim = expCons && spkCons ? Math.max(0, 1 - levenshtein(expCons, spkCons) / maxCons) : levStrict;

    const expPhon = phoneticGroupBurmese(expectedMm);
    const spkPhon = phoneticGroupBurmese(spokenText);
    const maxPhon = Math.max(expPhon.length, spkPhon.length) || 1;
    const phonSim = expPhon && spkPhon ? Math.max(0, 1 - levenshtein(expPhon, spkPhon) / maxPhon) : 0;

    // If phonetic group matches (e.g. စား vs ဆား or ကား vs ခါး), give encouraging score
    if (expPhon && expPhon === spkPhon) return 82;

    // For short 1-syllable words (<= 5 code units)
    if (exp.length <= 5) {
      const charSim = Math.max(levStrict, levRelaxed * 0.92, phonSim * 0.85);
      const shortBlend = Math.max(consSim * 0.55 + charSim * 0.45, phonSim * 0.82);
      return Math.min(98, Math.round(shortBlend * 100));
    }

    const diceStrict = bigramDice(exp, spk);
    const diceRelaxed = bigramDice(expNoTone, spkNoTone);
    const strictCombined = levStrict * 0.45 + diceStrict * 0.55;
    const relaxedCombined = (levRelaxed * 0.45 + diceRelaxed * 0.55) * 0.93;
    const textSim = Math.max(strictCombined, relaxedCombined, phonSim * 0.85);
    return Math.min(98, Math.round(Math.max(consSim * 0.3 + textSim * 0.7, phonSim * 0.82) * 100));
  }

  // Score against primary transcript + all ASR alternatives, returning best { score, bestText }
  function evaluateAlternatives(expectedMm, primaryText, alternatives) {
    const candidates = [];
    if (primaryText) candidates.push(String(primaryText).trim());
    if (Array.isArray(alternatives)) {
      for (const alt of alternatives) {
        const t = String(alt || "").trim();
        if (t && !candidates.includes(t)) candidates.push(t);
      }
    }
    let bestScore = 0;
    let bestText = candidates[0] || "";
    for (const cand of candidates) {
      const sc = scoreSingle(expectedMm, cand);
      if (sc > bestScore) {
        bestScore = sc;
        bestText = cand;
      }
    }
    return { score: bestScore, bestText };
  }

  function startListening({ onInterim, onResult, onError, onEnd }) {
    if (!SpeechRec) {
      if (onError) onError("unsupported");
      return false;
    }
    stopListening();

    try {
      recognition = new SpeechRec();
      recognition.lang = "my-MM";
      recognition.interimResults = true;
      recognition.maxAlternatives = 5;
      recognition.continuous = false;

      let bestInterimText = "";
      let gotFinal = false;

      recognition.onstart = () => {
        isListening = true;
        if (global.SoundFX && global.SoundFX.setMicActive) global.SoundFX.setMicActive(true);
      };

      recognition.onresult = (event) => {
        let interim = "";
        let finalCombined = "";
        const alternatives = [];

        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) {
            finalCombined += res[0].transcript;
            for (let k = 0; k < res.length; k++) {
              alternatives.push(res[k].transcript);
            }
          } else {
            interim += res[0].transcript;
          }
        }

        const currentText = (finalCombined || interim).trim();
        if (currentText) {
          bestInterimText = currentText;
          if (onInterim) onInterim(currentText);
        }

        if (finalCombined.trim()) {
          gotFinal = true;
          if (onResult) onResult(finalCombined.trim(), alternatives);
        }
      };

      recognition.onerror = (event) => {
        isListening = false;
        if (global.SoundFX && global.SoundFX.setMicActive) global.SoundFX.setMicActive(false);
        if (onError) onError(event.error || "unknown");
      };

      recognition.onend = () => {
        isListening = false;
        if (global.SoundFX && global.SoundFX.setMicActive) global.SoundFX.setMicActive(false);
        if (!gotFinal && bestInterimText && onResult) {
          onResult(bestInterimText, [bestInterimText]);
        }
        if (onEnd) onEnd(bestInterimText);
      };

      recognition.start();
      return true;
    } catch {
      isListening = false;
      if (global.SoundFX && global.SoundFX.setMicActive) global.SoundFX.setMicActive(false);
      if (onError) onError("start-failed");
      return false;
    }
  }

  function stopListening() {
    if (recognition) {
      try {
        recognition.stop();
      } catch {}
    }
    isListening = false;
    if (global.SoundFX && global.SoundFX.setMicActive) global.SoundFX.setMicActive(false);
  }

  async function toggleSelfRecord({ onStateChange, onRecorded, onError }) {
    if (isRecordingSelf && mediaRecorder) {
      try {
        mediaRecorder.stop();
      } catch {}
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (onError) onError("เบราว์เซอร์นี้ไม่อนุญาตใช้ไมโครโฟน กรุณาเปิดผ่าน Chrome หรือ Safari");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunks = [];
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordedChunks.push(e.data);
      };
      mediaRecorder.onstop = () => {
        isRecordingSelf = false;
        if (global.SoundFX && global.SoundFX.setMicActive) global.SoundFX.setMicActive(false);
        stream.getTracks().forEach((t) => t.stop());
        if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
        const blob = new Blob(recordedChunks, { type: "audio/webm" });
        recordedAudioUrl = URL.createObjectURL(blob);
        if (onStateChange) onStateChange(false);
        if (onRecorded) onRecorded(recordedAudioUrl);
      };
      mediaRecorder.start();
      isRecordingSelf = true;
      if (global.SoundFX && global.SoundFX.setMicActive) global.SoundFX.setMicActive(true);
      if (onStateChange) onStateChange(true);
    } catch {
      isRecordingSelf = false;
      if (global.SoundFX && global.SoundFX.setMicActive) global.SoundFX.setMicActive(false);
      if (onStateChange) onStateChange(false);
      if (onError) onError("ไม่สามารถเปิดไมโครโฟนได้ กรุณากดอนุญาตสิทธิ์ไมโครโฟนที่แถบด้านบน");
    }
  }

  function clearRecordedAudio() {
    if (recordedAudioUrl) {
      URL.revokeObjectURL(recordedAudioUrl);
      recordedAudioUrl = null;
    }
  }

  function isInAppBrowser() {
    const ua = navigator.userAgent || "";
    return /Line\/|FBAN|FBAV|FB_IAB|Messenger|Instagram|Telegram|MicroMessenger|Twitter|TikTok|BytedanceWebview|wv\)/i.test(ua);
  }

  async function requestMicPermission() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, reason: "unsupported" };
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: (err && err.name) || "denied" };
    }
  }

  global.BurmeseSpeech = {
    isSupported: Boolean(SpeechRec),
    isInAppBrowser,
    requestMicPermission,
    isListening: () => isListening,
    isRecordingSelf: () => isRecordingSelf,
    getRecordedUrl: () => recordedAudioUrl,
    clearRecordedAudio,
    scoreSingle,
    evaluateAlternatives,
    startListening,
    stopListening,
    toggleSelfRecord,
  };
})(window);

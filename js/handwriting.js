// ✍️ Mobile-First Burmese Handwriting Canvas Pad + Stroke Recorder + Answer Matcher
(function (global) {
  let canvasEl = null;
  let ctx = null;
  let strokes = []; // Each stroke: { xs: number[], ys: number[], ts: number[] }
  let activeStroke = null;
  let drawing = false;
  let startTimeMs = 0;
  let ghostWord = "";
  let onStrokesChangeCb = null;

  function normalizeBurmeseWrite(str) {
    return String(str || "")
      .replace(/[၊။.,!?'"“”‘’()\-/\s\u200B-\u200D\uFEFF]+/g, "")
      // Myanmar digit zero (၀ U+1040) is visually identical to letter Wa (ဝ U+101D)
      .replace(/\u1040/g, "\u101D")
      .trim();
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

  // Evaluate recognized handwriting candidates against target Burmese word
  function evaluateWrittenAnswer(expectedMm, candidates) {
    const exp = normalizeBurmeseWrite(expectedMm);
    const list = Array.isArray(candidates)
      ? candidates.map((c) => String(c || "").trim()).filter(Boolean)
      : [String(candidates || "").trim()].filter(Boolean);

    if (!exp || list.length === 0) {
      return { exact: false, matchedText: list[0] || "", score: 0, candidates: list };
    }

    // 1. Check exact match across top candidates (handwriting engines often place exact word at rank #1-#5)
    for (let i = 0; i < Math.min(list.length, 6); i++) {
      if (normalizeBurmeseWrite(list[i]) === exp) {
        return {
          exact: true,
          matchedText: list[i],
          score: 100,
          rank: i + 1,
          candidates: list,
        };
      }
    }

    // 2. Otherwise compute best similarity score for helpful feedback
    let bestScore = 0;
    let bestText = list[0];
    for (const cand of list) {
      const cNorm = normalizeBurmeseWrite(cand);
      if (!cNorm) continue;
      const maxLen = Math.max(exp.length, cNorm.length) || 1;
      const sim = Math.max(0, Math.round((1 - levenshtein(exp, cNorm) / maxLen) * 100));
      if (sim > bestScore) {
        bestScore = sim;
        bestText = cand;
      }
    }

    return {
      exact: false,
      matchedText: bestText,
      score: bestScore,
      rank: -1,
      candidates: list,
    };
  }

  function drawGuidelines(c, w, h) {
    c.save();
    c.clearRect(0, 0, w, h);

    // Subtle paper ruled guide lines
    c.strokeStyle = "#cbd5e1";
    c.lineWidth = 1;
    c.setLineDash([5, 5]);

    const topLine = Math.round(h * 0.25);
    const midLine = Math.round(h * 0.5);
    const botLine = Math.round(h * 0.75);

    [topLine, botLine].forEach((y) => {
      c.beginPath();
      c.moveTo(10, y);
      c.lineTo(w - 10, y);
      c.stroke();
    });

    c.strokeStyle = "#94a3b8";
    c.beginPath();
    c.moveTo(10, midLine);
    c.lineTo(w - 10, midLine);
    c.stroke();

    c.setLineDash([]);

    // Optional faint ghost Burmese word for trace practice
    if (ghostWord) {
      const fontSize = Math.min(82, Math.max(38, Math.floor((w * 0.72) / Math.max(2, ghostWord.length * 0.55))));
      c.font = `700 ${fontSize}px "Noto Sans Myanmar", "Myanmar Text", sans-serif`;
      c.fillStyle = "rgba(148, 163, 184, 0.28)";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(ghostWord, w / 2, h / 2 + 4);
    }
    c.restore();
  }

  function redrawAll() {
    if (!canvasEl || !ctx) return;
    const rect = canvasEl.getBoundingClientRect();
    const w = rect.width || 320;
    const h = rect.height || 210;

    drawGuidelines(ctx, w, h);

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 4.2;

    const allToDraw = activeStroke ? [...strokes, activeStroke] : strokes;
    for (const s of allToDraw) {
      if (s.xs.length === 0) continue;
      if (s.xs.length === 1) {
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(s.xs[0], s.ys[0], 2.2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(s.xs[0], s.ys[0]);
      for (let i = 1; i < s.xs.length; i++) {
        ctx.lineTo(s.xs[i], s.ys[i]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function getPoint(e) {
    const rect = canvasEl.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(rect.width, e.clientX - rect.left)),
      y: Math.max(0, Math.min(rect.height, e.clientY - rect.top)),
    };
  }

  function handlePointerDown(e) {
    if (!canvasEl) return;
    e.preventDefault();
    try {
      canvasEl.setPointerCapture(e.pointerId);
    } catch {}
    drawing = true;
    if (strokes.length === 0) startTimeMs = Date.now();
    const pt = getPoint(e);
    activeStroke = {
      xs: [Math.round(pt.x)],
      ys: [Math.round(pt.y)],
      ts: [Date.now() - startTimeMs],
    };
    redrawAll();
  }

  function handlePointerMove(e) {
    if (!drawing || !activeStroke || !canvasEl) return;
    e.preventDefault();
    const pt = getPoint(e);
    const rx = Math.round(pt.x);
    const ry = Math.round(pt.y);
    const lastX = activeStroke.xs[activeStroke.xs.length - 1];
    const lastY = activeStroke.ys[activeStroke.ys.length - 1];
    // Thin out tiny 1px jitter points for cleaner recognition
    if (Math.hypot(rx - lastX, ry - lastY) < 2) return;
    activeStroke.xs.push(rx);
    activeStroke.ys.push(ry);
    activeStroke.ts.push(Date.now() - startTimeMs);
    redrawAll();
  }

  function handlePointerUp(e) {
    if (!drawing) return;
    e.preventDefault();
    drawing = false;
    if (activeStroke && activeStroke.xs.length > 0) {
      strokes.push(activeStroke);
    }
    activeStroke = null;
    redrawAll();
    if (typeof onStrokesChangeCb === "function") {
      onStrokesChangeCb(strokes.length);
    }
  }

  function mount(elementId, options) {
    const el = document.getElementById(elementId);
    if (!el) return false;
    const opts = options || {};
    ghostWord = opts.ghostWord || "";
    onStrokesChangeCb = opts.onStrokesChange || null;
    if (opts.preserveStrokes !== true) {
      strokes = [];
      activeStroke = null;
      drawing = false;
    }

    canvasEl = el;
    const rect = canvasEl.getBoundingClientRect();
    const cssW = Math.max(240, Math.round(rect.width || 320));
    const cssH = Math.max(170, Math.round(rect.height || 210));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvasEl.width = cssW * dpr;
    canvasEl.height = cssH * dpr;
    ctx = canvasEl.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    canvasEl.addEventListener("pointerdown", handlePointerDown);
    canvasEl.addEventListener("pointermove", handlePointerMove);
    canvasEl.addEventListener("pointerup", handlePointerUp);
    canvasEl.addEventListener("pointercancel", handlePointerUp);

    redrawAll();
    return true;
  }

  function clear() {
    strokes = [];
    activeStroke = null;
    drawing = false;
    redrawAll();
    if (typeof onStrokesChangeCb === "function") onStrokesChangeCb(0);
  }

  function undo() {
    if (strokes.length === 0) return;
    strokes.pop();
    redrawAll();
    if (typeof onStrokesChangeCb === "function") onStrokesChangeCb(strokes.length);
  }

  function setGhostWord(word) {
    ghostWord = word || "";
    redrawAll();
  }

  function getStrokeCount() {
    return strokes.length;
  }

  async function recognize() {
    if (strokes.length === 0) {
      return { ok: false, error: "กรุณาเขียนตัวอักษรพม่าลงบนกระดานก่อนกดตรวจครับ" };
    }
    const rect = canvasEl ? canvasEl.getBoundingClientRect() : { width: 340, height: 220 };
    const ink = strokes.map((s) => [s.xs, s.ys, s.ts]);
    const width = Math.round(rect.width || 340);
    const height = Math.round(rect.height || 220);

    const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
    try {
      if (isHttp) {
        const res = await fetch("/api/handwriting", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ink, width, height }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json && json.ok) {
          return { ok: true, candidates: json.candidates || [], best: json.best || "" };
        }
        return { ok: false, error: (json && json.error) || "แปลงลายมือไม่สำเร็จ กรุณาลองใหม่" };
      }

      // Direct fallback when opened from local file://
      const res = await fetch(
        "https://inputtools.google.com/request?itc=my-t-i0-handwrit&app=mobilesearch",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            options: "enable_pre_space",
            requests: [
              {
                writing_guide: { writing_area_width: width, writing_area_height: height },
                ink,
                language: "my",
              },
            ],
          }),
        }
      );
      const data = await res.json();
      const rawList =
        Array.isArray(data) &&
        data[0] === "SUCCESS" &&
        Array.isArray(data[1]) &&
        Array.isArray(data[1][0]) &&
        Array.isArray(data[1][0][1])
          ? data[1][0][1]
          : [];
      const myanmarOnly = rawList.filter((t) => /[\u1000-\u109F]/.test(String(t || "")));
      const candidates = (myanmarOnly.length > 0 ? myanmarOnly : rawList).slice(0, 8);
      return { ok: true, candidates, best: candidates[0] || "" };
    } catch {
      return {
        ok: false,
        error: "เชื่อมต่อระบบอ่านลายมือไม่ได้ กรุณาเช็กอินเทอร์เน็ต หรือใช้โหมดพิมพ์คีย์บอร์ดพม่าแทนได้ครับ",
      };
    }
  }

  global.BurmeseHandwriting = {
    mount,
    clear,
    undo,
    setGhostWord,
    getStrokeCount,
    recognize,
    evaluateWrittenAnswer,
    normalizeBurmeseWrite,
  };
})(window);

// Cute Cartoon Scholar Owl Mascot "น้องนกฮูกพม่า" (SVG + Confetti)
(function (global) {
  function renderMascotSVG(mood = "happy") {
    const eyes =
      mood === "cheer" || mood === "party"
        ? `
          <path d="M46 61 Q53 53 60 61" fill="none" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
          <path d="M80 61 Q87 53 94 61" fill="none" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
        `
        : mood === "oops"
        ? `
          <line x1="48" y1="56" x2="58" y2="66" stroke="#0f172a" stroke-width="3.6" stroke-linecap="round"/>
          <line x1="58" y1="56" x2="48" y2="66" stroke="#0f172a" stroke-width="3.6" stroke-linecap="round"/>
          <line x1="82" y1="56" x2="92" y2="66" stroke="#0f172a" stroke-width="3.6" stroke-linecap="round"/>
          <line x1="92" y1="56" x2="82" y2="66" stroke="#0f172a" stroke-width="3.6" stroke-linecap="round"/>
        `
        : `
          <circle cx="53" cy="60" r="6" fill="#0f172a"/>
          <circle cx="51" cy="58" r="2.2" fill="#ffffff"/>
          <circle cx="87" cy="60" r="6" fill="#0f172a"/>
          <circle cx="85" cy="58" r="2.2" fill="#ffffff"/>
        `;

    const decor =
      mood === "party" || mood === "cheer"
        ? `<text x="10" y="30" font-size="18">⭐</text><text x="110" y="30" font-size="18">✨</text>`
        : mood === "oops"
        ? `<text x="108" y="34" font-size="18">💧</text>`
        : `<text x="108" y="34" font-size="16">📚</text>`;

    return `
      <svg class="mascot-svg mood-${mood}" viewBox="0 0 140 140" xmlns="http://www.w3.org/2000/svg" aria-label="น้องนกฮูกพม่า">
        ${decor}
        <!-- Graduation / Scholar Cap -->
        <polygon points="70,12 104,24 70,35 36,24" fill="#38bdf8" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/>
        <line x1="100" y1="25" x2="106" y2="42" stroke="#facc15" stroke-width="3" stroke-linecap="round"/>
        <circle cx="106" cy="44" r="3.5" fill="#facc15" stroke="#0f172a" stroke-width="2"/>

        <!-- Body -->
        <ellipse cx="70" cy="82" rx="42" ry="44" fill="#c084fc" stroke="#0f172a" stroke-width="3.5"/>
        <!-- Wings -->
        <ellipse cx="28" cy="86" rx="12" ry="22" transform="rotate(14 28 86)" fill="#a855f7" stroke="#0f172a" stroke-width="3.5"/>
        <ellipse cx="112" cy="86" rx="12" ry="22" transform="rotate(-14 112 86)" fill="#a855f7" stroke="#0f172a" stroke-width="3.5"/>
        <!-- Belly -->
        <ellipse cx="70" cy="96" rx="26" ry="24" fill="#fef3c7" stroke="#0f172a" stroke-width="2.5"/>
        <path d="M58 92 Q62 97 66 92 M74 92 Q78 97 82 92 M66 104 Q70 109 74 104" fill="none" stroke="#d97706" stroke-width="2.5" stroke-linecap="round"/>

        <!-- Eye Circles -->
        <circle cx="53" cy="60" r="16" fill="#ffffff" stroke="#0f172a" stroke-width="3.2"/>
        <circle cx="87" cy="60" r="16" fill="#ffffff" stroke="#0f172a" stroke-width="3.2"/>
        ${eyes}

        <!-- Cute Beak -->
        <polygon points="64,68 76,68 70,79" fill="#fb923c" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/>

        <!-- Feet -->
        <ellipse cx="56" cy="126" rx="9" ry="5" fill="#fb923c" stroke="#0f172a" stroke-width="3"/>
        <ellipse cx="84" cy="126" rx="9" ry="5" fill="#fb923c" stroke="#0f172a" stroke-width="3"/>
      </svg>
    `;
  }

  function launchConfetti() {
    const canvas = document.getElementById("confettiCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.classList.remove("hidden");

    const colors = ["#fde047", "#4ade80", "#38bdf8", "#f472b6", "#fb923c", "#c084fc"];
    const pieces = Array.from({ length: 105 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.35,
      w: 8 + Math.random() * 6,
      h: 8 + Math.random() * 6,
      vx: (Math.random() - 0.5) * 4.5,
      vy: 3 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    let frames = 0;
    function tick() {
      frames++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (frames < 125) requestAnimationFrame(tick);
      else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.add("hidden");
      }
    }
    requestAnimationFrame(tick);
  }

  global.MascotUI = { renderMascotSVG, launchConfetti };
})(window);

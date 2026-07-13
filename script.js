/* ===========================================================================
   Bailey's site — plain JS. No dependencies, no build step.
   Now with a lightweight gamification layer: XP, achievements, playable
   band notes, and a secret. Progress persists in localStorage.
   =========================================================================== */

/* ---------- Theme toggle (persists + respects system preference) --------- */
const themeToggle = document.getElementById("theme-toggle");
(function initTheme() {
  const root = document.documentElement;
  const stored = localStorage.getItem("theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  root.setAttribute("data-theme", stored || (prefersDark ? "dark" : "light"));

  themeToggle.addEventListener("click", () => {
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    localStorage.setItem("theme", next);
    // Let the game react to theme changes.
    document.dispatchEvent(new CustomEvent("themechange", { detail: { theme: next } }));
  });
})();

/* ---------- Footer year ---------------------------------------------------- */
document.getElementById("year").textContent = new Date().getFullYear();

/* ---------- Reveal-on-scroll animation ------------------------------------ */
(function initReveal() {
  const items = document.querySelectorAll(".section, .hero");
  if (!("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("is-visible"));
    return;
  }
  items.forEach((el) => el.classList.add("reveal"));
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          io.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );
  items.forEach((el) => io.observe(el));
})();

/* ===========================================================================
   GAME LAYER
   =========================================================================== */
const Game = (() => {
  const STORAGE_KEY = "bailey-achievements";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // --- Achievement catalogue -------------------------------------------------
  const ACHIEVEMENTS = [
    { id: "about",        icon: "👋", xp: 10, title: "Nice to meet you", hint: "Read the About section" },
    { id: "music",        icon: "🎸", xp: 10, title: "Backstage pass",   hint: "Check out the bands" },
    { id: "interests",    icon: "🧭", xp: 10, title: "Curious mind",     hint: "Explore the interests" },
    { id: "contact",      icon: "📮", xp: 10, title: "Let's talk",       hint: "Find the contact section" },
    { id: "night-owl",    icon: "🌙", xp: 10, title: "Night owl",        hint: "Switch to dark mode" },
    { id: "band-jam",     icon: "🎶", xp: 20, title: "Full ensemble",    hint: "Play a note from all 5 bands" },
    { id: "konami",       icon: "🕹️", xp: 25, title: "Secret unlocked",  hint: "There's a classic code..." },
    { id: "completionist",icon: "🏆", xp: 50, title: "Completionist",    hint: "Unlock everything else" },
  ];
  const REAL = ACHIEVEMENTS.filter((a) => a.id !== "completionist"); // everything but the meta one

  // --- State (persisted) -----------------------------------------------------
  let unlocked = new Set();
  try {
    unlocked = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"));
  } catch { unlocked = new Set(); }

  const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify([...unlocked]));
  const xpTotal = () =>
    ACHIEVEMENTS.filter((a) => unlocked.has(a.id)).reduce((sum, a) => sum + a.xp, 0);

  // --- HUD + panel (injected) ------------------------------------------------
  const hud = document.createElement("div");
  hud.className = "game-hud";
  hud.innerHTML = `
    <button class="game-hud__btn" aria-haspopup="true" aria-expanded="false" title="Achievements">
      <span class="game-hud__trophy" aria-hidden="true">🏆</span>
      <span class="game-hud__count"></span>
    </button>
    <div class="game-panel" role="dialog" aria-label="Achievements" hidden>
      <div class="game-panel__head">
        <strong>Achievements</strong>
        <span class="game-panel__xp"></span>
      </div>
      <div class="game-panel__bar"><span class="game-panel__fill"></span></div>
      <ul class="game-panel__list"></ul>
      <button class="game-panel__reset" type="button">Reset progress</button>
    </div>`;
  document.body.appendChild(hud);

  const btn = hud.querySelector(".game-hud__btn");
  const panel = hud.querySelector(".game-panel");
  const countEl = hud.querySelector(".game-hud__count");
  const xpEl = hud.querySelector(".game-panel__xp");
  const fillEl = hud.querySelector(".game-panel__fill");
  const listEl = hud.querySelector(".game-panel__list");

  btn.addEventListener("click", () => {
    const open = panel.hasAttribute("hidden");
    panel.toggleAttribute("hidden", !open);
    btn.setAttribute("aria-expanded", String(open));
    if (open) render();
  });
  document.addEventListener("click", (e) => {
    if (!hud.contains(e.target) && !panel.hasAttribute("hidden")) {
      panel.setAttribute("hidden", "");
      btn.setAttribute("aria-expanded", "false");
    }
  });
  hud.querySelector(".game-panel__reset").addEventListener("click", () => {
    unlocked.clear();
    save();
    render();
  });

  function render() {
    const done = REAL.filter((a) => unlocked.has(a.id)).length;
    countEl.textContent = `${unlocked.size}/${ACHIEVEMENTS.length}`;
    xpEl.textContent = `${xpTotal()} XP`;
    fillEl.style.width = `${(done / REAL.length) * 100}%`;
    listEl.innerHTML = ACHIEVEMENTS.map((a) => {
      const got = unlocked.has(a.id);
      return `<li class="game-ach ${got ? "is-unlocked" : ""}">
        <span class="game-ach__icon">${got ? a.icon : "🔒"}</span>
        <span class="game-ach__text">
          <span class="game-ach__title">${got ? a.title : "Locked"}</span>
          <span class="game-ach__hint">${a.hint}</span>
        </span>
        <span class="game-ach__xp">+${a.xp}</span>
      </li>`;
    }).join("");
  }

  // --- Unlocking + toasts ----------------------------------------------------
  function unlock(id) {
    if (unlocked.has(id)) return;
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a) return;
    unlocked.add(id);
    save();
    toast(a);
    render();
    // Meta achievement: everything else done?
    if (id !== "completionist" && REAL.every((x) => unlocked.has(x.id))) {
      setTimeout(() => unlock("completionist"), 900);
    }
    if (id === "completionist" || id === "konami") celebrate();
  }

  function toast(a) {
    const t = document.createElement("div");
    t.className = "game-toast";
    t.innerHTML = `<span class="game-toast__icon">${a.icon}</span>
      <span><strong>Achievement unlocked</strong><br>${a.title} · +${a.xp} XP</span>`;
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add("is-in"));
    setTimeout(() => {
      t.classList.remove("is-in");
      setTimeout(() => t.remove(), 400);
    }, 2600);
  }

  // --- Confetti celebration --------------------------------------------------
  function celebrate() {
    if (reduceMotion) return;
    const canvas = document.createElement("canvas");
    canvas.className = "game-confetti";
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const colors = ["#ff2e97", "#00e5ff", "#ffe600", "#39ff14", "#b967ff"];
    const pieces = Array.from({ length: 120 }, (_, i) => ({
      x: canvas.width / 2,
      y: canvas.height / 3,
      vx: (((i * 137) % 100) / 100 - 0.5) * 12,
      vy: -6 - (((i * 71) % 100) / 100) * 6,
      size: 6 + (i % 5),
      color: colors[i % colors.length],
      rot: (i % 360) * (Math.PI / 180),
    }));
    let frame = 0;
    (function tick() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        p.vy += 0.35; // gravity
        p.x += p.vx;
        p.y += p.vy;
        p.rot += 0.1;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      });
      if (++frame < 140) requestAnimationFrame(tick);
      else canvas.remove();
    })();
  }

  // --- Section-visit achievements --------------------------------------------
  ["about", "music", "interests", "contact"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((en) => {
        if (en.isIntersecting) { unlock(id); io.disconnect(); }
      }),
      { threshold: 0.4 }
    );
    io.observe(el);
  });

  // --- Theme achievement -----------------------------------------------------
  document.addEventListener("themechange", (e) => {
    if (e.detail.theme === "dark") unlock("night-owl");
  });

  // --- Playable band cards (Web Audio) ---------------------------------------
  const playedBands = new Set();
  let audioCtx = null;
  const NOTES = [261.63, 293.66, 329.63, 392.0, 440.0]; // C D E G A — pentatonic
  const cards = document.querySelectorAll("#music .card");
  cards.forEach((card, i) => {
    card.classList.add("card--playable");
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    const play = () => {
      playNote(NOTES[i % NOTES.length]);
      card.classList.remove("is-strummed");
      void card.offsetWidth; // restart animation
      card.classList.add("is-strummed");
      playedBands.add(i);
      if (playedBands.size >= cards.length) unlock("band-jam");
    };
    card.addEventListener("click", play);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); play(); }
    });
  });

  function playNote(freq) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.25, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9); // pluck decay
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.95);
    } catch { /* audio not available — no-op */ }
  }

  // --- Konami code secret ----------------------------------------------------
  const CODE = ["ArrowUp","ArrowUp","ArrowDown","ArrowDown","ArrowLeft","ArrowRight","ArrowLeft","ArrowRight","b","a"];
  let pos = 0;
  document.addEventListener("keydown", (e) => {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    pos = key === CODE[pos] ? pos + 1 : (key === CODE[0] ? 1 : 0);
    if (pos === CODE.length) { pos = 0; unlock("konami"); }
  });

  render();
  return { unlock };
})();

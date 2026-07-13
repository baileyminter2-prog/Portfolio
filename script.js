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
   SHARED AUDIO  —  one Web Audio context for band cards and the piano
   =========================================================================== */
const Sound = (() => {
  let ctx = null;
  const voices = new Map(); // id -> { osc, gain } for sustained notes

  function ensureCtx() {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  // One-shot note with a fixed decay (used by the band cards).
  function playNote(freq, { type = "triangle", duration = 0.9, peak = 0.25 } = {}) {
    try {
      const c = ensureCtx();
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      osc.stop(now + duration + 0.05);
    } catch { /* audio unavailable — no-op */ }
  }

  // Sustained note: rings until release(id). Re-pressing a held id is a no-op,
  // so multiple ids can ring at once (chords).
  function press(id, freq, { type = "triangle", peak = 0.3, sustain = 0.16 } = {}) {
    try {
      if (voices.has(id)) return;
      const c = ensureCtx();
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);    // attack
      gain.gain.exponentialRampToValueAtTime(sustain, now + 0.22);  // decay -> sustain
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      voices.set(id, { osc, gain });
    } catch { /* no-op */ }
  }

  function release(id, { releaseTime = 0.3 } = {}) {
    const v = voices.get(id);
    if (!v || !ctx) return;
    voices.delete(id);
    try {
      const now = ctx.currentTime;
      const g = v.gain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(g.value, 0.0002), now);
      g.exponentialRampToValueAtTime(0.0001, now + releaseTime); // release tail
      v.osc.stop(now + releaseTime + 0.05);
    } catch { /* no-op */ }
  }

  return { playNote, press, release };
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
    { id: "pianist",      icon: "🎹", xp: 15, title: "Pianist",          hint: "Play your keyboard like a piano" },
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
    <button class="game-hud__btn" aria-haspopup="true" aria-expanded="false" title="Advancements">
      <span class="game-hud__trophy" aria-hidden="true">🏆</span>
      <span class="game-hud__count"></span>
    </button>
    <div class="game-panel" role="dialog" aria-label="Advancements" hidden>
      <div class="game-panel__head">
        <strong>Advancements</strong>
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
      <span><strong>Advancement made!</strong><br>${a.title} · +${a.xp} XP</span>`;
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
    // Minecraft blocks: grass, dirt, diamond, redstone, gold
    const colors = ["#6cc53a", "#866043", "#33c7d6", "#e0453e", "#fcd34d"];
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
  const NOTES = [261.63, 293.66, 329.63, 392.0, 440.0]; // C D E G A — pentatonic
  const cards = document.querySelectorAll("#music .card");
  cards.forEach((card, i) => {
    card.classList.add("card--playable");
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    const play = () => {
      Sound.playNote(NOTES[i % NOTES.length]);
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

/* ===========================================================================
   PIANO  —  visible clickable keys + physical-keyboard control.
   Layout mirrors a real keyboard: white keys on A S D F G H J K L ;,
   black keys (sharps) on W E · T Y U · O P.
   =========================================================================== */
(function initPiano() {
  // Ordered white keys: [keyboard letter, note label, frequency]
  const WHITE = [
    ["a", "C", 261.63], ["s", "D", 293.66], ["d", "E", 329.63],
    ["f", "F", 349.23], ["g", "G", 392.0],  ["h", "A", 440.0],
    ["j", "B", 493.88], ["k", "C", 523.25], ["l", "D", 587.33],
    [";", "E", 659.25],
  ];
  // Black keys: [letter, label, frequency, index of white key it sits after]
  const BLACK = [
    ["w", "C♯", 277.18, 0], ["e", "D♯", 311.13, 1], ["t", "F♯", 369.99, 3],
    ["y", "G♯", 415.3, 4],  ["u", "A♯", 466.16, 5], ["o", "C♯", 554.37, 7],
    ["p", "D♯", 622.25, 8],
  ];

  // Lookup: letter -> { freq, label, el }
  const KEYS = {};
  const keyLabel = (k) => (k === ";" ? ";" : k.toUpperCase());

  // --- Build the on-screen piano --------------------------------------------
  const piano = document.getElementById("piano");
  if (piano) {
    const whites = document.createElement("div");
    whites.className = "piano__whites";
    const blacks = document.createElement("div");
    blacks.className = "piano__blacks";

    WHITE.forEach(([k, label]) => whites.appendChild(makeKey(k, label, "white")));
    BLACK.forEach(([k, label, , after]) => {
      const el = makeKey(k, label, "black");
      el.style.left = `calc(100% / ${WHITE.length} * ${after + 1})`;
      blacks.appendChild(el);
    });
    piano.append(whites, blacks);
  }

  function makeKey(k, label, kind) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `piano__key piano__key--${kind}`;
    btn.dataset.k = k;
    btn.setAttribute("aria-label", `${label}, key ${keyLabel(k)}`);
    btn.innerHTML =
      `<span class="piano__note">${label}</span>` +
      `<span class="piano__hint">${keyLabel(k)}</span>`;
    // Press-and-hold. Pointer capture keeps the release even if the pointer
    // slides off the key while held.
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      btn.setPointerCapture?.(e.pointerId);
      pressKey(k);
    });
    btn.addEventListener("pointerup", () => releaseKey(k));
    btn.addEventListener("pointercancel", () => releaseKey(k));
    // Keyboard activation when the key itself is focused (tab + Enter/Space).
    btn.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); pressKey(k); }
    });
    btn.addEventListener("keyup", (e) => {
      if (e.key === "Enter" || e.key === " ") releaseKey(k);
    });
    return btn;
  }

  // Register every note (with or without an on-screen element).
  [...WHITE.map((w) => w), ...BLACK.map((b) => [b[0], b[1], b[2]])].forEach(
    ([k, label, freq]) => {
      KEYS[k] = { freq, label, el: piano?.querySelector(`.piano__key[data-k="${k}"]`) || null };
    }
  );

  // --- Feedback: note flash + key highlight ---------------------------------
  const flash = document.createElement("div");
  flash.className = "piano-flash";
  flash.setAttribute("aria-hidden", "true");
  document.body.appendChild(flash);
  let flashTimer = 0;

  const played = new Set();
  const activeKeys = new Set();

  // Note ON — rings until released. Holding re-fires keydown, so guard on state.
  function pressKey(k) {
    const entry = KEYS[k];
    if (!entry || activeKeys.has(k)) return;
    activeKeys.add(k);
    Sound.press(k, entry.freq);

    if (entry.el) entry.el.classList.add("is-active");
    flash.textContent = `🎹 ${entry.label}`;
    flash.classList.add("is-on");
    clearTimeout(flashTimer);

    played.add(k);
    if (played.size >= 3) Game.unlock("pianist");
  }

  // Note OFF — release the tail; hide the flash once nothing is held.
  function releaseKey(k) {
    if (!activeKeys.has(k)) return;
    activeKeys.delete(k);
    Sound.release(k);
    const entry = KEYS[k];
    if (entry && entry.el) entry.el.classList.remove("is-active");
    if (activeKeys.size === 0) {
      flashTimer = setTimeout(() => flash.classList.remove("is-on"), 250);
    }
  }

  // --- Physical keyboard ----------------------------------------------------
  document.addEventListener("keydown", (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;
    const k = e.key.toLowerCase();
    if (KEYS[k]) { e.preventDefault(); pressKey(k); }
  });
  document.addEventListener("keyup", (e) => {
    const k = e.key.toLowerCase();
    if (KEYS[k]) releaseKey(k);
  });
  // If focus leaves the page while keys are held, stop every ringing note.
  window.addEventListener("blur", () => [...activeKeys].forEach(releaseKey));
})();

"use strict";

/* ============================================================
   Reviz — copilote de révisions
   Web-app sans dépendance : mobile, PC et Mac via navigateur.
   Données stockées localement (localStorage).
   ============================================================ */

/* ---------- État ---------- */
const DEFAULT_STATE = {
  profile: null,
  name: "",
  courses: [],        // {id, title, subject, examDate, difficulty 1-3, dailyMinutes, notes, fileName, unlocked:{quiz:bool, ai:bool}, createdAt}
  sessions: [],       // {id, courseId, date "YYYY-MM-DD", minutes, label, done}
  flashcards: [],     // {id, courseId, q, a}
  quizzes: [],        // {id, courseId, title, questions:[{q, choices:[], answer:0}]}
  streak: { count: 0, lastDay: null, best: 0 },
  groups: [],         // {code, name, joined}
  referral: null,
  settings: { pro: false, lastAdShown: null, dark: false, notifOn: false, notified: {} },
  chatHistory: []
};
let state = load();
let currentView = "home";

function load() {
  try {
    const raw = localStorage.getItem("reviz-state");
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return { ...structuredClone(DEFAULT_STATE), ...parsed,
      settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) } };
  } catch { return structuredClone(DEFAULT_STATE); }
}
function save() { localStorage.setItem("reviz-state", JSON.stringify(state)); }

/* ---------- Utilitaires ---------- */
const $ = (sel) => document.querySelector(sel);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const todayStr = () => new Date().toISOString().slice(0, 10);
function addDays(str, n) {
  const d = new Date(str + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
function daysBetween(a, b) {
  return Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
}
function fmtDate(str) {
  return new Date(str + "T12:00:00").toLocaleDateString("fr-FR",
    { weekday: "short", day: "numeric", month: "short" });
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function toast(msg, kind = "") {
  const t = document.createElement("div");
  t.className = "toast " + kind;
  t.textContent = msg;
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), 4200);
}
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- Encouragements (ton adapté au profil) ---------- */
const ENCOURAGEMENTS = {
  procrastinateur: [
    "Petit pas = grande victoire 🐣 Une session de 10 min, c'est déjà énorme !",
    "Tu as commencé, c'est 90 % du chemin 💪",
    "Zéro pression : fais juste la prochaine petite étape 🌱"
  ],
  veille: [
    "Grâce à ton planning, pas besoin de veille marathon ce soir 🌙",
    "Tu avances sereinement : le jour J, tu seras prêt(e) ✨",
    "Chaque session d'aujourd'hui, c'est une soirée de stress en moins 😌"
  ],
  organise: [
    "Tout est sous contrôle, tu peux respirer 🗂️",
    "Ta charge est répartie : plus de devoirs qui se mélangent 🧘",
    "Une session de faite = une chose en moins dans ta tête ✅"
  ],
  optimiseur: [
    "Répétition espacée = souvenirs solides 🧠 C'est la science !",
    "Rappel actif maintenant t'évitera une relecture passive demain 🚀",
    "Ta méthode est optimisée : chaque minute compte ⚡"
  ]
};
const randomEncouragement = () => {
  const list = ENCOURAGEMENTS[state.profile] || ENCOURAGEMENTS.organise;
  return list[Math.floor(Math.random() * list.length)];
};

/* ---------- Planification intelligente (répétition espacée) ---------- */
// Les intervalles s'adaptent à la difficulté et au temps restant avant l'évaluation.
// Difficulté 1 (facile) : J+2, J+6, J+13 … / Difficulté 3 (dur) : J+1, J+2, J+4, J+8 …
function intervalsFor(difficulty) {
  const base = [1, 3, 7, 14, 30];
  if (difficulty === 1) return [2, 6, 13, 28];
  if (difficulty === 2) return base.slice(0, 4);
  return [1, 2, 4, 8, 16]; // difficile : révisions plus rapprochées
}
function sessionMinutes(course, i) {
  const daily = course.dailyMinutes || 30;
  if (state.profile === "procrastinateur") return Math.max(10, Math.round(daily * 0.6));
  return Math.min(daily, 25 * (1 + Math.floor(i / 2)));
}
function planCourse(course) {
  const created = todayStr();
  const exam = course.examDate;
  const intervals = intervalsFor(course.difficulty);
  const out = [];
  for (const iv of intervals) {
    const date = addDays(created, iv);
    if (exam && daysBetween(date, exam) < -1) break; // après l'évaluation : inutile
    out.push({
      id: uid(), courseId: course.id, date,
      minutes: sessionMinutes(course, out.length),
      label: iv === intervals[0] ? "1ère révision" : `Révision espacée n°${out.length + 1}`,
      done: false
    });
  }
  return out;
}
function replanCourse(courseId) {
  state.sessions = state.sessions.filter(s => s.courseId !== courseId);
  const c = state.courses.find(c => c.id === courseId);
  if (c) state.sessions.push(...planCourse(c));
  save();
}

/* ---------- Séries (streaks) ---------- */
function bumpStreak() {
  const t = todayStr();
  if (state.streak.lastDay === t) return;
  state.streak.count = state.streak.lastDay && daysBetween(state.streak.lastDay, t) === 1
    ? state.streak.count + 1 : 1;
  state.streak.lastDay = t;
  state.streak.best = Math.max(state.streak.best, state.streak.count);
  save();
  toast(`🔥 Série de ${state.streak.count} jour${state.streak.count > 1 ? "s" : ""} ! Continue !`, "success");
  if (state.streak.count % 7 === 0) toast("🎉 Une semaine complète de travail régulier, bravo !");
}

/* ---------- Freemium : pubs & déverrouillage ---------- */
function maybeShowDailyAd() {
  if (state.settings.pro) return;
  const t = todayStr();
  if (state.settings.lastAdShown === t) return;
  state.settings.lastAdShown = t;
  save();
  $("#ad-modal").classList.remove("hidden");
}
function startUnlockAd(title, text, onDone) {
  $("#unlock-title").textContent = title;
  $("#unlock-text").textContent = text;
  $("#unlock-modal").classList.remove("hidden");
  $("#unlock-ok").classList.add("hidden");
  let n = 5;
  $("#ad-count").textContent = n;
  const iv = setInterval(() => {
    n--;
    $("#ad-count").textContent = n;
    if (n <= 0) {
      clearInterval(iv);
      $("#ad-timer").innerHTML = "Merci ! 🎁";
      $("#unlock-ok").classList.remove("hidden");
    }
  }, 1000);
  $("#unlock-ok").onclick = () => { $("#unlock-modal").classList.add("hidden"); onDone(); };
}
$("#ad-close").onclick = () => $("#ad-modal").classList.add("hidden");
$("#ad-trial").onclick = () => {
  state.settings.pro = true; save();
  $("#ad-modal").classList.add("hidden");
  toast("✨ Premium activé (démo) : tuteur IA, quiz illimités, zéro pub.", "success");
  render();
};
$("#unlock-cancel").onclick = () => $("#unlock-modal").classList.add("hidden");

/* ---------- Notifications ---------- */
$("#btn-notif").onclick = async () => {
  if (!("Notification" in window)) return toast("Notifications non supportées sur cet appareil.");
  let perm = Notification.permission;
  if (perm === "default") perm = await Notification.requestPermission();
  state.settings.notifOn = perm === "granted";
  save();
  toast(state.settings.notifOn
    ? "🔔 Rappels activés : tu seras prévenu(e) au moment de réviser."
    : "Rappels désactivés (autorisation refusée).");
  render();
};
function checkReminders() {
  if (!state.settings.notifOn || Notification.permission !== "granted") return;
  const t = todayStr();
  for (const s of state.sessions) {
    if (s.date === t && !s.done && !state.settings.notified[s.id]) {
      state.settings.notified[s.id] = true;
      save();
      const course = state.courses.find(c => c.id === s.courseId);
      const body = `${course ? course.title + " — " : ""}${s.label} (${s.minutes} min). ${randomEncouragement()}`;
      try { new Notification("📚 C'est l'heure de réviser !", { body }); } catch { /* ignore */ }
      toast("📚 C'est l'heure de réviser ! " + body);
    }
  }
}
setInterval(checkReminders, 60000);

/* ============================================================
   Vues
   ============================================================ */
const VIEWS = {};

/* ---------- Accueil ---------- */
VIEWS.home = () => {
  const t = todayStr();
  const due = state.sessions.filter(s => s.date <= t && !s.done)
    .sort((a, b) => a.date.localeCompare(b.date));
  const doneToday = state.sessions.filter(s => s.date === t && s.done).length;
  const nextExams = state.courses
    .filter(c => c.examDate && daysBetween(t, c.examDate) >= 0)
    .sort((a, b) => a.examDate.localeCompare(b.examDate)).slice(0, 3);

  return `
  <h1>${state.name ? "Salut " + esc(state.name) + " 👋" : "Ton tableau de bord"}</h1>
  <div class="card">
    <h2>À réviser aujourd'hui</h2>
    ${due.length === 0
      ? `<div class="empty">Rien à réviser aujourd'hui 🎉<br>Ajoute un cours dans l'onglet 📖 Cours pour lancer ta planification intelligente.</div>`
      : due.map(sessionRow).join("")}
    ${due.length > 0 ? `<p class="tiny muted" style="text-align:center">${doneToday} session(s) déjà validée(s) aujourd'hui. ${randomEncouragement()}</p>` : ""}
  </div>
  <div class="grid2">
    <div class="card">
      <h2>⏳ Charge de travail</h2>
      <p class="muted tiny">Total des minutes de révision planifiées sur les 7 prochains jours :</p>
      ${weeklyLoad()}
    </div>
    <div class="card">
      <h2>📅 Prochaines évaluations</h2>
      ${nextExams.length === 0
        ? `<p class="muted tiny">Aucune date de contrôle renseignée.</p>`
        : nextExams.map(c => {
            const d = daysBetween(t, c.examDate);
            return `<div class="list-item"><div class="grow"><strong>${esc(c.title)}</strong><br>
              <span class="muted tiny">${fmtDate(c.examDate)}</span></div>
              <span class="pill ${d <= 2 ? "late" : d <= 6 ? "warn" : "ok"}">J-${d}</span></div>`;
          }).join("")}
    </div>
  </div>`;
};

function sessionRow(s) {
  const course = state.courses.find(c => c.id === s.courseId);
  const late = s.date < todayStr();
  return `<div class="session-item">
    <button class="checkbox" data-done="${s.id}" title="Marquer comme fait">✓</button>
    <div class="grow">
      <strong>${esc(course ? course.title : "Cours supprimé")}</strong>
      <div class="tiny muted">${s.label} · ${s.minutes} min · ${fmtDate(s.date)}</div>
    </div>
    ${late ? `<span class="pill late">En retard</span>` : ""}
    ${course ? `<button class="btn ghost small" data-focus="${s.id}">Focus ⏳</button>` : ""}
  </div>`;
}

function weeklyLoad() {
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(todayStr(), i);
    const mins = state.sessions.filter(s => s.date === d && !s.done)
      .reduce((a, s) => a + s.minutes, 0);
    days.push({ d, mins });
  }
  const max = Math.max(60, ...days.map(x => x.mins));
  return days.map(x => `
    <div class="row gap" style="margin:6px 0">
      <span class="tiny muted" style="width:34px">${fmtDate(x.d).slice(0, 3)}</span>
      <div class="progress" style="flex:1"><div style="width:${(x.mins / max) * 100}%"></div></div>
      <span class="tiny" style="width:52px;text-align:right">${x.mins} min</span>
    </div>`).join("");
}

document.addEventListener("click", (e) => {
  const done = e.target.closest("[data-done]");
  if (done) {
    const s = state.sessions.find(x => x.id === done.dataset.done);
    if (s) {
      s.done = true;
      bumpStreak();
      save();
      toast(randomEncouragement(), "success");
      render();
    }
    return;
  }
  const focus = e.target.closest("[data-focus]");
  if (focus) {
    switchView("focus");
    const s = state.sessions.find(x => x.id === focus.dataset.focus);
    if (s) {
      POMODORO.custom = Math.max(5, Math.min(120, s.minutes));
      if (!POMODORO.running) {
        POMODORO.mode = "focus";
        POMODORO.duration = POMODORO.custom * 60;
        POMODORO.remaining = POMODORO.duration;
      }
    }
    renderPomodoroTime();
  }
});

/* ---------- Cours ---------- */
VIEWS.courses = () => `
  <h1>Mes cours</h1>
  <div class="card">
    <h2>➕ Ajouter un cours</h2>
    <div class="grid2">
      <label class="field"><span>Titre du cours *</span>
        <input id="c-title" placeholder="Ex. Chapitre 4 : les fonctions affines"></label>
      <label class="field"><span>Matière</span>
        <input id="c-subject" placeholder="Ex. Maths"></label>
      <label class="field"><span>Date du contrôle / examen (optionnel)</span>
        <input id="c-exam" type="date" min="${todayStr()}"></label>
      <label class="field"><span>Difficulté perçue</span>
        <select id="c-diff">
          <option value="1">🙂 Facile</option>
          <option value="2" selected>😐 Moyen</option>
          <option value="3">😵 Difficile</option>
        </select></label>
      <label class="field"><span>Temps que je peux y consacrer (min/jour)</span>
        <input id="c-minutes" type="number" min="5" max="180" value="30"></label>
      <label class="field"><span>Pièce jointe (nom du document / PDF)</span>
        <input id="c-file" type="file" title="Joindre un fichier (le nom est conservé)"></label>
    </div>
    <label class="field"><span>Notes ou résumé du cours (utilisé par le tuteur IA et les cartes)</span>
      <textarea id="c-notes" rows="3" placeholder="Colle ici l'essentiel du cours, ou les points clés à retenir…"></textarea></label>
    <button class="btn" id="c-add">Ajouter et planifier mes révisions</button>
    <p class="tiny muted">Reviz crée automatiquement des rappels de révision espacés (méthode validée par la science),
    adaptés à la difficulté, au temps disponible et à la date de l'évaluation.</p>
  </div>
  ${state.courses.length === 0
    ? `<div class="card empty">Aucun cours pour l'instant.<br>Dès que tu as un cours, écris-le ici : Reviz s'occupe du reste.</div>`
    : state.courses.map(courseCard).join("")}`;

function courseCard(c) {
  const sessions = state.sessions.filter(s => s.courseId === c.id).sort((a, b) => a.date.localeCompare(b.date));
  const done = sessions.filter(s => s.done).length;
  const pct = sessions.length ? Math.round(done / sessions.length * 100) : 0;
  const t = todayStr();
  const dLeft = c.examDate ? daysBetween(t, c.examDate) : null;
  const cards = state.flashcards.filter(f => f.courseId === c.id).length;
  const quizzes = state.quizzes.filter(q => q.courseId === c.id).length;
  return `<div class="card">
    <div class="row wrap gap" style="justify-content:space-between">
      <div>
        <strong style="font-size:1.05rem">${esc(c.title)}</strong>
        <div class="tiny muted">${esc(c.subject || "Sans matière")} ·
          ${c.examDate ? `contrôle le ${fmtDate(c.examDate)} ${dLeft >= 0 ? `(J-${dLeft})` : "(passé)"}` : "sans date de contrôle"} ·
          difficulté ${"★".repeat(c.difficulty)}${"☆".repeat(3 - c.difficulty)}
        </div>
        ${c.fileName ? `<div class="tiny muted">📎 ${esc(c.fileName)}</div>` : ""}
      </div>
      <button class="btn ghost small danger" data-del-course="${c.id}">Supprimer</button>
    </div>
    <div class="progress" style="margin:10px 0"><div style="width:${pct}%"></div></div>
    <p class="tiny muted">${done}/${sessions.length} révisions faites · ${cards} carte(s) · ${quizzes} quiz · ${c.dailyMinutes} min/jour</p>
    ${c.notes ? `<details><summary class="tiny muted">Voir mes notes</summary><p class="tiny" style="white-space:pre-wrap">${esc(c.notes)}</p></details>` : ""}
    <div class="row wrap gap" style="margin-top:8px">
      <button class="btn ghost small" data-cards-course="${c.id}">🃏 Cartes</button>
      <button class="btn ghost small" data-quiz-course="${c.id}">❓ Quiz / QCM</button>
      <button class="btn ghost small" data-ai-course="${c.id}">🤖 Tuteur IA</button>
    </div>
  </div>`;
}

document.addEventListener("click", (e) => {
  const del = e.target.closest("[data-del-course]");
  if (del) {
    const id = del.dataset.delCourse;
    if (!confirm("Supprimer ce cours et son planning ?")) return;
    state.courses = state.courses.filter(c => c.id !== id);
    state.sessions = state.sessions.filter(s => s.courseId !== id);
    state.flashcards = state.flashcards.filter(f => f.courseId !== id);
    state.quizzes = state.quizzes.filter(q => q.courseId !== id);
    save(); render();
  }
  const cc = e.target.closest("[data-cards-course]");
  if (cc) { pendingCardsCourse = cc.dataset.cardsCourse; switchView("cards"); }
  const qc = e.target.closest("[data-quiz-course]");
  if (qc) { pendingQuizCourse = qc.dataset.quizCourse; switchView("quiz"); }
  const ai = e.target.closest("[data-ai-course]");
  if (ai) { openChat(ai.dataset.aiCourse); }
});

document.addEventListener("click", (e) => {
  if (e.target.closest("#c-add")) {
    const title = $("#c-title").value.trim();
    if (!title) return toast("Donne un titre à ton cours 😊");
    const course = {
      id: uid(), title, subject: $("#c-subject").value.trim(),
      examDate: $("#c-exam").value || null,
      difficulty: parseInt($("#c-diff").value, 10),
      dailyMinutes: Math.max(5, parseInt($("#c-minutes").value, 10) || 30),
      notes: $("#c-notes").value.trim(),
      fileName: $("#c-file").files[0] ? $("#c-file").files[0].name : null,
      unlocked: { quiz: state.settings.pro, ai: state.settings.pro },
      createdAt: todayStr()
    };
    state.courses.push(course);
    state.sessions.push(...planCourse(course));
    save();
    const n = state.sessions.filter(s => s.courseId === course.id).length;
    toast(`✅ ${n} rappels de révision planifiés. On s'occupe de tout !`, "success");
    toast(randomEncouragement());
    render();
  }
});

/* ---------- Planning ---------- */
VIEWS.planning = () => {
  const t = todayStr();
  const byDate = {};
  for (const s of state.sessions) (byDate[s.date] = byDate[s.date] || []).push(s);
  const dates = Object.keys(byDate).sort();
  const upcoming = dates.filter(d => d >= t);
  const past = dates.filter(d => d < t).reverse().slice(0, 7);
  return `
  <h1>Mon planning de révisions</h1>
  <p class="muted tiny">Les révisions sont réparties automatiquement (répétition espacée) : plusieurs matières ne se mélangent plus,
  et aucune soirée n'est bloquée la veille d'un contrôle.</p>
  <div class="card">
    <h2>À venir</h2>
    ${upcoming.length === 0 ? `<div class="empty">Planning vide : ajoute un cours 📖</div>` :
      upcoming.slice(0, 21).map(d => `
        <div style="margin:12px 0">
          <strong class="tiny">${fmtDate(d)} ${d === t ? "· aujourd'hui" : ""}</strong>
          ${byDate[d].map(sessionRow).join("")}
        </div>`).join("")}
  </div>
  ${past.length ? `<div class="card"><h2>Récemment</h2>
    ${past.map(d => `
      <div style="margin:12px 0">
        <strong class="tiny muted">${fmtDate(d)}</strong>
        ${byDate[d].map(s => {
          const c = state.courses.find(c => c.id === s.courseId);
          return `<div class="session-item"><span class="checkbox ${s.done ? "done" : ""}">✓</span>
            <div class="grow"><strong>${esc(c ? c.title : "—")}</strong>
            <div class="tiny muted">${s.label} · ${s.minutes} min</div></div>
            ${s.done ? `<span class="pill ok">Fait</span>` : `<span class="pill warn">Manqué</span>`}</div>`;
        }).join("")}
      </div>`).join("")}
  </div>` : ""}`;
};

/* ---------- Focus : pomodoro, timers, sons ---------- */
const POMODORO = {
  mode: "focus",       // focus | pause
  duration: 25 * 60,   // secondes
  remaining: 25 * 60,
  custom: 25,
  running: false,
  timer: null,
  sound: null,
  audioCtx: null,
  nodes: []
};
const SOUNDS = [
  { id: "rain", label: "🌧️ Pluie" },
  { id: "waves", label: "🌊 Vagues" },
  { id: "lofi", label: "🎧 Lo-fi" },
  { id: "none", label: "🔇 Silence" }
];

function audioCtx() {
  if (!POMODORO.audioCtx) POMODORO.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return POMODORO.audioCtx;
}
function noiseBuffer(ctx) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}
function stopSound() {
  POMODORO.nodes.forEach(n => { try { n.stop ? n.stop() : n.disconnect(); } catch {} });
  POMODORO.nodes = [];
  POMODORO.sound = null;
}
function playSound(kind) {
  stopSound();
  if (kind === "none") return;
  const ctx = audioCtx();
  ctx.resume();
  const master = ctx.createGain(); master.gain.value = 0.25; master.connect(ctx.destination);
  if (kind === "rain" || kind === "waves") {
    const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx); src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass"; filter.frequency.value = kind === "rain" ? 1600 : 500;
    src.connect(filter); filter.connect(master); src.start();
    POMODORO.nodes.push(src, filter, master);
    if (kind === "waves") {
      const lfo = ctx.createOscillator(); const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.12; lfoGain.gain.value = 0.18;
      lfo.connect(lfoGain); lfoGain.connect(master.gain); lfo.start();
      POMODORO.nodes.push(lfo, lfoGain);
    }
  } else if (kind === "lofi") {
    const chords = [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [164.8, 207.7, 246.9]];
    let i = 0;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900; lp.connect(master);
    POMODORO.nodes.push(lp, master);
    const step = () => {
      if (POMODORO.sound !== "lofi") return;
      const t0 = ctx.currentTime;
      for (const f of chords[i % chords.length]) {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.type = "triangle"; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.9);
        o.connect(g); g.connect(lp); o.start(t0); o.stop(t0 + 2);
      }
      i++;
      POMODORO.lofiTimer = setTimeout(step, 2000);
    };
    step();
  }
  POMODORO.sound = kind;
}

function tickPomodoro() {
  POMODORO.remaining--;
  if (POMODORO.remaining <= 0) {
    stopTimer();
    if (POMODORO.mode === "focus") {
      toast("🎉 Session terminée ! Prends une pause de 5 min.", "success");
      if (state.settings.notifOn && Notification.permission === "granted") {
        try { new Notification("⏳ Session Pomodoro terminée !", { body: "Pause de 5 minutes méritée." }); } catch {}
      }
      POMODORO.mode = "pause"; POMODORO.duration = 5 * 60;
    } else {
      toast("💪 Pause finie : on repart pour une session ?", "success");
      POMODORO.mode = "focus"; POMODORO.duration = POMODORO.custom * 60;
    }
    POMODORO.remaining = POMODORO.duration;
    bumpStreakIfFocused();
  }
  renderPomodoroTime();
}
function bumpStreakIfFocused() {
  if (POMODORO.mode === "pause") bumpStreak();
}
function stopTimer() { clearInterval(POMODORO.timer); POMODORO.timer = null; POMODORO.running = false; }

function renderPomodoroTime() {
  const el = $("#pomo-time");
  if (!el) return;
  const m = String(Math.floor(POMODORO.remaining / 60)).padStart(2, "0");
  const s = String(POMODORO.remaining % 60).padStart(2, "0");
  el.textContent = `${m}:${s}`;
  const label = $("#pomo-mode");
  if (label) label.textContent = POMODORO.mode === "focus" ? "Session de focus" : "Pause";
  document.title = POMODORO.running ? `(${m}:${s}) Reviz` : "Reviz — ton copilote de révisions";
}

VIEWS.focus = () => `
  <h1>Mode Focus</h1>
  <div class="card pomodoro">
    <h2 id="pomo-mode">Session de focus</h2>
    <div class="time" id="pomo-time">25:00</div>
    <div class="row gap" style="justify-content:center">
      <button class="btn" id="pomo-start">${POMODORO.running ? "⏸ Pause" : "▶ Démarrer"}</button>
      <button class="btn ghost" id="pomo-reset">↺ Réinitialiser</button>
    </div>
    <label class="field" style="max-width:220px;margin:16px auto 0">
      <span>Durée de session (minutes)</span>
      <input id="pomo-custom" type="number" min="5" max="120" value="${POMODORO.custom}">
    </label>
    <p class="tiny muted">Pomodoro : des sessions courtes, une pause, et on recommence.
      Idéal contre la procrastination : 10 minutes suffisent pour démarrer.</p>
  </div>
  <div class="card">
    <h2>🎵 Ambiance sonore (libre de droits)</h2>
    <div class="sound-grid">
      ${SOUNDS.map(s => `<button class="sound-btn ${POMODORO.sound === s.id ? "active" : ""}" data-sound="${s.id}">${s.label}</button>`).join("")}
    </div>
    <p class="block-note">🔒 Mode anti-distraction : quand une session démarre, Reviz te suggère de laisser ton téléphone
      et tes réseaux sociaux de côté (sur mobile, active le mode « Ne pas déranger » ; une intégration de blocage
      d'applications est prévue dans la version installée).</p>
  </div>`;

document.addEventListener("click", (e) => {
  const snd = e.target.closest("[data-sound]");
  if (snd) {
    const kind = snd.dataset.sound;
    if (kind === POMODORO.sound) { stopSound(); render(); return; }
    playSound(kind);
    render();
  }
  if (e.target.closest("#pomo-start")) {
    if (POMODORO.running) { stopTimer(); }
    else {
      POMODORO.running = true;
      POMODORO.timer = setInterval(tickPomodoro, 1000);
    }
    render();
  }
  if (e.target.closest("#pomo-reset")) {
    stopTimer();
    POMODORO.mode = "focus";
    POMODORO.remaining = POMODORO.custom * 60;
    render();
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "pomo-custom") {
    POMODORO.custom = Math.max(5, Math.min(120, parseInt(e.target.value, 10) || 25));
    if (!POMODORO.running && POMODORO.mode === "focus") {
      POMODORO.duration = POMODORO.custom * 60;
      POMODORO.remaining = POMODORO.duration;
      renderPomodoroTime();
    }
  }
});

/* ---------- Flashcards (export Anki) ---------- */
let pendingCardsCourse = null;
let flashIndex = 0;
let flashFlipped = false;

VIEWS.cards = () => {
  const courseId = pendingCardsCourse || (state.courses[0] && state.courses[0].id) || null;
  const course = state.courses.find(c => c.id === courseId);
  const cards = state.flashcards.filter(f => f.courseId === courseId);
  flashIndex = Math.min(flashIndex, Math.max(0, cards.length - 1));
  const card = cards[flashIndex];
  return `
  <h1>Flashcards</h1>
  <div class="card">
    <h2>➕ Créer des cartes</h2>
    <label class="field"><span>Cours</span>
      <select id="fc-course">
        ${state.courses.map(c => `<option value="${c.id}" ${c.id === courseId ? "selected" : ""}>${esc(c.title)}</option>`).join("")}
      </select></label>
    <div class="grid2">
      <label class="field"><span>Question / recto</span><textarea id="fc-q" rows="2" placeholder="Qu'est-ce que… ?"></textarea></label>
      <label class="field"><span>Réponse / verso</span><textarea id="fc-a" rows="2" placeholder="C'est…"></textarea></label>
    </div>
    <div class="row gap wrap">
      <button class="btn" id="fc-add">Ajouter la carte</button>
      ${state.settings.pro ? `<button class="btn ghost" id="fc-auto">✨ Générer depuis mes notes (IA)</button>` :
        `<button class="btn ghost" id="fc-auto-ad">✨ Générer depuis mes notes (regarder une pub)</button>`}
      <button class="btn ghost" id="fc-export">⬇️ Exporter vers Anki (CSV)</button>
    </div>
  </div>
  ${cards.length === 0
    ? `<div class="card empty">Aucune carte pour ce cours. Crée-en une ci-dessus, ou laisse l'IA les générer depuis tes notes 🤖</div>`
    : `<div class="card">
        <div class="flashcard" id="flashcard" title="Cliquer pour retourner">
          ${flashFlipped ? esc(card.a) : esc(card.q)}
        </div>
        <div class="tiny muted" style="text-align:center">Carte ${flashIndex + 1}/${cards.length} · clique la carte pour retourner ·
          ${flashFlipped ? "verso" : "recto"}</div>
        <div class="row gap" style="justify-content:center;margin-top:12px">
          <button class="btn ghost" id="fc-prev">← Précédente</button>
          <button class="btn" id="fc-next">Suivante →</button>
        </div>
      </div>`}
  ${cards.length > 0 ? `<div class="card"><h2>Toutes mes cartes (${course ? esc(course.title) : ""})</h2>
    ${cards.map((f, i) => `<div class="list-item"><div class="grow"><strong class="tiny">${esc(f.q)}</strong><br>
      <span class="tiny muted">${esc(f.a)}</span></div>
      <button class="btn ghost small" data-del-card="${f.id}">✕</button></div>`).join("")}
  </div>` : ""}`;
};

function exportAnki() {
  const rows = [["#separator:Semicolon"], ["#html:false"], ["Front", "Back"]];
  for (const f of state.flashcards) rows.push([f.q.replace(/;/g, ","), f.a.replace(/;/g, ",")]);
  const csv = rows.map(r => r.join(";")).join("\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "reviz-anki.csv";
  a.click();
  URL.revokeObjectURL(a.href);
  toast("📥 Fichier CSV téléchargé : importe-le dans Anki (Fichier > Importer).", "success");
}

function aiFlashcardsFromNotes(course) {
  // Génération simple à partir des notes : une carte par phrase clé "X est/sont/…".
  const out = [];
  const sentences = (course.notes || "").split(/[.!?\n]+/).map(s => s.trim()).filter(s => s.length > 15);
  for (const s of sentences.slice(0, 10)) {
    const m = s.match(/^(.{4,60}?)\s+(?:est|sont|signifie|correspond à|permet de)\s+(.{5,})$/i);
    if (m) out.push({ q: `Qu'est-ce que ${m[1].trim()} ?`, a: m[2].trim() });
    else out.push({ q: `Explique : « ${s.slice(0, 80)} »`, a: s });
  }
  return out;
}

document.addEventListener("click", (e) => {
  if (e.target.closest("#fc-add")) {
    const q = $("#fc-q").value.trim(), a = $("#fc-a").value.trim();
    const courseId = $("#fc-course").value;
    if (!q || !a) return toast("Remplis le recto et le verso 🙂");
    state.flashcards.push({ id: uid(), courseId, q, a });
    save(); toast("🃏 Carte ajoutée !", "success"); render();
  }
  if (e.target.closest("#fc-export")) return exportAnki();
  if (e.target.closest("#fc-auto") || e.target.closest("#fc-auto-ad")) {
    const courseId = $("#fc-course").value;
    const course = state.courses.find(c => c.id === courseId);
    const done = () => {
      const cards = aiFlashcardsFromNotes(course);
      if (cards.length === 0) return toast("Ajoute d'abord des notes à ce cours pour que l'IA les transforme en cartes.");
      cards.forEach(c => state.flashcards.push({ id: uid(), courseId, ...c }));
      save(); toast(`✨ ${cards.length} cartes générées depuis tes notes !`, "success"); render();
    };
    if (e.target.closest("#fc-auto-ad")) {
      startUnlockAd("Génération IA de flashcards",
        "Fonctionnalité Premium : débloque-la pour ce cours en regardant une courte publicité.", done);
    } else done();
  }
  if (e.target.closest("#flashcard")) { flashFlipped = !flashFlipped; render(); }
  if (e.target.closest("#fc-prev")) { flashFlipped = false; flashIndex = Math.max(0, flashIndex - 1); render(); }
  if (e.target.closest("#fc-next")) { flashFlipped = false; flashIndex = Math.min(flashIndex + 1, state.flashcards.filter(f => f.courseId === (pendingCardsCourse || state.courses[0]?.id)).length - 1); render(); }
  const dc = e.target.closest("[data-del-card]");
  if (dc) {
    state.flashcards = state.flashcards.filter(f => f.id !== dc.dataset.delCard);
    save(); render();
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "fc-course") { pendingCardsCourse = e.target.value; flashIndex = 0; flashFlipped = false; render(); }
});

/* ---------- Quiz / QCM ---------- */
let pendingQuizCourse = null;
let activeQuiz = null;   // {quizId, i, score, answers:[]}

VIEWS.quiz = () => {
  const courseId = pendingQuizCourse || (state.courses[0] && state.courses[0].id) || null;
  if (activeQuiz) return renderQuizPlay();
  const quizzes = state.quizzes.filter(q => q.courseId === courseId);
  const course = state.courses.find(c => c.id === courseId);
  return `
  <h1>Quiz & QCM</h1>
  <div class="card">
    <h2>➕ Créer un QCM</h2>
    <label class="field"><span>Cours</span>
      <select id="qz-course">
        ${state.courses.map(c => `<option value="${c.id}" ${c.id === courseId ? "selected" : ""}>${esc(c.title)}</option>`).join("")}
      </select></label>
    <div id="qz-questions">
      <div class="qz-q">
        <label class="field"><span>Question 1</span><input class="qz-text" placeholder="Quelle est la bonne réponse… ?"></label>
        <div class="grid2">
          ${[0, 1, 2, 3].map(i => `
            <label class="field row gap" style="align-items:center">
              <input type="radio" name="qz0" value="${i}" ${i === 0 ? "checked" : ""} style="width:auto" title="Bonne réponse">
              <input class="qz-choice" data-i="${i}" placeholder="Choix ${i + 1}${i === 0 ? " (bonne)" : ""}">
            </label>`).join("")}
        </div>
      </div>
    </div>
    <div class="row gap wrap">
      <button class="btn ghost" id="qz-add-q">+ Ajouter une question</button>
      <button class="btn" id="qz-save">Enregistrer le quiz</button>
      ${state.settings.pro
        ? `<button class="btn ghost" id="qz-auto">✨ Générer un quiz depuis mes notes (IA)</button>`
        : `<button class="btn ghost" id="qz-auto-ad">✨ Générer un quiz (1 pub pour ce cours)</button>`}
    </div>
  </div>
  ${quizzes.length === 0
    ? `<div class="card empty">Aucun quiz pour ce cours. Crée-en un, ou génère-le automatiquement depuis tes notes 🤖</div>`
    : quizzes.map(qz => {
        const best = qz.bestScore ?? null;
        return `<div class="card">
          <div class="row gap wrap" style="justify-content:space-between">
            <div><strong>${esc(qz.title)}</strong>
              <div class="tiny muted">${qz.questions.length} question(s) · ${course ? esc(course.title) : ""}</div></div>
            <div class="row gap">
              ${best !== null ? `<span class="pill ok">Meilleur score : ${best}/${qz.questions.length}</span>` : ""}
              <button class="btn" data-play="${qz.id}">▶ Jouer</button>
              <button class="btn ghost small danger" data-del-quiz="${qz.id}">✕</button>
            </div>
          </div>
        </div>`;
      }).join("")}`;
};

function renderQuizPlay() {
  const qz = state.quizzes.find(q => q.id === activeQuiz.quizId);
  if (!qz) { activeQuiz = null; return VIEWS.quiz(); }
  const q = qz.questions[activeQuiz.i];
  return `
  <h1>${esc(qz.title)}</h1>
  <div class="card">
    <div class="row gap" style="justify-content:space-between">
      <span class="pill">Question ${activeQuiz.i + 1}/${qz.questions.length}</span>
      <span class="pill ok">Score : ${activeQuiz.score}</span>
    </div>
    <h2 style="margin-top:14px">${esc(q.q)}</h2>
    ${q.choices.map((c, i) => `
      <button class="btn ghost" style="display:block;width:100%;text-align:left;margin-bottom:8px"
        data-answer="${i}">${esc(c)}</button>`).join("")}
    <button class="btn ghost small" id="qz-quit">Quitter le quiz</button>
  </div>`;
}

function quizFromNotes(course) {
  const sentences = (course.notes || "").split(/[.!?\n]+/).map(s => s.trim()).filter(s => s.length > 15);
  const questions = [];
  for (const s of sentences.slice(0, 5)) {
    const m = s.match(/^(.{4,60}?)\s+(?:est|sont|signifie|permet de)\s+(.{5,})$/i);
    if (!m) continue;
    const wrong = ["une légende urbaine", "inventé par un professeur vengeur", "un mythe de la révision"];
    const choices = shuffle([m[2].slice(0, 90), ...shuffle(wrong).slice(0, 2)]);
    questions.push({
      q: `Qu'est-ce que ${m[1].trim()} ?`,
      choices,
      answer: choices.indexOf(m[2].slice(0, 90))
    });
  }
  return questions;
}

document.addEventListener("click", (e) => {
  if (e.target.closest("#qz-add-q")) {
    const n = document.querySelectorAll(".qz-q").length;
    const div = document.createElement("div");
    div.className = "qz-q";
    div.innerHTML = `
      <label class="field"><span>Question ${n + 1}</span><input class="qz-text" placeholder="Ta question…"></label>
      <div class="grid2">
        ${[0, 1, 2, 3].map(i => `
          <label class="field row gap" style="align-items:center">
            <input type="radio" name="qz${n}" value="${i}" ${i === 0 ? "checked" : ""} style="width:auto">
            <input class="qz-choice" data-i="${i}" placeholder="Choix ${i + 1}${i === 0 ? " (bonne)" : ""}">
          </label>`).join("")}
      </div>`;
    $("#qz-questions").appendChild(div);
  }
  if (e.target.closest("#qz-save")) {
    const courseId = $("#qz-course").value;
    const questions = [];
    for (const block of document.querySelectorAll(".qz-q")) {
      const text = block.querySelector(".qz-text").value.trim();
      const choices = [...block.querySelectorAll(".qz-choice")].map(c => c.value.trim()).filter(Boolean);
      const answer = parseInt(block.querySelector("input[type=radio]:checked").value, 10);
      if (text && choices.length >= 2 && answer < choices.length) questions.push({ q: text, choices, answer });
    }
    if (questions.length === 0) return toast("Ajoute au moins une question complète (2 choix minimum).");
    state.quizzes.push({ id: uid(), courseId, title: questions[0].q.slice(0, 40) + "…", questions, bestScore: null });
    save(); toast(`✅ Quiz enregistré (${questions.length} question(s)).`, "success"); render();
  }
  if (e.target.closest("#qz-auto") || e.target.closest("#qz-auto-ad")) {
    const courseId = $("#qz-course").value;
    const course = state.courses.find(c => c.id === courseId);
    const done = () => {
      const questions = quizFromNotes(course);
      if (questions.length === 0) return toast("Ajoute des notes à ce cours (au moins quelques phrases avec « est », « permet de »…).");
      state.quizzes.push({ id: uid(), courseId, title: "Quiz IA — " + course.title.slice(0, 30), questions, bestScore: null });
      save(); toast(`✨ Quiz généré : ${questions.length} question(s) !`, "success"); render();
    };
    if (e.target.closest("#qz-auto-ad")) {
      const c = state.courses.find(x => x.id === courseId);
      startUnlockAd("Quiz IA pour ce cours",
        "Fonctionnalité Premium : débloque les quiz générés pour ce cours en regardant une courte publicité.", done);
    } else done();
  }
  const play = e.target.closest("[data-play]");
  if (play) { activeQuiz = { quizId: play.dataset.play, i: 0, score: 0 }; render(); }
  const dq = e.target.closest("[data-del-quiz]");
  if (dq) { state.quizzes = state.quizzes.filter(q => q.id !== dq.dataset.delQuiz); save(); render(); }
  const ans = e.target.closest("[data-answer]");
  if (ans) {
    const qz = state.quizzes.find(q => q.id === activeQuiz.quizId);
    const q = qz.questions[activeQuiz.i];
    if (parseInt(ans.dataset.answer, 10) === q.answer) {
      activeQuiz.score++;
      toast("✅ Bonne réponse ! " + randomEncouragement(), "success");
    } else {
      toast(`❌ La bonne réponse était : « ${q.choices[q.answer]} »`);
    }
    activeQuiz.i++;
    if (activeQuiz.i >= qz.questions.length) {
      qz.bestScore = Math.max(qz.bestScore ?? 0, activeQuiz.score);
      const finalScore = activeQuiz.score;
      activeQuiz = null;
      bumpStreak();
      save();
      toast(`🏁 Quiz terminé : ${finalScore}/${qz.questions.length}. ${randomEncouragement()}`, "success");
    }
    render();
  }
  if (e.target.closest("#qz-quit")) { activeQuiz = null; render(); }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "qz-course") { pendingQuizCourse = e.target.value; activeQuiz = null; render(); }
});

/* ---------- Ensemble : streaks partagés & parrainage ---------- */
const MOCK_NAMES = ["Léa", "Mehdi", "Chloé", "Yanis", "Inès", "Tom", "Sarah", "Noah"];
function hashStr(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }

VIEWS.community = () => {
  const ref = state.referral || (state.referral = "REV-" + hashStr(state.name || uid()).toString(36).toUpperCase().slice(0, 6));
  save();
  const group = state.groups[0];
  return `
  <h1>Réviser ensemble</h1>
  <div class="grid2">
    <div class="card">
      <h2>🎁 Parrainage</h2>
      <p class="muted tiny">Partage ton lien : chaque ami qui rejoint Reviz via ton code vous offre
        <strong>7 jours de Premium</strong> à tous les deux. 🎉</p>
      <div class="code-box">${ref}</div>
      <div class="row gap" style="margin-top:12px">
        <button class="btn ghost" id="ref-copy">📋 Copier le lien</button>
      </div>
      <p class="tiny muted">Lien : reviz.app/join?ref=${ref}</p>
    </div>
    <div class="card">
      <h2>🔥 Série commune (streak partagé)</h2>
      ${!group ? `
        <p class="muted tiny">Crée un groupe avec tes amis : si l'un lâche, la série du groupe retombe. Motivation garantie !</p>
        <label class="field"><span>Nom du groupe</span><input id="gr-name" placeholder="Ex. Les Bac+BRAIN"></label>
        <button class="btn" id="gr-create">Créer un groupe</button>
        <div class="row gap" style="margin-top:12px">
          <input id="gr-join-code" placeholder="Code de groupe (ex. GR-A1B2)" style="flex:1">
          <button class="btn ghost" id="gr-join">Rejoindre</button>
        </div>` : `
        <p><strong>${esc(group.name)}</strong> <span class="pill">Code : ${esc(group.code)}</span></p>
        <p class="tiny muted">Série du groupe : <strong>${2 + (hashStr(group.code) % 9)} jours</strong> 🔥
          (les membres simulés ci-dessous illustrent le fonctionnement)</p>
        <div class="list-item"><div class="grow"><strong>${esc(state.name || "Toi")}</strong><div class="tiny muted">toi</div></div>
          <span class="pill ok">🔥 ${state.streak.count}</span></div>
        ${MOCK_NAMES.slice(hashStr(group.code) % 4, (hashStr(group.code) % 4) + 3).map((n, i) => `
          <div class="list-item"><div class="grow"><strong>${n}</strong><div class="tiny muted">membre</div></div>
            <span class="pill ${i === 0 ? "warn" : "ok"}">🔥 ${3 + ((hashStr(n) + i) % 12)}</span></div>`).join("")}
        <button class="btn ghost small danger" id="gr-leave" style="margin-top:10px">Quitter le groupe</button>`}
    </div>
  </div>
  <div class="card">
    <h2>📺 Cours video recommandés</h2>
    <p class="tiny muted">Retrouve des chaînes de révision reconnues (liens affiliés possibles — partenaires) :</p>
    <div class="row gap wrap">
      <a class="btn ghost" href="https://www.youtube.com/results?search_query=r%C3%A9visions+bac" target="_blank" rel="noopener">▶️ YouTube — Révisions</a>
      <a class="btn ghost" href="https://www.khanacademy.org/" target="_blank" rel="noopener">🎓 Khan Academy</a>
    </div>
  </div>`;
};

document.addEventListener("click", (e) => {
  if (e.target.closest("#ref-copy")) {
    navigator.clipboard?.writeText("https://reviz.app/join?ref=" + state.referral)
      .then(() => toast("📋 Lien de parrainage copié !", "success"))
      .catch(() => toast("Lien : reviz.app/join?ref=" + state.referral));
  }
  if (e.target.closest("#gr-create")) {
    const name = $("#gr-name").value.trim() || "Mon groupe";
    state.groups = [{ code: "GR-" + hashStr(name + uid()).toString(36).toUpperCase().slice(0, 4), name }];
    save(); toast("👥 Groupe créé ! Partage ton code pour réviser ensemble.", "success"); render();
  }
  if (e.target.closest("#gr-join")) {
    const code = $("#gr-join-code").value.trim().toUpperCase();
    if (!code) return toast("Entre un code de groupe.");
    state.groups = [{ code, name: "Groupe " + code }];
    save(); toast("🎉 Bienvenue dans le groupe !", "success"); render();
  }
  if (e.target.closest("#gr-leave")) { state.groups = []; save(); render(); }
});

/* ---------- Profil ---------- */
const PROFILE_LABELS = {
  procrastinateur: "🐌 Le procrastinateur — petites sessions, encouragements fréquents",
  veille: "🌙 Le bosseur de la veille — un cadre rassurant, révisions étalées",
  organise: "🗂️ L'organisé — vue d'ensemble et charge répartie",
  optimiseur: "🚀 L'optimiseur — méthodes validées par la science"
};
VIEWS.profile = () => `
  <h1>Mon profil</h1>
  <div class="card">
    <h2>👤 Identité</h2>
    <label class="field"><span>Prénom</span>
      <input id="pf-name" value="${esc(state.name)}" maxlength="30"></label>
    <label class="field"><span>Mon profil d'apprentissage (l'interface et le ton s'adaptent)</span>
      <select id="pf-profile">
        ${Object.entries(PROFILE_LABELS).map(([k, v]) =>
          `<option value="${k}" ${state.profile === k ? "selected" : ""}>${v}</option>`).join("")}
      </select></label>
    <button class="btn" id="pf-save">Enregistrer</button>
  </div>
  <div class="card">
    <h2>🔥 Ma série</h2>
    <p>Série actuelle : <strong>${state.streak.count} jour(s)</strong> · Record : <strong>${state.streak.best}</strong></p>
    <p class="tiny muted">Comme dans Duolingo : travaille un peu chaque jour pour garder ta série vivante.</p>
  </div>
  <div class="card">
    <h2>✨ Abonnement</h2>
    ${state.settings.pro ? `
      <p>Tu es <strong>Premium</strong> 🎉 Tuteur IA, quiz et cartes illimités, zéro publicité.</p>
      <button class="btn ghost" id="pf-cancel-pro">Revenir en gratuit (démo)</button>` : `
      <p>Version <strong>gratuite</strong> : toutes les fonctions de base, une pub discrète par jour.
        Débloque le Premium : <strong>4,99 €/mois</strong> (démo).</p>
      <div class="row gap wrap">
        <button class="btn" id="pf-sub">Passer Premium</button>
        <button class="btn ghost" id="pf-ad-unlock">🎬 Ou débloquer via une pub</button>
      </div>`}
  </div>
  <div class="card">
    <h2>⚙️ Préférences & données</h2>
    <div class="row gap wrap">
      <button class="btn ghost" id="pf-dark">🌓 Thème clair / sombre</button>
      <button class="btn ghost" id="pf-reset">🗑️ Effacer toutes mes données</button>
    </div>
  </div>
  <div class="card">
    <h2>📱 Sur tous tes appareils</h2>
    <p class="tiny muted">Reviz est une web-app : elle fonctionne sur <strong>mobile (Android/iPhone), PC et Mac</strong>,
    directement dans le navigateur, et peut être installée sur l'écran d'accueil (« Ajouter à l'écran d'accueil »).
    Tes données restent sur ton appareil.</p>
  </div>`;

document.addEventListener("click", (e) => {
  if (e.target.closest("#pf-save")) {
    state.name = $("#pf-name").value.trim();
    state.profile = $("#pf-profile").value;
    save(); applyTheme(); toast("✅ Profil mis à jour.", "success"); render();
  }
  if (e.target.closest("#pf-sub")) {
    state.settings.pro = true; save(); toast("✨ Premium activé (démo).", "success"); render();
  }
  if (e.target.closest("#pf-ad-unlock")) {
    startUnlockAd("Passer Premium", "Regarde une courte publicité pour essayer Premium.", () => {
      state.settings.pro = true; save(); toast("✨ Premium activé !", "success"); render();
    });
  }
  if (e.target.closest("#pf-cancel-pro")) { state.settings.pro = false; save(); render(); }
  if (e.target.closest("#pf-dark")) {
    state.settings.dark = !state.settings.dark; save(); applyTheme(); render();
  }
  if (e.target.closest("#pf-reset")) {
    if (confirm("Effacer cours, sessions, cartes, quiz et ta série ?")) {
      localStorage.removeItem("reviz-state");
      location.reload();
    }
  }
});

/* ---------- Tuteur IA (démo, Premium) ---------- */
let chatCourseId = null;
function openChat(courseId) {
  const course = state.courses.find(c => c.id === courseId);
  const canUse = state.settings.pro || (course && course.unlocked && course.unlocked.ai);
  if (!canUse) {
    startUnlockAd("Tuteur IA — " + (course ? course.title : ""),
      "Le tuteur IA est une fonctionnalité Premium reliée à tes cours. Débloque-le pour ce cours en regardant une pub.",
      () => { course.unlocked.ai = true; save(); openChat(courseId); });
    return;
  }
  chatCourseId = courseId;
  $("#chat-drawer").classList.remove("hidden");
  $("#fab-chat").classList.add("hidden");
  const body = $("#chat-body");
  if (state.chatHistory.length === 0) {
    state.chatHistory.push({ role: "bot", text:
      `Salut${state.name ? " " + state.name : ""} ! 👋 Je suis ton tuteur IA, relié à « ${course ? course.title : "ton cours"} ».\n` +
      `Demande-moi une explication, un résumé, ou « quiz-moi » pour t'entraîner.` });
    save();
  }
  renderChat();
  $("#chat-input").focus();
}
function renderChat() {
  $("#chat-body").innerHTML = state.chatHistory.map(m =>
    `<div class="msg ${m.role === "me" ? "me" : "bot"}">${esc(m.text)}</div>`).join("");
  $("#chat-body").scrollTop = 999999;
}
function botReply(question) {
  const course = state.courses.find(c => c.id === chatCourseId);
  const q = question.toLowerCase();
  if (/quiz|interroge|teste/.test(q)) {
    return "🧠 Question : " + (course && course.notes
      ? "D'après tes notes — " + (course.notes.split(/[.!?\n]+/)[0] || "raconte-moi le cours avec tes mots") + " … Peux-tu me l'expliquer en une phrase ?"
      : "Cite les 3 points clés de ce cours de mémoire. Réponds, et je te corrige !");
  }
  if (/résum|resume|essentiel/.test(q) && course) {
    return course.notes
      ? "📌 Résumé de tes notes :\n" + course.notes.split(/[.!?\n]+/).filter(s => s.trim()).slice(0, 4).map(s => "• " + s.trim()).join("\n")
      : "Je n'ai pas encore de notes pour ce cours. Colle l'essentiel du cours dans « Cours > Notes » et je te ferai un super résumé !";
  }
  if (course && course.notes) {
    const words = q.split(/\W+/).filter(w => w.length > 3);
    const hit = course.notes.split(/[.!?\n]+/).find(s => words.some(w => s.toLowerCase().includes(w)));
    if (hit) return `📖 Dans ton cours : « ${hit.trim()} ».\n\nÀ retenir : reformule cette idée avec tes propres mots, puis vérifie-toi avec un quiz. C'est la répétition espacée + le rappel actif qui font la différence !`;
  }
  const tips = [
    "💡 Astuce : réviser 20 min aujourd'hui vaut mieux que 2 h la veille. Ton planning Reviz fait déjà ce découpage pour toi.",
    "💡 Technique Feynman : explique le cours à voix haute comme à un enfant de 10 ans. Ce que tu bafouilles = ce qu'il faut retravailler.",
    "💡 Rappel actif : ferme ton cahier et écris tout ce dont tu te souviens, puis compare. C'est la méthode la plus efficace prouvée par la science.",
    "💡 Découpe : une notion difficile = 3 petites sessions espacées, jamais une grosse session unique."
  ];
  return tips[Math.floor(Math.random() * tips.length)];
}
$("#chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("#chat-input");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  state.chatHistory.push({ role: "me", text });
  setTimeout(() => {
    state.chatHistory.push({ role: "bot", text: botReply(text) });
    if (state.chatHistory.length > 40) state.chatHistory = state.chatHistory.slice(-40);
    save(); renderChat();
  }, 500);
  renderChat();
});
$("#chat-close").onclick = () => {
  $("#chat-drawer").classList.add("hidden");
  $("#fab-chat").classList.remove("hidden");
};
$("#fab-chat").onclick = () => openChat(chatCourseId || (state.courses[0] && state.courses[0].id));

/* ---------- Navigation & rendu ---------- */
function applyTheme() {
  document.documentElement.dataset.theme = state.profile || "";
  document.documentElement.dataset.mode = state.settings.dark ? "dark" : "light";
}
function switchView(view) {
  currentView = view;
  render();
  window.scrollTo({ top: 0 });
}
function render() {
  document.querySelectorAll("#tabs .tab, #bottombar .tab").forEach(b =>
    b.classList.toggle("active", b.dataset.view === currentView));
  $("#streak-badge").textContent = `🔥 ${state.streak.count}`;
  $("#view").innerHTML = VIEWS[currentView]();
  const showFab = state.courses.length > 0 && $("#chat-drawer").classList.contains("hidden");
  $("#fab-chat").classList.toggle("hidden", !showFab);
}
document.addEventListener("click", (e) => {
  const tab = e.target.closest("[data-view]");
  if (tab && tab.dataset.view) switchView(tab.dataset.view);
});

/* ---------- Démarrage ---------- */
(function init() {
  applyTheme();
  if (!state.profile) {
    $("#onboarding").classList.remove("hidden");
    document.querySelectorAll(".profile-card").forEach(btn => {
      btn.onclick = () => {
        state.profile = btn.dataset.profile;
        state.name = $("#onboarding-name").value.trim();
        save();
        applyTheme();
        $("#onboarding").classList.add("hidden");
        toast(randomEncouragement(), "success");
        maybeShowDailyAd();
      };
    });
  } else {
    $("#main").classList.remove("hidden");
    render();
    maybeShowDailyAd();
  }
  checkReminders();
})();

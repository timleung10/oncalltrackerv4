// FY1 Tracker — local-only PWA (Batch 11 tidy rebuild)
// Stores everything on THIS device only (localStorage). No server.
// Do not enter identifiable patient info.

const STORAGE_KEY = "fy1-tracker-state";
const SETTINGS_KEY = "fy1_tracker_settings_v1";
const AUTO_WIPE_KEY = "fy1_tracker_autowipe_at";

// ---------- Elements (home) ----------
const listEl = document.getElementById("list");
const emptyEl = document.getElementById("empty");
const searchEl = document.getElementById("search");
const filterEl = document.getElementById("filter");
const sortEl = document.getElementById("sort");
const overdueMinsEl = document.getElementById("overdueMins");
const doNowBtn = document.getElementById("doNowBtn");
const blurBtn = document.getElementById("privacyBlurBtn");

const openDrawerBtn = document.getElementById("openDrawerBtn");
const closeDrawerBtn = document.getElementById("closeDrawerBtn");
const drawer = document.getElementById("drawer");
const drawerBackdrop = document.getElementById("drawerBackdrop");

const fabAdd = document.getElementById("fabAdd");
const clearAllBtn = document.getElementById("clearAllBtn");
const wipeBtn = document.getElementById("wipeBtn");
const handoverBtn = document.getElementById("handoverBtn");
const printHandoverBtn = document.getElementById("printHandoverBtn");
const shiftPresetEl = document.getElementById("shiftPreset");

// ---------- State ----------
const state = loadState();
// APPLY_SAVED_SETTINGS
const saved = loadSettings();
if (filterEl && typeof saved.filter === 'string') filterEl.value = saved.filter;
if (sortEl && typeof saved.sort === 'string') sortEl.value = saved.sort;
if (overdueMinsEl && typeof saved.overdueMins === 'number') overdueMinsEl.value = String(saved.overdueMins);
if (searchEl && typeof saved.search === 'string') searchEl.value = saved.search;

// ---------- Utilities ----------
function uid() {
  return Math.random().toString(16).slice(2) + Date.now().toString(16);
}

function escapeHtml(str) {
  return (str ?? "")
    .toString()
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function parseTasks(text) {
  return (text || "")
    .split(",")
    .map(t => t.trim())
    .filter(Boolean);
}

function urgencyLabel(u) {
  if (u === "red") return "Red";
  if (u === "amber") return "Amber";
  return "Green";
}

function urgencyRank(u) {
  if (u === "red") return 0;
  if (u === "amber") return 1;
  return 2;
}

function formatDatetimeLocal(ms) {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const min = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}
function datetimeLocalToMs(v) {
  if (!v) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
}

function formatWhen(ms) {
  if (!ms) return "Time unknown";
  return new Date(ms).toLocaleString();
}

function itemTime(item) {
  return item.type === "bleep"
    ? (item.receivedAt || item.createdAt || 0)
    : (item.createdAt || 0);
}

function isReviewItem(item) {
  return !item.done && !item.hold && (
    !!(item.nextActions && item.nextActions.trim().length) ||
    Number.isFinite(item.reviewBy)
  );
}

function getOverdueMins() {
  const v = Number(overdueMinsEl?.value);
  return Number.isFinite(v) && v > 0 ? v : 10;
}

function isReviewByOverdue(item) {
  if (item.done || item.hold) return false;
  if (!Number.isFinite(item.reviewBy)) return false;
  return Date.now() > item.reviewBy;
}

function isOverdueBleep(item) {
  if (item.type !== "bleep") return false;
  if (item.done) return false;
  if (item.calledBack) return false;
  const mins = getOverdueMins();
  const t = item.receivedAt || item.createdAt || 0;
  return (Date.now() - t) > mins * 60_000;
}

function ensureProgress(item) {
  if (!Array.isArray(item.progressLog)) item.progressLog = [];
}

function addProgressEntry(id, text) {
  const item = state.items.find(x => x.id === id);
  if (!item) return;
  const t = (text || "").trim();
  if (!t) return;
  ensureProgress(item);
  item.progressLog.push({ t: Date.now(), text: t });
  saveState();
  render();
// OPEN_FROM_DASHBOARD
try {
  const params = new URLSearchParams(location.search);
  if (params.get('open') === '1') {
    const id = (location.hash || '').slice(1);
    if (id) {
      const it = state.items.find(x => x.id === id);
      if (it) { it.editing = true; saveState(); }
      render();
      // optional: clean URL
      params.delete('open');
      const clean = location.pathname + (params.toString() ? ('?' + params.toString()) : '') + (id ? ('#' + id) : '');
      history.replaceState(null, '', clean);
    }
  }
} catch {}

// scrollToHash
try {
  const h = (location.hash || '').slice(1);
  if (h) {
    const li = document.querySelector(`.item button[data-id="${h}"]`) || document.querySelector(`button[data-id="${h}"]`);
    li?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
} catch {}
}

function deleteProgressEntry(id, ts) {
  const item = state.items.find(x => x.id === id);
  if (!item) return;
  ensureProgress(item);
  item.progressLog = item.progressLog.filter(e => e.t !== ts);
  saveState();
  render();
}

function progressSummary(item) {
  if (!Array.isArray(item.progressLog) || item.progressLog.length === 0) return "";
  const last = item.progressLog.reduce((a,b) => (a.t > b.t ? a : b));
  return last?.text || "";
}

// ---------- Storage ----------
const FALLBACK_KEYS = ["fy1-tracker-state","fy1_tracker_batch19_v1","fy1_tracker_batch20_v1","fy1_tracker_batch18_v1","fy1_tracker_batch17_v1","fy1_tracker_batch16_v1"];

function loadState() {
  // try current key; if empty, fall back to older batch keys for continuity
  const keys = [
    STORAGE_KEY,
    "fy1_tracker_batch10_v1",
    "fy1_tracker_batch9_v1",
    "fy1_tracker_batch8_v1",
    "fy1_tracker_batch7_v1",
    "fy1_tracker_batch6_v1",
    "fy1_tracker_batch5_v1"
  ];

  for (const k of keys) {
    try {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.items)) continue;

      // normalize + migrate minimally
      const items = parsed.items.map(x => {
        const createdAt = Number.isFinite(x.createdAt) ? x.createdAt : Date.now();
        const item = {
          id: x.id || uid(),
          type: x.type === "bleep" ? "bleep" : "job",
          done: !!x.done,
          createdAt,
          pinned: !!x.pinned,
          nextActions: typeof x.nextActions === "string" ? x.nextActions : "",
          editing: false,
          hold: !!x.hold,
          reviewBy: Number.isFinite(x.reviewBy) ? x.reviewBy : null
        };

        if (item.type === "bleep") {
          item.from = typeof x.from === "string" ? x.from : "";
          item.location = typeof x.location === "string" ? x.location : "";
          item.summary = typeof x.summary === "string" ? x.summary : "";
          item.urgency = (x.urgency === "red" || x.urgency === "amber" || x.urgency === "green") ? x.urgency : "amber";
          item.calledBack = !!x.calledBack;
          item.receivedAt = Number.isFinite(x.receivedAt) ? x.receivedAt : createdAt;
          item.tasks = Array.isArray(x.tasks)
            ? x.tasks.filter(Boolean).map(t => (typeof t === "string" ? ({ text: t, done: false }) : ({ text: (t && t.text) ? String(t.text) : "", done: !!(t && t.done) }))).filter(t => t.text.trim())
            : [];
          item.actionItems = Array.isArray(x.actionItems)
            ? x.actionItems.filter(Boolean).map(a => (typeof a === "string" ? ({ text: a, done: false }) : ({ text: (a && a.text) ? String(a.text) : "", done: !!(a && a.done) }))).filter(a => a.text.trim())
            : [];
        } else {
          item.ward = typeof x.ward === "string" ? x.ward : "";
          item.bed = typeof x.bed === "string" ? x.bed : "";
          item.summary = typeof x.summary === "string" ? x.summary : "";
          item.tasks = Array.isArray(x.tasks)
            ? x.tasks.filter(Boolean).map(t => (typeof t === "string" ? ({ text: t, done: false }) : ({ text: (t && t.text) ? String(t.text) : "", done: !!(t && t.done) }))).filter(t => t.text.trim())
            : parseTasks(x.tasks || "").map(t => ({ text: t, done: false }));
          item.actionItems = Array.isArray(x.actionItems)
            ? x.actionItems.filter(Boolean).map(a => (typeof a === "string" ? ({ text: a, done: false }) : ({ text: (a && a.text) ? String(a.text) : "", done: !!(a && a.done) }))).filter(a => a.text.trim())
            : [];
        }

        // progress migration (supports legacy shapes)
        if (Array.isArray(x.progressLog)) {
          // accept {t,text} or {when,note}
          item.progressLog = x.progressLog
            .filter(e => e && (typeof e.text === "string" || typeof e.note === "string"))
            .map(e => {
              const t = Number.isFinite(e.t) ? e.t : (e.when ? Date.parse(e.when) : createdAt);
              const text = (typeof e.text === "string" ? e.text : (typeof e.note === "string" ? e.note : "")).trim();
              return { t: Number.isFinite(t) ? t : createdAt, text };
            })
            .filter(e => e.text.length);
        } else if (typeof x.doneNotes === "string" && x.doneNotes.trim().length) {
          item.progressLog = [{ t: createdAt, text: x.doneNotes.trim() }];
        } else {
          item.progressLog = [];
        }
        return item;
      });

      const state = { items };
      // If loaded from older key, persist under new key once.
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      state.items.forEach(i => {
        if (typeof i.hold !== "boolean") i.hold = false;
        if (!("reviewBy" in i)) i.reviewBy = null;
        if (typeof i.includeHandover !== "boolean") i.includeHandover = false;

        if (!Array.isArray(i.actionItems)) i.actionItems = [];
        i.actionItems = i.actionItems
          .map(a => (typeof a === "string"
            ? ({ text: a, done: false })
            : ({ text: (a && a.text) ? String(a.text) : "", done: !!(a && a.done) })
          ))
          .filter(a => a.text.trim());

        if (!Array.isArray(i.tasks)) i.tasks = [];
        i.tasks = i.tasks
          .map(t => (typeof t === "string"
            ? ({ text: t, done: false })
            : ({ text: (t && t.text) ? String(t.text) : "", done: !!(t && t.done) })
          ))
          .filter(t => t.text.trim());

        if (!(i.urgency === "red" || i.urgency === "amber" || i.urgency === "green")) i.urgency = "amber";

        if (Array.isArray(i.progressLog)) {
          i.progressLog = i.progressLog
            .filter(e => e && (typeof e.text === "string" || typeof e.note === "string"))
            .map(e => {
              const t = Number.isFinite(e.t) ? e.t : (e.when ? Date.parse(e.when) : (i.createdAt || Date.now()));
              const text = (typeof e.text === "string" ? e.text : (typeof e.note === "string" ? e.note : "")).trim();
              return { t: Number.isFinite(t) ? t : (i.createdAt || Date.now()), text };
            })
            .filter(e => e.text.length);
        } else {
          i.progressLog = [];
        }
      });
      return state;
    } catch {
      // continue
    }
  }
  return { items: [] };
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return {};
    const s = JSON.parse(raw);
    return s && typeof s === "object" ? s : {};
  } catch { return {}; }
}
function saveSettings(partial) {
  const current = loadSettings();
  const next = { ...current, ...partial };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ items: state.items }));
}

// ---------- Drawer ----------
function openDrawer() {
  if (!drawer || !drawerBackdrop) return;
  drawer.hidden = false;
  drawerBackdrop.hidden = false;
  drawer.setAttribute("aria-hidden", "false");
}
function closeDrawer() {
  if (!drawer || !drawerBackdrop) return;
  drawer.hidden = true;
  drawerBackdrop.hidden = true;
  drawer.setAttribute("aria-hidden", "true");
}

openDrawerBtn?.addEventListener("click", openDrawer);
closeDrawerBtn?.addEventListener("click", closeDrawer);
drawerBackdrop?.addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeDrawer();
});

// ---------- Blur ----------
let blurred = false;
blurBtn?.addEventListener("click", () => {
  blurred = !blurred;
  document.body.classList.toggle("blurActive", blurred);
});

// ---------- Auto-wipe (24h) ----------
function scheduleAutoWipe(hours = 24) {
  const at = Date.now() + hours * 60 * 60 * 1000;
  localStorage.setItem(AUTO_WIPE_KEY, String(at));
}
function checkAutoWipe() {
  const raw = localStorage.getItem(AUTO_WIPE_KEY);
  if (!raw) return;
  const at = Number(raw);
  if (Number.isFinite(at) && Date.now() > at) {
    localStorage.removeItem(AUTO_WIPE_KEY);
    alert("End-of-shift auto wipe triggered.");
    // Reset next auto-wipe window from now
    scheduleAutoWipe(24);
    state.items = [];
    saveState();
    render();
  }
}
setInterval(checkAutoWipe, 60_000);
if (!localStorage.getItem(AUTO_WIPE_KEY)) scheduleAutoWipe(24);

// ---------- Handover ----------
function buildHandoverText() {
  const items = state.items || [];
  const openBleeps = items.filter(i => i.type === "bleep" && !i.done);
  const uncalled = openBleeps.filter(i => !i.calledBack);
  const called = openBleeps.filter(i => i.calledBack);
  const openJobs = items.filter(i => i.type === "job" && !i.done);
  const review = items.filter(isReviewItem);

  const fmtB = (b) => {
    const parts = [];
    parts.push(`Bleep ${b.from || "Unknown"} (${b.urgency || "amber"})`);
    if (b.location) parts.push(b.location);
    if (b.summary) parts.push(b.summary);
    const last = progressSummary(b);
    if (last) parts.push("Latest: " + last);
    if (b.nextActions) parts.push("Next: " + b.nextActions);
    parts.push("Called back: " + (b.calledBack ? "Yes" : "No"));
    parts.push("Received: " + formatWhen(b.receivedAt || b.createdAt));
    return "- " + parts.join(" | ");
  };

  const fmtJ = (j) => {
    const parts = [];
    parts.push(`Job ${j.ward || "Ward?"}${j.bed ? " Bed " + j.bed : ""}`);
    if (j.summary) parts.push(j.summary);
    if (Array.isArray(j.tasks) && j.tasks.length) parts.push("Tasks: " + j.tasks.join(", "));
    const last = progressSummary(j);
    if (last) parts.push("Latest: " + last);
    if (j.nextActions) parts.push("Next: " + j.nextActions);
    return "- " + parts.join(" | ");
  };

  const lines = [];
  lines.push("FY1 TRACKER — HANDOVER (local note)");
  lines.push(`Generated: ${new Date().toLocaleString()}`);
  lines.push("");
  lines.push("UNCALLED BLEEPS");
  lines.push(uncalled.length ? uncalled.sort((a,b)=>urgencyRank(a.urgency)-urgencyRank(b.urgency)).map(fmtB).join("\n") : "- None");
  lines.push("");
  lines.push("OTHER OPEN BLEEPS");
  lines.push(called.length ? called.sort((a,b)=>urgencyRank(a.urgency)-urgencyRank(b.urgency)).map(fmtB).join("\n") : "- None");
  lines.push("");
  lines.push("OPEN JOBS");
  lines.push(openJobs.length ? openJobs.sort((a,b)=>itemTime(a)-itemTime(b)).map(fmtJ).join("\n") : "- None");
  lines.push("");
  lines.push("REVIEW QUEUE");
  lines.push(review.length ? review.map(i => i.type === "bleep" ? fmtB(i) : fmtJ(i)).join("\n") : "- None");
  lines.push("");
  lines.push("Reminder: do not include patient identifiers.");
  return lines.join("\n");
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    alert("Copied to clipboard.");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    alert("Copied to clipboard.");
  }
}

handoverBtn?.addEventListener("click", async () => {
  await copyToClipboard(buildHandoverText());
  closeDrawer();
});
printHandoverBtn?.addEventListener("click", () => {
  window.open("handover.html", "_blank", "noopener");
  closeDrawer();
});

// ---------- Shift presets ----------
shiftPresetEl?.addEventListener("change", () => {
  const v = shiftPresetEl.value;
  if (v === "night") {
    if (overdueMinsEl) overdueMinsEl.value = 5;
    if (sortEl) sortEl.value = "priority";
    if (filterEl) filterEl.value = "open";
  } else if (v === "twilight") {
    if (overdueMinsEl) overdueMinsEl.value = 8;
    if (sortEl) sortEl.value = "triage";
  } else {
    if (overdueMinsEl) overdueMinsEl.value = 10;
    if (sortEl) sortEl.value = "newest";
    if (filterEl) filterEl.value = "all";
  }
  syncChips();
  render();
  closeDrawer();
});

// ---------- Actions ----------
let undoItem = null;
function showUndo(item) {
  undoItem = item;
  const bar = document.createElement("div");
  bar.className = "snackbar";
  bar.innerHTML = `Item deleted <button class="btn btn-ghost btn-small" type="button">Undo</button>`;
  document.body.appendChild(bar);
  bar.querySelector("button").onclick = () => {
    if (undoItem) {
      state.items.unshift(undoItem);
      undoItem = null;
      saveState();
      render();
    }
    bar.remove();
  };
  setTimeout(() => {
    try { bar.remove(); } catch {}
  }, 5000);
}

function deleteItem(id) {
  const idx = state.items.findIndex(x => x.id === id);
  if (idx === -1) return;
  const [deleted] = state.items.splice(idx, 1);
  saveState();
  render();
  showUndo(deleted);
}

function toggleDone(id) {
  const item = state.items.find(x => x.id === id);
  if (!item) return;
  const markingDone = !item.done;
  if (markingDone && item.nextActions && item.nextActions.trim().length > 0) {
    const ok = confirm("This item still has Next actions/review notes. Mark as done anyway?");
    if (!ok) return;
  }
  item.done = !item.done;
  if (item.done) item.hold = false;
  if (item.done) addProgressEntry(item.id, "Marked as done");
  saveState();
  render();
}

function toggleCalledBack(id) {
  const item = state.items.find(x => x.id === id);
  if (!item || item.type !== "bleep") return;
  item.calledBack = !item.calledBack;
  if (item.calledBack) addProgressEntry(item.id, "Called back");
  saveState();
  render();
}

function startEdit(id) {
  state.items.forEach(i => i.editing = false);
  const item = state.items.find(x => x.id === id);
  if (!item) return;
  item.editing = true;
  saveState();
  render();
}

function cancelEdit(id) {
  const item = state.items.find(x => x.id === id);
  if (!item) return;
  item.editing = false;
  saveState();
  render();
}

function saveEdit(id, updates) {
  const item = state.items.find(x => x.id === id);
  if (!item) return;

  // Only update fields that came from the editor. Never overwrite tasks/actions here.
  if (typeof updates.summary === "string") item.summary = updates.summary.trim();
  if (typeof updates.location === "string") item.location = updates.location.trim();
  if (typeof updates.ward === "string") item.ward = updates.ward.trim();
  if (typeof updates.bed === "string") item.bed = updates.bed.trim();

  if (updates.calledBack !== undefined) item.calledBack = !!updates.calledBack;
  if (typeof updates.includeHandover === "boolean") item.includeHandover = updates.includeHandover;

  if (typeof updates.reviewBy === "string") {
    item.reviewBy = updates.reviewBy ? Date.parse(updates.reviewBy) : null;
  }

  if (typeof updates.urgency === "string" && (updates.urgency === "red" || updates.urgency === "amber" || updates.urgency === "green")) {
    item.urgency = updates.urgency;
  }

  if (typeof updates.nextActions === "string") item.nextActions = updates.nextActions.trim();

  // Ensure arrays exist
  if (!Array.isArray(item.tasks)) item.tasks = [];
  if (!Array.isArray(item.actionItems)) item.actionItems = [];

  item.editing = false;
  saveState();
  render();
}

function buildItemSummary(item) {
  const lines = [];
  lines.push("FY1 TRACKER — ITEM SUMMARY (local note)");
  lines.push(`Generated: ${new Date().toLocaleString()}`);
  lines.push("");

  if (item.type === "bleep") {
    lines.push(`Type: Bleep`);
    lines.push(`From: ${item.from || "Unknown"}`);
    lines.push(`Urgency: ${item.urgency || "amber"}`);
    if (item.location) lines.push(`Location: ${item.location}`);
    if (item.summary) lines.push(`Task: ${item.summary}`);
    lines.push(`Called back: ${item.calledBack ? "Yes" : "No"}`);
    lines.push(`Received: ${formatWhen(item.receivedAt || item.createdAt)}`);
  } else {
    lines.push(`Type: Job`);
    lines.push(`Ward/bed: ${(item.ward || "Ward?")}${item.bed ? " Bed " + item.bed : ""}`);
    if (item.summary) lines.push(`Summary: ${item.summary}`);
    if (Array.isArray(item.tasks) && item.tasks.length) lines.push(`Tasks: ${item.tasks.join(", ")}`);
    lines.push(`Created: ${formatWhen(item.createdAt)}`);
  }
  lines.push(`Status: ${item.done ? "Done" : (item.hold ? "Hold" : "Open")}`);
  if (Number.isFinite(item.reviewBy)) lines.push(`Review by: ${formatWhen(item.reviewBy)}`);
  lines.push("");

  if (Array.isArray(item.progressLog) && item.progressLog.length) {
    lines.push("Progress (time-stamped):");
    const sorted = [...item.progressLog].sort((a,b)=>a.t-b.t);
    for (const e of sorted) lines.push(`- ${new Date(e.t).toLocaleString()} — ${e.text}`);
    lines.push("");
  }
  if (item.nextActions && item.nextActions.trim().length) {
    lines.push(`Next actions/review: ${item.nextActions.trim()}`);
  }
  lines.push("");
  lines.push("Reminder: do not include patient identifiers.");
  return lines.join("\n");
}

function addActionItem(id, text) {
  const item = state.items.find(x => x.id === id);
  if (!item) return;
  const t = (text || "").trim();
  if (!t) return;
  if (!Array.isArray(item.actionItems)) item.actionItems = [];
  item.actionItems.push({ text: t, done: false });
  saveState();
  render();
}
function toggleActionItem(id, idx) {
  const item = state.items.find(x => x.id === id);
  if (!item || !Array.isArray(item.actionItems)) return;
  if (!item.actionItems[idx]) return;
  item.actionItems[idx].done = !item.actionItems[idx].done;
  saveState();
  render();
}
function deleteActionItem(id, idx) {
  const item = state.items.find(x => x.id === id);
  if (!item || !Array.isArray(item.actionItems)) return;
  item.actionItems.splice(idx, 1);
  saveState();
  render();
}
function addTaskItem(id, text) {
  const item = state.items.find(x => x.id === id);
  if (!item) return;
  const t = (text || "").trim();
  if (!t) return;
  if (!Array.isArray(item.tasks)) item.tasks = [];
  item.tasks.push({ text: t, done: false });
  saveState();
  render();
}
function toggleTaskItem(id, idx) {
  const item = state.items.find(x => x.id === id);
  if (!item || !Array.isArray(item.tasks) || !item.tasks[idx]) return;
  item.tasks[idx].done = !item.tasks[idx].done;
  saveState();
  render();
}
function deleteTaskItem(id, idx) {
  const item = state.items.find(x => x.id === id);
  if (!item || !Array.isArray(item.tasks)) return;
  if (!Number.isFinite(idx) || idx < 0 || idx >= item.tasks.length) return;
  item.tasks.splice(idx, 1);
  saveState();
  render();
}
function taskSummary(item) {
  const tasks = Array.isArray(item.tasks) ? item.tasks : [];
  if (!tasks.length) return "";
  const done = tasks.filter(t => !!t.done).length;
  const open = tasks.length - done;
  return `Tasks: ${open} open • ${done} done`;
}

function actionSummary(item) {
  const actions = Array.isArray(item.actionItems) ? item.actionItems : [];
  if (!actions.length) return "";
  const done = actions.filter(a => !!a.done).length;
  const open = actions.length - done;
  return `Actions: ${open} open • ${done} done`;
}

 // ---------- Filtering / Sorting ----------
function matchesSearch(item, q) {
  if (!q) return true;
  const blob = [
    item.type,
    item.type === "bleep" ? item.from : item.ward,
    item.bed,
    item.location,
    item.summary,
    Array.isArray(item.tasks) ? item.tasks.join(" ") : "",
    item.nextActions,
    ...(Array.isArray(item.progressLog) ? item.progressLog.map(e => e.text) : [])
  ].filter(Boolean).join(" ").toLowerCase();
  return blob.includes(q);
}

function getVisibleItems() {
  const q = (searchEl?.value || "").trim().toLowerCase();
  const filter = filterEl?.value || "all";
  const sort = sortEl?.value || "priority";

  let items = (state.items || []).slice();

  items = items.filter(item => matchesSearch(item, q));

  items = items.filter(item => {
    if (filter === "open") return !item.done && !item.hold;
    if (filter === "done") return !!item.done;
    if (filter === "hold") return !!item.hold && !item.done;
    if (filter === "review") return isReviewItem(item);
    if (filter === "bleeps") return item.type === "bleep";
    if (filter === "jobs") return item.type === "job";
    if (filter === "uncalled") return item.type === "bleep" && !item.done && !item.calledBack;
    if (filter === "overdue") return isOverdueBleep(item);
    return true;
  });

  const pinFirst = (a,b) => (b.pinned === true) - (a.pinned === true);

  if (sort === "triage") {
    items.sort((a,b) => {
      const pa = a.type === "bleep" ? urgencyRank(a.urgency) : 3;
      const pb = b.type === "bleep" ? urgencyRank(b.urgency) : 3;
      if (pinFirst(a,b) !== 0) return pinFirst(a,b);
      if (pa !== pb) return pa - pb;
      return itemTime(b) - itemTime(a);
    });
  } else if (sort === "priority") {
    items.sort((a,b) => {
      if (pinFirst(a,b) !== 0) return pinFirst(a,b);
      const key = (i) => {
        if (i.type === "bleep") {
          const uncalled = (!i.done && !i.calledBack) ? 0 : 1;
          return [0, uncalled, urgencyRank(i.urgency), itemTime(i)];
        }
        return [1, 0, 9, itemTime(i)];
      };
      const ka = key(a), kb = key(b);
      for (let idx = 0; idx < ka.length; idx++) {
        if (ka[idx] !== kb[idx]) return ka[idx] - kb[idx];
      }
      return 0;
    });
  } else {
    items.sort((a,b) => {
      if (pinFirst(a,b) !== 0) return pinFirst(a,b);
      return itemTime(b) - itemTime(a);
    });
  }

    // Always push done items to the bottom
  items.sort((a,b) => (a.done === b.done) ? 0 : (a.done ? 1 : -1));
  return items;
}

// ---------- Render ----------
function sectionHeaderLi(title) {
  const li = document.createElement("li");
  li.className = "item";
  li.innerHTML = `<div class="itemHead"><div><strong>${escapeHtml(title)}</strong></div><span class="badge">Group</span></div>`;
  return li;
}

function buildEditBlock(item) {
  const next = item.nextActions ? escapeHtml(item.nextActions) : "";
  const progress = Array.isArray(item.progressLog) ? item.progressLog.slice().sort((a,b)=>a.t-b.t) : [];
  const progressHtml = progress.map(e => `
    <li class="progressItem">
      <div class="progressMeta">${new Date(e.t).toLocaleString()}</div>
      <div class="progressText">${escapeHtml(e.text)}</div>
      <div class="actions">
        <button class="btn btn-ghost btn-small" type="button" data-action="delProgress" data-id="${item.id}" data-ts="${e.t}">Delete</button>
      </div>
    </li>
  `).join("");

  const tasksHtml = (Array.isArray(item.tasks) ? item.tasks : []).map((t, idx) => `
    <li class="taskRow">
      <label class="row checkboxRow" style="gap:10px; flex:1;">
        <input type="checkbox" data-action="toggleTask" data-id="${item.id}" data-idx="${idx}" ${t.done ? "checked" : ""} />
        <span aria-hidden="true">${t.done ? "✅" : "❌"}</span>
        <span class="${t.done ? "muted" : ""}">${escapeHtml(t.text)}</span>
      </label>
      <button class="btn btn-ghost btn-small" type="button" data-action="delTask" data-id="${item.id}" data-idx="${idx}">Remove</button>
    </li>
  `).join("");

  const actionsHtml = (Array.isArray(item.actionItems) ? item.actionItems : []).map((a, idx) => `
    <li class="actionRow">
      <label class="row checkboxRow" style="gap:10px; flex:1;">
        <input type="checkbox" data-action="toggleAction" data-id="${item.id}" data-idx="${idx}" ${a.done ? "checked" : ""} />
        <span aria-hidden="true">${a.done ? "✅" : "❌"}</span>
        <span class="${a.done ? "muted" : ""}">${escapeHtml(a.text)}</span>
      </label>
      <button class="btn btn-ghost btn-small" type="button" data-action="delAction" data-id="${item.id}" data-idx="${idx}">Remove</button>
    </li>
  `).join("");

  const common = `
      <label>Tasks (tap to mark done)
        <div class="row" style="gap:8px;">
          <input data-tasks="input" data-id="${item.id}" type="text" placeholder="e.g. Repeat bloods" />
          <button class="btn btn-ghost btn-small" type="button" data-action="addTask" data-id="${item.id}">Add</button>
        </div>
      </label>
      <ul class="tasksList">${tasksHtml}</ul>

      <label>Actions (add as many as needed)
        <div class="row" style="gap:8px;">
          <input data-actions="input" data-id="${item.id}" type="text" placeholder="e.g. Chase CT report" />
          <button class="btn btn-ghost btn-small" type="button" data-action="addAction" data-id="${item.id}">Add</button>
        </div>
      </label>
      <ul class="actionsList">${actionsHtml}</ul>

      <label>Add progress (time-stamped)
        <input data-progress="input" data-id="${item.id}" type="text" placeholder="e.g. Bloods taken, spoke to reg" />
      </label>
      <div class="row">
        <button class="btn btn-ghost btn-small" type="button" data-action="addProgress" data-id="${item.id}">Add progress</button>
      </div>

      <ul class="progressList">${progressHtml}</ul>

      <label class="row checkboxRow" style="margin-top:6px;">
        <input data-edit="includeHandover" data-id="${item.id}" type="checkbox" ${item.includeHandover ? "checked" : ""} />
        Include in handover
      </label>

      <label>Review by (optional)
        <input data-edit="reviewBy" data-id="${item.id}" type="datetime-local" value="${formatDatetimeLocal(item.reviewBy)}" />
      </label>

      <label>Next actions / review
        <textarea data-edit="nextActions" data-id="${item.id}" rows="2" placeholder="e.g. Review afternoon labs, chase imaging">${next}</textarea>
      </label>

      <div class="row">
        <button class="btn btn-primary btn-small" type="button" data-action="saveEdit" data-id="${item.id}">Save</button>
        <button class="btn btn-ghost btn-small" type="button" data-action="cancelEdit" data-id="${item.id}">Cancel</button>
      </div>
  `;

  if (item.type === "bleep") {
    return `
      <div class="inlineEdit" style="width:100%;">
        <strong>Edit bleep</strong>
        <label>Location (optional)
          <input data-edit="location" data-id="${item.id}" type="text" value="${escapeHtml(item.location || "")}" />
        </label>
        <label>Task summary (optional)
          <input data-edit="summary" data-id="${item.id}" type="text" value="${escapeHtml(item.summary || "")}" />
        </label>
        <label>Urgency
          <select data-edit="urgency" data-id="${item.id}">
            <option value="red" ${item.urgency === "red" ? "selected" : ""}>🔴 Red</option>
            <option value="amber" ${item.urgency === "amber" ? "selected" : ""}>🟠 Amber</option>
            <option value="green" ${item.urgency === "green" ? "selected" : ""}>🟢 Green</option>
          </select>
        </label>
        <label class="row checkboxRow" style="margin-top:10px;">
          <input data-edit="calledBack" data-id="${item.id}" type="checkbox" ${item.calledBack ? "checked" : ""} />
          Called back?
        </label>

        ${common}
      </div>
    `;
  }

  // job
  return `
    <div class="inlineEdit" style="width:100%;">
      <strong>Edit job</strong>
      <label>Ward
        <input data-edit="ward" data-id="${item.id}" type="text" value="${escapeHtml(item.ward || "")}" />
      </label>
      <label>Bed (optional)
        <input data-edit="bed" data-id="${item.id}" type="text" value="${escapeHtml(item.bed || "")}" />
      </label>
      <label>Summary
        <input data-edit="summary" data-id="${item.id}" type="text" value="${escapeHtml(item.summary || "")}" />
      </label>
      <label>Urgency
        <select data-edit="urgency" data-id="${item.id}">
          <option value="red" ${item.urgency === "red" ? "selected" : ""}>🔴 Red</option>
          <option value="amber" ${item.urgency === "amber" ? "selected" : ""}>🟠 Amber</option>
          <option value="green" ${item.urgency === "green" ? "selected" : ""}>🟢 Green</option>
        </select>
      </label>

      ${common}
    </div>
  `;
}


function render() {
  checkAutoWipe();

  const items = getVisibleItems();
  listEl.innerHTML = "";
  emptyEl.hidden = (state.items || []).length !== 0;

  const sortMode = sortEl?.value || "newest";
  let lastGroup = null;

  for (const item of items) {
    if (sortMode === "priority") {
      const group = (() => {
        if (item.type === "bleep") {
          if (!item.done && !item.calledBack && isOverdueBleep(item)) return "🔴 Overdue uncalled bleeps";
          if (!item.done && !item.calledBack) return "📞 Uncalled bleeps";
          return "📟 Other bleeps";
        }
        return "📝 Jobs";
      })();
      if (group !== lastGroup) {
        listEl.appendChild(sectionHeaderLi(group));
        lastGroup = group;
      }
    }

    const li = document.createElement("li");
    li.className = "item" + (item.done ? " done" : "") + (item.hold ? " hold" : "") + (isOverdueBleep(item) ? " overdue" : "") + (isReviewByOverdue(item) ? " reviewOverdue" : "") + (item.pinned ? " pinned" : "") + (item.editing ? " expanded" : "");

    const latest = progressSummary(item);
    const subtitle = (item.type === "bleep")
      ? (item.summary && item.summary.trim().length
          ? escapeHtml(item.summary)
          : `<em class="muted">No job details yet — add after calling back</em>`)
      : escapeHtml(item.summary || "—");

    const badge = (item.type === "bleep")
      ? `<span class="badge ${escapeHtml(item.urgency)}">${urgencyLabel(item.urgency)}</span>`
      : `<span class="badge">${item.done ? "Done" : (item.hold ? "Hold" : "Open")}</span>`;

    const title = (item.type === "bleep")
      ? `📟 ${escapeHtml(item.from || "Unknown")}`
      : `📝 ${escapeHtml(item.ward || "Ward?")}${item.bed ? " • Bed " + escapeHtml(item.bed) : ""}`;

    const meta = [];
    if (item.type === "bleep") {
      meta.push(`<span>🕒 ${escapeHtml(formatWhen(item.receivedAt || item.createdAt))}</span>`);
      meta.push(`<span>📞 ${item.calledBack ? "Called back" : "Not called back"}</span>`);
      if (item.location) meta.push(`<span>📍 ${escapeHtml(item.location)}</span>`);
    } else {
    }
    if (Number.isFinite(item.reviewBy)) meta.push(`<span>⏰ Review by ${escapeHtml(formatWhen(item.reviewBy))}</span>`);
    const ts = taskSummary(item);
    if (ts) meta.push(`<span>🗒️ ${escapeHtml(ts)}</span>`);
    const as = actionSummary(item);
    if (as) meta.push(`<span>🧾 ${escapeHtml(as)}</span>`);
    if (item.pinned) meta.push(`<span>📌 Pinned</span>`);

    li.innerHTML = `
      <div class="itemMain">
        <div style="flex:1;">
          <div class="itemTitle">${title}</div>
          <div class="itemSub">${subtitle}</div>
        </div>
        <div class="row" style="gap:8px; align-items:flex-start;">
          ${badge}
          <button class="moreBtn" type="button" data-action="toggleExpand" data-id="${item.id}" aria-label="More">⋯</button>
        </div>
      </div>

      ${meta.length ? `<div class="metaRow">${meta.join("")}</div>` : ""}

      ${latest ? `<div class="meta" style="margin-top:8px;"><strong>Latest:</strong> ${escapeHtml(latest)}</div>` : ""}
      ${(item.nextActions && item.nextActions.trim().length) ? `<div class="meta"><strong>Next:</strong> ${escapeHtml(item.nextActions)}</div>` : ""}

      <div class="itemActions">
        <button class="btn btn-ghost btn-small" type="button" data-action="pin" data-id="${item.id}">${item.pinned ? "Unpin" : "Pin"}</button>
        ${!item.done ? `<button class="btn btn-ghost btn-small" type="button" data-action="hold" data-id="${item.id}">${item.hold ? "Unhold" : "Hold"}</button>` : ""}
        <button class="btn btn-ghost btn-small" type="button" data-action="copyItem" data-id="${item.id}">Copy summary</button>
        ${item.type === "bleep" ? `<button class="btn btn-ghost btn-small" type="button" data-action="calledback" data-id="${item.id}">${item.calledBack ? "Mark not called back" : "Mark called back"}</button>` : ""}
        <button class="btn btn-ghost btn-small" type="button" data-action="edit" data-id="${item.id}">Edit / progress</button>
        <button class="btn btn-ghost btn-small" type="button" data-action="done" data-id="${item.id}">${item.done ? "Mark open" : "Mark done"}</button>
        <button class="btn btn-ghost btn-small" type="button" data-action="delete" data-id="${item.id}">Delete</button>
        ${item.editing ? buildEditBlock(item) : ""}
      </div>
    `;
    listEl.appendChild(li);
  }
}

// ---------- List interaction ----------
listEl?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-action]");
  const li = e.target.closest("li.item");

  if (!btn) {
    // Don’t collapse/expand when interacting with fields inside the inline editor
    if (e.target.closest(".inlineEdit") || ["INPUT","TEXTAREA","SELECT","OPTION","LABEL"].includes(e.target.tagName)) {
      return;
    }
    if (li) li.classList.toggle("expanded");
    return;
  }

  const action = btn.getAttribute("data-action");
  const id = btn.getAttribute("data-id");
  const item = state.items.find(x => x.id === id);

  if (action === "toggleExpand") {
    li?.classList.toggle("expanded");
    return;
  }
  if (!item) return;

  if (action === "done") return toggleDone(id);
  if (action === "delete") return deleteItem(id);
  if (action === "calledback") return toggleCalledBack(id);
  if (action === "hold") {
    item.hold = !item.hold;
    saveState();
    render();
    return;
  }
  if (action === "pin") {
    item.pinned = !item.pinned;
    saveState();
    render();
    return;
  }
  if (action === "copyItem") {
    copyToClipboard(buildItemSummary(item));
    return;
  }
  if (action === "edit") return startEdit(id);
  if (action === "cancelEdit") return cancelEdit(id);

  if (action === "addProgress") {
    const input = document.querySelector(`input[data-progress="input"][data-id="${id}"]`);
    addProgressEntry(id, input?.value || "");
    if (input) input.value = "";
    return;
  }

  if (action === "addTask") {
    const input = document.querySelector(`input[data-tasks="input"][data-id="${id}"]`);
    addTaskItem(id, input ? input.value : "");
    if (input) input.value = "";
    return;
  }
  if (action === "toggleTask") {
    const idx = Number(btn.getAttribute("data-idx"));
    if (Number.isFinite(idx)) toggleTaskItem(id, idx);
    return;
  }
  if (action === "delTask") {
    const idx = Number(btn.getAttribute("data-idx"));
    if (Number.isFinite(idx)) deleteTaskItem(id, idx);
    return;
  }

  if (action === "addAction") {
    const input = document.querySelector(`input[data-actions="input"][data-id="${id}"]`);
    addActionItem(id, input?.value || "");
    if (input) input.value = "";
    return;
  }
  if (action === "toggleAction") {
    const idx = Number(btn.getAttribute("data-idx"));
    if (Number.isFinite(idx)) toggleActionItem(id, idx);
    return;
  }
  if (action === "delAction") {
    const idx = Number(btn.getAttribute("data-idx"));
    if (Number.isFinite(idx)) deleteActionItem(id, idx);
    return;
  }

  if (action === "delProgress") {
    const ts = Number(btn.getAttribute("data-ts"));
    if (Number.isFinite(ts)) deleteProgressEntry(id, ts);
    return;
  }

  if (action === "saveEdit") {
    const getInput = (field) => document.querySelector(`input[data-edit="${field}"][data-id="${id}"]`);
    const getSelect = (field) => document.querySelector(`select[data-edit="${field}"][data-id="${id}"]`);
    const getText = (field) => document.querySelector(`textarea[data-edit="${field}"][data-id="${id}"]`);
    const getCheck = (field) => document.querySelector(`input[type="checkbox"][data-edit="${field}"][data-id="${id}"]`);

    const reviewByVal = document.querySelector(`input[data-edit="reviewBy"][data-id="${id}"]`)?.value || "";
    const includeHandoverVal = document.querySelector(`input[type="checkbox"][data-edit="includeHandover"][data-id="${id}"]`)?.checked;
    const urgencyVal = document.querySelector(`select[data-edit="urgency"][data-id="${id}"]`)?.value || "";

    saveEdit(id, {
      nextActions: getText("nextActions")?.value || "",
      reviewBy: reviewByVal,
      includeHandover: !!includeHandoverVal,
      urgency: getSelect("urgency")?.value || "",
      location: getInput("location")?.value,
      summary: getInput("summary")?.value,
      calledBack: getCheck("calledBack") ? getCheck("calledBack").checked : undefined,
      ward: getInput("ward")?.value,
      bed: getInput("bed")?.value
    });
    return;
  }
});


// Also handle checkbox toggles via change events (inputs are not buttons)
listEl?.addEventListener("change", (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement)) return;
  const action = el.getAttribute("data-action");
  if (!action) return;
  const id = el.getAttribute("data-id");
  if (!id) return;

  if (action === "toggleTask") {
    const idx = Number(el.getAttribute("data-idx"));
    if (Number.isFinite(idx)) toggleTaskItem(id, idx);
    return;
  }
  if (action === "toggleAction") {
    const idx = Number(el.getAttribute("data-idx"));
    if (Number.isFinite(idx)) toggleActionItem(id, idx);
    return;
  }
});

// ---------- Chips ----------
function syncChips() {
  const v = filterEl?.value || "all";
  document.querySelectorAll("button.chip[data-chip]").forEach(b => {
    b.classList.toggle("active", b.getAttribute("data-chip") === v);
  });
}

document.addEventListener("click", (e) => {
  const chip = e.target.closest("button.chip[data-chip]");
  if (!chip) return;
  const v = chip.getAttribute("data-chip");
  if (filterEl) filterEl.value = v;
  syncChips();
  render();
});

// ---------- Controls ----------
searchEl?.addEventListener("input", () => { saveSettings({ search: (searchEl.value || "") }); render(); });
overdueMinsEl?.addEventListener("change", () => { saveSettings({ overdueMins: Number(overdueMinsEl.value) }); render(); });

filterEl?.addEventListener("change", () => { saveSettings({ filter: filterEl.value }); syncChips(); render(); closeDrawer(); });
sortEl?.addEventListener("change", () => { saveSettings({ sort: sortEl.value }); render(); closeDrawer(); });

fabAdd?.addEventListener("click", () => window.open("add.html", "_blank", "noopener"));

clearAllBtn?.addEventListener("click", () => {
  const ok = confirm("Clear ALL items? This cannot be undone.");
  if (!ok) return;
  state.items = [];
  saveState();
  render();
  closeDrawer();
});

wipeBtn?.addEventListener("click", () => {
  const ok = confirm("End shift wipe? This clears all items on this device.");
  if (!ok) return;
  state.items = [];
  saveState();
  scheduleAutoWipe(24); // reset wipe timer after wipe
  render();
  closeDrawer();
});


doNowBtn?.addEventListener("click", () => {
  const open = state.items.filter(i => !i.done && !i.hold);
  if (!open.length) return alert("Nothing pending 🎉");

  function score(i) {
    const ageMin = Math.min(12 * 60, Math.floor((Date.now() - itemTime(i)) / 60_000));
    const ageScore = 120 - Math.min(120, ageMin); // older => smaller score

    let reviewScore = 2000;
    if (Number.isFinite(i.reviewBy)) {
      const minsTo = Math.floor((i.reviewBy - Date.now()) / 60_000);
      if (minsTo <= 0) reviewScore = 0;
      else if (minsTo <= 30) reviewScore = 200;
      else if (minsTo <= 120) reviewScore = 600;
      else reviewScore = 1200;
    }

    if (i.type === "bleep") {
      const uncalled = (!i.calledBack) ? 0 : 1;
      const overdueUncalled = (isOverdueBleep(i) && !i.calledBack) ? 0 : 1;
      const urg = urgencyRank(i.urgency); // red=0
      return (overdueUncalled * 0) + (uncalled * 400) + (urg * 80) + reviewScore + ageScore;
    }

    const reviewItem = isReviewItem(i) ? 0 : 1;
    return (reviewItem * 800) + reviewScore + ageScore;
  }

  open.sort((a,b) => score(a) - score(b));
  const next = open[0];

  const label = next.type === "bleep"
    ? `Bleep: ${next.from || "Unknown"} (${urgencyLabel(next.urgency)}${isOverdueBleep(next) ? ", overdue" : ""}${!next.calledBack ? ", uncalled" : ""})`
    : `Job: ${next.ward || "Ward?"}${next.bed ? " Bed " + next.bed : ""}`;

  const extra = Number.isFinite(next.reviewBy) ? `\nReview by: ${formatWhen(next.reviewBy)}` : "";
  alert("Suggested next:\n\n" + label + extra);
});

// ---------- Service worker ----------
window.addEventListener("load", async () => {
  try {
    if ("serviceWorker" in navigator) {
      await navigator.serviceWorker.register("./sw.js");
    }
  } catch {}
});

// Initial
syncChips();
render();
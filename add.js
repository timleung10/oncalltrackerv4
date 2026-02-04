// Add window: writes to the same localStorage state as the main app.
const STORAGE_KEY = "fy1-tracker-state";

const closeBtn = document.getElementById("closeBtn");

// Job form
const jobTemplate = document.getElementById("jobTemplate");

const jobUrgency = document.getElementById("jobUrgency");
const jobTasksWrap = document.getElementById("jobTasksWrap");
const addJobTask = document.getElementById("addJobTask");
const jobActionsWrap = document.getElementById("jobActionsWrap");
const addJobAction = document.getElementById("addJobAction");

const bleepActionsWrap = document.getElementById("bleepActionsWrap");
const addBleepAction = document.getElementById("addBleepAction");

const bleepTasksWrap = document.getElementById("bleepTasksWrap");
const addBleepTask = document.getElementById("addBleepTask");

function addActionField(wrap, placeholder) {
  if (!wrap) return;
  const row = document.createElement("div");
  row.className = "row";
  row.style.gap = "8px";
  row.style.marginTop = "8px";

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = placeholder || "Action…";
  input.className = "actionField";
  input.autocomplete = "off";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn btn-ghost btn-small";
  btn.textContent = "Remove";
  btn.addEventListener("click", () => row.remove());

  row.appendChild(input);
  row.appendChild(btn);
  wrap.appendChild(row);
}

function readActionFields(wrap) {
  if (!wrap) return [];
  const inputs = [...wrap.querySelectorAll("input.actionField")];
  return inputs.map(i => (i.value || "").trim()).filter(Boolean).map(t => ({ text: t, done: false }));
}

// Seed one blank field for each
addActionField(jobActionsWrap, "e.g. Chase bloods");
addActionField(bleepActionsWrap, "e.g. Review obs and call back");

addJobAction?.addEventListener("click", () => addActionField(jobActionsWrap, "Another action…"));
addBleepAction?.addEventListener("click", () => addActionField(bleepActionsWrap, "Another action…"));

const jobForm = document.getElementById("jobForm");
const ward = document.getElementById("ward");
const bed = document.getElementById("bed");
const summary = document.getElementById("summary");

// Bleep form
const bleepForm = document.getElementById("bleepForm");
const bleepFrom = document.getElementById("bleepFrom");
const bleepLocation = document.getElementById("bleepLocation");
const bleepSummary = document.getElementById("bleepSummary");
const bleepUrgency = document.getElementById("bleepUrgency");
const bleepTime = document.getElementById("bleepTime");
const bleepCalledBack = document.getElementById("bleepCalledBack");

function uid() {
  return Math.random().toString(16).slice(2) + Date.now().toString(16);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { items: [] };
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return { items: [] };
    return parsed;
  } catch {
    return { items: [] };
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function parseTasks(text) {
  return (text || "")
    .split(",")
    .map(t => t.trim())
    .filter(Boolean);
}

function timeFromDatetimeLocal(value) {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function ensureProgress(item) {
  if (!Array.isArray(item.progressLog)) item.progressLog = [];
}

function addProgress(item, text) {
  const t = (text || "").trim();
  if (!t) return;
  ensureProgress(item);
  item.progressLog.push({ t: Date.now(), text: t });
}

function applyTemplate(v) {
  if (!v) return;
  if (v === "bloods") {
    summary.value = summary.value || "Bloods/cannula";
    tasks.value = tasks.value || "Bloods, cannula, document, update senior if abnormal";
  } else if (v === "review") {
    summary.value = summary.value || "Review patient";
    tasks.value = tasks.value || "Review obs, examine, plan, update nurse/senior";
  } else if (v === "imaging") {
    summary.value = summary.value || "Chase imaging";
    tasks.value = tasks.value || "Chase report, inform senior, act on result";
  } else if (v === "discharge") {
    summary.value = summary.value || "Discharge tasks";
    tasks.value = tasks.value || "TTO, meds, letters, follow-up, inform patient";
  }
}

jobTemplate?.addEventListener("change", () => applyTemplate(jobTemplate.value));

jobForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const st = loadState();
  const item = {
    id: uid(),
    type: "job",
    ward: (ward.value || "").trim(),
    bed: (bed.value || "").trim(),
    summary: (summary.value || "").trim(),
    tasks: readTaskFields(jobTasksWrap),
    urgency: (jobUrgency?.value || "amber"),
    actionItems: readActionFields(jobActionsWrap),
    done: false,
    createdAt: Date.now(),
    nextActions: "",
    progressLog: [],
    pinned: false,
    tasks: readBleepTaskFields(bleepTasksWrap),
    actionItems: readActionFields(bleepActionsWrap),
    includeHandover: false,
    hold: false,
    reviewBy: null,
    hold: false,
    reviewBy: null
  };
  addProgress(item, "Created");
  st.items.unshift(item);
  saveState(st);
  jobForm.reset();
  ward.focus();
  alert("Job added.");
});

bleepForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!bleepFrom.value || !bleepFrom.value.trim()) {
    alert("Please enter the bleep/extension number.");
    bleepFrom.focus();
    return;
  }
  const st = loadState();
  const receivedAt = timeFromDatetimeLocal(bleepTime.value || "") ?? Date.now();
  const item = {
    id: uid(),
    type: "bleep",
    from: (bleepFrom.value || "").trim(),
    location: (bleepLocation.value || "").trim(),
    summary: (bleepSummary.value || "").trim(),
    urgency: (bleepUrgency.value || "amber"),
    calledBack: !!bleepCalledBack.checked,
    done: false,
    receivedAt,
    createdAt: Date.now(),
    nextActions: "",
    progressLog: [],
    pinned: false
  };
  addProgress(item, "Received");
  if (item.calledBack) addProgress(item, "Called back");
  st.items.unshift(item);
  saveState(st);
  bleepForm.reset();
  bleepFrom.focus();
  alert("Bleep added.");
});

closeBtn?.addEventListener("click", () => {
  try { window.close(); } catch {}
  history.back();
});

// Focus tab support (?tab=job or ?tab=bleep)
(function(){
  try {
    const tab = new URLSearchParams(location.search).get("tab");
    if (tab === "job") { document.getElementById("jobForm")?.scrollIntoView({behavior:"smooth"}); document.getElementById("ward")?.focus(); }
    if (tab === "bleep") { document.getElementById("bleepForm")?.scrollIntoView({behavior:"smooth"}); document.getElementById("bleepFrom")?.focus(); }
  } catch {}
})();


function addTaskField(wrap, placeholder) {
  if (!wrap) return;
  const row = document.createElement("div");
  row.className = "row";
  row.style.gap = "8px";
  row.style.marginTop = "8px";

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = placeholder || "Task…";
  input.className = "taskField";
  input.autocomplete = "off";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn btn-ghost btn-small";
  btn.textContent = "Remove";
  btn.addEventListener("click", () => row.remove());

  row.appendChild(input);
  row.appendChild(btn);
  wrap.appendChild(row);
}

function readTaskFields(wrap) {
  if (!wrap) return [];
  const inputs = [...wrap.querySelectorAll("input.taskField")];
  return inputs.map(i => (i.value || "").trim()).filter(Boolean).map(t => ({ text: t, done: false }));
}

addTaskField(jobTasksWrap, "e.g. Repeat U&Es");
addJobTask?.addEventListener("click", () => addTaskField(jobTasksWrap, "Another task…"));


function addBleepTaskField(wrap, placeholder) {
  if (!wrap) return;
  const row = document.createElement("div");
  row.className = "row";
  row.style.gap = "8px";
  row.style.marginTop = "8px";

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = placeholder || "Task…";
  input.className = "taskField";
  input.autocomplete = "off";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn btn-ghost btn-small";
  btn.textContent = "Remove";
  btn.addEventListener("click", () => row.remove());

  row.appendChild(input);
  row.appendChild(btn);
  wrap.appendChild(row);
}

function readBleepTaskFields(wrap) {
  if (!wrap) return [];
  const inputs = [...wrap.querySelectorAll("input.taskField")];
  return inputs.map(i => (i.value || "").trim()).filter(Boolean).map(t => ({ text: t, done: false }));
}

addBleepTaskField(bleepTasksWrap, "e.g. Call back and clarify");
addBleepTask?.addEventListener("click", () => addBleepTaskField(bleepTasksWrap, "Another task…"));

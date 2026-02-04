// TaskMedic Dashboard – Batch 20.11 (stability + full dashboard editing)
const STORAGE_KEY = "fy1-tracker-state";
const FALLBACK_KEYS = ["fy1-tracker-state", "fy1_tracker_batch19_v1", "fy1_tracker_batch20_v1", "fy1_tracker_batch18_v1", "fy1_tracker_batch17_v1", "fy1_tracker_batch16_v1"];

function loadState(){
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      for (const k of FALLBACK_KEYS) {
        const r = localStorage.getItem(k);
        if (r) {
          raw = r;
          try { localStorage.setItem(STORAGE_KEY, r); } catch {}
          break;
        }
      }
    }
    return JSON.parse(raw || '{"items":[]}');
  } catch (e) {
    console.error("[Dashboard] loadState failed", e);
    return { items: [] };
  }
}

function saveState(state){
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {
    console.error("[Dashboard] saveState failed", e);
  }
}

function escapeHtml(s){
  return String(s || "")
    .replace(/&/g,"&amp;")
    .replace(/</g,"&lt;")
    .replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;")
    .replace(/'/g,"&#039;");
}

function urgencyRank(u){
  if (u === "red") return 0;
  if (u === "amber") return 1;
  if (u === "green") return 2;
  return 1;
}

function itemTime(i){
  const t = i && (i.time || i.created || i.receivedAt || i.when);
  const ms = t ? new Date(t).getTime() : Date.now();
  return Number.isFinite(ms) ? ms : Date.now();
}

function normTasks(arr){
  const a = Array.isArray(arr) ? arr : [];
  return a.map(t => {
    if (typeof t === "string") return { text: t, done: false };
    return { text: (t && t.text) ? String(t.text) : "", done: !!(t && t.done) };
  }).filter(t => t.text.trim());
}

function normActions(arr){
  const a = Array.isArray(arr) ? arr : [];
  return a.map(x => {
    if (typeof x === "string") return { text: x, done: false };
    return { text: (x && x.text) ? String(x.text) : "", done: !!(x && x.done) };
  }).filter(x => x.text.trim());
}

function normProgress(arr){
  const a = Array.isArray(arr) ? arr : [];
  return a.map(p => ({
    when: (p && p.when) ? String(p.when) : "",
    note: (p && p.note) ? String(p.note) : "",
  })).filter(p => p.when || p.note);
}

function fmtUrgency(u){
  if (u === "red") return "🔴 Red";
  if (u === "amber") return "🟠 Amber";
  if (u === "green") return "🟢 Green";
  return "🟠 Amber";
}

// ---------- Dashboard rendering ----------
function renderTop3(){
  const ol = document.getElementById("top3");
  if (!ol) return;

  try {
    const st = loadState();
    const items = (st.items || []).filter(i => i && !i.done && !i.hold);

    items.sort((a,b)=>{
      const ua = urgencyRank(a.urgency || "amber");
      const ub = urgencyRank(b.urgency || "amber");
      if (ua !== ub) return ua - ub;
      return itemTime(a) - itemTime(b); // oldest first
    });

    const top = items.slice(0,3);
    ol.innerHTML = "";

    if (!top.length) {
      const li = document.createElement("li");
      li.innerHTML = "<strong>Nothing pending</strong><div class='small muted'>All caught up.</div>";
      ol.appendChild(li);
      return;
    }

    for (const i of top) {
      const tasks = normTasks(i.tasks);
      const actions = normActions(i.actionItems);
      const prog = normProgress(i.progressLog);

      const tasksHtml = tasks.length ? `
        <div class="small" style="margin-top:8px;">
          <strong>Tasks</strong>
          <div class="dashMiniList">
            ${tasks.map(t=>`<div class="dashMiniRow"><span aria-hidden="true">${t.done?"✅":"❌"}</span><span>${escapeHtml(t.text)}</span></div>`).join("")}
          </div>
        </div>` : "";

      const actionsHtml = actions.length ? `
        <div class="small" style="margin-top:8px;">
          <strong>Actions</strong>
          <div class="dashMiniList">
            ${actions.map(a=>`<div class="dashMiniRow"><span aria-hidden="true">${a.done?"✅":"❌"}</span><span>${escapeHtml(a.text)}</span></div>`).join("")}
          </div>
        </div>` : "";

      const latestHtml = prog.length ? `
        <div class="small muted" style="margin-top:8px;">
          <strong>Latest:</strong> ${escapeHtml(prog[0].text || "")}
        </div>` : "";

      const li = document.createElement("li");
      li.innerHTML = `
        <strong>${escapeHtml(i.summary || "(No summary)")}</strong>
        <div class="small muted">${i.type==="bleep"?"Bleep":"Job"} • ${fmtUrgency(i.urgency || "amber")}</div>
        ${tasksHtml}
        ${actionsHtml}
        ${latestHtml}
        <div class="row" style="margin-top:10px; gap:8px;">
          <button class="btn btn-primary btn-small" type="button" data-action="openEditor" data-id="${i.id}">Edit</button>
          <a class="btn btn-ghost btn-small" href="list.html#${i.id}">Open list</a>
        </div>
      `;
      ol.appendChild(li);
    }
  } catch (e) {
    console.error("[Dashboard] renderTop3 failed", e);
    ol.innerHTML = "";
    const li = document.createElement("li");
    li.innerHTML = "<strong>Dashboard error</strong><div class='small muted'>Open the Console to see the error.</div>";
    ol.appendChild(li);
  }
}

function renderHandoverMini(){
  const ul = document.getElementById("handoverMini");
  if (!ul) return;
  try {
    const st = loadState();
    const items = (st.items||[]).filter(i => i && i.includeHandover && !i.done);
    ul.innerHTML = items.length
      ? items.slice(0,3).map(i=>`<li>${escapeHtml(i.summary||"(No summary)")}</li>`).join("")
      : "<li class='muted small'>No handover items</li>";
  } catch (e) {
    console.error("[Dashboard] renderHandoverMini failed", e);
  }
}

// ---------- Modal editor ----------
let editorOpenId = null;

function openEditor(id){
  const st = loadState();
  const item = (st.items||[]).find(x => x && x.id === id);
  if (!item) return;

  editorOpenId = id;
  const modal = document.getElementById("editorModal");
  const body = document.getElementById("editorBody");
  const title = document.getElementById("editorTitle");
  if (!modal || !body || !title) return;

  title.textContent = item.type === "bleep" ? "Edit bleep" : "Edit job";
  body.innerHTML = renderEditorHtml(item);
  modal.hidden = false;
}

function closeEditor(){
  const modal = document.getElementById("editorModal");
  if (modal) modal.hidden = true;
  editorOpenId = null;
}

function renderEditorHtml(item){
  const tasks = normTasks(item.tasks);
  const actions = normActions(item.actionItems);
  const prog = normProgress(item.progressLog);
  const urgency = item.urgency || "amber";

  return `
    <label>Urgency
      <select data-ed="urgency">
        <option value="red" ${urgency==="red"?"selected":""}>🔴 Red</option>
        <option value="amber" ${urgency==="amber"?"selected":""}>🟠 Amber</option>
        <option value="green" ${urgency==="green"?"selected":""}>🟢 Green</option>
      </select>
    </label>

    ${item.type==="bleep" ? `
      <label class="row checkboxRow" style="margin-top:8px;">
        <input type="checkbox" data-ed="calledBack" ${item.calledBack?"checked":""}/>
        Called back
      </label>` : ""}

    <label class="row checkboxRow" style="margin-top:8px;">
      <input type="checkbox" data-ed="includeHandover" ${item.includeHandover?"checked":""}/>
      Include in handover
    </label>

    <label style="margin-top:8px;">Summary
      <input type="text" data-ed="summary" value="${escapeHtml(item.summary||"")}" />
    </label>

    <div class="card" style="padding:12px; margin-top:12px;">
      <strong>Tasks</strong>
      <div class="dashTasks">
        ${tasks.map((t, idx)=>`
          <div class="dashTaskRow">
            <div class="row between" style="gap:10px;">
              <label class="row checkboxRow" style="gap:10px; flex:1; margin:0;">
                <input type="checkbox" data-task="toggle" data-idx="${idx}" ${t.done?"checked":""}/>
                <span aria-hidden="true">${t.done?"✅":"❌"}</span>
                <input class="dashTaskInput" type="text" data-task="text" data-idx="${idx}" value="${escapeHtml(t.text)}" />
              </label>
              <button class="btn btn-ghost btn-small" type="button" data-task="del" data-idx="${idx}">Remove</button>
            </div>
          </div>
        `).join("")}
      </div>
      <div class="row" style="gap:8px; margin-top:10px;">
        <input type="text" data-task="new" placeholder="Add a task…" style="flex:1;" />
        <button class="btn btn-ghost btn-small" type="button" data-task="add">Add</button>
      </div>
    </div>

    <div class="card" style="padding:12px; margin-top:12px;">
      <strong>Actions</strong>
      <ul class="actionsList">
        ${actions.map((a, idx)=>`
          <li class="actionRow">
            <label class="row checkboxRow" style="gap:10px;">
              <input type="checkbox" data-act="toggle" data-idx="${idx}" ${a.done?"checked":""}/>
              <input class="dashTaskInput" type="text" data-act="text" data-idx="${idx}" value="${escapeHtml(a.text)}" />
            </label>
            <button class="btn btn-ghost btn-small" type="button" data-act="del" data-idx="${idx}">Remove</button>
          </li>
        `).join("")}
      </ul>
      <div class="row" style="gap:8px; margin-top:10px;">
        <input type="text" data-act="new" placeholder="Add an action…" style="flex:1;" />
        <button class="btn btn-ghost btn-small" type="button" data-act="add">Add</button>
      </div>
    </div>

    <div class="card" style="padding:12px; margin-top:12px;">
      <strong>Progress log</strong>
      <ul class="actionsList">
        ${prog.map((p, idx)=>`
          <li class="actionRow">
            <div style="flex:1;">
              <div class="small muted">${new Date(p.t).toLocaleString()}</div>
              <div>${escapeHtml(p.text)}</div>
            </div>
            <button class="btn btn-ghost btn-small" type="button" data-prog="del" data-idx="${idx}">Remove</button>
          </li>
        `).join("")}
      </ul>

      <label style="margin-top:10px;">Add entry
        <textarea data-prog="new" rows="2" placeholder="e.g. Spoken to reg, awaiting CT"></textarea>
      </label>
      <div class="row" style="justify-content:flex-end;">
        <button class="btn btn-ghost btn-small" type="button" data-prog="add">Add log</button>
      </div>
    </div>

    <div class="row" style="gap:10px; margin-top:12px; flex-wrap:wrap;">
      <button class="btn btn-ghost btn-small" type="button" data-status="hold">${item.hold?"Unhold":"Hold"}</button>
      <button class="btn btn-ghost btn-small" type="button" data-status="done">${item.done?"Mark open":"Mark done"}</button>
    </div>
  `;
}

function applyEditorSave(){
  if (!editorOpenId) return;
  const st = loadState();
  const item = (st.items||[]).find(x => x && x.id === editorOpenId);
  const body = document.getElementById("editorBody");
  if (!item || !body) return;

  item.urgency = body.querySelector('select[data-ed="urgency"]')?.value || item.urgency || "amber";
  item.summary = (body.querySelector('input[data-ed="summary"]')?.value || "").trim();
  item.includeHandover = !!body.querySelector('input[data-ed="includeHandover"]')?.checked;
  if (item.type === "bleep") item.calledBack = !!body.querySelector('input[data-ed="calledBack"]')?.checked;

  // tasks
  const taskInputs = [...body.querySelectorAll('input[data-task="text"]')];
  item.tasks = taskInputs.map(inp => {
    const idx = Number(inp.getAttribute("data-idx"));
    const text = (inp.value||"").trim();
    const done = !!body.querySelector(`input[data-task="toggle"][data-idx="${idx}"]`)?.checked;
    return text ? { text, done } : null;
  }).filter(Boolean);

  // actions
  const actInputs = [...body.querySelectorAll('input[data-act="text"]')];
  item.actionItems = actInputs.map(inp => {
    const idx = Number(inp.getAttribute("data-idx"));
    const text = (inp.value||"").trim();
    const done = !!body.querySelector(`input[data-act="toggle"][data-idx="${idx}"]`)?.checked;
    return text ? { text, done } : null;
  }).filter(Boolean);

  saveState(st);
  closeEditor();
  renderTop3();
  renderHandoverMini();
}

function initDashboard(){
  // Top buttons
  document.getElementById("openListBtn")?.addEventListener("click", ()=> location.href = "list.html");
  document.getElementById("addJobBtn")?.addEventListener("click", ()=> location.href = "add.html?tab=job");
  document.getElementById("addBleepBtn")?.addEventListener("click", ()=> location.href = "add.html?tab=bleep");
  document.getElementById("openHandoverBtn")?.addEventListener("click", ()=> location.href = "handover.html");
  document.getElementById("handoverBtnDash")?.addEventListener("click", ()=> location.href = "handover.html");
  document.getElementById("arrestBtn")?.addEventListener("click", ()=> location.href = "scribe.html");
  document.getElementById("sbarBtn")?.addEventListener("click", ()=> location.href = "sbar.html");
  document.getElementById("endShiftBtn")?.addEventListener("click", ()=> {
    if (confirm("End shift and wipe all local data?")) {
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
      location.reload();
    }
  });

  // Modal close
  document.addEventListener("click", (e)=>{
    const t = e.target;
    if (!(t instanceof HTMLElement)) return;
    if (t.getAttribute("data-modal") === "close") closeEditor();
  });
  document.getElementById("editorSaveBtn")?.addEventListener("click", applyEditorSave);

  // Dashboard card actions (Edit button)
  document.getElementById("top3")?.addEventListener("click", (e)=>{
    const el = e.target;
    if (!(el instanceof HTMLElement)) return;
    if (el.getAttribute("data-action") === "openEditor") {
      const id = el.getAttribute("data-id");
      if (id) openEditor(id);
    }
  });

  // Editor controls (add/remove rows)
  document.getElementById("editorBody")?.addEventListener("click", (e)=>{
    const el = e.target;
    if (!(el instanceof HTMLElement) || !editorOpenId) return;
    const st = loadState();
    const item = (st.items||[]).find(x => x && x.id === editorOpenId);
    if (!item) return;

    item.tasks = normTasks(item.tasks);
    item.actionItems = normActions(item.actionItems);
    item.progressLog = normProgress(item.progressLog);

    // task actions
    if (el.getAttribute("data-task") === "add") {
      const body = document.getElementById("editorBody");
      const t = (body?.querySelector('input[data-task="new"]')?.value || "").trim();
      if (!t) return;
      item.tasks.push({ text: t, done: false });
      saveState(st);
      openEditor(editorOpenId);
      return;
    }
    if (el.getAttribute("data-task") === "del") {
      const idx = Number(el.getAttribute("data-idx"));
      if (Number.isFinite(idx)) item.tasks.splice(idx,1);
      saveState(st);
      openEditor(editorOpenId);
      return;
    }

    // action actions
    if (el.getAttribute("data-act") === "add") {
      const body = document.getElementById("editorBody");
      const t = (body?.querySelector('input[data-act="new"]')?.value || "").trim();
      if (!t) return;
      item.actionItems.push({ text: t, done: false });
      saveState(st);
      openEditor(editorOpenId);
      return;
    }
    if (el.getAttribute("data-act") === "del") {
      const idx = Number(el.getAttribute("data-idx"));
      if (Number.isFinite(idx)) item.actionItems.splice(idx,1);
      saveState(st);
      openEditor(editorOpenId);
      return;
    }

    // progress
    if (el.getAttribute("data-prog") === "add") {
      const body = document.getElementById("editorBody");
      const note = (body?.querySelector('textarea[data-prog="new"]')?.value || "").trim();
      if (!note) return;
      item.progressLog.unshift({ t: Date.now(), text: note });
      saveState(st);
      openEditor(editorOpenId);
      return;
    }
    if (el.getAttribute("data-prog") === "del") {
      const idx = Number(el.getAttribute("data-idx"));
      if (Number.isFinite(idx)) item.progressLog.splice(idx,1);
      saveState(st);
      openEditor(editorOpenId);
      return;
    }

    // status
    if (el.getAttribute("data-status") === "hold") {
      item.hold = !item.hold;
      saveState(st);
      openEditor(editorOpenId);
      renderTop3();
      return;
    }
    if (el.getAttribute("data-status") === "done") {
      item.done = !item.done;
      saveState(st);
      openEditor(editorOpenId);
      renderTop3();
      return;
    }
  });

  // refresh hooks
  window.addEventListener("focus", ()=>{ renderTop3(); renderHandoverMini(); });
  document.addEventListener("visibilitychange", ()=>{
    if (document.visibilityState === "visible") { renderTop3(); renderHandoverMini(); }
  });
  window.addEventListener("storage", (e)=>{
    if (e.key === STORAGE_KEY) { renderTop3(); renderHandoverMini(); }
  });

  renderTop3();
  renderHandoverMini();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initDashboard);
} else {
  initDashboard();
}

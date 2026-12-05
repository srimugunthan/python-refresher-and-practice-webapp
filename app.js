(() => {
"use strict";
const $ = (id) => document.getElementById(id);
const TIMEOUT_MS = 10000;

// ---- safe storage -------------------------------------------------------
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

// ---- data ---------------------------------------------------------------
const chapters = window.CONTENT;
const flat = [];
chapters.forEach((c) => c.steps.forEach((s) => flat.push({ ...s, ch: c })));
const idx = Object.fromEntries(flat.map((s, i) => [s.id, i]));
let cur = idx[store.get("lastStep")] ?? 0;
const isDone = (id) => store.get("done:" + id) === "1";

// ---- editor -------------------------------------------------------------
const cm = CodeMirror($("cmWrap"), {
  mode: "python", lineNumbers: true, indentUnit: 4, tabSize: 4, indentWithTabs: false,
  autoCloseBrackets: true, lineWrapping: false,
  extraKeys: {
    "Ctrl-Enter": () => run(), "Cmd-Enter": () => run(),
    Tab: (c) => c.somethingSelected() ? c.indentSelection("add") : c.replaceSelection("    ", "end"),
  },
});
let saveTimer;
cm.on("change", () => {
  clearTimeout(saveTimer);
  const id = flat[cur].id, v = cm.getValue();
  saveTimer = setTimeout(() => v ? store.set("buffer:" + id, v) : store.del("buffer:" + id), 250);
  updateStdinBox();
});
function flushSave() {
  clearTimeout(saveTimer);
  const id = flat[cur].id, v = cm.getValue();
  v ? store.set("buffer:" + id, v) : store.del("buffer:" + id);
}

// ---- rendering ----------------------------------------------------------
marked.setOptions({ gfm: true, breaks: false, headerIds: false, mangle: false });

function render() {
  const s = flat[cur];
  $("crumb").innerHTML = `Ch ${s.ch.num} · ${esc(s.ch.title)} <span>›</span> ${esc(s.title)}`;
  const doneCount = flat.filter((x) => isDone(x.id)).length;
  $("progText").textContent = `${cur + 1}/${flat.length} · ${doneCount} done`;
  $("progFill").style.width = (100 * doneCount / flat.length) + "%";
  $("doneChk").checked = isDone(s.id);
  $("prevBtn").disabled = cur === 0;
  $("nextBtn").disabled = cur === flat.length - 1;

  const md = $("md");
  md.innerHTML = marked.parse(s.md);
  md.querySelectorAll("pre").forEach((pre) => {
    const code = pre.querySelector("code");
    if (!code) return;
    const isPy = /language-(python|py)\b/.test(code.className);
    if (isPy) {
      hljs.highlightElement(code);
      const b = document.createElement("button");
      b.className = "cp"; b.textContent = "Copy to editor";
      b.onclick = () => copyToEditor(code.textContent);
      pre.appendChild(b);
    }
  });
  const bar = $("stepBar");
  bar.innerHTML = (s.badge ? `<span class="badge">${esc(s.badge)}</span>` : "") +
    `<span class="sp"></span><button id="copyAll" title="Append every Python block of this step to the editor">Copy all code</button>`;
  $("copyAll").onclick = () => {
    const blocks = [...md.querySelectorAll("pre code")].filter((c) => /language-(python|py)\b/.test(c.className));
    copyToEditor(blocks.map((c) => c.textContent.replace(/\n$/, "")).join("\n\n") + "\n");
  };
  $("notes").scrollTop = 0;

  cm.setValue(store.get("buffer:" + s.id) || "");
  cm.clearHistory();
  clearOut();
  updateStdinBox();
  store.set("lastStep", s.id);
  highlightToc();
}
function esc(t) { return t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function copyToEditor(text) {
  const cur = cm.getValue();
  cm.setValue(cur.trim() ? cur.replace(/\s*$/, "\n\n") + text : text);
  setTab("editor"); cm.focus();
}
function go(i) {
  if (i < 0 || i >= flat.length) return;
  flushSave(); cur = i; render();
}

// ---- navigation ---------------------------------------------------------
$("prevBtn").onclick = () => go(cur - 1);
$("nextBtn").onclick = () => go(cur + 1);
$("doneChk").onchange = (e) => {
  e.target.checked ? store.set("done:" + flat[cur].id, "1") : store.del("done:" + flat[cur].id);
  render0();
};
function render0() { // refresh progress + toc ticks without touching editor
  const doneCount = flat.filter((x) => isDone(x.id)).length;
  $("progText").textContent = `${cur + 1}/${flat.length} · ${doneCount} done`;
  $("progFill").style.width = (100 * doneCount / flat.length) + "%";
  buildToc($("tocSearch").value);
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("toc").hidden) return closeToc();
  if (e.ctrlKey && e.key.toLowerCase() === "k") { e.preventDefault(); openToc(); }
  else if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); go(cur - 1); }
  else if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); go(cur + 1); }
});

// ---- TOC ----------------------------------------------------------------
const openCh = new Set();
function buildToc(filter = "") {
  const q = filter.trim().toLowerCase();
  const tree = $("tocTree");
  tree.innerHTML = "";
  chapters.forEach((c) => {
    const steps = c.steps.filter((s) => !q || s.title.toLowerCase().includes(q) || c.title.toLowerCase().includes(q));
    if (!steps.length) return;
    const open = q || openCh.has(c.num) || flat[cur].ch === c;
    const doneN = c.steps.filter((s) => isDone(s.id)).length;
    const h = document.createElement("div");
    h.className = "ch";
    h.innerHTML = `<span class="n">${open ? "▾" : "▸"}</span><span>${c.num} ${esc(c.title)}</span><span class="n" style="margin-left:auto">${doneN}/${c.steps.length}</span>`;
    h.onclick = () => { open && !q ? openCh.delete(c.num) : openCh.add(c.num); buildToc(filter); };
    tree.appendChild(h);
    if (open) {
      const box = document.createElement("div"); box.className = "steps";
      steps.forEach((s) => {
        const d = document.createElement("div");
        d.className = "st" + (flat[cur].id === s.id ? " cur" : "");
        d.dataset.id = s.id;
        d.innerHTML = `<span class="ck">${isDone(s.id) ? "✓" : ""}</span><span class="t">${esc(s.title)}</span>`;
        d.onclick = () => { go(idx[s.id]); closeToc(); };
        box.appendChild(d);
      });
      tree.appendChild(box);
    }
  });
}
function highlightToc() { if (!$("toc").hidden) buildToc($("tocSearch").value); }
function openToc() {
  $("toc").hidden = $("scrim").hidden = false;
  $("tocSearch").value = ""; buildToc();
  const c = $("tocTree").querySelector(".cur"); if (c) c.scrollIntoView({ block: "center" });
  $("tocSearch").focus();
}
function closeToc() { $("toc").hidden = $("scrim").hidden = true; }
$("tocBtn").onclick = openToc;
$("scrim").onclick = closeToc;
$("tocSearch").oninput = (e) => buildToc(e.target.value);

// ---- theme, tabs, split -------------------------------------------------
function applyTheme(t) { if (t) document.documentElement.dataset.theme = t; }
applyTheme(store.get("theme"));
$("themeBtn").onclick = () => {
  const dark = document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === "dark"
    : matchMedia("(prefers-color-scheme: dark)").matches;
  const t = dark ? "light" : "dark"; applyTheme(t); store.set("theme", t);
};
function setTab(t) {
  $("main").dataset.tab = t;
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  cm.refresh();
}
document.querySelectorAll("#tabs button").forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
(() => {
  const saved = parseFloat(store.get("splitPct"));
  if (saved) $("notes").style.flexBasis = saved + "%";
  let drag = false;
  $("split").onmousedown = (e) => { drag = true; e.preventDefault(); };
  addEventListener("mouseup", () => { if (drag) { drag = false; cm.refresh(); } });
  addEventListener("mousemove", (e) => {
    if (!drag) return;
    const r = $("main").getBoundingClientRect();
    const pct = Math.min(80, Math.max(20, 100 * (e.clientX - r.left) / r.width));
    $("notes").style.flexBasis = pct + "%"; store.set("splitPct", pct.toFixed(1));
  });
})();

// ---- Python worker ------------------------------------------------------
let worker = null, running = false, timer = null, t0 = 0, pyVersion = "", workerReady = false;
const workerURL = URL.createObjectURL(new Blob([$("workerSrc").textContent], { type: "text/javascript" }));
function startWorker() {
  workerReady = false;
  setStatus("Loading Python… (first load ~10 MB)");
  worker = new Worker(workerURL, { type: "module" });
  worker.onerror = (e) => { setStatus("Worker failed to load (offline / blocked CDN?)"); append(location.protocol === "file:"
    ? "Chrome blocks the Python worker for pages opened from disk (file://).\nServe the folder instead:\n  cd <this folder> && python3 -m http.server 8000\nthen open http://localhost:8000/\n"
    : "Could not start Pyodide: " + (e.message || "check network access to cdn.jsdelivr.net") + "\n", "e"); };
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.t === "ready") { workerReady = true; pyVersion = m.version; setStatus("Python " + pyVersion + " ready"); }
    else if (m.t === "out") append(m.s);
    else if (m.t === "err") append(m.s, "e");
    else if (m.t === "done") finish(m.failed);
  };
}
function setStatus(s) { $("status").textContent = s; }
function clearOut() { $("out").textContent = ""; }
function append(s, cls) {
  const sp = document.createElement("span");
  if (cls) sp.className = cls;
  sp.textContent = s; $("out").appendChild(sp); $("out").scrollTop = 1e9;
}
function updateStdinBox() { $("stdinWrap").hidden = !/\binput\s*\(/.test(cm.getValue()); }
function run() {
  if (running) return;
  const code = cm.getValue();
  if (!code.trim()) { clearOut(); append("(editor is empty)\n", "m"); return; }
  flushSave();
  clearOut();
  running = true; t0 = performance.now();
  $("runBtn").disabled = true; $("stopBtn").disabled = false;
  setStatus(workerReady ? "Running…" : "Waiting for Python to load…");
  timer = setTimeout(() => stop(true), TIMEOUT_MS + (workerReady ? 0 : 60000));
  worker.postMessage({ code, stdin: $("stdin").value });
}
function finish(failed) {
  if (!running) return;
  clearTimeout(timer); running = false;
  $("runBtn").disabled = false; $("stopBtn").disabled = true;
  setStatus(`${failed ? "Error" : "Finished"} in ${((performance.now() - t0) / 1000).toFixed(2)} s · Python ${pyVersion}`);
}
function stop(timedOut) {
  if (!running) return;
  clearTimeout(timer); running = false;
  worker.terminate();
  append(timedOut ? `\n[timed out after ${TIMEOUT_MS / 1000} s — run stopped]\n` : "\n[stopped]\n", "e");
  $("runBtn").disabled = false; $("stopBtn").disabled = true;
  startWorker();
}
$("runBtn").onclick = run;
$("stopBtn").onclick = () => stop(false);
$("resetBtn").onclick = () => { cm.setValue(""); clearOut(); store.del("buffer:" + flat[cur].id); cm.focus(); };

// ---- boot ---------------------------------------------------------------
startWorker();
render();
})();

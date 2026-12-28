/* 問卷共用元件（第二輪）：研究代碼、進度暫存與恢復、影片題、量表、資料紀錄與匯出。
   每個頁面先定義 APP = { exp, ns, prefix } 與 CONFIG（config.js），再呼叫 await openSession()。 */
const $ = (sel, el = document) => el.querySelector(sel);
const main = () => $("main");
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const nowISO = () => new Date().toISOString();

/* ---------- 儲存 ---------- */
const Store = {
  ok: true,
  get(k) { try { const v = localStorage.getItem(APP.ns + k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(APP.ns + k, JSON.stringify(v)); return true; } catch (e) { Store.ok = false; return false; } },
  del(k) { try { localStorage.removeItem(APP.ns + k); } catch (e) { /* 無法使用儲存空間 */ } },
};
/* ---------- 研究代碼：前綴＋8 碼隨機＋1 碼檢查碼；不含任何個人資訊 ---------- */
const ALPH = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const checkChar = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 1021; return ALPH[h % 32]; };
function newPid() { const b = new Uint8Array(8); crypto.getRandomValues(b); const s = APP.prefix + [...b].map(x => ALPH[x % 32]).join(""); return s + checkChar(s); }
const validPid = p => new RegExp(`^${APP.prefix}[0-9A-HJKMNP-TV-Z]{9}$`).test(p || "") && checkChar(p.slice(0, -1)) === p.slice(-1);

/* ---------- 工作階段 ----------
   做法：每一頁／每一題的結果以固定的 key 存檔。重新整理後，程式從頭執行一次，已存檔的步驟直接取回結果、不再顯示；
   亂數由存檔的種子產生，因此隨機分派、題序、左右位置都與中斷前相同。已寫入的資料列不會重寫。 */
const S = { pid: "", pidSource: "", rows: [], meta: {}, total: 1, done: 0, cursor: 0, st: null, key: "", halted: false, resumed: false };
let rngState = 1;
function rand() { rngState = (rngState + 0x6D2B79F5) | 0; let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const coin = () => rand() < 0.5;
const save = () => { if (S.st && !S.halted) Store.set(S.key, S.st); };
const doneList = pid => Store.get("done:" + pid) || [];
const forever = () => new Promise(() => {});

async function openSession() {
  const url = new URLSearchParams(location.search), given = (url.get("pid") || "").toUpperCase(), active = Store.get("active");
  const keyOf = pid => `s:${APP.exp}:${SURVEY_VERSION}:${typeof STIMULUS_VERSION === "string" ? STIMULUS_VERSION : ""}:${pid}`;
  let pid = "", src = "";
  if (given && validPid(given)) { pid = given; src = "url"; }
  else if (given) { [pid, src] = await askPid("網址中的研究代碼不正確，請重新輸入。"); }
  else if (active && validPid(active)) {
    const st = Store.get(keyOf(active)), act = await page(`<h1>要接續先前的作答嗎？</h1><p>這台電腦上有先前的作答紀錄${st ? (st.status === "complete" ? "，這一部分已經完成" : st.status === "stopped" ? "，這一部分已停止作答" : `，這一部分進行到一半（已完成 ${Object.keys(st.results).length} 個步驟）`) : ""}。</p>
      <div class="q">${radio("who", ["這是我，接續作答", "這不是我"])}</div>`, { validate: () => val("who") ? "" : "請選擇一項。", collect: () => val("who") });
    if (act.startsWith("這是我")) { pid = active; src = "storage"; }
  }
  if (!pid) {
    if (APP.first) { pid = newPid(); src = "generated"; }
    else [pid, src] = await askPid("");
  }
  S.pid = pid; S.pidSource = src; S.key = keyOf(pid); Store.set("active", pid);
  const need = { "1-2": "1-1", "1-3": "1-2" }[APP.exp];
  if (need && !doneList(pid).includes(need)) { S.halted = true; main().innerHTML = `<section class="sheet"><h1>請先完成前一部分</h1><p>三個部分要依順序作答。這台電腦上沒有完成${need === "1-1" ? "第一" : "第二"}部分的紀錄。</p><p><a class="btn" href="../${need === "1-1" ? "part1" : "part2"}/index.html">回到前一部分</a></p></section>`; await forever(); }
  // 同一份問卷同時只能在一個分頁作答
  if (navigator.locks) { const got = await new Promise(r => navigator.locks.request(APP.ns + S.key, { ifAvailable: true }, l => { r(!!l); return l ? forever() : null; })); if (!got) { S.halted = true; main().innerHTML = `<section class="sheet"><h1>問卷已在另一個分頁開啟</h1><p>請回到原本的分頁繼續作答。如果已關閉該分頁，請重新整理本頁。</p></section>`; await forever(); } }
  let st = Store.get(S.key);
  if (st && st.status === "stopped") { S.halted = true; stoppedPage(); await forever(); }
  if (!st) { const b = new Uint32Array(1); crypto.getRandomValues(b); st = { exp: APP.exp, pid, seed: b[0], created: nowISO(), pid_source: src, status: "active", results: {}, rows: [], starts: {}, opens: 0 }; }
  st.opens++; S.st = st; S.resumed = Object.keys(st.results).length > 0; rngState = st.seed | 0; S.rows = st.rows; save();
  if (!Store.ok) main().insertAdjacentHTML("afterbegin", "");
  stopButton();
}
async function askPid(err) {
  const r = await page(`<h1>找不到先前的紀錄</h1><p>這台電腦上找不到前面部分的紀錄。請用原本的電腦和瀏覽器，從首頁繼續作答。</p>
    <div class="q"><input type="text" id="pidin" class="txt" autocomplete="off" spellcheck="false" maxlength="12" aria-label="研究代碼"></div>${CONFIG.ALLOW_NO_PID ? `<div class="q">${checks("nopid", ["我沒有研究代碼（僅供測試）"])}</div>` : `<p class="note">還沒有開始的話，請<a href="../index.html">回到首頁</a>。如果研究人員給過您研究代碼，請填在上面。</p>`}`,
    { init: () => { if (err) $(".err").textContent = err; }, validate: () => vals("nopid").length || validPid($("#pidin").value.trim().toUpperCase()) ? "" : "代碼不正確，請檢查是否打錯。", collect: () => vals("nopid").length ? "" : $("#pidin").value.trim().toUpperCase() });
  return r ? [r, "manual"] : [newPid(), "generated_standalone"];
}
/* 執行一個步驟；已完成過就直接取回結果 */
async function ask(key, fn) {
  if (S.st && key in S.st.results) return S.st.results[key];
  const r = await fn(); if (S.halted) await forever();
  S.st.results[key] = r === undefined ? null : r; save(); return S.st.results[key];
}
function log(row) {
  if (S.cursor++ < S.rows.length) return;                    // 恢復進度時略過已寫入的列
  S.rows.push(Object.assign({ pid: S.pid, t: nowISO(), stimulus_version: typeof STIMULUS_VERSION === "string" ? STIMULUS_VERSION : "", survey_version: SURVEY_VERSION, mode: CONFIG.MODE, pid_source: S.st.pid_source, session_opens: S.st.opens }, S.meta, row)); save();
}
function step(n = 1) { S.done += n; const p = Math.min(100, Math.round(100 * S.done / S.total)); $("#pbar").style.width = p + "%"; $("#ptxt").textContent = p + "%"; }

/* ---------- 停止作答：刪除這一部分未完成的作答，並提供已完成部分的報酬登記 ---------- */
function stopButton() {
  if ($("#stopbtn") || S.st.status === "complete") return;
  $("header.bar").insertAdjacentHTML("beforeend", `<button class="stopbtn" id="stopbtn">停止作答</button><dialog id="stopdlg"><p><b>要停止作答嗎？</b></p><p>這一部分尚未完成的作答會刪除，不納入分析，也無法再接續。已經完成的部分不受影響。如果只是想休息，關閉網頁即可，下次會從中斷的地方接續。</p><div class="actions"><button class="btn" id="stopno">繼續作答</button><button class="btn ghost" id="stopyes">停止並刪除</button></div></dialog>`);
  $("#stopbtn").onclick = () => $("#stopdlg").showModal(); $("#stopno").onclick = () => $("#stopdlg").close();
  $("#stopyes").onclick = () => { $("#stopdlg").close(); const v = $("video"); if (v) { v.pause(); v.removeAttribute("src"); } Store.set(S.key, { exp: APP.exp, pid: S.pid, status: "stopped", stopped: nowISO(), results: {}, rows: [] }); S.halted = true; $("#stopbtn").remove(); stoppedPage(); };
}
function stoppedPage() { main().innerHTML = `<section class="sheet"><h1>您已停止作答</h1><p>這一部分未完成的作答已刪除。謝謝您的參與。</p><div id="sendbox"></div>${rewardHTML()}</section>`; if (doneList(S.pid).length) sendBox(); }
function endEarly(msg) { S.halted = true; Store.set(S.key, { exp: APP.exp, pid: S.pid, status: "stopped", stopped: nowISO(), reason: "screened_out", results: {}, rows: [] }); Store.del("mail:" + S.pid); const b = $("#stopbtn"); if (b) b.remove(); main().innerHTML = `<section class="sheet"><h1>問卷結束</h1><p>${msg}</p></section>`; return forever(); }

/* ---------- 報酬 ----------
   Gmail 只用來寄禮券：不寫進作答資料，送出時不帶研究代碼，存到另一份試算表。全部完成並送出後，從這台電腦刪除。 */
const topPart = pid => { let top = ""; for (const e of ["1-1", "1-2", "1-3"]) { if (!doneList(pid).includes(e)) break; top = e; } return top; };
function rewardHTML() {
  const top = topPart(S.pid); if (!top) return `<p>第一部分還沒有完成，因此沒有禮券可以寄送。</p>`;
  return `<p>${top === "1-3" ? "您可以領取" : "到目前為止，您可以領取"}新台幣 <b>${CONFIG.REWARD.amounts[top]} 元</b>電子禮券，會寄到您填寫的 Gmail。${top === "1-3" ? "" : "三個部分全部完成為 300 元。"}</p>`;
}
async function gmailPage() {
  if (Store.get("mail:" + S.pid) || (S.st.results.gmail)) return;
  await ask("gmail", () => page(`<h1>禮券寄送</h1><p>完成後，我們會用 Email 寄送電子禮券。請填寫您的 Gmail。</p>
    <div class="q"><div class="qt">Gmail</div><input type="email" id="gm" class="txt mail" autocomplete="email" spellcheck="false" placeholder="name@gmail.com" maxlength="80" aria-label="Gmail"></div>
    <div class="q"><div class="qt">請再輸入一次</div><input type="email" id="gm2" class="txt mail" autocomplete="off" spellcheck="false" maxlength="80" aria-label="再輸入一次 Gmail"></div>
    <p class="note">Gmail 只用來寄送禮券，與作答資料分開保存，無法互相對應，寄送後一個月內刪除。完成第一部分為 100 元，完成第一與第二部分為 200 元，全部完成為 300 元。</p>`,
    { init: () => { $("#gm2").onpaste = e => e.preventDefault(); }, validate: () => { const a = $("#gm").value.trim().toLowerCase(), b = $("#gm2").value.trim().toLowerCase(); return !/^[a-z0-9](\.?[a-z0-9+_-])*@gmail\.com$/.test(a) ? "請填寫正確的 Gmail，例如 name@gmail.com。" : a !== b ? "兩次輸入的 Gmail 不一樣。" : ""; },
      collect: () => { Store.set("mail:" + S.pid, $("#gm").value.trim().toLowerCase()); return "ok"; } }));
}

/* ---------- 作答品質 ---------- */
const Q = CONFIG.QUALITY, FAST_MSG = "填答速度太快，請仔細回答。", SAME_MSG = "您連續多題都選了相同的答案，請看清楚每一題，再重新回答。";
function notice(msg, btn = "重新回答") { return new Promise(r => { const d = document.createElement("dialog"); d.id = "qdlg"; d.innerHTML = `<p><b>${msg}</b></p><p>剛才的回答不計入，請重新填寫。答案沒有好壞之分，請依您自己的判斷回答。</p><div class="actions"><button class="btn" id="qok">${btn}</button></div>`; d.addEventListener("cancel", e => e.preventDefault()); document.body.append(d); d.showModal(); $("#qok").onclick = () => { d.close(); d.remove(); r(); }; }); }
/* 題目內的速度檢查：太快就清掉答案、重新計時。gate() 回傳 true 表示可以收下 */
function speedGate(minMs, clock, reset) {
  const g = { retries: 0, first: "", firstMs: "" };
  g.pass = async answer => { const ms = clock(); if (!Q.ON || ms >= minMs || g.retries >= Q.MAX_RETRY) { g.stillFast = ms < minMs ? 1 : 0; return true; } if (!g.retries) { g.first = answer; g.firstMs = ms; } g.retries++; await notice(FAST_MSG); reset(); return false; };
  g.row = () => ({ fast_retries: g.retries, fast_first_choice: g.first, fast_first_ms: g.firstMs, still_fast: g.stillFast || 0, valid: 1 });
  return g;
}
/* 連續 n 題答案相同時，把這幾題標成無效並重答。items：[{ index 資料列, sig 答案, ms, redo() }]，每個區塊最多一次 */
async function sameCheck(key, hist, n, rule) {
  if (!Q.ON || hist.length < n || hist.redone) return; const run = hist.slice(-n);
  if (!run.every(x => x.sig === run[0].sig) || !rule(run)) return;
  hist.redone = true; await ask("same_" + key, () => notice(SAME_MSG)); run.forEach(x => { S.rows[x.index].valid = 0; S.rows[x.index].invalid_reason = "same_run"; }); save();
  for (const x of run) await x.redo();
  hist.length = 0;
}

/* ---------- 一般頁面與題型 ---------- */
function page(html, { btn = "繼續", questions = 0, validate = null, collect = null, init = null, wide = false } = {}) {
  return new Promise(res => {
    if (S.halted) return;
    main().innerHTML = `<section class="sheet${wide ? " wide" : ""}">${html}<div class="err" role="alert"></div><div class="actions"><button class="btn" id="go">${btn}</button></div></section>`;
    window.scrollTo(0, 0); init && init(); let t0 = performance.now(), tries = 0;
    $("#go").onclick = async () => { const e = validate ? validate() : ""; if (e) { $(".err").textContent = e; return; }
      if (questions && Q.ON && tries < Q.MAX_RETRY && performance.now() - t0 < questions * Q.PAGE_MS_PER_Q) { tries++; S.st.fastPages = (S.st.fastPages || 0) + 1; save(); await notice(FAST_MSG); document.querySelectorAll("main input").forEach(i => { if (/radio|checkbox/.test(i.type)) i.checked = false; }); document.querySelectorAll("main .slider").forEach(s => { s.value = null; s.classList.remove("set"); }); window.scrollTo(0, 0); t0 = performance.now(); return; } $("#go").disabled = true; res(collect ? collect() : null); };
    const h = $("h1"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  });
}
const radio = (name, opts, col = false) => `<div class="opts${col ? " col" : ""}" role="radiogroup">` + opts.map(o => `<label><input type="radio" name="${name}" value="${esc(o)}">${esc(o)}</label>`).join("") + `</div>`;
const checks = (name, opts) => `<div class="opts col">` + opts.map(o => `<label><input type="checkbox" name="${name}" value="${esc(o)}">${esc(o)}</label>`).join("") + `</div>`;
const val = name => { const e = $(`input[name="${name}"]:checked`); return e ? e.value : null; };
const vals = name => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(e => e.value);
function scale(name, n, lo, hi) {
  let c = ""; for (let i = 1; i <= n; i++) c += `<label><input type="radio" name="${name}" value="${i}">${i}</label>`;
  return `<div class="scale"><div class="cells" role="radiogroup">${c}</div><div class="ends"><span>1 = ${lo}</span><span>${n} = ${hi}</span></div></div>`;
}
/* 0–100 滑桿：預設不顯示把手，必須點擊或拖動才有數值 */
function sliderHTML(id, lo, hi) {
  return `<div class="slider" id="${id}" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="100" aria-label="0 到 100">
    <div class="track"><div class="thumb"></div></div>
    <div class="ends"><span>0 = ${lo}</span><span>100 = ${hi}</span></div>
    <div class="val" aria-live="polite">請在橫條上點選</div></div>`;
}
function sliderInit(id, onChange) {
  const el = document.getElementById(id), tr = $(".track", el), th = $(".thumb", el), out = $(".val", el);
  el.value = null;
  const set = v => { v = Math.max(0, Math.min(100, Math.round(v))); el.value = v; el.classList.add("set"); th.style.left = v + "%"; out.textContent = v; el.setAttribute("aria-valuenow", v); onChange && onChange(v); };
  const at = e => { const r = tr.getBoundingClientRect(); set(100 * (e.clientX - r.left) / r.width); };
  tr.addEventListener("pointerdown", e => { tr.setPointerCapture(e.pointerId); at(e); tr.onpointermove = at; });
  tr.addEventListener("pointerup", () => { tr.onpointermove = null; });
  el.addEventListener("keydown", e => { const d = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key]; if (d) { e.preventDefault(); set((el.value == null ? 50 : el.value) + d); } });
  return el;
}
/* 記錄一段時間內的失焦與切換視窗 */
function watchFocus() {
  let losses = 0, hidden = 0, since = document.hidden ? performance.now() : null; const b = () => losses++, v = () => { if (document.hidden) since = performance.now(); else if (since != null) { hidden += performance.now() - since; since = null; } };
  window.addEventListener("blur", b); document.addEventListener("visibilitychange", v);
  return () => { window.removeEventListener("blur", b); document.removeEventListener("visibilitychange", v); return { focus_losses: losses, hidden_ms: Math.round(hidden + (since != null ? performance.now() - since : 0)) }; };
}

/* ---------- 影片題 ----------
   完整播放一次之後才開放作答。載入失敗：自動重試，仍失敗則由參與者按「重新載入」。
   播放中切換視窗：暫停，回來後從頭重播。沒看完影片的題目不會記成正常完成。
   trial_status：complete 正常完成｜video_failed 影片無法播放、未作答｜static_fallback 改看靜態畫面（預設關閉）。 */
function videoTrial({ key, src, still, kicker = "", panelWait = "影片播放中，播放結束後才能作答。", build, layout = "", hideAfter = false, allowSkip = false }) {
  return new Promise(res => {
    if (S.halted) return;
    S.st.starts[key] = (S.st.starts[key] || 0) + 1; save();
    main().innerHTML = `<section class="sheet wide"><div class="stage ${layout}"><div class="screen"><video muted playsinline preload="auto" disablepictureinpicture></video><div class="veil">影片載入中…</div></div>
      <div class="panel wait"><div class="kicker">${kicker}</div><div>${panelWait}</div></div></div></section>`;
    window.scrollTo(0, 0);
    const v = $("video"), veil = $(".veil"), panel = $(".panel"), scr = $(".screen"), stopWatch = watchFocus();
    let opened = false, tPlay = null, stalls = 0, errors = 0, replays = 0, timer = null, playing = false, waitT = null;
    const alive = () => !S.halted && document.contains(v), veilHTML = h => { veil.style.display = "flex"; veil.innerHTML = h; };
    v.addEventListener("contextmenu", e => e.preventDefault());
    const rec = status => Object.assign({ video: src.split("/").pop(), video_ended: status === "complete" ? 1 : 0, trial_status: status, video_play_ms: tPlay == null ? "" : Math.round(S.tEnd - tPlay), video_dur_ms: isFinite(v.duration) ? Math.round(v.duration * 1000) : "", video_stalls: stalls, video_replays: replays, video_load_errors: errors, video_starts: S.st.starts[key] });
    const finish = (status, row) => { document.removeEventListener("visibilitychange", onVis); res(Object.assign(rec(status), stopWatch(), row)); };
    const open = status => {
      if (opened || !alive()) return; opened = true; playing = false; S.tEnd = performance.now(); clearTimeout(timer);
      if (hideAfter) { veilHTML("影片已結束，請依記憶作答"); v.style.visibility = "hidden"; }
      else { veil.style.display = "none"; if (still) { const im = new Image(); im.alt = "影片最後一格畫面"; im.onload = () => scr.appendChild(im); im.src = still; } }
      panel.classList.remove("wait"); panel.innerHTML = `<div class="kicker">${kicker}</div>`;
      const t0 = performance.now(), shown = nowISO(); build(panel, row => finish(status, Object.assign({ response_shown_at: shown }, row)), () => Math.round(performance.now() - t0), veil);
    };
    const load = () => { if (!alive()) return; clearTimeout(timer); tPlay = null; playing = false; veilHTML("影片載入中…"); v.src = src; v.load(); timer = setTimeout(() => fail("timeout"), CONFIG.LOAD_TIMEOUT_MS); };
    const fail = why => {
      if (!alive() || opened) return; clearTimeout(timer); errors++; v.removeAttribute("src");
      if (errors % (CONFIG.AUTO_RETRY + 1)) { veilHTML("影片載入失敗，正在重試…"); timer = setTimeout(load, 700); return; }
      veilHTML(`<div class="vbox"><p><b>影片無法播放</b></p><p>請確認網路連線後重新載入。您的進度已儲存，也可以關閉網頁，稍後再接續。</p><div class="actions"><button class="btn" id="reload">重新載入影片</button>${CONFIG.STATIC_FALLBACK && still ? `<button class="btn ghost" id="fallback">改看靜態畫面</button>` : ""}${allowSkip ? `<button class="btn ghost" id="skip">略過這一題</button>` : ""}</div></div>`);
      $("#reload").onclick = load; const f = $("#fallback"), s = $("#skip"); if (f) f.onclick = () => { S.tEnd = performance.now(); open("static_fallback"); }; if (s) s.onclick = () => { S.tEnd = performance.now(); finish("video_failed", {}); };
    };
    const start = () => { if (!alive() || opened) return; veil.style.display = "none"; const p = v.play(); if (p && p.catch) p.catch(() => { if (!alive() || opened || !v.src) return; veilHTML('<button class="btn" id="manual">播放影片</button>'); $("#manual").onclick = start; }); };
    const onVis = () => { if (document.hidden && playing && !opened) { playing = false; v.pause(); replays++; veilHTML('<div class="vbox"><p>您剛才離開了這個頁面，影片會從頭播放。</p><button class="btn" id="replay">重新播放</button></div>'); $("#replay").onclick = () => { v.currentTime = 0; tPlay = null; start(); }; } };
    document.addEventListener("visibilitychange", onVis);
    v.addEventListener("playing", () => { clearTimeout(waitT); playing = true; if (tPlay == null) tPlay = performance.now(); });
    v.addEventListener("waiting", () => { if (tPlay != null && !v.ended) { stalls++; clearTimeout(waitT); waitT = setTimeout(() => { if (alive() && !opened && v.readyState < 3) fail("stall"); }, CONFIG.LOAD_TIMEOUT_MS); } });
    v.addEventListener("canplaythrough", () => { clearTimeout(timer); if (tPlay != null || playing || opened) return; if (!document.hidden) start(); else { veilHTML('<button class="btn" id="manual">播放影片</button>'); $("#manual").onclick = start; } });
    v.addEventListener("ended", () => { if (tPlay == null) return; open("complete"); });
    v.addEventListener("error", () => { if (v.getAttribute("src")) fail("error"); });
    load();
  });
}

/* ---------- 匯出：長格式 CSV ---------- */
function toCSV() {
  const cols = [...new Set(S.rows.flatMap(r => Object.keys(r)))];
  const q = v => v == null ? "" : /[",\n\r]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
  return "\ufeff" + cols.join(",") + "\n" + S.rows.map(r => cols.map(c => q(r[c])).join(",")).join("\n");
}
async function exportPage(title, bodyHTML) {
  log({ kind: "quality", item_id: "fast_pages", value: S.st.fastPages || 0 });
  if (S.st.status !== "complete") { S.st.status = "complete"; S.st.completed = nowISO(); save(); const d = doneList(S.pid); if (!d.includes(APP.exp)) { d.push(APP.exp); Store.set("done:" + S.pid, d); } }
  const b = $("#stopbtn"); if (b) b.remove(); $("#pbar").style.width = "100%"; $("#ptxt").textContent = "100%";
  main().innerHTML = `<section class="sheet"><h1>${title}</h1><div id="sendbox"></div>${bodyHTML()}</section>`;
  sendBox();
}

/* ---------- 備份檔（回傳失敗時使用）----------
   把已完成各部分的作答紀錄壓縮成一段文字。格式：EV1.<base64url(deflate-raw(JSON))>.<CRC-32>
   未完成的部分不會放進去。解碼程式：tools/decode.py */
const crc32 = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return (~c >>> 0).toString(16).padStart(8, "0"); };
const b64u = b => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
function completedParts(pid) {
  const out = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i), m = k.startsWith(APP.ns + "s:") && k.endsWith(":" + pid) && /s:(1-[123]):/.exec(k); if (!m) continue; const st = JSON.parse(localStorage[k]); if (st.status === "complete") out[m[1]] = st; }
  return out;
}
async function makeCode(pid) {
  const parts = completedParts(pid), pack = { v: 1, pid, made: nowISO(), scr: [screen.width, screen.height, innerWidth, innerHeight, devicePixelRatio], parts: {} };
  for (const e of Object.keys(parts).sort()) {
    const st = parts[e], cols = [...new Set(st.rows.flatMap(r => Object.keys(r)))];
    const con = {}, vary = {};                                     // 整欄同值的只存一次；其餘以欄為單位儲存，壓縮率較高
    for (const c of cols) { const v = st.rows.map(r => r[c] === undefined ? null : r[c]); if (v.every(x => x === v[0])) con[c] = v[0]; else vary[c] = v; }
    pack.parts[e] = { n: st.rows.length, seed: st.seed, created: st.created, completed: st.completed, order: cols, con, vary };
  }
  const raw = new TextEncoder().encode(JSON.stringify(pack)); let body = raw, tag = "EV0";
  if (typeof CompressionStream === "function") try { body = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); tag = "EV1"; } catch (e) { body = raw; tag = "EV0"; }
  return `${tag}.${b64u(body)}.${crc32(raw)}`;
}
/* ---------- 回傳 ----------
   每做完一個部分就送出一次；沒送成功的部分留在瀏覽器，下次開啟任何一頁結束畫面時自動補送。伺服器端同一人同一部分只收一次。 */
async function sendPart(pid, e, st) {
  const cols = [...new Set(st.rows.flatMap(r => Object.keys(r)))], body = JSON.stringify({ pid, part: e, cols, rows: st.rows.map(r => cols.map(c => r[c] === undefined ? "" : r[c])) });
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 40000);
  try { const r = await fetch(CONFIG.SUBMIT_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body, signal: ctl.signal }), j = await r.json(); return j.ok === true; } catch (x) { return false; } finally { clearTimeout(t); }
}
async function sendAll(pid) {
  if (!CONFIG.SUBMIT_URL) return false;
  const parts = completedParts(pid), sent = Store.get("sent:" + pid) || []; let ok = true;
  for (const e of Object.keys(parts).sort()) { if (sent.includes(e)) continue; let good = false; for (let k = 0; k < 3 && !good; k++) { if (k) await new Promise(r => setTimeout(r, 1500 * k)); good = await sendPart(pid, e, parts[e]); } if (good) { sent.push(e); Store.set("sent:" + pid, sent); } else ok = false; }
  const mail = Store.get("mail:" + pid), top = topPart(pid), amt = top ? CONFIG.REWARD.amounts[top] : 0;
  if (ok && mail && amt && Store.get("rsent:" + pid) !== amt) { let good = false; try { const r = await fetch(CONFIG.SUBMIT_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ type: "reward", email: mail, amount: amt }) }); good = (await r.json()).ok === true; } catch (x) { good = false; } if (good) { Store.set("rsent:" + pid, amt); if (top === "1-3") Store.del("mail:" + pid); } else ok = false; }
  return ok;
}
async function sendBox() {
  const el = $("#sendbox"); if (!el) return; const nx = $("#nextexp"); if (nx) nx.style.visibility = "hidden";
  el.innerHTML = `<p class="note" id="sendmsg" role="status">正在送出您的作答，請不要關閉本頁…</p>`;
  const warn = e => { e.preventDefault(); }; window.addEventListener("beforeunload", warn);
  const ok = await sendAll(S.pid); window.removeEventListener("beforeunload", warn); if (nx) nx.style.visibility = "";
  if (ok) { el.innerHTML = `<p class="fb ok" id="sendmsg" role="status">已收到您的作答。</p>`; return; }
  el.innerHTML = `<div class="warnbox" id="sendmsg" role="alert"><p><b>作答還沒有送出</b></p><p>作答已存在這台電腦，沒有遺失。請確認網路後按「重新送出」。${nx ? "也可以先繼續下一部分，完成時會自動補送。" : ""}如果一直無法送出，請下載備份檔，寄給研究人員（anthonylee1012@gmail.com）。</p><div class="actions"><button class="btn" id="resend">重新送出</button><button class="btn ghost" id="savecode">下載備份檔</button></div></div>`;
  $("#resend").onclick = sendBox;
  $("#savecode").onclick = async () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([await makeCode(S.pid)], { type: "text/plain" })); a.download = `作答備份_${S.pid}.txt`; a.click(); };
}

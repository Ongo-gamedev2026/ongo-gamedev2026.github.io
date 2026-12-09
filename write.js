/* 작성하기 페이지
   학생 저장소의 md 문서를 입력칸이 있는 양식으로 보여 주고,
   저장하면 GitHub에 커밋, 제출하면 weekN-vN 릴리스를 만들어요.
   열쇠(fine-grained 토큰)는 학생 저장소 하나에만 쓸 수 있는 것을 사용해요. */
(function(){
const API = "https://api.github.com";
const W = { segs:[], dirty:false, sha:null, st:null, w:null, doc:null, busy:false };

/* ---------- 열쇠(토큰) ---------- */
const keyName = repo => "ghkey:" + repo;
function stuKey(repo){
  try{ return sessionStorage.getItem(keyName(repo)) || localStorage.getItem(keyName(repo)) || ""; }catch(_){ return ""; }
}
/* 👩‍🏫 선생님 열쇠: 모든 학생 저장소에 쓸 수 있는 토큰. 학생 열쇠가 없을 때 대신 써요. */
const T_KEY = "ghkey:__teacher";
function teacherKey(){ try{ return sessionStorage.getItem(T_KEY) || localStorage.getItem(T_KEY) || ""; }catch(_){ return ""; } }
const isTeacher = () => !!teacherKey();
function getKey(repo){ return stuKey(repo) || teacherKey(); }
function setKey(repo, k, remember){
  try{ sessionStorage.setItem(keyName(repo), k); if(remember) localStorage.setItem(keyName(repo), k); }catch(_){}
}
function clearKey(repo){
  try{
    if(!stuKey(repo)){ sessionStorage.removeItem(T_KEY); localStorage.removeItem(T_KEY); }   // 선생님 열쇠로 들어와 있었으면 그것을 빼요
    sessionStorage.removeItem(keyName(repo)); localStorage.removeItem(keyName(repo));
  }catch(_){}
}
async function connectTeacher(input, remember){
  const k = input.trim(); if(!/^github_pat_|^ghp_/.test(k)) throw new Error("GitHub 토큰(github_pat_… 또는 ghp_…)을 넣어 주세요.");
  const repos = S.students.slice(0, 2).map(x => x.repo);
  for(const repo of repos){
    let r; try{ r = await fetch(`${API}/repos/${S.cfg.org}/${repo}`, { headers:{ Authorization:"Bearer " + k, Accept:"application/vnd.github+json" }, cache:"no-store" }); }
    catch(_){ throw new Error("확인하지 못했어요. 인터넷 연결을 확인해 주세요."); }
    if(r.status === 401) throw new Error("토큰이 맞지 않거나 기간이 끝났어요.");
    if(!r.ok) throw new Error(`이 토큰으로는 ${repo} 저장소에 들어갈 수 없어요. 모든 학생 저장소 권한이 있는 토큰인지 확인해 주세요.`);
    const j = await r.json(); if(j.permissions && !j.permissions.push) throw new Error("이 토큰에는 쓰기 권한이 없어요. Contents 읽기·쓰기 권한을 주세요.");
  }
  try{ sessionStorage.setItem(T_KEY, k); if(remember) localStorage.setItem(T_KEY, k); }catch(_){}
}
/* 학생 코드(XXXX-XXXX)로 keys.json의 잠긴 열쇠를 풀어요 */
const b64bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
async function codeToKey(repo, code){
  const c = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const r = await fetch("keys.json?t=" + Date.now()); if(!r.ok) throw new Error("열쇠 목록을 불러오지 못했어요.");
  const j = await r.json(), e = j.keys && j.keys[repo];
  if(!e) throw new Error("이 작업실에는 아직 열쇠가 없어요. 선생님께 알려 주세요.");
  try{
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(c), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({ name:"PBKDF2", salt:b64bytes(e.salt), iterations:j.iter || 300000, hash:"SHA-256" }, base, { name:"AES-GCM", length:256 }, false, ["decrypt"]);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name:"AES-GCM", iv:b64bytes(e.iv) }, key, b64bytes(e.ct)));
  }catch(_){ throw new Error("코드가 맞지 않아요. 내 작업실이 맞는지, 코드를 정확히 넣었는지 확인해 주세요."); }
}
/* 코드나 열쇠를 받아 확인하고 저장해요. 성공하면 true, 실패하면 오류 문장을 던져요 */
async function connect(repo, input, remember){
  let k = input.trim(); if(!k) throw new Error("코드를 넣어 주세요.");
  if(!/^github_pat_|^ghp_/.test(k)) k = await codeToKey(repo, k);
  let r;
  try{ r = await fetch(`${API}/repos/${S.cfg.org}/${repo}`, { headers:{ Authorization:"Bearer " + k, Accept:"application/vnd.github+json" }, cache:"no-store" }); }
  catch(_){ throw new Error("확인하지 못했어요. 인터넷 연결을 확인해 주세요."); }
  if(r.status === 401) throw new Error("열쇠 기간이 끝났거나 지워졌어요. 선생님께 알려 주세요.");
  if(r.status === 404) throw new Error("이 열쇠로는 이 저장소에 들어갈 수 없어요.");
  if(!r.ok) throw new Error("확인하지 못했어요. 잠시 뒤 다시 해 주세요.");
  setKey(repo, k, remember); return true;
}

async function gh(path, opt = {}){
  const k = getKey(W.st.repo);
  const headers = { Accept:"application/vnd.github+json", "X-GitHub-Api-Version":"2022-11-28", ...(opt.headers||{}) };
  if(k) headers.Authorization = "Bearer " + k;
  return fetch(API + path, { ...opt, headers, cache:"no-store" });
}
const repoPath = () => `/repos/${S.cfg.org}/${W.st.repo}`;

/* ---------- base64 (UTF-8) ---------- */
function b64enc(str){
  const bytes = new TextEncoder().encode(str); let bin = "";
  for(let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64dec(b64){
  const bin = atob(b64.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}

/* ---------- md → 조각 ---------- */
const isBlockStart = l => /^(#|>|\||[-*] |[-*]$|```|---|<|\d+\. )/.test(l);
const escLead = l => isBlockStart(l) ? "\\" + l : l;
const unescLead = l => l.replace(/^\\(?=[#>|\-*`<\d])/, "");
const PH = /^\((예[:：]\s*)?[^()]*\)$|^\d{4}\. ?\d{1,2}\. ?__$/;   // (이름), (예: 벽돌깨기), 2026. 10. __ 같은 자리표시
const reChk = /^(\s*[-*] )\[( |x|X)\][ ]?(.*)$/;
const reLabel = /^([-*] )(?!\[[ xX]\])((?:(?![:：]).){1,40}[:：])[ ]?(.*)$/;

function splitRow(line){
  let s = line.trim().replace(/^\|/, "").replace(/\|\s*$/, "");
  const cells = []; let cur = "";
  for(let i = 0; i < s.length; i++){
    if(s[i] === "\\" && s[i+1] === "|"){ cur += "\\|"; i++; continue; }
    if(s[i] === "|"){ cells.push(cur.trim()); cur = ""; continue; }
    cur += s[i];
  }
  cells.push(cur.trim()); return cells;
}
const cellToVal = c => c.replace(/<br\s*\/?>/gi, "\n").replace(/\\\|/g, "|");
const valToCell = v => v.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");

function parseTable(lines){
  const head = splitRow(lines[0]);
  const exCols = head.map(h => /예시/.test(h));
  const rows = lines.slice(2).map(l => {
    const raw = splitRow(l); while(raw.length < head.length) raw.push("");
    const exRow = /^예\s*[:：]/.test(raw[0]);
    return raw.slice(0, head.length).map((c, ci) => {
      const ro = exRow || exCols[ci] || /\*\*/.test(c);
      if(ro) return { ro:true, text:c };
      const v = cellToVal(c);
      return PH.test(v.trim()) ? { ro:false, ph:v.trim(), val:"" } : { ro:false, ph:"", val:v };
    });
  });
  const last = rows[rows.length-1];
  return { t:"table", headLine:lines[0], sepLine:lines[1], head, rows, canAdd: !!last && last.every(c => !c.ro) };
}

function isFree(l){
  if(!/^[-*]( |$)/.test(l)) return false;
  const c = l.match(reChk); if(c) return !c[3].trim();
  return !reLabel.test(l);
}
const freeText = l => unescLead(l.replace(/^[-*] ?/, "").replace(/^\[[ xX]\] ?/, "")).trim();

/* 💬 선생님 코멘트: "> 💬 **선생님 코멘트** (11/10): 내용" 줄로 문서 안에 저장해요 */
const RE_CMT = /^>\s*💬\s*\*\*선생님 코멘트\*\*\s*(?:\(([^)]*)\))?\s*[:：]?\s*(.*)$/;
const CMT_WEEKS = [3];          // 선생님 모드에서 코멘트 달기 버튼이 나오는 주차
const RE_SEC = /^(##\s|###\s+\d-\d)/;   // 코멘트를 달 수 있는 칸 제목
function parseMd(md){
  const L = md.replace(/\r\n/g, "\n").split("\n");
  const segs = []; let raw = [];
  const flush = () => { if(raw.length){ segs.push({ t:"raw", lines:raw }); raw = []; } };
  let i = 0;
  while(i < L.length){
    const l = L[i]; let m;
    if((m = l.match(RE_CMT))){
      const vals = [m[2]]; let j = i + 1;
      while(j < L.length && /^>/.test(L[j]) && !RE_CMT.test(L[j])){ vals.push(L[j].replace(/^>\s?/, "")); j++; }
      flush(); segs.push({ t:"cmt", date:m[1] || "", val: vals.map(v => v.replace(/\s+$/, "")).join("\n").trim() });
      i = j; continue;
    }
    if(/^```/.test(l)){
      let j = i + 1; while(j < L.length && !/^```\s*$/.test(L[j])) j++;
      const body = L.slice(i + 1, j).join("\n");
      flush(); segs.push({ t:"code", open:l, close:"```", ph: PH.test(body.trim()) ? body.trim() : "", val: PH.test(body.trim()) ? "" : body });
      i = j + 1; continue;
    }
    if(/^\|/.test(l) && i + 1 < L.length && /^\|[\s:|-]+\|?\s*$/.test(L[i+1])){
      let j = i + 2; while(j < L.length && /^\|/.test(L[j])) j++;
      flush(); segs.push(parseTable(L.slice(i, j))); i = j; continue;
    }
    if((m = l.match(/^(\*\*[^*\n]+?[:：]\*\*)[ ]?(.*)$/) || l.match(/^(답\s*[:：])[ ]?(.*)$/))){
      const vals = [m[2]]; let j = i + 1;
      while(j < L.length && L[j].trim() && !isBlockStart(L[j])){ vals.push(L[j]); j++; }
      flush(); segs.push({ t:"ans", label:m[1], val: vals.map(v => unescLead(v.replace(/\s+$/, ""))).join("\n").trim() });
      i = j; continue;
    }
    if((m = l.match(reChk)) && m[3].trim()){ flush(); segs.push({ t:"chk", pre:m[1], on:m[2] !== " ", text:m[3] }); i++; continue; }
    if((m = l.match(reLabel))){ flush(); segs.push({ t:"field", pre:m[1], label:m[2], val:m[3].trim() }); i++; continue; }
    if(isFree(l)){
      const items = []; let j = i;
      while(j < L.length && isFree(L[j])){ items.push(freeText(L[j])); j++; }
      flush(); segs.push({ t:"list", val: items.filter(Boolean).join("\n") }); i = j; continue;
    }
    raw.push(l); i++;
  }
  flush(); return segs;
}

/* ---------- 조각 → md ---------- */
function toMd(){
  const out = []; let gap = false;
  for(const s of W.segs){
    if(gap){ const first = s.t === "raw" ? (s.lines[0] || "") : "x"; if(first.trim() && s.t !== "cmt") out.push(""); gap = false; }
    if(s.t === "cmt"){
      const lines = s.val.split("\n").map(x => x.trim()).filter(Boolean); if(!lines.length) continue;
      if(out.length && out[out.length - 1].trim()) out.push("");   // 빈 줄로 띄워야 다른 인용문과 합쳐지지 않아요
      lines.forEach((x, k) => out.push((k ? "> " : `> 💬 **선생님 코멘트**${s.date ? ` (${s.date})` : ""}: `) + x + (k < lines.length - 1 ? "  " : "")));
      gap = true; continue;
    }
    if(s.t === "raw") out.push(...s.lines);
    else if(s.t === "code") out.push(s.open, (s.val.replace(/\s+$/, "") || s.ph), s.close);
    else if(s.t === "table"){
      out.push(s.headLine, s.sepLine);
      s.rows.forEach(r => out.push("| " + r.map(c => c.ro ? c.text : (valToCell(c.val.trim()) || c.ph)).join(" | ") + " |"));
    }
    else if(s.t === "ans"){
      const lines = s.val.split("\n").map(x => x.trim()).filter(Boolean);
      out.push(lines.length ? [s.label + " " + lines[0], ...lines.slice(1).map(escLead)].join("  \n") : s.label);
    }
    else if(s.t === "chk") out.push(`${s.pre}[${s.on ? "x" : " "}] ${s.text}`);
    else if(s.t === "field") out.push(s.pre + s.label + (s.val.trim() ? " " + s.val.replace(/\s*\n\s*/g, " ").trim() : ""));
    else if(s.t === "list"){
      const items = s.val.split("\n").map(x => x.trim()).filter(Boolean);
      out.push(...(items.length ? items.map(x => "- " + x) : ["- "]));
    }
  }
  return out.join("\n");
}

/* ---------- 화면 ---------- */
const mdHtml = t => DOMPurify.sanitize(marked.parse(t, { gfm:true, breaks:true }));
const inl = t => DOMPurify.sanitize(marked.parseInline(t, { gfm:true }));
function grow(el){ el.style.height = "auto"; el.style.height = (el.scrollHeight + 2) + "px"; }
function ta(val, ph, cls, onIn){
  const el = document.createElement("textarea");
  el.className = cls; el.rows = 1; el.value = val; el.placeholder = ph || "";
  el.addEventListener("input", () => { onIn(el.value); grow(el); markDirty(); });
  requestAnimationFrame(() => grow(el));
  return el;
}

const cmtDate = () => { const d = new Date(); return `${d.getMonth() + 1}/${d.getDate()}`; };
const canComment = () => isTeacher() && W.w && CMT_WEEKS.includes(W.w.week);
/* 칸 제목(## …, ### 5-1 …) 앞에서 raw 조각을 나눠, 코멘트를 칸 끝에 넣을 수 있게 해요 (md 내용은 그대로) */
function splitSections(){
  const out = [];
  W.segs.forEach(s => {
    if(s.t !== "raw"){ out.push(s); return; }
    let cur = [];
    s.lines.forEach((l, k) => {
      if(RE_SEC.test(l) && cur.length){
        let c = cur.length; while(c > 0 && (!cur[c - 1].trim() || /^---\s*$/.test(cur[c - 1]))) c--;   // 칸 사이의 빈 줄·구분선은 다음 칸 쪽으로
        if(c > 0){ out.push({ t:"raw", lines:cur.slice(0, c) }); cur = cur.slice(c); }
      }
      cur.push(l);
    });
    if(cur.length) out.push({ t:"raw", lines:cur });
  });
  W.segs = out;
}
function cmtButton(box, at, first){
  const b = document.createElement("button"); b.type = "button"; b.className = "wr-cmt-add";
  b.textContent = first ? "💬 전체 코멘트 달기" : "💬 위 칸에 코멘트 달기";
  b.onclick = () => { W.segs.splice(at, 0, { t:"cmt", date:cmtDate(), val:"", fresh:true }); renderSegs(box); markDirty();
    const f = box.querySelector(".wr-cmt.fresh textarea"); if(f){ f.focus(); f.closest(".wr-cmt").classList.remove("fresh"); } };
  box.appendChild(b);
}
function renderSegs(box){
  box.innerHTML = "";
  const tc = canComment(); let firstSec = true;
  if(tc) splitSections();
  W.segs.forEach((s, idx) => {
    if(tc && s.t === "raw" && RE_SEC.test(s.lines.find(l => l.trim() && !/^---\s*$/.test(l)) || "")){ cmtButton(box, idx, firstSec); firstSec = false; }
    if(s.t === "cmt"){
      const d = document.createElement("div"); d.className = "wr-cmt" + (s.fresh ? " fresh" : ""); delete s.fresh;
      d.innerHTML = `<div class="wr-cmt-h">💬 선생님 코멘트${s.date ? ` <span>${esc(s.date)}</span>` : ""}</div>`;
      if(isTeacher()){
        d.appendChild(ta(s.val, "학생에게 남길 코멘트를 적어요", "wr-in", v => s.val = v));
        const del = document.createElement("button"); del.type = "button"; del.className = "wr-cmt-del"; del.textContent = "🗑 지우기";
        del.onclick = () => { W.segs.splice(W.segs.indexOf(s), 1); renderSegs(box); markDirty(); };
        d.appendChild(del);
      }else d.insertAdjacentHTML("beforeend", `<div class="md">${mdHtml(s.val)}</div>`);
      box.appendChild(d); return;
    }
    if(s.t === "raw"){
      const d = document.createElement("div"); d.className = "md wr-raw"; d.innerHTML = mdHtml(s.lines.join("\n"));
      d.querySelectorAll("p").forEach(p => { if(/^예\s*[:：)]/.test(p.textContent.trim())) p.classList.add("ex"); });
      d.querySelectorAll("a").forEach(a => { a.target = "_blank"; a.rel = "noopener"; });
      d.querySelectorAll("img").forEach(im => { const src = im.getAttribute("src") || ""; if(/^(https?:|data:|blob:|\/)/.test(src)) return;
        const p = docDir() + src.replace(/^\.\//, ""); im.src = LOCAL_IMG[p] || rawUrl(W.st, "main", p) + "?t=" + Date.now();
        const k = Object.keys(IMG).find(x => IMG[x].alt === im.alt); if(k) im.dataset.pic = k; im.classList.add("wr-pic"); });
      d.querySelectorAll("blockquote").forEach(b => { if(/작성 방법|Commit changes/.test(b.textContent)) b.remove(); });
      if(d.textContent.trim() || d.querySelector("img,hr,table")) box.appendChild(d);
      return;
    }
    if(s.t === "ans"){
      const d = document.createElement("div"); d.className = "wr-ans" + (s.hl ? " hl-" + s.hl : "");
      d.innerHTML = `<div class="wr-label">${inl(s.label)}</div>`;
      d.appendChild(ta(s.val, "여기에 적어요", "wr-in", v => s.val = v));
      box.appendChild(d); return;
    }
    if(s.t === "field"){
      const d = document.createElement("label"); d.className = "wr-field";
      d.innerHTML = `<span class="wr-label">${inl(s.label)}</span>`;
      d.appendChild(ta(s.val, "", "wr-in", v => s.val = v));
      box.appendChild(d); return;
    }
    if(s.t === "list"){
      const d = document.createElement("div"); d.className = "wr-list";
      d.appendChild(ta(s.val, "한 줄에 하나씩 적어요 (Enter로 줄 바꾸기)", "wr-in", v => s.val = v));
      box.appendChild(d); return;
    }
    if(s.t === "code"){
      const d = document.createElement("div"); d.className = "wr-code";
      d.appendChild(ta(s.val, s.ph || "여기에 붙여 넣어요", "wr-in mono", v => s.val = v));
      box.appendChild(d); return;
    }
    if(s.t === "chk"){
      const d = document.createElement("label"); d.className = "wr-chk" + (s.hl ? " hl-" + s.hl : "");
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = s.on;
      cb.onchange = () => { s.on = cb.checked; markDirty(); };
      d.appendChild(cb); d.insertAdjacentHTML("beforeend", `<span>${inl(s.text)}</span>`);
      box.appendChild(d); return;
    }
    if(s.t === "table"){
      const wrap = document.createElement("div"); wrap.className = "wr-table";
      const tb = document.createElement("table");
      tb.innerHTML = `<thead><tr>${s.head.map(h => `<th>${inl(h)}</th>`).join("")}</tr></thead>`;
      const body = document.createElement("tbody");
      const addRow = r => {
        const tr = document.createElement("tr");
        r.forEach(c => {
          const td = document.createElement("td");
          if(c.ro){ td.className = /^예\s*[:：]/.test(r[0].text || "") ? "ro ex" : "ro"; td.innerHTML = inl(c.text); }
          else { td.className = "in" + (c.hl ? " hl-" + c.hl : ""); td.appendChild(ta(c.val, c.ph, "wr-cell", v => c.val = v)); }
          tr.appendChild(td);
        });
        body.appendChild(tr);
      };
      s.rows.forEach(addRow);
      tb.appendChild(body); wrap.appendChild(tb);
      if(s.canAdd){
        const b = document.createElement("button"); b.type = "button"; b.className = "wr-add"; b.textContent = "+ 줄 추가";
        b.onclick = () => { const r = s.head.map(() => ({ ro:false, ph:"", val:"" })); s.rows.push(r); addRow(r); markDirty(); };
        wrap.appendChild(b);
      }
      box.appendChild(wrap);
    }
  });
  if(tc) cmtButton(box, W.segs.length, false);
  addTips(box);
}

/* ---------- ❓ 작성 팁 ----------
   weeks: 팁이 나오는 주차, match: 칸 이름(라벨·표 머리·제목)에 들어 있으면 ? 버튼이 붙어요.
   새 팁은 아래 목록에 하나 더 추가하면 돼요. */
const TIPS = [
  {
    weeks:[2, 3], match:/대상|타깃|타겟/, title:"🎯 \"대상\" 칸 작성 예시",
    html:`<p>나이 + 성별 + 성향 + 상황을 함께 적으면 훨씬 구체적이 돼요!</p>
      <div class="tip-h">🎮 게임별 타깃 예시</div>
      <ul class="tip-list">
        <li><b>로블록스</b> → 초등학생<br><span>친구와 같이 놀고 꾸미기를 좋아하는 아이들</span></li>
        <li><b>마인크래프트</b> → 초등학생 ~ 20대<br><span>만들고 탐험하는 걸 좋아하는 사람</span></li>
        <li><b>롤, 배그</b> → 10대 ~ 30대<br><span>친구와 팀을 짜서 경쟁하고 이기는 걸 좋아하는 사람</span></li>
        <li><b>리니지</b> → 40대 ~ 60대<br><span>캐릭터를 오래 키우고 길드에서 인정받고 싶은 사람</span></li>
        <li><b>블루 아카이브, 명일방주</b> → 10대 후반 ~ 20대 남성 중심<br><span>캐릭터 수집과 스토리, 일러스트를 좋아하는 사람</span></li>
        <li><b>샤이닝니키</b> → 10대 ~ 20대 여성 중심<br><span>옷을 골라 코디하고 꾸미는 걸 좋아하는 사람</span></li>
        <li><b>애니팡, 캔디크러시</b> → 전 연령 (특히 30대 이상)<br><span>쉬는 시간에 짧게 즐기고 싶은 사람</span></li>
      </ul>
      <div class="tip-h">✏️ 내 게임 대상 쓰는 법</div>
      <ol class="tip-list">
        <li><b>나이</b>: 몇 살 정도가 할까?</li>
        <li><b>성별</b>: 더 좋아할 성별이 있을까? (없으면 "누구나")</li>
        <li><b>성향</b>: 어떤 걸 좋아하는 사람일까?</li>
        <li><b>상황</b>: 언제, 어디서, 얼마나 할까?</li>
      </ol>
      <p class="tip-ex">예) 10대 ~ 20대, 누구나 / 짧고 빠른 승부를 좋아하는 사람 / 쉬는 시간 5분 동안 혼자 가볍게 즐기는 게임</p>
      <div class="tip-warn"><b>⚠️ 주의</b>
        <ul>
          <li>성별을 적은 예시는 "주로 하는 사람"이라는 뜻이에요. 다른 성별은 못 한다는 뜻이 아니에요!</li>
          <li>예시를 그대로 베끼지 말고, 내 게임에 맞게 직접 생각해서 적어 주세요.</li>
          <li>"모든 사람"처럼 너무 넓게 쓰기보다, 내 게임을 가장 좋아할 사람을 떠올려 보세요.</li>
        </ul></div>`
  }
];
function openTip(tip){
  const dlg = document.createElement("div"); dlg.className = "wr-modal";
  dlg.innerHTML = `<div class="wr-dialog tip-dialog" role="dialog" aria-modal="true"><h3>${tip.title}</h3>${tip.html}
    <div class="btns" style="justify-content:flex-end;margin-top:12px"><button class="btn primary" data-x>알겠어요</button></div></div>`;
  document.body.appendChild(dlg);
  const close = () => dlg.remove();
  dlg.querySelector("[data-x]").onclick = close;
  dlg.onclick = e => { if(e.target === dlg) close(); };
}
function addTips(box){
  const tips = TIPS.filter(t => t.weeks.includes(W.w.week)); if(!tips.length) return;
  const used = new Set();
  box.querySelectorAll(".wr-label, th, h1, h2, h3, h4, .wr-raw strong, td.ro").forEach(el => {
    const txt = el.textContent.trim(); if(!txt || txt.length > 40) return;
    const tip = tips.find(t => t.match.test(txt)); if(!tip || used.has(tip)) return;
    used.add(tip);
    const b = document.createElement("button"); b.type = "button"; b.className = "tip-btn";
    b.textContent = "?"; b.title = "작성 팁 보기"; b.setAttribute("aria-label", "작성 팁 보기");
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); openTip(tip); };
    (el.querySelector("p") || el).appendChild(b);
  });
}

/* ---------- 상태 표시 ---------- */
function setStatus(msg, kind){
  const el = document.getElementById("wrStatus"); if(!el) return;
  el.textContent = msg; el.className = "wr-status " + (kind || "");
}
function markDirty(){ if(!W.dirty){ W.dirty = true; setStatus("저장하지 않은 내용이 있어요", "warn"); } }
window.addEventListener("beforeunload", e => { if(W.dirty){ e.preventDefault(); e.returnValue = ""; } });

/* ---------- 불러오기 / 저장 / 제출 ---------- */
async function load(){
  const box = document.getElementById("wrDoc");
  box.innerHTML = `<div class="empty">문서를 불러오는 중…</div>`;
  W.dirty = false; W.sha = null;
  let text = null;
  try{
    if(getKey(W.st.repo)){
      const r = await gh(`${repoPath()}/contents/${encodeURI(W.doc.path)}?ref=main`);
      if(r.status === 401){ clearKey(W.st.repo); drawKey("열쇠가 맞지 않거나 기간이 끝났어요. 다시 넣어 주세요."); return load(); }
      if(r.ok){ const j = await r.json(); W.sha = j.sha; text = b64dec(j.content); }
      else if(r.status !== 404) throw new Error(r.status);
    }else{
      const r = await fetch(rawUrl(W.st, "main", W.doc.path) + "?t=" + Date.now());
      if(r.ok) text = await r.text(); else if(r.status !== 404) throw new Error(r.status);
    }
  }catch(e){ box.innerHTML = `<div class="empty">문서를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.</div>`; return; }
  if(text == null && W.doc.path === UPG_DOC) text = UPG_MD;      // 학생 저장소에 아직 없으면 빈 양식으로 시작해요 (저장하면 만들어져요)
  if(text == null){ box.innerHTML = `<div class="empty">아직 문서가 없어요. 선생님께 알려 주세요.</div>`; return; }
  W.segs = parseMd(text);
  const pre = W.doc.path === PLAN_PATH ? await prepPlan() : 0;
  renderSegs(box);
  setStatus(getKey(W.st.repo) ? "불러왔어요" : "열쇠를 넣으면 저장할 수 있어요", "");
  if(pre){ W.dirty = false; markDirty(); setStatus(`2주차 기획서 내용을 미리 채웠어요 (${pre}곳). 고친 뒤 💾 저장하기를 눌러야 저장돼요`, "warn"); }
  applyPending();
}

async function save(quiet){
  if(!getKey(W.st.repo)){ setStatus("먼저 위에서 열쇠를 넣어 주세요", "err"); document.getElementById("wrKey").scrollIntoView({ behavior:"smooth" }); return false; }
  if(W.busy) return false;
  W.busy = true; setStatus("저장하는 중…", "");
  try{
    if(!W.sha){
      const g = await gh(`${repoPath()}/contents/${encodeURI(W.doc.path)}?ref=main`);
      if(g.ok) W.sha = (await g.json()).sha;
    }
    const who = !stuKey(W.st.repo) && isTeacher() ? "선생님 코멘트·수정" : "저장";
    const body = { message:`${wkName(W.w)} ${W.doc.name} ${who} (사이트에서)`, content:b64enc(toMd()), branch:"main" };
    if(W.sha) body.sha = W.sha;
    const r = await gh(`${repoPath()}/contents/${encodeURI(W.doc.path)}`, { method:"PUT", body:JSON.stringify(body), headers:{ "Content-Type":"application/json" } });
    if(r.status === 409 || r.status === 422){ setStatus("다른 곳에서 이 문서가 바뀌었어요. 내 내용을 복사해 두고 새로고침해 주세요.", "err"); return false; }
    if(r.status === 401 || r.status === 403 || r.status === 404){ setStatus("저장 권한이 없어요. 열쇠를 확인해 주세요.", "err"); return false; }
    if(!r.ok) throw new Error(r.status);
    W.sha = (await r.json()).content.sha; W.dirty = false;
    const t = new Date(); setStatus(`저장했어요 · ${t.getHours()}:${String(t.getMinutes()).padStart(2, "0")}`, "ok");
    return true;
  }catch(e){ setStatus("저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.", "err"); return false; }
  finally{ W.busy = false; }
}

async function nextVersion(){
  const r = await gh(`${repoPath()}/releases?per_page=100`);
  if(!r.ok) throw new Error(r.status);
  const re = new RegExp(`^week${W.w.week}-v(\\d+)$`);
  return (await r.json()).reduce((m, x) => { const k = re.exec(x.tag_name || ""); return k ? Math.max(m, +k[1]) : m; }, 0) + 1;
}

async function openSubmit(){
  if(!getKey(W.st.repo)){ setStatus("먼저 위에서 열쇠를 넣어 주세요", "err"); document.getElementById("wrKey").scrollIntoView({ behavior:"smooth" }); return; }
  let v;
  try{ v = await nextVersion(); }catch(e){ setStatus("제출 기록을 확인하지 못했어요. 열쇠를 확인해 주세요.", "err"); return; }
  const memo = (FINAL_WEEKS.includes(W.w.week) || UPG_WEEKS.includes(W.w.week)) && onDevlog5() ? patchMd(logVer())
    : W.w.game ? "## 🛠 패치노트\n- 바뀐 점: \n- 고친 버그: \n- 다음 버전에서 할 일: " : "## 📝 제출 메모\n- 이번에 쓴 내용: \n- 선생님께 질문: ";
  const dlg = document.createElement("div"); dlg.className = "wr-modal";
  dlg.innerHTML = `<div class="wr-dialog" role="dialog" aria-modal="true">
    <h3>📮 ${wkName(W.w)} v${v} 제출하기</h3>
    <p>지금 저장된 내용이 <b>v${v}</b>로 제출돼요. 제출한 버전은 바꿀 수 없고, 고치고 싶으면 다음에 v${v + 1}로 다시 제출하면 돼요.</p>
    <label class="wr-label">${W.w.game ? "패치노트" : "제출 메모"}</label>
    <textarea class="wr-in" rows="5"></textarea>
    <div class="btns" style="justify-content:flex-end;margin-top:12px">
      <button class="btn" data-x>취소</button><button class="btn primary" data-go>v${v} 제출하기</button>
    </div><p class="wr-status" data-msg></p></div>`;
  document.body.appendChild(dlg);
  const memoEl = dlg.querySelector("textarea"); memoEl.value = memo;
  const close = () => dlg.remove();
  dlg.querySelector("[data-x]").onclick = close;
  dlg.onclick = e => { if(e.target === dlg) close(); };
  dlg.querySelector("[data-go]").onclick = async ev => {
    const btn = ev.currentTarget, msg = dlg.querySelector("[data-msg]");
    btn.disabled = true; msg.textContent = "제출하는 중…";
    if(W.dirty && !(await save(true))){ msg.textContent = "저장에 실패해서 제출하지 않았어요."; btn.disabled = false; return; }
    try{
      const r = await gh(`${repoPath()}/releases`, { method:"POST", headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({ tag_name:`week${W.w.week}-v${v}`, target_commitish:"main", name:`${wkName(W.w)} v${v} 제출`, body:memoEl.value }) });
      if(r.status === 422){ msg.textContent = `이미 v${v}가 제출되어 있어요. 창을 닫고 다시 눌러 주세요.`; btn.disabled = false; return; }
      if(!r.ok) throw new Error(r.status);
      dlg.querySelector(".wr-dialog").innerHTML = `<h3>🎉 v${v} 제출 완료!</h3><p>메인 사이트 액자에는 최대 1시간 뒤에 표시돼요.</p>
        <div class="btns" style="justify-content:flex-end"><button class="btn primary" data-x>확인</button></div>`;
      dlg.querySelector("[data-x]").onclick = close;
      setStatus(`v${v} 제출했어요`, "ok");
    }catch(e){ msg.textContent = "제출하지 못했어요. 열쇠 권한(Contents 읽기·쓰기)을 확인해 주세요."; btn.disabled = false; }
  };
}

/* ---------- 열쇠 상자 ---------- */
function drawKey(notice){
  const el = document.getElementById("wrKey"); if(!el) return;
  const k = getKey(W.st.repo);
  if(k && !stuKey(W.st.repo)){
    el.className = "wr-key on teacher";
    el.innerHTML = `<span>👩‍🏫 <b>선생님 모드</b> · ${esc(label(W.st))} 저장소에 바로 저장돼요. 칸을 고치거나${CMT_WEEKS.includes(W.w.week) ? " <b>💬 코멘트 달기</b>로 코멘트를 남긴 뒤" : ""} 💾 저장하기를 눌러요.</span>
      <button class="btn" data-out>선생님 모드 끄기</button>`;
    el.querySelector("[data-out]").onclick = () => { if(W.dirty && !confirm("저장하지 않은 내용이 있어요. 그래도 끌까요?")) return;
      try{ sessionStorage.removeItem(T_KEY); localStorage.removeItem(T_KEY); }catch(_){} drawKey("선생님 모드를 껐어요."); load(); };
    if(notice) el.insertAdjacentHTML("beforeend", `<p class="hint">${esc(notice)}</p>`);
    return;
  }
  if(k){
    el.className = "wr-key on";
    el.innerHTML = `<span>🔑 열쇠가 연결되어 있어요. 저장하면 내 저장소(${esc(W.st.repo)})에 바로 기록돼요.</span>
      <button class="btn" data-out>열쇠 빼기</button>`;
    el.querySelector("[data-out]").onclick = () => { clearKey(W.st.repo); drawKey("열쇠를 뺐어요. 공용 컴퓨터라면 꼭 빼 두세요."); setStatus("열쇠를 넣으면 저장할 수 있어요", ""); };
    if(notice) el.insertAdjacentHTML("beforeend", `<p class="hint">${esc(notice)}</p>`);
    return;
  }
  el.className = "wr-key";
  el.innerHTML = `<div class="wr-key-title">🔑 내 열쇠 넣기</div>
    <p class="hint" style="margin:0 0 8px">선생님께 받은 <b>내 코드</b>(예: ABCD-1234)를 넣으면 이 화면에서 바로 저장·제출할 수 있어요.</p>
    <div class="wr-key-row"><input type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-1234" aria-label="내 코드">
    <button class="btn primary" data-ok>확인</button></div>
    <label class="wr-remember"><input type="checkbox"> 이 컴퓨터에 기억하기 (내 컴퓨터일 때만 체크)</label>
    <p class="wr-status" data-msg>${esc(notice || "")}</p>
    <details class="wr-teacher"><summary>👩‍🏫 선생님이신가요?</summary>
      <p class="hint">모든 학생 저장소에 쓸 수 있는 <b>선생님 GitHub 토큰</b>을 넣으면, 학생 코드 없이 내용을 고치고 코멘트를 달 수 있어요.</p>
      <div class="wr-key-row"><input type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…" aria-label="선생님 토큰" data-t>
      <button class="btn primary" data-tok>선생님 모드 켜기</button></div>
      <label class="wr-remember"><input type="checkbox" data-trem> 이 컴퓨터에 기억하기 (선생님 컴퓨터일 때만)</label>
      <p class="wr-status" data-tmsg></p></details>`;
  const tin = el.querySelector("[data-t]"), tmsg = el.querySelector("[data-tmsg]");
  const tgo = async () => {
    if(!tin.value.trim()) return; tmsg.textContent = "토큰을 확인하는 중…"; tmsg.className = "wr-status";
    try{ await connectTeacher(tin.value, el.querySelector("[data-trem]").checked); drawKey(); if(!W.dirty) load(); else { setStatus("선생님 모드를 켰어요", "ok"); renderSegs(document.getElementById("wrDoc")); } }
    catch(e){ tmsg.textContent = e.message; tmsg.className = "wr-status err"; }
  };
  el.querySelector("[data-tok]").onclick = tgo; tin.onkeydown = e => { if(e.key === "Enter") tgo(); };
  const inp = el.querySelector("input"), msg = el.querySelector("[data-msg]");
  const go = async () => {
    if(!inp.value.trim()) return;
    msg.textContent = "코드를 확인하는 중…"; msg.className = "wr-status";
    try{
      await connect(W.st.repo, inp.value, el.querySelector(".wr-remember input").checked);
      drawKey(); if(!W.dirty) load(); else setStatus("열쇠를 넣었어요. 이제 저장할 수 있어요", "ok");
    }catch(e){ msg.textContent = e.message; msg.className = "wr-status err"; }
  };
  el.querySelector("[data-ok]").onclick = go;
  inp.onkeydown = e => { if(e.key === "Enter") go(); };
}


/* ---------- 🤖 3주차 게임 기획서 (보완) 도우미 ----------
   ① 2주차 기획서(docs/week2-plan.md)를 불러와 칸별로 정리
   ② 정리한 기획서를 넣은 Gemini 점검 프롬프트를 자동으로 작성
   ③ 보완한 내용을 정해진 형식의 Word 파일로 달라고 요청하는 프롬프트
   ④ Word 파일을 올리면 3주차 기획서(docs/week3-plan.md) 칸에 자동으로 반영 (비어 있으면 2주차 내용을 먼저 깔아요)
   REVIEW_WEEKS에 주차를 넣으면 그 주차 화면에 나와요. */
const REVIEW_WEEKS = [3];
const PLAN_PATH = "docs/week3-plan.md";       // 채우기 대상 (3주차 보완 기획서)
const SRC_PATH = "docs/week2-plan.md";        // 불러올 2주차 기획서
function summarizePlan(md){
 const L=md.replace(/\r\n/g,'\n').split('\n');const S={intro:'',target:'',core:'',refs:[],s51:[],s52:[],s53rows:[],s53in:[],view:'',extras:[]};let sec='',tbl=0;
 const cells=l=>{const s=l.trim().replace(/^\|/,'').replace(/\|\s*$/,'');const o=[];let c='';for(let i=0;i<s.length;i++){if(s[i]==='\\'&&s[i+1]==='|'){c+='|';i++;continue}if(s[i]==='|'){o.push(c);c='';continue}c+=s[i]}o.push(c);return o.map(x=>x.replace(/<br\s*\/?>/gi,' / ').trim())};
 const clean=t=>t.replace(/\*\*/g,'').replace(/[^\p{L}\p{N}\s()·,./-]/gu,'').replace(/\s+/g,' ').trim();
 for(const l of L){
  if(/^#{2,3}\s/.test(l)){tbl=0;sec=/화면 그림/.test(l)?'':/5-4|화면 시점/.test(l)?'view':/6️⃣|더 추가/.test(l)?'extra':/한 문장/.test(l)?'intro':/타깃|타겟/.test(l)?'target':/레퍼런스/.test(l)?'refs':/핵심/.test(l)?'core':/5-1/.test(l)?'s51':/5-2/.test(l)?'s52':/5-3/.test(l)?'s53':(/5️⃣|스테이지 1 만들어/.test(l)?'':sec);continue}
  let m;
  if((m=l.match(/^\*\*답:\*\*[ \t]*(.*)$/))&&['intro','target','core','view'].includes(sec)){S[sec]=m[1].trim();continue}
  if((m=l.match(/^\s*-\s*\[(x|X)\]\s*(.*)$/))&&sec==='s53'){S.s53in.push(clean(m[2]));continue}
  if(/^\|/.test(l)){tbl++;if(tbl<=2)continue;const c=cells(l);
   if(sec==='refs'&&c.some(Boolean))S.refs.push(c);
   if(sec==='s51')S.s51.push([clean(c[0]),c[1]||'']);
   if(sec==='s52'&&(c[1]||c[2]||/플레이어/.test(c[0])||clean(c[0])))S.s52.push([clean(c[0])||'(이름 없음)',c[1]||'',c[2]||'']);
   if(sec==='s53'&&!/^예\s*[:：]/.test(c[0])&&(c[0]||c[1]))S.s53rows.push(c);
   if(sec==='extra'&&(c[0]||c[1]))S.extras.push(c);
  }else if(l.trim()==='')tbl=tbl;else if(!/^\|/.test(l))tbl=0;
 }
 const v=x=>x&&!/^ㅇ+$/.test(x.trim())?x.trim():'(비어 있음)';
 const out=['[내 게임 기획서]',`1. 한 문장 소개: ${v(S.intro)}`,`2. 타깃 플레이어: ${v(S.target)}`,'3. 레퍼런스 게임:'];
 out.push(...(S.refs.length?S.refs.map(r=>`   - ${v(r[0])} (장르: ${v(r[1])}) → 참고하고 싶은 점: ${v(r[2])}`):['   - (비어 있음)']));
 out.push(`4. 핵심 재미 요소: ${v(S.core)}`,'5-1. 스테이지 1에서 일어나는 일:');
 out.push(...S.s51.map(r=>`   - ${r[0]}: ${v(r[1])}`));
 out.push('5-2. 스테이지 1에 등장하는 것들:');
 out.push(...(S.s52.length?S.s52.map(r=>`   - ${r[0]} → 갖고 있는 정보: ${v(r[1])} / 하는 행동·규칙: ${v(r[2])}`):['   - (비어 있음)']));
 out.push(`5-3. 입력 방식: ${S.s53in.length?S.s53in.join(', '):'(비어 있음)'}`);
 out.push(...(S.s53rows.length?S.s53rows.map(r=>`   - ${v(r[0])} → ${v(r[1])}`):['   - (비어 있음)']));
 if(S.view)out.push(`5-4. 화면 시점: ${S.view}`);
 if(S.extras.length)out.push('6. 더 추가한 것:',...S.extras.map(r=>`   - ${v(r[0])}: ${v(r[1])}`));
 const filled=[S.intro,S.target,S.core].filter(x=>x&&!/^ㅇ+$/.test(x.trim())).length+S.refs.length+S.s52.filter(r=>r[1]||r[2]).length;
 return {text:out.join('\n'),empty:filled<2,S};
}

const REVIEW_PROMPT = `너는 고등학생의 첫 게임을 도와주는 게임 기획자야.
맨 아래 [내 게임 기획서]는 내가 작성한 2주차 게임 기획서야. 이 기획서를 기반으로 보완해야 하는 내용을 알려 줘.
"(비어 있음)"은 아직 못 쓴 칸이야. 다음 주에는 이 기획서로 AI와 함께 "스테이지 1"을 구성요소 하나씩 만들 거야.

[규칙]
- 게임 코드는 만들지 마.
- 내 게임 아이디어와 재미 요소는 바꾸지 마.
- 고등학생이 이해할 수 있는 쉬운 말로 써 줘.

[이렇게 알려 줘]
1. 내가 이해한 게임: 이 게임을 한 문장으로 정리해 줘.
2. 칸별 점검표: 기획서의 칸(1~4번, 5-1 시작·플레이 중·클리어·실패, 5-2 등장하는 것들, 5-3 입력 방식)마다
   | 칸 | 상태(✅ 충분 / 🔺 보완 필요 / ❌ 비어 있음) | 이유 |
3. 보완해야 할 내용: 🔺·❌ 칸을 중요한 순서대로 최대 5개. 칸마다
   - 정해야 할 것 (숫자가 없는 것, 확인할 수 없는 클리어·실패 조건, 서로 맞지 않는 내용 등)
   - 내 게임에 맞는 예시 3가지 (서로 다른 방향, 필요하면 숫자 포함)
4. 더 추가하면 좋은 것: 5-1이나 5-3에는 나오는데 5-2 "등장하는 것들"에 빠진 것, 스테이지 1에 꼭 필요한데 없는 것.
5. 스테이지 1에서 뒤로 미뤄도 되는 것.
6. 화면 시점 추천: 탑다운 / 사이드뷰 / 세로 스크롤 / 고정 한 화면 / 쿼터뷰 / 3D 중 하나와 이유.

마지막에 "3번에서 어떤 예시를 고를래? 아니면 네 생각을 말해 줘"라고 물어봐 줘.`;
async function copyText(s, btn){
  try{ await navigator.clipboard.writeText(s); }
  catch(_){ const t = document.createElement("textarea"); t.value = s; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove(); }
  const o = btn.textContent; btn.textContent = "✓ 복사했어요!"; setTimeout(() => btn.textContent = o, 1500);
}
async function fetchDoc(path){
  if(W.doc && W.doc.path === path && W.segs.length) return toMd();      // 지금 고치는 중인 문서(저장 전 내용 포함)
  if(getKey(W.st.repo)){
    const r = await gh(`${repoPath()}/contents/${encodeURI(path)}?ref=main`);
    if(r.ok) return b64dec((await r.json()).content);
    if(r.status === 404) return null;
  }
  const r = await fetch(rawUrl(W.st, "main", path) + "?t=" + Date.now());
  if(r.status === 404) return null; if(!r.ok) throw new Error(r.status); return r.text();
}
async function latestPlan(){
  const t = await fetchDoc(SRC_PATH); if(t == null) throw new Error("no plan");
  return summarizePlan(t);
}
/* 정리된 2주차 기획서(S) → 채우기 형식(F) */
function planToFill(S){
  const k = l => /시작/.test(l) ? "start" : /플레이/.test(l) ? "play" : /클리어/.test(l) ? "clear" : /실패/.test(l) ? "fail" : "";
  const F = { intro:S.intro, target:S.target, core:S.core, s51:{}, refs:S.refs.map(r => [r[0], r[1] || "", r[2] || ""]),
    s52:S.s52.filter(r => r[1] || r[2]).map(r => [r[0], r[1], r[2]]), keys:S.s53in.slice(), inputs:S.s53rows.map(r => [r[0], r[1] || ""]) };
  S.s51.forEach(([l, v]) => { const kk = k(l); if(kk) F.s51[kk] = v; });
  return F;
}

/* ---------- 📥 Gemini 정리 결과(Word·글)로 기획서 채우기 ----------
   정해진 [칸 이름] 형식의 줄을 읽어 게임 기획서 (보완) 칸에 채워요.
   바뀐 칸은 고치고, 새로운 레퍼런스·등장하는 것·입력은 줄을 추가해요. 지우지는 않아요. */
const FILL_PROMPT = `지금까지 우리가 나눈 대화를 바탕으로 내 2주차 게임 기획서를 보완해서, 아래 형식 그대로 Word 문서 파일로 만들어 줘. (파일을 만들 수 없으면 글로 보여 줘.)

[규칙]
- 내가 대화에서 고르거나 답한 내용을 반영해. 내가 말하지 않은 내용은 새로 지어내지 마.
- 바뀌지 않은 칸은 원래 2주차 기획서 내용을 그대로 써. 빠뜨리는 칸이 없게 모든 칸을 써.
- 대괄호 [ ] 안의 칸 이름은 절대 바꾸지 말고, 한 줄에 한 칸씩 써. 표로 만들지 마.
- 레퍼런스, 등장하는 것, 입력은 하나마다 한 줄씩 쓰고, 칸은 | 로 나눠.
- 아직 정하지 못한 칸은 "(비어 있음)"이라고 써.
- 대화에서 내가 새로 정한 것 중 위 칸에 맞지 않는 것(점수·보상, 아이템, 화면 구성, 소리, 난이도, 나중에 할 것 등)은 버리지 말고 [7 추가]에 하나마다 한 줄씩 써.

[1 한 문장 소개] 
[2 타깃 플레이어] 
[3 레퍼런스] 게임 이름 | 장르 | 참고하고 싶은 점
[4 핵심 재미] 
[5-1 시작할 때] 
[5-1 플레이 중] 
[5-1 클리어 조건] 
[5-1 실패 조건] 
[5-2 등장] 이름 | 갖고 있는 정보 | 하는 행동 또는 규칙
[5-3 입력 방식] 키보드, 마우스 중 사용하는 것
[5-3 입력] 입력 | 게임 속 동작
[6 화면 시점] 탑다운 / 사이드뷰 / 세로 스크롤 / 고정 한 화면 / 쿼터뷰 / 3D 중 하나와 이유
[7 추가] 항목 이름 | 내용`;

/* ---------- 🎨 스테이지 1 화면 그림 → Gemini 목업 ---------- */
const MOCKUP_PROMPT = `너는 HTML 웹게임 화면을 디자인하는 게임 UI 디자이너야.
첨부한 사진은 내가 그림판(또는 종이)에 직접 그린 내 게임의 "스테이지 1" 화면이야.
이 그림과 맨 아래 [내 게임 기획서]를 바탕으로, 실제 게임 화면처럼 보이는 목업 이미지 1장을 만들 거야.
게임 코드는 만들지 마.

[1단계: 이미지를 만들기 전에 먼저 확인해 줘]
아래 [확인할 목록]에 있는 것을 하나도 빠뜨리지 말고 하나씩 내 그림과 비교해서 표로 보여 줘.
| 확인할 것 | 내 그림에 있나? (✅ 있음 / ❓ 안 보임) | 그림에서 어디쯤 있는지 |

{{CHECK}}

그리고 ❓인 것마다 나에게 물어봐 줘.
- "○○는 화면에 보이지 않는 거야? 아니면 그리는 걸 빠뜨린 거야? 빠뜨렸다면 화면 어디에 둘까?"
- 플레이어, 손님처럼 원래 화면에 보여야 할 것 같은 것과 점수 규칙, 레시피처럼 화면에 안 보여도 되는 것을 구분해서 물어봐.
❓가 하나도 없으면 바로 2단계로 넘어가.
내가 답하기 전에는 이미지를 만들지 마.

[2단계: 내 답을 반영해서 목업 이미지 만들기]
- 내 그림의 배치를 그대로 지켜. 무엇이 어디에 있는지, 대략적인 크기 비율을 바꾸지 마.
- 내가 "빠뜨렸다"고 답한 것은 내가 말한 위치에 넣고, "안 보인다"고 답한 것은 넣지 마.
- 내 그림, 기획서, 내 답에 없는 캐릭터, 버튼, 장식은 새로 더하지 마.
- 화면 시점은 기획서의 5-4 화면 시점을 따라. 없으면 내 그림의 시점을 따라.

[HTML 웹게임으로 만들 수 있는 그래픽 기준]
- 스크롤 없는 한 화면. 가로 16:9(예: 960×540), 세로로 하는 게임이면 9:16.
- 평평한 2D 그래픽: 단색이나 간단한 그라데이션의 사각형, 둥근 사각형, 원, 굵은 테두리, 단순한 아이콘이나 이모지로 표현해.
- 캐릭터와 물건도 도형 몇 개를 겹친 정도로 단순하게 그려. (나중에 HTML·CSS·Canvas로 직접 그릴 수 있는 수준)
- 사진 같은 질감, 3D 렌더링, 빛 번짐, 복잡한 일러스트, 그림 배경은 쓰지 마. 배경은 단색이나 간단한 도형 2~3개로.
- 점수, 시간, 목숨 같은 정보와 버튼 글자는 한국어로 또렷하게 쓰고, 버튼은 누를 수 있는 모양으로 그려.
- 전체 색은 5~6가지 이내로 맞춰.

[이미지를 만든 다음 글로 정리해 줘]
1. 화면 구성 요소 표: | 구성 요소 | 화면 위치 | 모양·색 | 기획서의 어느 칸과 연결되는지 |
2. 화면에 보이지 않는 것: 내가 "안 보인다"고 답한 것과 그 이유 (예: 레시피 → 손님 주문 말풍선으로만 보여서)
3. 사용한 색 목록 (이름과 색 코드, 예: 배경 #FFF4E6)
4. 내 그림에서 바꾸거나 정리한 점 (없으면 "없음")

마지막에 "더 고치고 싶은 곳이 있으면 말해 줘"라고 물어봐 줘.`;
/* 프롬프트에 넣을 기획서: 작성 중인 3주차 기획서 → 저장된 3주차 → 2주차 순서로 */
async function planForMockup(){
  const ok = t => t && !summarizePlan(t).empty;
  if(W.doc && W.doc.path === PLAN_PATH && W.segs.length && ok(toMd())) return summarizePlan(toMd());
  try{ const t3 = await fetchDoc(PLAN_PATH); if(ok(t3)) return summarizePlan(t3); }catch(_){}
  try{ const t2 = await fetchDoc(SRC_PATH); if(t2) return summarizePlan(t2); }catch(_){}
  return null;
}
/* [확인할 목록]: 5-2 등장하는 것들 + 5-3 입력 */
function checkList(S){
  const ok = x => x && !/^\(?이름 없음\)?$|^\(?비어 있음\)?$/.test(x.trim());
  const ents = (S ? S.s52 : []).filter(r => ok(r[0]) && (r[1] || r[2] || /플레이어/.test(r[0])));
  const ins = (S ? S.s53rows : []).filter(r => ok(r[0]));
  const out = ["[확인할 목록]", "A. 5-2 스테이지 1에 등장하는 것들"];
  out.push(...(ents.length ? ents.map((r, i) => `   ${i + 1}) ${r[0]}${r[2] ? ` — 하는 일: ${r[2]}` : ""}`) : ["   (기획서에 아직 없어요. 내 그림에 보이는 것을 표로 정리해 줘.)"]));
  out.push("B. 5-3 입력 (버튼이나 화면에 보여야 하는 것)");
  out.push(...(ins.length ? ins.map((r, i) => `   ${i + 1}) ${r[0]}${r[1] ? ` → ${r[1]}` : ""}`) : ["   (없음)"]));
  return out.join("\n");
}
/* 사진을 줄여서(긴 쪽 1600px) base64로. 작은 png는 그대로 */
async function shrinkImg(file){
  let bmp; try{ bmp = await createImageBitmap(file); }catch(_){ throw new Error("이 그림 파일은 열 수 없어요. jpg나 png로 바꿔서 올려 주세요."); }
  const sc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const toB64 = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.readAsDataURL(blob); });
  if(/png/.test(file.type) && sc === 1 && file.size < 1.5e6) return { ext:"png", b64:await toB64(file), blob:file };
  const cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
  const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise(res => cv.toBlob(res, "image/jpeg", 0.88));
  return { ext:"jpg", b64:await toB64(blob), blob };
}
const LOCAL_IMG = {};   // 방금 올린 그림은 GitHub 반영을 기다리지 않고 바로 보여 줘요
const docDir = () => (W.doc && W.doc.path.includes("/")) ? W.doc.path.replace(/[^/]*$/, "") : "";
async function uploadPic(k, file, msg){
  if(!getKey(W.st.repo)){ msg.textContent = "먼저 위에서 열쇠(코드)를 넣어 주세요."; msg.className = "wr-status err"; document.getElementById("wrKey").scrollIntoView({ behavior:"smooth" }); return; }
  msg.textContent = `${IMG[k].alt} 올리는 중…`; msg.className = "wr-status";
  try{
    const im = await shrinkImg(file), rel = `images/${IMG[k].file}.${im.ext}`, path = docDir() + rel;
    const g = await gh(`${repoPath()}/contents/${encodeURI(path)}?ref=main`);
    const body = { message:`${W.w.week}주차 ${IMG[k].alt} 올리기 (사이트에서)`, content:im.b64, branch:"main" };
    if(g.ok) body.sha = (await g.json()).sha;
    const r = await gh(`${repoPath()}/contents/${encodeURI(path)}`, { method:"PUT", body:JSON.stringify(body), headers:{ "Content-Type":"application/json" } });
    if(r.status === 401 || r.status === 403 || r.status === 404) throw new Error("저장 권한이 없어요. 열쇠를 확인해 주세요.");
    if(!r.ok) throw new Error("그림을 올리지 못했어요. 잠시 뒤 다시 해 주세요.");
    LOCAL_IMG[path] = URL.createObjectURL(im.blob);
    setPicLine(k, rel); renderSegs(document.getElementById("wrDoc")); markDirty();
    const saved = await save(true);
    msg.textContent = saved ? `✅ ${IMG[k].alt}을 올려서 기획서 맨 아래 7️⃣ 칸에 넣었어요.` : `그림은 올렸어요. 아래 💾 저장하기를 눌러 기획서에도 넣어 주세요.`;
    msg.className = "wr-status " + (saved ? "ok" : "warn");
    document.getElementById("wrDoc").querySelector("img[data-pic='" + k + "']")?.scrollIntoView({ behavior:"smooth", block:"center" });
  }catch(e){ msg.textContent = e.message || "그림을 올리지 못했어요."; msg.className = "wr-status err"; }
}

/* docx → 줄 글 (외부 라이브러리 없이 zip을 풀어요) */
async function docxText(buf){
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1; for(let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--){ if(dv.getUint32(i, true) === 0x06054b50){ eocd = i; break; } }
  if(eocd < 0) throw new Error("zip");
  let p = dv.getUint32(eocd + 16, true), n = dv.getUint16(eocd + 10, true), ent = null;
  for(let k = 0; k < n; k++){
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    if(name === "word/document.xml") ent = { method:dv.getUint16(p + 10, true), size:dv.getUint32(p + 20, true), off:dv.getUint32(p + 42, true) };
    p += 46 + nl + xl + cl;
  }
  if(!ent) throw new Error("not docx");
  const lo = ent.off, start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
  let data = u8.subarray(start, start + ent.size);
  if(ent.method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(data), "application/xml");
  const kids = (el, nm) => [...el.childNodes].filter(x => x.localName === nm);
  const ptext = pe => { let t = ""; pe.querySelectorAll("*").forEach(x => { if(x.localName === "t") t += x.textContent; else if(x.localName === "tab") t += " "; else if(x.localName === "br") t += "\n"; }); return t; };
  const out = [];
  const walk = el => [...el.childNodes].forEach(x => {
    if(x.localName === "p") out.push(ptext(x));
    else if(x.localName === "tbl") kids(x, "tr").forEach(tr => out.push(kids(tr, "tc").map(tc => kids(tc, "p").map(ptext).join(" ").trim()).join(" | ")));
    else if(x.localName === "sdt" || x.localName === "sdtContent" || x.localName === "body") walk(x);
  });
  walk(doc.getElementsByTagNameNS("*", "body")[0] || doc.documentElement);
  return out.join("\n");
}

const normName = t => String(t || "").replace(/\*\*/g, "").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const isBlank = v => !v || /^\(?\s*(비어\s*있음|없음|미정|-)\s*\)?$/.test(v.trim()) || /^ㅇ+$/.test(v.trim());
function parseFill(text){
  const F = { intro:"", target:"", core:"", s51:{}, refs:[], s52:[], keys:[], inputs:[], view:"", extras:[] }; let hit = 0;
  text.replace(/\r/g, "").split("\n").forEach(raw => {
    const l = raw.replace(/\*\*/g, "").replace(/^[\s>*•·\-–]+/, "").trim();
    const m = l.match(/^\[\s*([^\]]+?)\s*\]\s*[:：]?\s*(.*)$/); if(!m) return;
    const tag = m[1].replace(/\s/g, ""), val = m[2].replace(/\s*←.*$/, "").trim();
    const cells = () => { let c = val.split("|").map(x => x.trim()); if(c[0] === "") c.shift(); if(c[c.length-1] === "") c.pop(); return c; };
    hit++;
    if(/^7?추가|더추가/.test(tag)){ const c = cells(); if(!isBlank(c[0])) F.extras.push(c.length > 1 ? [c[0], c.slice(1).join(" | ")] : ["기타", c[0]]); }
    else if(/화면시점|시점|카메라/.test(tag)) F.view = val;
    else if(/입력방식/.test(tag)) F.keys = val.split(/[,，/]/).map(x => x.trim()).filter(Boolean);
    else if(/입력/.test(tag)){ const c = cells(); if(!isBlank(c[0])) F.inputs.push([c[0], c.slice(1).join(" | ")]); }
    else if(/등장/.test(tag)){ const c = cells(); if(!isBlank(c[0])) F.s52.push([c[0], c[1] || "", c.slice(2).join(" | ")]); }
    else if(/레퍼런스/.test(tag)){ const c = cells(); if(!isBlank(c[0])) F.refs.push([c[0], c[1] || "", c.slice(2).join(" | ")]); }
    else if(/한문장/.test(tag)) F.intro = val;
    else if(/타깃|타겟/.test(tag)) F.target = val;
    else if(/핵심/.test(tag)) F.core = val;
    else if(/시작/.test(tag)) F.s51.start = val;
    else if(/플레이중|진행/.test(tag)) F.s51.play = val;
    else if(/클리어|성공/.test(tag)) F.s51.clear = val;
    else if(/실패/.test(tag)) F.s51.fail = val;
    else if(!isBlank(val) && !/^(내)?게임기획서$|^규칙$/.test(tag)){ hit--; F.extras.push([m[1].replace(/^\d+(-\d+)?\s*/, "").trim() || "기타", val]); }   // 모르는 칸도 버리지 않고 [7 추가]로
    else hit--;
  });
  return hit ? F : null;
}

/* 5-4 화면 시점 · 6 더 추가한 것 칸이 없는 기획서에는 맨 아래(마지막 --- 앞)에 새로 만들어요 */
const EXTRA_MD = {
  view:`### 5-4. 화면 시점

> 탑다운 / 사이드뷰 / 세로 스크롤 / 고정 한 화면 / 쿼터뷰 / 3D 중 하나와 이유를 적습니다.

**답:**
`,
  extra:`---

## 6️⃣ 더 추가한 것

> 위 칸에 맞지 않지만 보완하면서 새로 정한 것(점수·보상, 아이템, 화면 구성, 소리, 나중에 할 것 등)을 적습니다.

| 항목 | 내용 |
|---|---|
|  |  |
`};
const secOf = (h, sec) => /화면 그림/.test(h) ? "pic" : /5-4|화면 시점/.test(h) ? "view" : /6️⃣|더 추가/.test(h) ? "extra" : /한 문장/.test(h) ? "intro" : /타깃|타겟/.test(h) ? "target" : /레퍼런스/.test(h) ? "refs" : /핵심/.test(h) ? "core" : /5-1/.test(h) ? "s51" : /5-2/.test(h) ? "s52" : /5-3/.test(h) ? "s53" : sec;
/* re 제목이 든 조각 번호 (없으면 -1) */
const headAt = re => W.segs.findIndex(s => s.t === "raw" && s.lines.some(l => /^#{2,3}\s/.test(l) && re.test(l)));
/* md를 넣어요. before 제목이 있으면 그 제목 바로 앞(바로 위 --- 포함), 없으면 마지막 --- 앞 */
function insertSec(md, before){
  let i = -1, k = -1;
  for(const re of before || []){ i = headAt(re); if(i >= 0){ const L = W.segs[i].lines; k = L.findIndex(l => /^#{2,3}\s/.test(l) && re.test(l)); const hr = L.lastIndexOf("---", k); if(hr >= 0 && L.slice(hr + 1, k).every(l => !l.trim())) k = hr; break; } }
  if(i < 0){ for(let j = W.segs.length - 1; j >= 0; j--){ const s = W.segs[j]; if(s.t === "raw" && s.lines.lastIndexOf("---") >= 0){ i = j; k = s.lines.lastIndexOf("---"); break; } } }
  const add = parseMd(md);
  if(i < 0){ W.segs.push(...add); return; }
  const s = W.segs[i], parts = [{ t:"raw", lines:s.lines.slice(0, k) }, ...add, { t:"raw", lines:s.lines.slice(k) }].filter(x => x.t !== "raw" || x.lines.length);
  W.segs.splice(i, 1, ...parts);
}
const IMG = { sketch:{ alt:"내 손그림", file:"week3-sketch", label:"✏️ 내 손그림" }, mockup:{ alt:"Gemini 목업", file:"week3-mockup", label:"🖼️ Gemini 목업" } };
const imgWait = k => `_(${IMG[k].alt}을 아직 올리지 않았어요)_`;
const PIC_MD = `---

## 7️⃣ 스테이지 1 화면 그림

> 그림판이나 종이에 그린 스테이지 1 화면과, 그 그림으로 Gemini에게 받은 목업을 올립니다.

**${IMG.sketch.label}**

${imgWait("sketch")}

**${IMG.mockup.label}**

${imgWait("mockup")}
`;
/* 5-5 칸의 그림 줄을 바꿔요 (칸이 없으면 5-4 다음에 만들어요) */
function setPicLine(k, rel){
  if(headAt(/화면 그림/) < 0) insertSec(PIC_MD);     // 기획서 맨 끝(마지막 --- 앞)
  const s = W.segs[headAt(/화면 그림/)];
  const re = new RegExp("^!\\[" + IMG[k].alt + "\\]|" + IMG[k].alt + "을 아직");
  const i = s.lines.findIndex(l => re.test(l)), line = `![${IMG[k].alt}](${rel})`;
  if(i >= 0) s.lines[i] = line;
  else { const h = s.lines.findIndex(l => l.includes(IMG[k].label)); s.lines.splice(h < 0 ? s.lines.length : h + 1, 0, "", line); }
}
function ensureExtraSecs(F){
  if(!isBlank(F.view) && headAt(/5-4|화면 시점/) < 0) insertSec(EXTRA_MD.view, [/6️⃣|더 추가/, /화면 그림/]);
  if(F.extras.length && headAt(/6️⃣|더 추가/) < 0) insertSec(EXTRA_MD.extra, [/화면 그림/]);
}
function mergeFill(F){
  const log = []; let sec = "";
  F.view = F.view || ""; F.extras = F.extras || [];
  ensureExtraSecs(F);
  const setCell = (c, v, where, quiet) => {
    if(isBlank(v) || c.ro) return false;
    const old = (c.val || "").trim(); if(old === v.trim()) return false;
    c.hl = old ? "chg" : "new"; c.val = v.trim(); if(!quiet) log.push((old ? "✏️ " : "➕ ") + where); return c.hl;
  };
  const freeRow = t => t.rows.find(r => r.every(c => c.ro ? false : !(c.val || "").trim()) && !/^예\s*[:：]/.test((r[0].text || r[0].val || "")));
  const addRow = t => { let r = freeRow(t); if(!r){ r = t.head.map(() => ({ ro:false, ph:"", val:"" })); t.rows.push(r); } return r; };
  const rowName = r => r[0].ro ? r[0].text : (r[0].val || "");
  const key = t => normName(String(t || "").replace(/\([^)]*\)|（[^）]*）/g, ""));
  const findRow = (t, name, playerOk) => {
    const n = key(name); if(!n) return null;
    return t.rows.find(r => !/^예\s*[:：]/.test(rowName(r)) && key(rowName(r)) === n)
      || (playerOk && /플레이어|주인공/.test(name) ? t.rows.find(r => /플레이어/.test(rowName(r))) : null);
  };
  const upsert = (t, list, label, playerOk) => list.forEach(item => {
    let r = findRow(t, item[0], playerOk);
    if(r){ const res = item.slice(1).map((v, i) => r[i + 1] ? setCell(r[i + 1], v, "", true) : false).filter(Boolean);
      if(res.length) log.push(`${res.includes("chg") ? "✏️" : "➕"} ${label} · ${item[0]}`); }
    else { r = addRow(t); r.forEach(c => delete c.hl); item.forEach((v, i) => { if(r[i] && !isBlank(v)){ r[i].val = v; r[i].hl = "new"; } }); log.push(`🆕 ${label} 새로 추가: ${item[0]}`); }
  });
  for(const s of W.segs){
    if(s.t === "raw"){ const h = s.lines.filter(l => /^#{2,3}\s/.test(l)).pop();
      if(h) sec = secOf(h, sec);
      continue; }
    if(s.t === "ans" && ["intro","target","core"].includes(sec)){
      const v = F[sec], old = (s.val || "").trim();
      if(!isBlank(v) && old !== v.trim()){ s.hl = isBlank(old) ? "new" : "chg"; s.val = v.trim(); log.push(`${s.hl === "new" ? "➕" : "✏️"} ${{intro:"1. 한 문장 소개",target:"2. 타깃 플레이어",core:"4. 핵심 요소"}[sec]}`); }
    }
    if(s.t === "table" && sec === "s51") s.rows.forEach(r => {
      const k = normName(r[0].text || ""), key = /시작/.test(k) ? "start" : /플레이중/.test(k) ? "play" : /클리어/.test(k) ? "clear" : /실패/.test(k) ? "fail" : "";
      if(key && r[1]) setCell(r[1], F.s51[key] || "", `5-1 ${(r[0].text || "").replace(/\*\*/g, "").replace(/[^\p{L}\p{N}\s]/gu, "").trim()}`);
    });
    if(s.t === "table" && sec === "refs") upsert(s, F.refs, "3. 레퍼런스", false);
    if(s.t === "table" && sec === "s52") upsert(s, F.s52, "5-2 등장", true);
    if(s.t === "table" && sec === "s53") upsert(s, F.inputs, "5-3 입력", false);
    if(s.t === "ans" && sec === "view"){
      const old = (s.val || "").trim();
      if(!isBlank(F.view) && old !== F.view.trim()){ s.hl = isBlank(old) ? "new" : "chg"; s.val = F.view.trim(); log.push(`${s.hl === "new" ? "➕" : "✏️"} 5-4 화면 시점`); }
    }
    if(s.t === "table" && sec === "extra") upsert(s, F.extras, "6. 더 추가한 것", false);
    if(s.t === "chk" && sec === "s53"){
      const want = F.keys.some(k => (/키보드/.test(k) && /키보드/.test(s.text)) || (/마우스/.test(k) && /마우스/.test(s.text)));
      if(want && !s.on){ s.on = true; s.hl = "new"; log.push(`➕ 5-3 입력 방식: ${s.text.replace(/[^\p{L}\s]/gu, "").trim()}`); }
    }
  }
  return log;
}

let FILL_UNDO = null, BASE_FILL = null;
const formEmpty = () => !W.segs.some(s => (s.t === "ans" && (s.val || "").trim() && !/^ㅇ+$/.test(s.val.trim())) || (s.t === "table" && s.rows.some(r => r.some(c => !c.ro && (c.val || "").trim()))));
let BASE_REPO = null;   // BASE_FILL이 어느 학생 것인지 (다른 학생 페이지로 옮기면 다시 불러와요)
async function loadBase(){ if(BASE_FILL && BASE_REPO === W.st.repo) return BASE_FILL; BASE_FILL = null; try{ const t = await fetchDoc(SRC_PATH); if(t){ BASE_FILL = planToFill(summarizePlan(t).S); BASE_REPO = W.st.repo; } }catch(_){ } return BASE_FILL; }
/* 3주차 기획서를 열 때: 5-1 표의 '예시' 칸을 빼고, 비어 있으면 2주차 내용을 미리 채워요. 미리 채운 칸 수를 돌려줘요 */
function dropExampleCol(){
  let sec = "";
  W.segs.forEach(s => {
    if(s.t === "raw"){ const h = s.lines.filter(l => /^#{2,3}\s/.test(l)).pop(); if(h) sec = secOf(h, sec); return; }
    if(s.t !== "table" || sec !== "s51") return;
    const keep = s.head.map(h => !/예시/.test(h)); if(keep.every(Boolean)) return;
    s.head = s.head.filter((_, i) => keep[i]);
    s.rows = s.rows.map(r => r.filter((_, i) => keep[i]));
    s.headLine = "| " + s.head.join(" | ") + " |"; s.sepLine = "|" + s.head.map(() => "---").join("|") + "|";
  });
}
async function prepPlan(){
  dropExampleCol();
  if(!formEmpty()) return 0;
  const base = await loadBase(); if(!base) return 0;
  const n = mergeFill(JSON.parse(JSON.stringify(base))).length;
  W.segs.forEach(s => { delete s.hl; if(s.rows) s.rows.forEach(r => r.forEach(c => delete c.hl)); });
  return n;
}
async function runFill(text, msg, list){
  const F = parseFill(text);
  if(!F){ msg.textContent = "정해진 형식([1 한 문장 소개] 같은 줄)을 찾지 못했어요. 정리 프롬프트로 다시 받아 주세요."; msg.className = "wr-status err"; return; }
  if(W.doc && W.doc.path === PLAN_PATH && W.segs.length) await loadBase();
  if(!(W.doc && W.doc.path === PLAN_PATH && W.segs.length)){
    try{ sessionStorage.setItem("pendingFill:" + W.st.repo, text); }catch(_){}
    const i = W.w.docs.findIndex(d => d.path === PLAN_PATH);
    location.hash = `#/write/${W.w.week}/${W.st.repo}/${i < 0 ? 0 : i}`; return;
  }
  const clearHl = () => W.segs.forEach(s => { delete s.hl; if(s.rows) s.rows.forEach(r => r.forEach(c => delete c.hl)); });
  clearHl();
  FILL_UNDO = JSON.stringify(W.segs);
  if(formEmpty() && BASE_FILL){ mergeFill(JSON.parse(JSON.stringify(BASE_FILL))); clearHl(); }   // 비어 있는 3주차 양식에는 2주차 내용을 먼저 깔아요
  const log = mergeFill(F);
  renderSegs(document.getElementById("wrDoc"));
  if(!log.length){ msg.textContent = "새로 바뀐 칸이 없어요. 이미 기획서와 같은 내용이에요."; msg.className = "wr-status"; list.innerHTML = ""; return; }
  markDirty();
  msg.textContent = `✅ ${log.length}곳을 채웠어요. 노란 칸은 바뀐 곳, 초록 칸은 새로 들어간 곳이에요. 내 말로 다듬은 뒤 💾 저장하기를 눌러요.`; msg.className = "wr-status ok";
  list.innerHTML = `<ul>${log.map(x => `<li>${esc(x)}</li>`).join("")}</ul><button class="btn" type="button" data-undo>↩️ 채우기 전으로 되돌리기</button>`;
  list.querySelector("[data-undo]").onclick = () => { W.segs = JSON.parse(FILL_UNDO); renderSegs(document.getElementById("wrDoc")); list.innerHTML = ""; msg.textContent = "되돌렸어요."; msg.className = "wr-status"; };
}
function applyPending(){
  if(onDevlog()){ let p = null; try{ p = sessionStorage.getItem("pendingPrompt:" + W.st.repo); sessionStorage.removeItem("pendingPrompt:" + W.st.repo); }catch(_){}
    const c = p && segUnder(/1️⃣/, s => s.t === "code"); if(c && !(c.val || "").trim() && putPromptInLog(p)) setStatus("학생 페이지에서 복사한 프롬프트를 1️⃣에 넣었어요. 💾 저장하기를 눌러 주세요", "warn"); }
  let t = null; try{ t = sessionStorage.getItem("pendingFill:" + W.st.repo); sessionStorage.removeItem("pendingFill:" + W.st.repo); }catch(_){}
  const box = document.getElementById("wrAi"); if(!t || !box) return;
  runFill(t, box.querySelector("[data-fmsg]"), box.querySelector("[data-flist]"));
  box.querySelector("[data-fill-area]").scrollIntoView({ behavior:"smooth", block:"start" });
}

function reviewBox(){
  return `<section class="wr-ai" id="wrAi">
    <div class="wr-ai-title">🤖 Gemini와 기획서 보완하기 <span>2주차 기획서 불러오기 → 프롬프트 → Word 파일 → 기획서에 반영 → 화면 목업</span></div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>1</i>2주차 게임 기획서 불러오기</div>
      <div class="btns"><button class="btn primary" type="button" data-load>📥 2주차 기획서 불러오기</button></div>
      <p class="wr-status" data-msg></p>
      <pre class="wr-ai-out" data-plan hidden></pre>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>2</i>Gemini에 보완할 내용 요청하기 <span>불러온 기획서가 프롬프트에 자동으로 들어가요</span></div>
      <p class="hint"><a href="https://gemini.google.com/" target="_blank" rel="noopener">Gemini ↗</a> 새 채팅에 붙여 넣고 보내요. Gemini가 보완할 칸과 예시를 알려 주면, 고르거나 내 생각을 말하며 대화를 이어 가요.</p>
      <details class="wr-ai-peek"><summary>프롬프트 보기</summary><pre class="wr-ai-out" data-out>먼저 1단계에서 2주차 기획서를 불러와 주세요.</pre></details>
      <div class="btns"><button class="btn" type="button" data-copy disabled>📋 보완 요청 프롬프트 복사</button></div>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>3</i>보완한 기획서를 Word 파일로 받기</div>
      <p class="hint">보완할 내용을 다 정했으면 <b>같은 채팅</b>에 보내요. Gemini가 Word 파일을 바로 주지 않으면 <b>Google Docs로 내보내기 → 파일 → 다운로드 → Microsoft Word(.docx)</b>로 받아요.</p>
      <details class="wr-ai-peek"><summary>프롬프트 보기</summary><pre class="wr-ai-out">${esc(FILL_PROMPT)}</pre></details>
      <div class="btns"><button class="btn" type="button" data-fillp>📋 Word 파일 요청 프롬프트 복사</button></div>
    </div>
    <div class="wr-ai-step" data-fill-area><div class="wr-ai-h"><i>4</i>Word 파일 올려서 기획서에 반영하기 <span>바뀐 칸은 노랑, 새로 생긴 칸은 초록으로 표시돼요</span></div>
      <div class="wr-ai-drop"><label class="btn primary"><input type="file" accept=".docx,.txt,.md" data-file hidden>📄 Word 파일 올리기 (.docx)</label><span data-fname class="hint" style="margin:0"></span></div>
      <div class="wr-ai-or">또는 <b>Gemini가 글로 정리해 준 답</b>을 복사해서 붙여 넣어요</div>
      <textarea class="wr-in wr-ai-paste" rows="5" data-paste placeholder="[1 한 문장 소개] ... 처럼 시작하는 Gemini 답을 통째로 복사해 붙여 넣어요"></textarea>
      <div class="btns"><button class="btn primary" type="button" data-fill>✍️ 붙여 넣은 글을 기획서에 반영하기</button></div>
      <p class="wr-status" data-fmsg></p>
      <div class="wr-ai-log" data-flist></div>
      <p class="hint">반영된 내용을 확인하고 내 말로 다듬은 뒤 아래 <b>💾 저장하기</b>를 눌러요. 기획서를 다 쓰면 맨 아래 <b>🎨 스테이지 1 화면 그리고 목업 받기</b>로 이어져요.</p>
    </div>
  </section>`;
}
function picBox(){
  return `<section class="wr-ai" id="wrPic" style="margin-top:18px">
    <div class="wr-ai-title">🎨 스테이지 1 화면 그리고 목업 받기 <span>기획서를 다 쓴 다음에 해요 · 그림은 기획서 맨 아래 7️⃣ 칸에 들어가요</span></div>
    <div class="wr-ai-step">
      <ol class="wr-ai-steps">
        <li><b>그림판이나 종이</b>에 스테이지 1 화면을 그려요. 잘 그릴 필요 없어요. 플레이어·등장하는 것·점수·버튼이 <b>어디에 있는지</b>만 보이면 되고, 이름을 옆에 적어 두면 좋아요.</li>
        <li>그린 그림을 저장하거나 사진을 찍어서 아래 <b>✏️ 내 손그림 올리기</b>로 올려요.</li>
        <li><a href="https://gemini.google.com/" target="_blank" rel="noopener">Gemini ↗</a>에 <b>그림 파일을 첨부</b>하고, 프롬프트를 붙여 넣어 보내요. Gemini가 먼저 <b>5-2 등장하는 것들 중 그림에 안 보이는 것</b>을 물어보면, "화면에 안 보이는 거야" 또는 "빠뜨렸어, ○○에 둬"라고 답해요. 목업을 받은 뒤 고치고 싶은 곳은 "버튼을 더 크게"처럼 말해서 다시 받아요.</li>
        <li>마음에 드는 목업 이미지를 내려받아 <b>🖼️ Gemini 목업 올리기</b>로 올려요.</li>
      </ol>
      <details class="wr-ai-peek" data-mock-peek><summary>프롬프트 보기</summary><pre class="wr-ai-out" data-mock-out>${esc(MOCKUP_PROMPT.replace("{{CHECK}}", "[확인할 목록]\n(내 기획서의 5-2 등장하는 것들과 5-3 입력이 자동으로 들어가요)"))}</pre></details>
      <div class="btns"><button class="btn" type="button" data-mockp>📋 목업 요청 프롬프트 복사 (내 기획서 포함)</button></div>
      <div class="wr-ai-drop">
        <label class="btn primary"><input type="file" accept="image/*" data-pic="sketch" hidden>✏️ 내 손그림 올리기</label>
        <label class="btn primary"><input type="file" accept="image/*" data-pic="mockup" hidden>🖼️ Gemini 목업 올리기</label>
      </div>
      <p class="wr-status" data-pmsg></p>
      <p class="hint">그림을 올리면 기획서에 자동으로 저장돼요. 다 됐으면 아래 <b>📮 제출하기</b>를 눌러요.</p>
    </div>
  </section>`;
}
function mountPic(){
  const box = document.getElementById("wrPic"); if(!box) return;
  const pmsg = box.querySelector("[data-pmsg]"), mockOut = box.querySelector("[data-mock-out]");
  const fullMock = async () => { const sm = await planForMockup();
    const t = MOCKUP_PROMPT.replace("{{CHECK}}", checkList(sm && sm.S)) + "\n\n" + (sm ? sm.text : "[내 게임 기획서]\n(아직 불러오지 못했어요. 내 게임을 두세 문장으로 직접 적어 줘.)");
    mockOut.textContent = t; return t; };
  box.querySelector("[data-mock-peek]").addEventListener("toggle", e => { if(e.target.open) fullMock(); });
  box.querySelector("[data-mockp]").onclick = async e => { const b = e.currentTarget; copyText(await fullMock(), b); };
  box.querySelectorAll("input[data-pic]").forEach(inp => inp.onchange = e => { const f = e.target.files[0]; e.target.value = ""; if(f) uploadPic(inp.dataset.pic, f, pmsg); });
}
function mountReview(){
  const box = document.getElementById("wrAi"); if(!box) return;
  const msg = box.querySelector("[data-msg]"), plan = box.querySelector("[data-plan]"), out = box.querySelector("[data-out]"), cp = box.querySelector("[data-copy]");
  let prompt = "";
  box.querySelector("[data-load]").onclick = async () => {
    msg.textContent = "2주차 기획서를 불러오는 중…"; msg.className = "wr-status";
    try{
      const sm = await latestPlan(); BASE_FILL = planToFill(sm.S); BASE_REPO = W.st.repo;
      plan.textContent = sm.text; plan.hidden = false;
      prompt = REVIEW_PROMPT + "\n\n" + sm.text; out.textContent = prompt; cp.disabled = false;
      msg.textContent = sm.empty ? "⚠️ 2주차 기획서가 거의 비어 있어요. 그래도 Gemini에게 보내면 무엇부터 정할지 함께 정리할 수 있어요." : "✅ 불러왔어요. 2단계에서 프롬프트를 복사하세요.";
      msg.className = "wr-status " + (sm.empty ? "warn" : "ok");
    }catch(e){ msg.textContent = "2주차 기획서를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요."; msg.className = "wr-status err"; }
  };
  cp.onclick = () => copyText(prompt, cp);
  box.querySelector("[data-fillp]").onclick = e => copyText(FILL_PROMPT, e.currentTarget);
  const fmsg = box.querySelector("[data-fmsg]"), flist = box.querySelector("[data-flist]"), paste = box.querySelector("[data-paste]");
  box.querySelector("[data-file]").onchange = async e => {
    const f = e.target.files[0]; if(!f) return; e.target.value = "";
    box.querySelector("[data-fname]").textContent = "📄 " + f.name;
    try{ paste.value = /\.docx$/i.test(f.name) ? await docxText(await f.arrayBuffer()) : await f.text(); }
    catch(_){ fmsg.textContent = "파일을 읽지 못했어요. Word(.docx) 파일인지 확인하거나, 아래 '붙여 넣기'를 이용해 주세요."; fmsg.className = "wr-status err"; return; }
    runFill(paste.value, fmsg, flist);
  };
  box.querySelector("[data-fill]").onclick = () => runFill(paste.value, fmsg, flist);
}

/* ---------- 🎮 4주차 Gemini로 내 게임 만들기 ----------
   ① 3주차 게임 기획서(docs/week3-plan.md, 없으면 2주차)를 불러와 정리
   ② 기획서를 넣은 게임 만들기 프롬프트 자동 작성 (복사하면 개발일지 1️⃣에도 들어가요)
   ③ 3주차 목업 이미지(기획서 7️⃣ 칸) 불러오기·내려받기
   ④⑤⑥ Gemini에서 받은 게임 미리 해 보기 → ver1.html 내려받기 → play/index.html로 올리고 제출
   ⑦ 추가·수정·버그 요청 문장 만들기 ⑧ ver2 같은 방법으로 올리기
   ⑨ 대화에서 요청한 것을 Word로 받아 올리면 개발일지 3️⃣·4️⃣·💬·📌에 반영
   ⑩ Gemini 역질문에 답한 뒤 Word로 정리해 올리면 개발일지 🙋 역질문 정리(없으면 새로 만듦)·📌에 반영
   GAME_WEEKS에 주차를 넣으면 그 주차 개발일지 작성 화면에 나와요. */
const GAME_WEEKS = [4];
const DEVLOG4 = "devlog/week04.md";
const GAME_PATH = "play/index.html";
const G = { plan:null, from:"", mock:null, sketch:null, repo:null, code:{}, undo:null };

/* 3주차 기획서의 7️⃣ 칸에서 그림 위치를 찾아요 */
function picPaths(md){
  const out = {}; if(!md) return out;
  const re = /!\[([^\]]*)\]\(([^)\s]+)\)/g; let m;
  while((m = re.exec(md))){
    const p = "docs/" + m[2].replace(/^\.\//, "");
    if(/목업/.test(m[1])) out.mock = p; else if(/손그림/.test(m[1])) out.sketch = p;
  }
  return out;
}
async function loadWeek3(){
  let t3 = null, t2 = null;
  try{ t3 = await fetchDoc(PLAN_PATH); }catch(_){}
  const ok3 = t3 && !summarizePlan(t3).empty;
  if(!ok3){ try{ t2 = await fetchDoc(SRC_PATH); }catch(_){} }
  const md = ok3 ? t3 : (t2 || t3);
  if(!md) throw new Error("no plan");
  const pics = picPaths(t3);
  G.plan = summarizePlan(md); G.from = ok3 ? "3주차" : (t2 ? "2주차" : "3주차");
  G.mock = pics.mock || null; G.sketch = pics.sketch || null; G.repo = W.st.repo;
  return G;
}

const GAME_PROMPT = `너는 고등학생과 함께 HTML 웹게임을 만드는 게임 개발자야.
맨 아래 [내 게임 기획서]는 내가 {{FROM}}에 정리한 게임 기획서야.
{{MOCK}}
이것을 바탕으로 "스테이지 1"을 실제로 플레이할 수 있는 웹게임으로 만들어 줘. Canvas에서 바로 실행해 볼 수 있게 만들어 줘.

[만드는 규칙]
- HTML 파일 하나에 HTML, CSS, JavaScript를 모두 넣어. 외부 이미지·소리 파일이나 라이브러리 없이 브라우저에서 바로 실행되게 해.
- 기획서의 5-1(시작할 때·플레이 중·클리어 조건·실패 조건), 5-2(등장하는 것들), 5-3(입력)을 하나도 빠뜨리지 말고 넣어.
- 화면 시점은 기획서의 화면 시점을 따라. 없으면 목업 이미지의 시점을 따라.
- 캐릭터와 물건은 도형, 이모지, Canvas 그리기로 단순하게 표현해.
- 기획서에 없는 기능(새 캐릭터, 스테이지 2, 상점, 업그레이드 등)은 넣지 마.
- 기획서에 숫자가 없는 것(속도, 시간, 개수 등)은 처음 하는 사람도 할 만한 값으로 정하고, 코드 맨 위에 "설정값"으로 모아 둬.
- 순서: 시작 화면(게임 제목, 조작법, 시작 버튼) → 게임 → 클리어 또는 게임오버 화면(결과, 다시 하기 버튼).
- 화면을 클릭하지 않아도 키보드가 바로 동작하게 하고, 방향키나 스페이스를 눌러도 페이지가 스크롤되지 않게 해.
- 코드 중요한 곳에 한국어 주석을 달아 줘.

[게임을 만든 다음 글로 알려 줘]
1. 기획서 반영 점검표: | 기획서 칸 | 게임에 넣은 방법 | ✅ 넣음 / 🔺 바꿈 / ❌ 못 넣음 |
2. 네가 정한 숫자: 기획서에 없어서 네가 정한 값(속도, 시간, 개수 등)과 코드 속 설정값 이름
3. 조작법
4. 처음 플레이할 때 꼭 확인해 볼 것 3가지

마지막에 "플레이해 보고 고치고 싶은 곳을 하나씩 말해 줘"라고 말해 줘.`;
const MOCK_ON = `첨부한 이미지는 3주차에 만든 이 게임의 "스테이지 1" 화면 목업이야. 화면 배치, 색, 모양, 점수·버튼 위치는 이 목업을 최대한 따라 해.`;
const MOCK_OFF = `(목업 이미지는 없어. 화면 배치는 기획서를 보고 보기 좋게 정해 줘.)`;
function gamePrompt(){
  const withMock = !!G.mock && G.useMock !== false;
  return GAME_PROMPT.replace("{{FROM}}", G.from || "3주차").replace("{{MOCK}}", withMock ? MOCK_ON : MOCK_OFF)
    + "\n\n" + (G.plan ? G.plan.text : "[내 게임 기획서]\n(아직 불러오지 못했어요. 내 게임을 두세 문장으로 직접 적어 줘.)");
}

/* 수정 요청 문장 만들기 (7단계) */
const REQ_KIND = {
  add:{ label:"➕ 추가", name:"추가", now:"", want:"이렇게 넣어 줘", ex:{ what:"예: 아이템(하트)", want:"예: 10초마다 화면 위쪽 아무 곳에 하트가 생기고, 먹으면 목숨이 1 늘어나게" } },
  fix:{ label:"✏️ 수정", name:"수정", now:"지금은", want:"이렇게 바꿔 줘", ex:{ what:"예: 플레이어 점프", now:"예: 점프가 너무 낮아서 장애물을 넘을 수 없어", want:"예: 점프 높이를 지금의 2배로" } },
  bug:{ label:"🐞 버그", name:"버그", now:"지금은 이렇게 동작해", want:"원래는 이렇게 동작해야 해", ex:{ what:"예: 게임오버 후 다시 하기 버튼", now:"예: 다시 하기를 누르면 점수가 0으로 안 돌아가고 적이 2배로 나와", want:"예: 다시 하기를 누르면 처음 시작할 때와 똑같이 시작" } }
};
function reqPrompt(k, what, now, want){
  const K = REQ_KIND[k], L = [];
  L.push(`지금 게임에서 다른 부분은 그대로 두고, 아래 한 가지만 ${k === "add" ? "추가해" : "고쳐"} 줘.`);
  L.push(`[종류] ${K.name}${k === "bug" ? " (원하는 대로 동작하지 않아요)" : ""}`);
  L.push(`[어디] ${what.trim() || "(어디를)"}`);
  if(K.now) L.push(`[${K.now}] ${now.trim() || "(지금 상태)"}`);
  L.push(`[${K.want}] ${want.trim() || "(원하는 것)"}`);
  L.push("", "- 고친 뒤 전체 코드를 HTML 파일 하나로 다시 보여 줘.", "- 무엇을 어떻게 바꿨는지 한 줄로 알려 줘.");
  if(k === "bug") L.push("- 왜 그런 문제가 생겼는지도 쉬운 말로 한 줄 알려 줘.");
  return L.join("\n");
}

function reqHtml(){
  return `<div class="wr-req">
        <div class="btns" data-kinds>${Object.entries(REQ_KIND).map(([k, K], i) => `<button class="btn${i ? "" : " primary"}" type="button" data-kind="${k}">${K.label}</button>`).join("")}</div>
        <label class="wr-label">어디를?</label><textarea class="wr-in" rows="1" data-rwhat></textarea>
        <div data-rnow-wrap><label class="wr-label" data-rnow-l></label><textarea class="wr-in" rows="1" data-rnow></textarea></div>
        <label class="wr-label" data-rwant-l></label><textarea class="wr-in" rows="1" data-rwant></textarea>
        <pre class="wr-ai-out" data-rout></pre>
        <div class="btns"><button class="btn" type="button" data-rcopy>📋 요청 문장 복사</button><button class="btn" type="button" data-rclear>🧹 새 요청</button></div>
      </div>
      <details class="wr-ai-peek"><summary>💡 잘 고쳐지는 요청 쓰는 법</summary><ul class="wr-ai-steps">
        <li><b>한 번에 하나씩</b> 요청해요. 여러 개를 한꺼번에 말하면 다른 곳이 망가지기 쉬워요.</li>
        <li>"좀 더", "이상해" 대신 <b>숫자와 위치</b>로 말해요. (예: 속도를 절반으로, 화면 오른쪽 위에)</li>
        <li>버그는 <b>무엇을 했을 때 → 어떻게 됐는지 → 원래 어떻게 돼야 하는지</b>를 적어요.</li>
        <li>고쳐진 게임은 Canvas 미리 보기에서 <b>바로 다시 해 보고</b> 결과(✅/🔺/❌)를 Gemini에게도 알려 주면 나중에 정리가 정확해져요.</li>
      </ul></details>`;
}
function mountReq(box){
  let kind = "add";
  const what = box.querySelector("[data-rwhat]"), now = box.querySelector("[data-rnow]"), want = box.querySelector("[data-rwant]"), rout = box.querySelector("[data-rout]");
  if(!what) return;
  const redraw = () => {
    const K = REQ_KIND[kind];
    box.querySelectorAll("[data-kind]").forEach(b => b.classList.toggle("primary", b.dataset.kind === kind));
    box.querySelector("[data-rnow-wrap]").hidden = !K.now;
    box.querySelector("[data-rnow-l]").textContent = K.now ? K.now + "?" : "";
    box.querySelector("[data-rwant-l]").textContent = K.want + "!";
    what.placeholder = K.ex.what; now.placeholder = K.ex.now || ""; want.placeholder = K.ex.want;
    rout.textContent = reqPrompt(kind, what.value, now.value, want.value);
  };
  box.querySelectorAll("[data-kind]").forEach(b => b.onclick = () => { kind = b.dataset.kind; redraw(); });
  [what, now, want].forEach(t => t.addEventListener("input", () => { grow(t); redraw(); }));
  box.querySelector("[data-rcopy]").onclick = e => { if(!what.value.trim() || !want.value.trim()){ rout.textContent = "✋ '어디를?'과 마지막 칸을 먼저 채워 주세요.\n\n" + reqPrompt(kind, what.value, now.value, want.value); return; } copyText(rout.textContent, e.currentTarget); };
  box.querySelector("[data-rclear]").onclick = () => { [what, now, want].forEach(t => { t.value = ""; grow(t); }); redraw(); what.focus(); };
  redraw();
}

/* 9단계: 요청 정리 Word */
const LOG_PROMPT = `지금까지 우리가 나눈 대화를 처음부터 끝까지 살펴보고, 내가 게임에 추가하거나 수정해 달라고 요청한 내용을 정리해서 아래 형식 그대로 Word 문서 파일로 만들어 줘. (파일을 만들 수 없으면 글로 보여 줘.)

[규칙]
- 맨 처음 "게임을 만들어 줘" 요청은 빼고, 그다음부터 내가 보낸 요청을 보낸 순서대로 하나도 빠뜨리지 말고 [요청] 줄로 써.
- 종류는 추가 / 수정 / 버그 중 하나로 써. (추가: 새 기능을 넣어 달라고 함, 수정: 있는 것을 바꿔 달라고 함, 버그: 원하는 대로 동작하지 않아서 고쳐 달라고 함)
- 결과는 ✅ 잘 됨 / 🔺 조금 됨 / ❌ 안 됨 중 하나로 써. 내가 대화에서 결과를 말하지 않았으면 "❓ 확인 필요"라고 써.
- 대괄호 [ ] 안의 칸 이름은 절대 바꾸지 말고, 한 줄에 하나씩 써. 표로 만들지 마. 칸은 | 로 나눠.
- 내가 하지 않은 요청이나 말하지 않은 결과는 지어내지 마.

[게임 제목]
[요청] 종류 | 내가 요청한 내용(한 문장) | 결과 | 남은 문제 (없으면 "없음")
[ver2 바뀐 점] 처음 만든 게임(ver1)과 비교해서 바뀐 점을 한 줄로
[비교] 비교할 것 | ver1에서는 | ver2에서는  (ver1과 ver2가 다른 점을 하나마다 한 줄씩, 3개 이상)
[가장 효과가 좋았던 요청] 원하는 대로 가장 잘 고쳐진 요청을 내가 보낸 문장 그대로
[다음에 할 일] 아직 해결하지 못한 것 (하나마다 한 줄)`;

function parseLog(text){
  const R = { title:"", reqs:[], ver2:"", best:"", next:[], cmp:[] }; let hit = 0;
  const kindRe = /^(➕|✏️|🐞)?\s*(추가|수정|버그)/;
  text.replace(/\r/g, "").split("\n").forEach(raw => {
    const l = raw.replace(/\*\*/g, "").replace(/^[\s>*•·\-–]+/, "").trim(); if(!l) return;
    const m = l.match(/^\[\s*([^\]]+?)\s*\]\s*[:：]?\s*(.*)$/);
    const cells = v => { let c = v.split("|").map(x => x.trim()); if(c[0] === "") c.shift(); if(c[c.length-1] === "") c.pop(); return c; };
    if(!m){   // 표로 와도 읽어요: "버그 | ... | ✅ | ..." 줄
      const c = cells(l); if(c.length >= 3 && kindRe.test(c[0])){ R.reqs.push([c[0], c[1] || "", c[2] || "", c.slice(3).join(" | ")]); hit++; }
      return;
    }
    const tag = m[1].replace(/\s/g, ""), val = m[2].trim(); hit++;
    if(/^요청$|수정요청|추가요청/.test(tag)){ const c = cells(val); if(!isBlank(c[0])) R.reqs.push([c[0], c[1] || "", c[2] || "", c.slice(3).join(" | ")]); }
    else if(/^비교/.test(tag)){ const c = cells(val); if(!isBlank(c[0]) && c.length >= 2) R.cmp.push([c[0], c[1] || "", c.slice(2).join(" | ")]); }
    else if(/제목/.test(tag)) R.title = val;
    else if(/ver2|바뀐/.test(tag)) R.ver2 = val;
    else if(/효과|좋았던요청/.test(tag)) R.best = val.replace(/^["“'「]|["”'」]$/g, "");
    else if(/다음/.test(tag)){ if(!isBlank(val)) R.next.push(val); }
    else hit--;
  });
  return hit ? R : null;
}
const kindName = t => { const m = String(t).match(/추가|수정|버그/); return m ? m[0] : t.trim(); };

/* 개발일지에서 re 제목 아래(다음 제목 전까지) 조각을 찾아요 */
function segUnder(re, pred, segs){
  let on = false;
  for(const s of segs || W.segs){
    if(s.t === "raw"){ const hs = s.lines.filter(l => /^#{2,3}\s/.test(l)); if(hs.length) on = re.test(hs[hs.length - 1]); continue; }
    if(on && pred(s)) return s;
  }
  return null;
}
const firstTable = () => W.segs.find(s => s.t === "table");
const today = () => { const d = new Date(); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };
function setIfEmpty(c, v){ if(c && !c.ro && !(c.val || "").trim() && !isBlank(v)){ c.val = v; c.hl = "new"; return true; } return false; }
const onDevlog = () => W.doc && W.doc.path === DEVLOG4 && W.segs.length;

function putPromptInLog(text){
  if(!onDevlog()) return false;
  const c = segUnder(/1️⃣/, s => s.t === "code"); if(!c) return false;
  c.val = text;
  const chk = segUnder(/1️⃣/, s => s.t === "chk");
  if(chk && G.mock && G.useMock !== false && !chk.on){ chk.on = true; chk.hl = "new"; }
  const head = firstTable(); if(head && head.rows[0]) setIfEmpty(head.rows[0][0], today());
  renderSegs(document.getElementById("wrDoc")); markDirty(); return true;
}
function putVersionInLog(ver, note){
  if(!onDevlog()) return;
  const t = segUnder(/버전 기록/, s => s.t === "table"); if(!t) return;
  let r = t.rows.find(r => new RegExp("ver\\s*" + ver + "\\b", "i").test(r[0].text || r[0].val || ""));
  if(!r){ r = t.head.map(() => ({ ro:false, ph:"", val:"" })); r[0].val = "ver" + ver; t.rows.push(r); }
  [[1, today()], [2, note]].forEach(([i, v]) => { if(r[i] && !r[i].ro && !isBlank(v)){ r[i].hl = (r[i].val || "").trim() ? "chg" : "new"; r[i].val = v; } });
  const head = firstTable(); if(head && head.rows[0]) setIfEmpty(head.rows[0][0], today());
  renderSegs(document.getElementById("wrDoc")); markDirty();
}
function mergeLog(R){
  const log = [];
  const head = firstTable(); if(head && head.rows[0] && setIfEmpty(head.rows[0][1], R.title)) log.push("➕ 내 게임 제목");
  const t = segUnder(/추가 · 수정|수정 요청 기록|추가·수정/, s => s.t === "table");
  if(t){
    const key = v => normName(v).slice(0, 24);
    const freeRow = () => t.rows.find(r => r.every(c => c.ro || !(c.val || "").trim()));
    R.reqs.forEach(q => {
      if(t.rows.some(r => key(r[1].val || r[1].text || "") && key(r[1].val || r[1].text || "") === key(q[1]))) return;   // 이미 적은 요청
      let r = freeRow(); if(!r){ r = t.head.map(() => ({ ro:false, ph:"", val:"" })); t.rows.push(r); }
      [kindName(q[0]), q[1], q[2], q[3]].forEach((v, i) => { if(r[i] && !isBlank(v)){ r[i].val = v; r[i].hl = "new"; } });
      log.push(`🆕 요청 기록: [${kindName(q[0])}] ${q[1].slice(0, 30)}${q[1].length > 30 ? "…" : ""}`);
    });
  }
  if(!isBlank(R.ver2)){
    const v = segUnder(/버전 기록/, s => s.t === "table");
    const r = v && v.rows.find(r => /ver\s*2\b/i.test(r[0].text || r[0].val || ""));
    if(r && r[2] && !r[2].ro && (r[2].val || "").trim() !== R.ver2){ r[2].hl = (r[2].val || "").trim() ? "chg" : "new"; r[2].val = R.ver2; log.push("✏️ 버전 기록 · ver2 바뀐 점"); }
  }
  if(R.cmp.length){
    const t = segUnder(/ver1 vs ver2/, s => s.t === "table");
    if(t){
      const key = v => normName(v).slice(0, 20);
      R.cmp.forEach(q => {
        if(t.rows.some(r => key(r[0].val || "") && key(r[0].val || "") === key(q[0]))) return;
        let r = t.rows.find(r => r.every(c => c.ro || !(c.val || "").trim())); if(!r){ r = t.head.map(() => ({ ro:false, ph:"", val:"" })); t.rows.push(r); }
        q.forEach((v, i) => { if(r[i] && !isBlank(v)){ r[i].val = v; r[i].hl = "new"; } });
        log.push(`🆕 ver1 vs ver2 비교: ${q[0]}`);
      });
    }
  }
  if(!isBlank(R.best)){
    const c = segUnder(/가장 효과가 좋았던/, s => s.t === "code");
    if(c && !(c.val || "").trim()){ c.val = R.best; log.push("➕ 가장 효과가 좋았던 수정 요청"); }
  }
  if(R.next.length){
    const li = segUnder(/다음 주/, s => s.t === "list");
    if(li){ const have = li.val.split("\n").map(x => x.trim()).filter(Boolean); const add = R.next.filter(x => !have.includes(x));
      if(add.length){ li.val = have.concat(add).join("\n"); log.push(`➕ 다음 주에 할 일 ${add.length}개`); } }
  }
  return log;
}
function runLog(text, msg, list){
  const R = parseLog(text);
  if(!R){ msg.textContent = "정해진 형식([요청] 같은 줄)을 찾지 못했어요. 9단계 프롬프트로 다시 받아 주세요."; msg.className = "wr-status err"; return; }
  if(!onDevlog()){ msg.textContent = "개발일지를 아직 불러오지 못했어요. 잠시 뒤 다시 올려 주세요."; msg.className = "wr-status err"; return; }
  W.segs.forEach(s => { delete s.hl; if(s.rows) s.rows.forEach(r => r.forEach(c => delete c.hl)); });
  G.undo = JSON.stringify(W.segs);
  const log = mergeLog(R);
  renderSegs(document.getElementById("wrDoc"));
  if(!log.length){ msg.textContent = "새로 채울 칸이 없어요. 이미 개발일지에 들어 있는 내용이에요."; msg.className = "wr-status"; list.innerHTML = ""; return; }
  markDirty();
  msg.textContent = `✅ ${log.length}곳을 채웠어요. 초록 칸이 새로 들어간 곳이에요. 결과(✅/🔺/❌)를 직접 확인하고 💾 저장하기를 눌러요.`; msg.className = "wr-status ok";
  list.innerHTML = `<ul>${log.map(x => `<li>${esc(x)}</li>`).join("")}</ul><button class="btn" type="button" data-undo>↩️ 채우기 전으로 되돌리기</button>`;
  list.querySelector("[data-undo]").onclick = () => { W.segs = JSON.parse(G.undo); renderSegs(document.getElementById("wrDoc")); list.innerHTML = ""; msg.textContent = "되돌렸어요."; msg.className = "wr-status"; };
}

/* 10단계: Gemini 역질문 → Word 정리 → 개발일지 "🙋 Gemini 역질문 정리"에 반영 */
const ASK_PROMPT = `이제 반대로 네가 나에게 질문해 줘. 지금까지 만든 내 게임(ver2)을 더 좋게 만들 수 있도록, 게임 기획자 선배처럼 질문해 줘.

[질문 규칙]
- 질문은 한 번에 하나씩만 하고, 내가 답하면 다음 질문으로 넘어가.
- 모두 5개 질문해. (예: 이 게임에서 플레이어가 가장 재미있어야 하는 순간, 너무 쉽거나 어려운 부분, 처음 하는 친구가 헷갈릴 곳, 기획서와 달라진 점을 그대로 둘지, 다음 버전에서 가장 먼저 넣을 것)
- 내가 잘 모르겠다고 하면 고를 수 있는 보기 2~3개를 줘.
- 답을 대신 정해 주지 말고, 내 답이 짧으면 한 번 더 물어봐서 구체적으로 만들게 도와줘.
- 5개를 다 묻고 나면 "질문 끝! 이제 정리 프롬프트를 보내 줘"라고 말해 줘.`;
const QNA_PROMPT = `지금까지 우리가 나눈 대화 중에서, 네가 나에게 질문하고 내가 답한 "역질문" 부분을 처음부터 끝까지 살펴보고 아래 형식 그대로 Word 문서 파일로 정리해 줘. (파일을 만들 수 없으면 글로 보여 줘.)

[규칙]
- 네가 한 질문을 한 순서대로 하나도 빠뜨리지 말고 [질문] 줄로 써. 한 질문에 내가 여러 번 답했으면 한 줄로 합쳐.
- "내 답"은 내가 한 말을 요약하되 내 생각이 바뀌지 않게 써. "그래서 정한 것"은 그 답으로 게임에서 바꾸거나 넣기로 한 것을 써. 정한 것이 없으면 "아직 없음"이라고 써.
- 대괄호 [ ] 안의 칸 이름은 절대 바꾸지 말고, 한 줄에 하나씩 써. 표로 만들지 마. 칸은 | 로 나눠.
- 내가 하지 않은 답이나 정하지 않은 것은 지어내지 마.

[게임 제목]
[질문] 네가 한 질문 | 내 답(한두 문장) | 그래서 정한 것
[새로 알게 된 점] 역질문에 답하면서 내 게임에 대해 새로 알게 된 점을 한두 문장으로
[다음에 할 일] 역질문으로 정한 것 중 다음 버전에서 할 일 (하나마다 한 줄)`;
const QNA_MD = `---

## 🙋 Gemini 역질문 정리

> Gemini가 나에게 던진 질문과 내 답을 정리해요. **🎮 → 10단계**에서 Word 파일을 올리면 자동으로 채워져요.

| 🙋 Gemini의 질문 | ✍️ 내 답 | 💡 그래서 정한 것 |
|---|---|---|
|  |  |  |
|  |  |  |
|  |  |  |
|  |  |  |
|  |  |  |

**🌱 역질문으로 새로 알게 된 점:**
`;
function parseQna(text){
  const R = { title:"", qs:[], learn:"", next:[] }; let hit = 0;
  const cells = v => { let c = v.split("|").map(x => x.trim()); if(c[0] === "") c.shift(); if(c[c.length-1] === "") c.pop(); return c; };
  text.replace(/\r/g, "").split("\n").forEach(raw => {
    const l = raw.replace(/\*\*/g, "").replace(/^[\s>*•·\-–]+/, "").trim(); if(!l) return;
    const m = l.match(/^\[\s*([^\]]+?)\s*\]\s*[:：]?\s*(.*)$/);
    if(!m){   // 표로 와도 읽어요 (머리줄·구분줄은 빼고)
      if(!l.includes("|") || /^[\s:|-]+$/.test(l)) return;
      const c = cells(l), isHead = /질문/.test(c[0]) && c[0].length <= 12 && /답/.test(c[1] || "");
      if(c.length >= 2 && !isHead && !isBlank(c[0])){ R.qs.push([c[0], c[1] || "", c.slice(2).join(" | ")]); hit++; }
      return;
    }
    const tag = m[1].replace(/\s/g, ""), val = m[2].trim(); hit++;
    if(/^(역)?질문/.test(tag)){ const c = cells(val); if(!isBlank(c[0])) R.qs.push([c[0], c[1] || "", c.slice(2).join(" | ")]); }
    else if(/제목/.test(tag)) R.title = val;
    else if(/알게|배운/.test(tag)) R.learn = val;
    else if(/다음/.test(tag)){ if(!isBlank(val)) R.next.push(val); }
    else hit--;
  });
  return R.qs.length || R.learn ? R : null;
}
function mergeQna(R){
  const log = [];
  const head = firstTable(); if(head && head.rows[0] && setIfEmpty(head.rows[0][1], R.title)) log.push("➕ 내 게임 제목");
  if(headAt(/역질문/) < 0){ insertSec(QNA_MD, [/다음 주/]); log.push("🆕 🙋 Gemini 역질문 정리 칸 만들기"); }
  const t = segUnder(/역질문/, s => s.t === "table");
  if(t){
    const key = v => normName(v).slice(0, 24);
    R.qs.forEach(q => {
      if(t.rows.some(r => key(r[0].val || "") && key(r[0].val || "") === key(q[0]))) return;
      let r = t.rows.find(r => r.every(c => c.ro || !(c.val || "").trim())); if(!r){ r = t.head.map(() => ({ ro:false, ph:"", val:"" })); t.rows.push(r); }
      q.forEach((v, i) => { if(r[i] && !isBlank(v)){ r[i].val = v; r[i].hl = "new"; } });
      log.push(`🆕 역질문: ${q[0].slice(0, 30)}${q[0].length > 30 ? "…" : ""}`);
    });
  }
  if(!isBlank(R.learn)){
    const a = segUnder(/역질문/, s => s.t === "ans");
    if(a && !(a.val || "").trim()){ a.val = R.learn; log.push("➕ 역질문으로 새로 알게 된 점"); }
  }
  if(R.next.length){
    const li = segUnder(/다음 주/, s => s.t === "list");
    if(li){ const have = li.val.split("\n").map(x => x.trim()).filter(Boolean); const add = R.next.filter(x => !have.includes(x));
      if(add.length){ li.val = have.concat(add).join("\n"); log.push(`➕ 다음 주에 할 일 ${add.length}개`); } }
  }
  return log;
}
function runQna(text, msg, list){
  const R = parseQna(text);
  if(!R){ msg.textContent = "정해진 형식([질문] 같은 줄)을 찾지 못했어요. 10단계 정리 프롬프트로 다시 받아 주세요."; msg.className = "wr-status err"; return; }
  if(!onDevlog()){ msg.textContent = "개발일지를 아직 불러오지 못했어요. 잠시 뒤 다시 올려 주세요."; msg.className = "wr-status err"; return; }
  W.segs.forEach(s => { delete s.hl; if(s.rows) s.rows.forEach(r => r.forEach(c => delete c.hl)); });
  G.qundo = JSON.stringify(W.segs);
  const log = mergeQna(R);
  renderSegs(document.getElementById("wrDoc"));
  if(!log.length){ msg.textContent = "새로 채울 칸이 없어요. 이미 개발일지에 들어 있는 내용이에요."; msg.className = "wr-status"; list.innerHTML = ""; return; }
  markDirty();
  msg.textContent = `✅ ${log.length}곳을 채웠어요. 개발일지 🙋 Gemini 역질문 정리에서 확인하고 💾 저장하기를 눌러요.`; msg.className = "wr-status ok";
  list.innerHTML = `<ul>${log.map(x => `<li>${esc(x)}</li>`).join("")}</ul><button class="btn" type="button" data-undo>↩️ 채우기 전으로 되돌리기</button>`;
  list.querySelector("[data-undo]").onclick = () => { W.segs = JSON.parse(G.qundo); renderSegs(document.getElementById("wrDoc")); list.innerHTML = ""; msg.textContent = "되돌렸어요."; msg.className = "wr-status"; };
}

/* Gemini 답에서 HTML 코드만 꺼내요 (```html … ``` 로 와도 돼요) */
function cleanCode(t){
  let s = String(t || "").replace(/\r\n/g, "\n").trim();
  const f = s.match(/```(?:html|HTML)?\s*\n([\s\S]*?)```/); if(f && /<(html|body|script|canvas|!doctype)/i.test(f[1])) s = f[1].trim();
  const i = s.search(/<!doctype html|<html/i); if(i > 0) s = s.slice(i);
  return s;
}
const looksGame = s => /<(html|body)[\s>]/i.test(s) && /<(script|canvas)/i.test(s);
function dl(name, blob){ const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }

async function uploadGame(ver, code, note, msg){
  if(!getKey(W.st.repo)){ msg.textContent = "먼저 위에서 열쇠(코드)를 넣어 주세요."; msg.className = "wr-status err"; document.getElementById("wrKey").scrollIntoView({ behavior:"smooth" }); return; }
  if(!looksGame(code)){ msg.textContent = "게임 코드가 아닌 것 같아요. <html>부터 </html>까지 전체 코드를 넣어 주세요."; msg.className = "wr-status err"; return; }
  msg.textContent = `ver${ver} 게임을 올리는 중…`; msg.className = "wr-status";
  try{
    const g = await gh(`${repoPath()}/contents/${GAME_PATH}?ref=main`);
    const body = { message:`${W.w.week}주차 게임 ver${ver} 올리기 (사이트에서)`, content:b64enc(code), branch:"main" };
    if(g.ok) body.sha = (await g.json()).sha;
    const r = await gh(`${repoPath()}/contents/${GAME_PATH}`, { method:"PUT", body:JSON.stringify(body), headers:{ "Content-Type":"application/json" } });
    if(r.status === 401 || r.status === 403 || r.status === 404) throw new Error("저장 권한이 없어요. 열쇠를 확인해 주세요.");
    if(!r.ok) throw new Error("게임을 올리지 못했어요. 잠시 뒤 다시 해 주세요.");
    putVersionInLog(ver, note);
    if(!(await save(true))){ msg.textContent = `ver${ver} 게임은 올렸어요. 개발일지 저장이 안 됐으니 아래 💾 저장하기를 누른 뒤 📮 제출하기로 제출해 주세요.`; msg.className = "wr-status warn"; return; }
    const v = await nextVersion();
    const notes = `## 🛠 패치노트 · 게임 ver${ver}\n- 바뀐 점: ${note || ""}\n- 고친 버그: \n- 다음 버전에서 할 일: `;
    const rr = await gh(`${repoPath()}/releases`, { method:"POST", headers:{ "Content-Type":"application/json" },
      body:JSON.stringify({ tag_name:`week${W.w.week}-v${v}`, target_commitish:"main", name:`${W.w.week}주차 v${v} 제출 · 게임 ver${ver}`, body:notes }) });
    if(!rr.ok) throw new Error(`게임은 올렸지만 제출(v${v})은 하지 못했어요. 아래 📮 제출하기를 눌러 주세요.`);
    msg.innerHTML = `✅ ver${ver} 게임을 올리고 <b>${W.w.week}주차 v${v}</b>로 제출했어요. <a href="${hubUrl(W.st)}play/" target="_blank" rel="noopener">내 게임 열기 ↗</a> (반영까지 1~2분 걸릴 수 있어요)`;
    msg.className = "wr-status ok";
  }catch(e){ msg.textContent = e.message || "게임을 올리지 못했어요."; msg.className = "wr-status err"; }
}

/* 5·6단계, 8단계에 같은 모양으로 들어가는 게임 칸 */
function slotHtml(ver){
  return `<div class="wr-slot" data-slot="${ver}">
      <div class="wr-ai-drop"><label class="btn"><input type="file" accept=".html,.htm,.txt" data-gfile hidden>📄 내려받은 html 파일 고르기</label><span class="hint" data-gname style="margin:0">또는 아래 칸에 코드를 붙여 넣어요</span></div>
      <textarea class="wr-in mono wr-ai-paste" rows="4" data-gcode placeholder="Gemini Canvas의 코드(</>)를 전체 선택해 복사한 뒤 여기에 붙여 넣어요"></textarea>
      <div class="btns"><button class="btn" type="button" data-gprev>▶ 미리 해 보기</button><button class="btn" type="button" data-gdl>💾 ver${ver}.html 내려받기</button></div>
      <div class="wr-game-prev" data-gbox hidden><iframe sandbox="allow-scripts allow-pointer-lock" title="ver${ver} 미리 보기" data-gframe></iframe></div>
      <label class="wr-label" style="display:block;margin-top:10px">🛠 ver${ver}에서 바뀐 점 (버전 기록·패치노트에 들어가요)</label>
      <textarea class="wr-in" rows="1" data-gnote>${ver === 1 ? "3주차 기획서와 목업으로 Gemini가 처음 만든 스테이지 1 게임" : ""}</textarea>
      <div class="btns" style="margin-top:8px"><button class="btn primary" type="button" data-gup>⬆️ ver${ver}로 올리고 제출하기</button></div>
      <p class="wr-status" data-gmsg></p>
    </div>`;
}
function mountSlot(box, ver){
  const el = box.querySelector(`[data-slot="${ver}"]`); if(!el) return;
  const code = el.querySelector("[data-gcode]"), msg = el.querySelector("[data-gmsg]"), frame = el.querySelector("[data-gframe]"), pbox = el.querySelector("[data-gbox]");
  if(G.code[ver]) code.value = G.code[ver];
  code.addEventListener("input", () => { G.code[ver] = code.value; });
  el.querySelector("[data-gfile]").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if(!f) return;
    code.value = await f.text(); G.code[ver] = code.value; el.querySelector("[data-gname]").textContent = "📄 " + f.name; };
  const get = () => { const s = cleanCode(code.value); if(!looksGame(s)){ msg.textContent = "게임 코드가 아닌 것 같아요. <html>부터 </html>까지 전체 코드를 넣어 주세요."; msg.className = "wr-status err"; return null; } msg.textContent = ""; return s; };
  el.querySelector("[data-gprev]").onclick = () => { const s = get(); if(!s) return; pbox.hidden = false; frame.srcdoc = s; setTimeout(() => frame.focus(), 300); };
  el.querySelector("[data-gdl]").onclick = () => { const s = get(); if(!s) return; dl(`ver${ver}.html`, new Blob([s], { type:"text/html;charset=utf-8" })); msg.textContent = `💾 ver${ver}.html을 내려받았어요. 컴퓨터에 잘 보관해 두세요.`; msg.className = "wr-status ok"; };
  el.querySelector("[data-gup]").onclick = async ev => { const s = get(); if(!s) return; const b = ev.currentTarget; b.disabled = true;
    await uploadGame(ver, s, el.querySelector("[data-gnote]").value.trim(), msg); b.disabled = false; };
}

function gameBox(lite){
  if(lite) return gameBoxFull(true).split('<!--LITE-END-->')[0];
  return gameBoxFull(false).replace('<!--LITE-END-->','');
}
function gameBoxFull(lite){
  const gem = `<a href="https://gemini.google.com/" target="_blank" rel="noopener">Gemini ↗</a>`;
  return `<section class="wr-ai" id="wrGame">
    <div class="wr-ai-title">🎮 Gemini로 내 게임 만들기 <span>3주차 기획서 → 목업 → 프롬프트 → ver1 → 수정 요청 → ver2 → Word 정리 → 역질문</span></div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>1</i>3주차 게임 기획서 불러오기</div>
      <div class="btns"><button class="btn primary" type="button" data-gload>📥 3주차 기획서 불러오기</button></div>
      <p class="wr-status" data-msg></p>
      <pre class="wr-ai-out" data-plan hidden></pre>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>2</i>3주차 목업 이미지 불러오기</div>
      <div class="wr-mock" data-mock><p class="hint" style="margin:0">1단계를 누르면 3주차 기획서 7️⃣ 칸에 올린 목업이 여기에 나와요.</p></div>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>3</i>게임 만들기 프롬프트 (자동 작성) <span>불러온 기획서가 자동으로 들어가요</span></div>
      <details class="wr-ai-peek"><summary>프롬프트 보기</summary><pre class="wr-ai-out" data-out>먼저 1단계에서 3주차 기획서를 불러와 주세요.</pre></details>
      <div class="btns"><button class="btn" type="button" data-copy disabled>📋 게임 만들기 프롬프트 복사</button></div>
      <p class="hint">복사하면 아래 개발일지 <b>1️⃣</b> 칸에도 자동으로 들어가요.</p>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>4</i>Gemini에 넣고 게임 만들기 요청</div>
      <ol class="wr-ai-steps">
        <li>${gem} 에서 <b>새 채팅</b>을 열고, 입력창의 <b>도구 → Canvas</b>를 켜요.</li>
        <li><b>+ (파일 추가)</b>로 2단계에서 내려받은 <b>목업 이미지</b>를 첨부해요.</li>
        <li>3단계에서 복사한 프롬프트를 붙여 넣고 보내요.</li>
      </ol>
    </div>
    ${lite ? `<div class="wr-ai-step"><div class="wr-ai-h"><i>5</i>게임 확인 · ver1·ver2 올리기 · 수정 요청 · Word 정리는 작성하기 화면에서 <span>5~10단계</span></div>
      <div class="btns"><a class="btn primary" href="#/write/${W.w.week}/${esc(W.st.repo)}/0">✏️ 작성하기에서 이어 하기</a></div></div>
  </section>` : ""}<!--LITE-END-->
    <div class="wr-ai-step"><div class="wr-ai-h"><i>5</i>만들어진 게임 확인하고 내려받기 <span>Canvas 미리 보기에서 먼저 해 봐요</span></div>
      <p class="hint">Canvas 오른쪽 위 <b>코드(&lt;/&gt;)</b>를 눌러 전체 코드를 복사해 아래 칸에 붙여 넣거나, 내려받은 html 파일을 골라요. <b>▶ 미리 해 보기</b>로 확인하고 <b>💾 ver1.html 내려받기</b>로 내 컴퓨터에도 저장해요.</p>
      ${slotHtml(1)}
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>6</i>ver1로 업데이트 <span>5단계의 ⬆️ 버튼을 누르면 돼요</span></div>
      <p class="hint">내 게임(<code>play/index.html</code>)이 ver1로 바뀌고 4주차 제출 기록과 개발일지 <b>4️⃣ 버전 기록</b>에 자동으로 남아요. 올린 다음 아래 개발일지 <b>2️⃣ ver1 플레이해 보기</b> 표를 채워요.</p>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>7</i>부족한 부분 · 안 되는 부분 요청하기 <span>같은 Gemini 채팅에서 한 번에 하나씩</span></div>
      <p class="hint">2️⃣ 표에서 🔺·❌인 것부터 요청해요. 종류를 고르고 빈칸을 채우면 요청 문장이 만들어져요. 결과를 확인하고 다음 요청으로 넘어가요.</p>
      ${reqHtml()}
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>8</i>ver2 내려받고 올리기 <span>요청을 다 마친 뒤 마지막 코드로</span></div>
      ${slotHtml(2)}
    </div>
    <div class="wr-ai-step" data-log-area><div class="wr-ai-h"><i>9</i>요청한 내용을 Word 파일로 정리하기 <span>같은 채팅에 보내요</span></div>
      <details class="wr-ai-peek"><summary>프롬프트 보기</summary><pre class="wr-ai-out">${esc(LOG_PROMPT)}</pre></details>
      <div class="btns"><button class="btn" type="button" data-logp>📋 Word 정리 요청 프롬프트 복사</button></div>
      <p class="hint">Gemini가 Word 파일을 바로 주지 않으면 <b>Google Docs로 내보내기 → 파일 → 다운로드 → Microsoft Word(.docx)</b>로 받거나, Gemini가 글로 보여 준 답을 복사해 아래 칸에 붙여 넣어요. 올리거나 붙여 넣으면 개발일지 <b>3️⃣ 요청 기록 · 4️⃣ ver2 바뀐 점 · 🤔 비교표 · 💬 · 📌</b>에 채워져요.</p>
      <div class="wr-ai-drop"><label class="btn primary"><input type="file" accept=".docx,.txt,.md" data-lfile hidden>📄 Word 파일 올리기 (.docx)</label><span data-lname class="hint" style="margin:0"></span></div>
      <div class="wr-ai-or">또는 <b>Gemini가 글로 정리해 준 답</b>을 복사해서 붙여 넣어요</div>
      <textarea class="wr-in wr-ai-paste" rows="5" data-lpaste placeholder="[게임 제목] ... [요청] ... 처럼 시작하는 Gemini 답을 통째로 복사해 붙여 넣어요"></textarea>
      <div class="btns"><button class="btn primary" type="button" data-lfill>✍️ 붙여 넣은 글을 개발일지에 반영하기</button></div>
      <p class="wr-status" data-lmsg></p>
      <div class="wr-ai-log" data-llist></div>
      <p class="hint"><b>💬 좋았던 이유 · 🤔 비교 소감</b>은 내 말로 써요.</p>
    </div>
    <div class="wr-ai-step" data-qna-area><div class="wr-ai-h"><i>10</i>Gemini의 역질문에 답하고 Word로 정리하기 <span>같은 채팅에서 이어 가요</span></div>
      <p class="hint">이번엔 Gemini가 나에게 질문해요. 아래 <b>역질문 시작 프롬프트</b>를 같은 채팅에 보내고, 질문에 하나씩 내 생각으로 답해요. 질문이 끝나면 <b>정리 프롬프트</b>를 보내 Word 파일로 받아요.</p>
      <details class="wr-ai-peek"><summary>역질문 시작 프롬프트 보기</summary><pre class="wr-ai-out">${esc(ASK_PROMPT)}</pre></details>
      <details class="wr-ai-peek"><summary>정리 프롬프트 보기</summary><pre class="wr-ai-out">${esc(QNA_PROMPT)}</pre></details>
      <div class="btns"><button class="btn" type="button" data-askp>📋 ① 역질문 시작 프롬프트 복사</button><button class="btn" type="button" data-qnap>📋 ② 역질문 정리 Word 요청 프롬프트 복사</button></div>
      <p class="hint">Gemini가 Word 파일을 바로 주지 않으면 <b>Google Docs로 내보내기 → 파일 → 다운로드 → Microsoft Word(.docx)</b>로 받거나, 글로 보여 준 답을 복사해 아래 칸에 붙여 넣어요. 개발일지 <b>🙋 Gemini 역질문 정리 · 📌 다음 주에 할 일</b>에 채워져요.</p>
      <div class="wr-ai-drop"><label class="btn primary"><input type="file" accept=".docx,.txt,.md" data-qfile hidden>📄 Word 파일 올리기 (.docx)</label><span data-qname class="hint" style="margin:0"></span></div>
      <div class="wr-ai-or">또는 <b>Gemini가 글로 정리해 준 답</b>을 복사해서 붙여 넣어요</div>
      <textarea class="wr-in wr-ai-paste" rows="5" data-qpaste placeholder="[게임 제목] ... [질문] ... 처럼 시작하는 Gemini 답을 통째로 복사해 붙여 넣어요"></textarea>
      <div class="btns"><button class="btn primary" type="button" data-qfill>✍️ 붙여 넣은 글을 개발일지에 반영하기</button></div>
      <p class="wr-status" data-qmsg></p>
      <div class="wr-ai-log" data-qlist></div>
      <p class="hint">마지막으로 내용을 확인하고 💾 저장 → 📮 제출해요.</p>
    </div>
  </section>`;
}
function drawMock(box){
  const el = box.querySelector("[data-mock]");
  if(!G.mock){
    el.innerHTML = `<p class="wr-status warn" style="margin:0">3주차 목업 이미지가 아직 없어요. 3주차 작성하기 화면 맨 아래 <b>🎨 스테이지 1 화면 그리고 목업 받기</b>에서 먼저 올리면 좋아요. 목업 없이 진행하면 3단계 프롬프트가 자동으로 "목업 없음"으로 바뀌어요.</p>
      <div class="btns" style="margin-top:8px"><a class="btn" href="#/write/3/${esc(W.st.repo)}/0">3주차 작성하기로 가기</a></div>`;
    return;
  }
  const src = p => (LOCAL_IMG[p] || rawUrl(W.st, "main", p)) + "?t=" + Date.now();
  el.innerHTML = `<div class="wr-mock-pics">
      <figure><img src="${src(G.mock)}" alt="Gemini 목업"><figcaption>🖼️ 3주차 Gemini 목업</figcaption></figure>
      ${G.sketch ? `<figure><img src="${src(G.sketch)}" alt="내 손그림"><figcaption>✏️ 내 손그림 (참고)</figcaption></figure>` : ""}
    </div>
    <div class="btns"><button class="btn primary" type="button" data-mdl>⬇️ 목업 이미지 내려받기</button></div>
    <p class="wr-status" data-mmsg></p>`;
  el.querySelector("[data-mdl]").onclick = async () => {
    const m = el.querySelector("[data-mmsg]");
    try{ const r = await fetch(rawUrl(W.st, "main", G.mock) + "?t=" + Date.now()); if(!r.ok) throw 0;
      dl("week3-mockup." + (G.mock.split(".").pop() || "png"), await r.blob());
      m.textContent = "⬇️ 내려받았어요. 4단계에서 Gemini에 첨부해요."; m.className = "wr-status ok"; }
    catch(_){ m.textContent = "내려받지 못했어요. 이미지를 마우스 오른쪽 버튼으로 눌러 '이미지를 다른 이름으로 저장'을 해 주세요."; m.className = "wr-status err"; }
  };
}
function mountGame(){
  const box = document.getElementById("wrGame"); if(!box) return;
  if(G.repo !== W.st.repo){ G.plan = null; G.mock = G.sketch = null; G.code = {}; G.repo = null; }
  const msg = box.querySelector("[data-msg]"), plan = box.querySelector("[data-plan]"), out = box.querySelector("[data-out]"), cp = box.querySelector("[data-copy]");
  const ready = () => { plan.textContent = G.plan.text; plan.hidden = false; out.textContent = gamePrompt(); cp.disabled = false; drawMock(box); };
  box.querySelector("[data-gload]").onclick = async () => {
    msg.textContent = "3주차 기획서를 불러오는 중…"; msg.className = "wr-status";
    try{
      await loadWeek3(); ready();
      const warn = G.from !== "3주차" ? `⚠️ 3주차 기획서가 비어 있어서 ${G.from} 기획서를 불러왔어요. ` : (G.plan.empty ? "⚠️ 기획서가 거의 비어 있어요. " : "");
      msg.textContent = (warn || "✅ 불러왔어요. ") + (G.mock ? "목업 이미지도 찾았어요." : "목업 이미지는 아직 없어요 (2단계 참고).");
      msg.className = "wr-status " + (warn || !G.mock ? "warn" : "ok");
    }catch(_){ msg.textContent = "기획서를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요."; msg.className = "wr-status err"; }
  };
  if(G.plan) ready();
  cp.onclick = () => { const t = gamePrompt(); copyText(t, cp); G.lastPrompt = t; if(putPromptInLog(t)) setStatus("프롬프트를 개발일지 1️⃣에 넣었어요. 💾 저장하기를 눌러 주세요", "warn"); else { try{ sessionStorage.setItem("pendingPrompt:" + W.st.repo, t); }catch(_){} } };
  mountSlot(box, 1); mountSlot(box, 2);
  if(!box.querySelector("[data-rwhat]")) return;   // 학생 페이지(1~4단계만)

  mountReq(box);

  /* 9단계 Word 정리 */
  box.querySelector("[data-logp]").onclick = e => copyText(LOG_PROMPT, e.currentTarget);
  const lmsg = box.querySelector("[data-lmsg]"), llist = box.querySelector("[data-llist]"), lpaste = box.querySelector("[data-lpaste]");
  box.querySelector("[data-lfile]").onchange = async e => {
    const f = e.target.files[0]; if(!f) return; e.target.value = "";
    box.querySelector("[data-lname]").textContent = "📄 " + f.name;
    try{ lpaste.value = /\.docx$/i.test(f.name) ? await docxText(await f.arrayBuffer()) : await f.text(); }
    catch(_){ lmsg.textContent = "파일을 읽지 못했어요. Word(.docx) 파일인지 확인하거나, 아래 '붙여 넣기'를 이용해 주세요."; lmsg.className = "wr-status err"; return; }
    runLog(lpaste.value, lmsg, llist);
  };
  box.querySelector("[data-lfill]").onclick = () => runLog(lpaste.value, lmsg, llist);

  /* 10단계 역질문 → Word 정리 */
  box.querySelector("[data-askp]").onclick = e => copyText(ASK_PROMPT, e.currentTarget);
  box.querySelector("[data-qnap]").onclick = e => copyText(QNA_PROMPT, e.currentTarget);
  const qmsg = box.querySelector("[data-qmsg]"), qlist = box.querySelector("[data-qlist]"), qpaste = box.querySelector("[data-qpaste]");
  box.querySelector("[data-qfile]").onchange = async e => {
    const f = e.target.files[0]; if(!f) return; e.target.value = "";
    box.querySelector("[data-qname]").textContent = "📄 " + f.name;
    try{ qpaste.value = /\.docx$/i.test(f.name) ? await docxText(await f.arrayBuffer()) : await f.text(); }
    catch(_){ qmsg.textContent = "파일을 읽지 못했어요. Word(.docx) 파일인지 확인하거나, 아래 '붙여 넣기'를 이용해 주세요."; qmsg.className = "wr-status err"; return; }
    runQna(qpaste.value, qmsg, qlist);
  };
  box.querySelector("[data-qfill]").onclick = () => runQna(qpaste.value, qmsg, qlist);
}

/* ---------- 🚀 5주차 내 게임 완성하고 올리기 ----------
   ① 4주차에 올린 게임(play/index.html = ver2)과 4주차 개발일지(남은 문제·다음에 할 일)를 불러와요
   ② 출시 전 점검 → ③ 보완 목록 + 게임 코드를 넣은 "이어 만들기" 프롬프트
   ④ 한 가지씩 요청 ⑤ 패치노트를 Word·글로 받아 개발일지 4️⃣·5️⃣·2️⃣에 반영
   ⑥ 완성 버전 올리기: play/index.html + game.json(게임 소개) + 패치노트로 제출 · 썸네일
   ⑦~⑪ Antigravity로 더 만들기 → patchnote.txt 반영 → 폴더의 game.html을 다음 버전으로 올리기
   ⑫ 친구 게임 플레이하고 소감 남기기 · 받은 소감 불러오기 (review.js)
   FINAL_WEEKS에 주차를 넣으면 그 주차 개발일지 작성 화면에 나와요. */
const FINAL_WEEKS = [5];
const DEVLOG5 = "devlog/week05.md";
const F5 = { repo:null, code:"", ver:2, left:[], next:[], fb:[], undo:null };
const onDevlog5 = () => W.doc && (W.doc.path === DEVLOG5 || W.doc.path === UPG_DOC) && W.segs.length;   // 패치노트·게임 소개·올리기는 🏁 마지막 업그레이드 기록에서도 똑같이 써요
const isPlaceholderGame = h => /<title>\s*게임 준비 중\s*<\/title>/.test(h || "");
const cellV = c => c ? (c.ro ? c.text : c.val || "").trim() : "";
const lines = v => String(v || "").split("\n").map(x => x.replace(/^[-*•·]\s*/, "").trim()).filter(x => x && !isBlank(x));

/* 4주차 개발일지에서 남은 문제·다음에 할 일·마지막 버전 번호를 찾아요 */
function readWeek4(md){
  const segs = parseMd(md), out = { left:[], next:[], ver:0, fb:[] };
  const fb = segUnder(/멘토 피드백/, s => s.t === "table", segs);      // 🧑‍🏫 멘토 피드백: 🛠 고칠 점 · 💡 제안만
  if(fb) fb.rows.forEach(r => { const k = cellV(r[1]), v = cellV(r[2]).replace(/\s*\n\s*/g, " ");
    if(v && !isBlank(v) && !/^\(/.test(v) && /🛠|💡|고칠|제안/.test(k)) out.fb.push([cellV(r[0]) || "", v, /💡|제안/.test(k) ? "💡" : "🛠"]); });
  const req = segUnder(/추가 · 수정|수정 요청 기록|추가·수정/, s => s.t === "table", segs);
  if(req) req.rows.forEach(r => { const v = cellV(r[3]); if(v && !isBlank(v) && !/^\(/.test(v)) out.left.push([kindName(cellV(r[0])) || "수정", v]); });
  const nx = segUnder(/다음 주/, s => s.t === "list", segs);
  if(nx) lines(nx.val).forEach(v => out.next.push(["", v]));
  const vt = segUnder(/버전 기록/, s => s.t === "table", segs);
  if(vt) vt.rows.forEach(r => { const m = /ver\s*(\d+)/i.exec(cellV(r[0])); if(m && (cellV(r[1]) || cellV(r[2]))) out.ver = Math.max(out.ver, +m[1]); });
  return out;
}
async function loadFinal(){
  const code = await fetchDoc(GAME_PATH);
  let w4 = null; try{ w4 = await fetchDoc(DEVLOG4); }catch(_){}
  const r = w4 ? readWeek4(w4) : { left:[], next:[], ver:0 };
  Object.assign(F5, { repo:W.st.repo, code:code && !isPlaceholderGame(code) ? code : "", left:r.left, next:r.next, fb:r.fb, ver:r.ver || 2 });
  return F5;
}
const fixTable = () => segUnder(/보완 목록/, s => s.t === "table");
/* 2️⃣ 보완 목록에 4주차 남은 문제·다음에 할 일을 넣어요 (비어 있는 줄에만) */
function prefillFixes(){
  if(!onDevlog5()) return 0;
  const t = fixTable(); if(!t) return 0;
  const have = new Set(t.rows.map(r => normName(cellV(r[1])).slice(0, 20)).filter(Boolean));
  let n = 0;
  F5.left.concat(F5.next).forEach(([k, v]) => {
    const key = normName(v).slice(0, 20); if(!key || have.has(key)) return; have.add(key);
    let r = t.rows.find(r => r.every(c => c.ro || !(c.val || "").trim())); if(!r){ r = t.head.map(() => ({ ro:false, ph:"", val:"" })); t.rows.push(r); }
    if(k){ r[0].val = k; r[0].hl = "new"; } r[1].val = v; r[1].hl = "new"; n++;
  });
  const head = firstTable(); if(head && head.rows[0]) setIfEmpty(head.rows[0][0], today());
  if(n){ renderSegs(document.getElementById("wrDoc")); markDirty(); }
  return n;
}
/* 🧑‍🏫 4주차 피드백 불러오기: 4주차 개발일지 맨 아래 멘토 피드백(🛠 고칠 점 · 💡 제안)을
   5주차 🧑‍🏫 4주차 피드백 반영 표와 2️⃣ 보완 목록 맨 위에 넣어요 (이미 있는 것은 건너뛰어요) */
async function loadFeedback(box){
  const m = box.querySelector("[data-fbmsg]"), out = box.querySelector("[data-fblist]");
  if(!onDevlog5()){ m.textContent = "개발일지를 아직 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요."; m.className = "wr-status err"; return; }
  m.textContent = "4주차 피드백을 불러오는 중…"; m.className = "wr-status";
  let w4 = null; try{ w4 = await fetchDoc(DEVLOG4); }catch(_){}
  const fb = w4 ? readWeek4(w4).fb : []; F5.fb = fb;
  if(!fb.length){ m.textContent = "아직 선생님 피드백이 없어요. 피드백이 올라오면 다시 눌러 주세요."; m.className = "wr-status warn"; out.innerHTML = ""; return; }
  out.innerHTML = `<ul class="wr-ai-steps">${fb.map(x => `<li>${esc(x[2])} <b>${esc(x[0])}</b> ${esc(x[1])}</li>`).join("")}</ul>`;
  W.segs.forEach(s => { delete s.hl; if(s.rows) s.rows.forEach(r => r.forEach(c => delete c.hl)); });
  let a = 0, b = 0;
  const ft = segUnder(/피드백 반영/, s => s.t === "table");
  if(ft) fb.forEach(([no, v]) => {
    const key = normName(v).slice(0, 20); if(ft.rows.some(r => normName(cellV(r[1])).slice(0, 20) === key)) return;
    let r = ft.rows.find(r => r.every(c => c.ro || !(c.val || "").trim())); if(!r){ r = ft.head.map(() => ({ ro:false, ph:"", val:"" })); ft.rows.push(r); }
    if(r[0] && !r[0].ro){ r[0].val = no; r[0].hl = "new"; } if(r[1] && !r[1].ro){ r[1].val = v; r[1].hl = "new"; } a++;
  });
  const t = fixTable();
  if(t){
    const have = new Set(t.rows.map(r => normName(cellV(r[1])).slice(0, 20)).filter(Boolean)), add = [];
    fb.forEach(([no, v]) => { const txt = `[피드백 ${no}] ${v}`, key = normName(txt).slice(0, 20); if(have.has(key)) return; have.add(key);
      const r = t.head.map(() => ({ ro:false, ph:"", val:"" })); r[0].val = "수정"; r[1].val = txt; r[0].hl = r[1].hl = "new"; add.push(r); });
    if(add.length){                     // 맨 위에 넣고, 그만큼 맨 아래 빈 줄을 줄여요
      t.rows.unshift(...add); b = add.length;
      for(let k = 0; k < add.length; k++){ const i = t.rows.length - 1; if(i >= add.length && t.rows[i].every(c => c.ro || !(c.val || "").trim())) t.rows.splice(i, 1); }
    }
  }
  const head = firstTable(); if(head && head.rows[0]) setIfEmpty(head.rows[0][0], today());
  if(a || b){ renderSegs(document.getElementById("wrDoc")); markDirty();
    m.textContent = `✅ 피드백 ${fb.length}개를 불러왔어요. 🧑‍🏫 4주차 피드백 반영 표에 ${a}개, 2️⃣ 보완 목록 맨 위에 ${b}개를 넣었어요 (초록 칸). 💾 저장하기를 눌러 주세요.`; m.className = "wr-status ok"; }
  else { m.textContent = `피드백 ${fb.length}개를 확인했어요. 이미 개발일지에 들어 있어요.`; m.className = "wr-status ok"; }
}
function fixList(){
  const t = onDevlog5() && fixTable(), out = [];
  if(t) t.rows.forEach(r => { const v = cellV(r[1]); if(v) out.push([kindName(cellV(r[0])), v]); });
  if(!out.length) F5.fb.map(([no, v]) => ["수정", `[피드백 ${no}] ${v}`]).concat(F5.left, F5.next).forEach(x => out.push(x));
  return out;
}

const CONT_PROMPT = `너는 고등학생과 함께 HTML 웹게임을 완성하는 게임 개발자야.
맨 아래 [지금 게임 코드]는 내가 4주차까지 만든 게임(ver{{VER}})이야. 이번 주에는 이 게임을 친구들이 실제로 플레이할 수 있는 "완성 버전"으로 보완할 거야.

[규칙]
- 지금 게임 코드에서 이어서 고쳐. 처음부터 새로 만들지 마.
- 내가 요청한 것만 바꾸고, 나머지(화면 배치, 색, 조작, 규칙, 설정값)는 그대로 둬.
- HTML 파일 하나에 HTML, CSS, JavaScript를 모두 넣고, 외부 파일·라이브러리 없이 브라우저에서 바로 실행되게 해.
- 고칠 때마다 전체 코드를 Canvas에 다시 보여 주고, 무엇을 바꿨는지 한 줄로 알려 줘.

[완성 버전 기본 점검]
시작 화면(제목·조작법·시작 버튼) / 클리어 화면 / 게임오버 화면 / 다시 하기(처음처럼 시작) / 점수·시간·목숨 표시 / 방향키·스페이스를 눌러도 페이지가 스크롤되지 않음 / 화면 크기에 맞게 보임

[이번 주 보완 목록]
{{FIX}}

[이렇게 진행해 줘]
1. 먼저 아래 코드를 아무것도 바꾸지 말고 Canvas에 그대로 열어 줘.
2. [완성 버전 기본 점검]을 | 점검할 것 | ✅ 있음 / ❌ 없음 | 표로 보여 줘. (아직 고치지는 마)
3. "보완 목록 1번부터 할까?"라고 물어봐 줘. 내가 하자고 하면 그때 한 가지씩만 고쳐 줘.`;
function contPrompt(withCode){
  const fx = fixList();
  const fix = fx.length ? fx.map((x, i) => `${i + 1}. ${x[0] ? `[${x[0]}] ` : ""}${x[1]}`).join("\n") : "(아직 정하지 않았어. 2번 점검 결과를 보고 같이 정하자)";
  const head = CONT_PROMPT.replace("{{VER}}", F5.ver).replace("{{FIX}}", fix);
  const n = F5.code ? F5.code.split("\n").length : 0;
  return head + "\n\n[지금 게임 코드]\n" + (withCode ? "```html\n" + F5.code.trim() + "\n```" : `(ver${F5.ver} 게임 코드 ${n}줄을 함께 보냈어요)`);
}
function putContInLog(){
  if(!onDevlog5()) return false;
  const c = segUnder(/이어 만들기/, s => s.t === "code"); if(!c) return false;
  c.val = contPrompt(false); renderSegs(document.getElementById("wrDoc")); markDirty(); return true;
}

/* ⑦~⑪ 2부 · Antigravity로 더 만들기
   1부(Gemini)에서 보완한 game.html + 기획서.md를 한 폴더에 넣고 Antigravity 에이전트에게 맡겨요.
   패치노트(patchnote.txt)는 10단계에서 반영하고, 완성 게임은 11단계에서 다음 버전으로 올려요. */
const AG_GUIDE = "https://ongo-gamedev2026.github.io/materials/week5/antigravity_week5.html";
const AG_PROMPT = `너는 고등학생과 함께 HTML 웹게임을 완성하는 게임 개발자야.
이 폴더에 내 게임 자료가 있어.
- game.html : Gemini로 보완을 마친 지금 내 게임
- 기획서.md : 내가 정리한 게임 기획서

[먼저 할 일]
1. 두 파일을 읽고, 기획서와 지금 게임을 비교해서 표로 정리해 줘.
   | 기획서 내용 | 게임에 있나요? (✅ 있음 / 🔺 조금 다름 / ❌ 없음) |
2. 이어서 만들면 좋을 것을 중요한 순서대로 3가지 제안해 줘.
내가 고르고 "좋아"라고 하기 전에는 코드를 고치지 마.

[만드는 규칙]
- 고치기 전에 game.html을 game-backup.html로 복사해 둬.
- game.html 파일 하나에 HTML·CSS·JavaScript를 모두 넣고, 외부 파일이나 라이브러리는 쓰지 마.
- 지금 잘 되는 기능은 망가뜨리지 마.
- 기획서에 없는 기능은 마음대로 넣지 마.
- 속도·시간·개수 같은 숫자는 코드 맨 위 "설정값"에 모아 두고 한국어 주석을 달아.

[고친 다음]
브라우저로 직접 실행해서 시작 → 플레이 → 클리어/게임오버 → 다시 하기가 되는지 확인하고 표로 알려 줘.`;
const AG_PATCH = `game-backup.html(처음 게임)과 지금 game.html을 비교하고, 우리가 나눈 대화를 처음부터 끝까지 살펴봐서 이번에 바뀐 내용을 "패치노트"로 정리해 줘.
이 폴더에 patchnote.txt 파일로 저장하고, 같은 내용을 글로도 보여 줘.

[규칙]
- 게임을 처음 하는 친구가 읽는다고 생각하고, 쉬운 말로 한 줄에 하나씩 써.
- 숫자가 바뀌었으면 숫자도 써. (예: 적 속도 3 → 2)
- 실제로 바꾸지 않은 것은 지어내지 마. 해당하는 것이 없으면 "없음"이라고 써.
- 대괄호 [ ] 안의 칸 이름은 절대 바꾸지 말고, 한 줄에 하나씩 써. 표로 만들지 마. 칸은 | 로 나눠.

[게임 제목]
[한 줄 소개] 처음 하는 사람에게 이 게임을 한 문장으로
[목표] 이기는 방법(클리어 조건)을 한 문장으로
[조작] 키 | 동작   (하나마다 한 줄)
[새로 추가] 새로 생긴 기능 (하나마다 한 줄)
[바뀐 점] 있던 것을 바꾼 점 (하나마다 한 줄)
[고친 버그] 고친 버그 (하나마다 한 줄)
[남은 문제] 아직 해결하지 못한 것 (하나마다 한 줄)
[보완 결과] 내가 고른 제안 | ✅ 잘 됨 / 🔺 조금 됨 / ❌ 안 됨   (고른 것마다 한 줄. 내가 결과를 말하지 않았으면 ❓ 확인 필요)`;
function putAgInLog(text){
  if(!onDevlog5()) return false;
  const c = segUnder(/Antigravity/, s => s.t === "code"); if(!c) return false;
  c.val = text || AG_PROMPT; renderSegs(document.getElementById("wrDoc")); markDirty(); return true;
}
async function dlAgFiles(box){
  const m = box.querySelector("[data-amsg]"); m.textContent = "내 게임과 기획서를 불러오는 중…"; m.className = "wr-status";
  try{
    const game = await fetchDoc(GAME_PATH);
    let plan = await fetchDoc(PLAN_PATH); if(plan == null) plan = await fetchDoc(SRC_PATH);
    const got = [];
    if(game && !isPlaceholderGame(game)){ dl("game.html", new Blob([game], { type:"text/html;charset=utf-8" })); got.push("game.html"); }
    if(plan){ setTimeout(() => dl("기획서.md", new Blob([plan], { type:"text/markdown;charset=utf-8" })), 400); got.push("기획서.md"); }
    if(!got.length){ m.textContent = "올린 게임과 기획서를 찾지 못했어요. 선생님께 알려 주세요."; m.className = "wr-status err"; return; }
    m.innerHTML = `💾 <b>${got.join(", ")}</b>을 내려받았어요. 두 파일을 <b>내 게임 폴더</b>로 옮겨요.` + (got.includes("game.html") ? "" : " (올린 게임이 없어서 기획서만 받았어요)");
    m.className = "wr-status ok";
  }catch(_){ m.textContent = "불러오지 못했어요. 잠시 뒤 다시 눌러 주세요."; m.className = "wr-status err"; }
}

/* ⑤ 패치노트 */
const PATCH_PROMPT = `지금까지 우리가 나눈 대화를 처음부터 끝까지 살펴보고, 이번에 게임을 보완한 내용을 "패치노트"로 정리해서 아래 형식 그대로 Word 문서 파일로 만들어 줘. (파일을 만들 수 없으면 글로 보여 줘.)

[규칙]
- 처음에 보낸 ver2 게임 코드와 지금 마지막 게임 코드를 비교해서 써.
- 게임을 처음 하는 친구가 읽는다고 생각하고, 쉬운 말로 한 줄에 하나씩 써.
- 숫자가 바뀌었으면 숫자도 써. (예: 적 속도 3 → 2)
- 실제로 바꾸지 않은 것은 지어내지 마. 해당하는 것이 없으면 "없음"이라고 써.
- 대괄호 [ ] 안의 칸 이름은 절대 바꾸지 말고, 한 줄에 하나씩 써. 표로 만들지 마. 칸은 | 로 나눠.

[게임 제목]
[한 줄 소개] 처음 하는 사람에게 이 게임을 한 문장으로
[목표] 이기는 방법(클리어 조건)을 한 문장으로
[조작] 키 | 동작   (하나마다 한 줄)
[새로 추가] 새로 생긴 기능 (하나마다 한 줄)
[바뀐 점] 있던 것을 바꾼 점 (하나마다 한 줄)
[고친 버그] 고친 버그 (하나마다 한 줄)
[남은 문제] 아직 해결하지 못한 것 (하나마다 한 줄)
[보완 결과] 보완할 것 | ✅ 잘 됨 / 🔺 조금 됨 / ❌ 안 됨   (처음에 보낸 [이번 주 보완 목록]마다 한 줄. 내가 결과를 말하지 않았으면 ❓ 확인 필요)`;
function parsePatch(text){
  const P = { title:"", intro:"", goal:"", keys:[], add:[], chg:[], fix:[], left:[], res:[] }; let hit = 0;
  text.replace(/\r/g, "").split("\n").forEach(raw => {
    const l = raw.replace(/\*\*/g, "").replace(/^[\s>*•·\-–]+/, "").trim();
    const m = l.match(/^\[\s*([^\]]+?)\s*\]\s*[:：]?\s*(.*)$/); if(!m) return;
    const tag = m[1].replace(/\s/g, ""), val = m[2].trim();
    const cells = () => { let c = val.split("|").map(x => x.trim()); if(c[0] === "") c.shift(); if(c[c.length-1] === "") c.pop(); return c; };
    hit++;
    if(/제목/.test(tag)) P.title = val;
    else if(/소개/.test(tag)) P.intro = val;
    else if(/목표|클리어/.test(tag)) P.goal = val;
    else if(/조작|키/.test(tag)){ const c = cells(); if(!isBlank(c[0]) && c.length > 1) P.keys.push([c[0], c.slice(1).join(" | ")]); }
    else if(/보완결과|결과/.test(tag)){ const c = cells(); if(!isBlank(c[0])) P.res.push([c[0], c[1] || ""]); }
    else if(/추가/.test(tag)){ if(!isBlank(val)) P.add.push(val); }
    else if(/바뀐|변경|수정/.test(tag)){ if(!isBlank(val)) P.chg.push(val); }
    else if(/버그/.test(tag)){ if(!isBlank(val)) P.fix.push(val); }
    else if(/남은|알려진/.test(tag)){ if(!isBlank(val)) P.left.push(val); }
    else hit--;
  });
  return hit ? P : null;
}
const ansUnder = (re, lab) => segUnder(re, s => s.t === "ans" && lab.test(s.label));
function setAns(s, v, log, name){
  if(!s || isBlank(v)) return;
  if((s.val || "").trim() === v.trim()) return;
  s.hl = (s.val || "").trim() ? "chg" : "new"; s.val = v; log.push((s.hl === "new" ? "➕ " : "✏️ ") + name);
}
function mergePatch(P){
  const log = [];
  const head = firstTable(); if(head && head.rows[0] && setIfEmpty(head.rows[0][1], P.title)) log.push("➕ 내 게임 제목");
  const bul = a => a.length ? a.map(x => "- " + x).join("\n") : "";
  setAns(ansUnder(/패치노트/, /새로 추가/), bul(P.add), log, "패치노트 · 새로 추가");
  setAns(ansUnder(/패치노트/, /바뀐 점/), bul(P.chg), log, "패치노트 · 바뀐 점");
  setAns(ansUnder(/패치노트/, /고친 버그/), bul(P.fix), log, "패치노트 · 고친 버그");
  setAns(ansUnder(/패치노트/, /남은 문제/), bul(P.left), log, "패치노트 · 아직 남은 문제");
  const intro = ansUnder(/게임 소개/, /한 줄 소개/), goal = ansUnder(/게임 소개/, /목표/);
  if(intro && !(intro.val || "").trim()) setAns(intro, P.intro, log, "게임 소개 · 한 줄 소개");
  if(goal && !(goal.val || "").trim()) setAns(goal, P.goal, log, "게임 소개 · 목표");
  const kt = segUnder(/게임 소개/, s => s.t === "table");
  if(kt && P.keys.length){
    const have = new Set(kt.rows.map(r => normName(cellV(r[0]))).filter(Boolean)); let n = 0;
    P.keys.forEach(([k, a]) => { if(have.has(normName(k))) return; have.add(normName(k));
      let r = kt.rows.find(r => r.every(c => c.ro || !(c.val || "").trim())); if(!r){ r = kt.head.map(() => ({ ro:false, ph:"", val:"" })); kt.rows.push(r); }
      r[0].val = k; r[1].val = a; r[0].hl = r[1].hl = "new"; n++; });
    if(n) log.push(`➕ 조작 키 ${n}개`);
  }
  const ft = fixTable();
  if(ft) P.res.forEach(([item, res]) => {
    const k = normName(item).slice(0, 12); if(!k) return;
    const r = ft.rows.find(r => { const v = normName(cellV(r[1])); return v && (v.includes(k) || k.includes(v.slice(0, 12))); });
    const c = r && r[2]; if(c && !c.ro && !(c.val || "").trim() && !isBlank(res)){ c.val = res; c.hl = "new"; log.push(`✅ 보완 결과: ${item.slice(0, 24)}`); }
  });
  return log;
}
function runPatch(text, msg, list){
  const P = parsePatch(text);
  if(!P){ msg.textContent = "정해진 형식([새로 추가] 같은 줄)을 찾지 못했어요. 패치노트 요청 프롬프트로 다시 받아 주세요."; msg.className = "wr-status err"; return; }
  if(!onDevlog5()){ msg.textContent = "개발일지를 아직 불러오지 못했어요. 잠시 뒤 다시 올려 주세요."; msg.className = "wr-status err"; return; }
  W.segs.forEach(s => { delete s.hl; if(s.rows) s.rows.forEach(r => r.forEach(c => delete c.hl)); });
  F5.undo = JSON.stringify(W.segs);
  const log = mergePatch(P);
  renderSegs(document.getElementById("wrDoc"));
  if(!log.length){ msg.textContent = "새로 채울 칸이 없어요. 이미 개발일지에 들어 있는 내용이에요."; msg.className = "wr-status"; list.innerHTML = ""; return; }
  markDirty(); drawPatchPeek();
  msg.textContent = `✅ ${log.length}곳을 채웠어요. 초록(새로 넣음)·노랑(바뀜) 칸을 확인하고 💾 저장하기를 눌러요.`; msg.className = "wr-status ok";
  list.innerHTML = `<ul>${log.map(x => `<li>${esc(x)}</li>`).join("")}</ul><button class="btn" type="button" data-undo>↩️ 채우기 전으로 되돌리기</button>`;
  list.querySelector("[data-undo]").onclick = () => { W.segs = JSON.parse(F5.undo); renderSegs(document.getElementById("wrDoc")); list.innerHTML = ""; drawPatchPeek(); msg.textContent = "되돌렸어요."; msg.className = "wr-status"; };
}
/* 개발일지 4️⃣ → 제출·게임 페이지에 들어갈 패치노트 */
function patchMd(ver){
  const get = re => { const s = onDevlog5() && ansUnder(/패치노트/, re); return s ? lines(s.val) : []; };
  const part = (t, a) => a.length ? `### ${t}\n${a.map(x => "- " + x).join("\n")}\n` : "";
  const body = part("✨ 새로 추가", get(/새로 추가/)) + part("🔧 바뀐 점", get(/바뀐 점/)) + part("🐞 고친 버그", get(/고친 버그/)) + part("⚠️ 아직 남은 문제", get(/남은 문제/));
  return `## 🛠 패치노트 · 게임 ver${ver}\n` + (body || "- 바뀐 점: \n");
}
/* 개발일지 4️⃣ 버전 칸(예: ver3 (2026. 11. 4.))의 번호, 없으면 다음 번호 */
function logVer(){ const m = /ver\s*(\d+)/i.exec(((onDevlog5() && ansUnder(/패치노트/, /버전/)) || {}).val || ""); return m ? +m[1] : F5.ver + 1; }
function gameInfo(ver){
  const a = re => { const s = ansUnder(/게임 소개/, re); return s ? s.val.trim() : ""; };
  const head = firstTable(), kt = segUnder(/게임 소개/, s => s.t === "table");
  return { title:head && head.rows[0] ? cellV(head.rows[0][1]) : "", intro:a(/한 줄 소개/), goal:a(/목표/),
    controls:kt ? kt.rows.map(r => [cellV(r[0]), cellV(r[1])]).filter(r => r[0] || r[1]) : [], ver:"ver" + ver, updated:new Date().toISOString() };
}
async function putFile(path, b64, message){
  const g = await gh(`${repoPath()}/contents/${encodeURI(path)}?ref=main`);
  const body = { message, content:b64, branch:"main" }; if(g.ok) body.sha = (await g.json()).sha;
  const r = await gh(`${repoPath()}/contents/${encodeURI(path)}`, { method:"PUT", body:JSON.stringify(body), headers:{ "Content-Type":"application/json" } });
  if(r.status === 401 || r.status === 403 || r.status === 404) throw new Error("저장 권한이 없어요. 열쇠를 확인해 주세요.");
  if(!r.ok) throw new Error("올리지 못했어요. 잠시 뒤 다시 해 주세요.");
}
/* 게임 html이 같은 폴더의 다른 파일(css·js·그림)을 부르면 사이트에 올렸을 때 깨져요 */
function localRefs(html){
  const out = new Set(), re = /<(?:script|link|img|audio|source|video)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["']/gi; let m;
  while((m = re.exec(html))){ const u = m[1].trim(); if(!/^(https?:|data:|blob:|\/\/|#|javascript:|mailto:)/i.test(u)) out.add(u); }
  return [...out];
}
async function uploadFinal(ver, code, msg, tool, folder){
  tool = tool || "Gemini";
  if(!getKey(W.st.repo)){ msg.textContent = "먼저 위에서 열쇠(코드)를 넣어 주세요."; msg.className = "wr-status err"; document.getElementById("wrKey").scrollIntoView({ behavior:"smooth" }); return; }
  if(!looksGame(code)){ msg.textContent = "게임 코드가 아닌 것 같아요. <html>부터 </html>까지 전체 코드를 넣어 주세요."; msg.className = "wr-status err"; return; }
  if(!onDevlog5()){ msg.textContent = "개발일지를 아직 불러오지 못했어요."; msg.className = "wr-status err"; return; }
  const refs = folder ? [] : localRefs(code);
  if(refs.length && !confirm(`이 게임은 다른 파일(${refs.slice(0, 3).join(", ")}${refs.length > 3 ? " 등" : ""})을 함께 써요. 여기서는 html 하나만 올라가서 게임이 깨질 수 있어요.\n그림·소리까지 올리려면 왼쪽 메뉴 🏁 마지막 업그레이드에서 게임 폴더째 올려요. 그래도 html만 올릴까요?`)) return;
  const info = gameInfo(ver); info.tool = tool; if(folder){ info.files = folder.length; info.assets = true; }
  const what = folder ? "마지막 업그레이드" : "완성 게임";
  if(!lines((ansUnder(/패치노트/, /새로 추가/) || {}).val).length && !lines((ansUnder(/패치노트/, /바뀐 점/) || {}).val).length && !lines((ansUnder(/패치노트/, /고친 버그/) || {}).val).length
     && !confirm(W.doc.path === UPG_DOC ? "패치노트(3️⃣)가 비어 있어요. 4단계에서 패치노트를 먼저 받는 걸 추천해요. 그래도 올릴까요?" : "패치노트(4️⃣)가 비어 있어요. 5단계에서 패치노트를 먼저 받는 걸 추천해요. 그래도 올릴까요?")) return;
  msg.textContent = `ver${ver} ${what}을 올리는 중…`; msg.className = "wr-status";
  try{
    if(folder) await putFolder(folder, `${wkName(W.w)} · 게임 업그레이드 ver${ver} 올리기 (${tool} · 파일 ${folder.length}개 · 사이트에서)`,
      (n, all) => { msg.textContent = `ver${ver} 게임 폴더를 올리는 중… 파일 ${n} / ${all}`; });
    else await putFile(GAME_PATH, b64enc(code), `${W.w.week}주차 완성 게임 ver${ver} 올리기 (${tool} · 사이트에서)`);
    await putFile("game.json", b64enc(JSON.stringify(info, null, 2) + "\n"), `게임 소개 저장 (ver${ver})`);
    const head = firstTable();
    if(head && head.rows[0]){ setIfEmpty(head.rows[0][0], today()); const c = head.rows[0][2]; if(c && !c.ro){ c.val = "ver" + ver; c.hl = "new"; } }
    const vs = ansUnder(/패치노트/, /버전/); if(vs){ vs.val = `ver${ver} (${today()})`; vs.hl = "new"; }
    renderSegs(document.getElementById("wrDoc")); markDirty();
    if(!(await save(true))){ msg.textContent = `ver${ver} 게임은 올렸어요. 개발일지 저장이 안 됐으니 아래 💾 저장하기를 누른 뒤 📮 제출하기로 제출해 주세요.`; msg.className = "wr-status warn"; return; }
    const v = await nextVersion();
    const rr = await gh(`${repoPath()}/releases`, { method:"POST", headers:{ "Content-Type":"application/json" },
      body:JSON.stringify({ tag_name:`week${W.w.week}-v${v}`, target_commitish:"main", name:`${wkName(W.w)} v${v} 제출 · ${what} ver${ver} (${tool}${folder ? ` · 파일 ${folder.length}개` : ""})`, body:patchMd(ver) }) });
    if(!rr.ok) throw new Error(`게임은 올렸지만 제출(v${v})은 하지 못했어요. 아래 📮 제출하기를 눌러 주세요.`);
    F5.ver = ver; document.querySelectorAll("#wrFinal [data-fver]").forEach(x => { x.value = ver + 1; }); drawPatchPeek();
    msg.innerHTML = `🎉 ${folder ? `그림·소리 파일까지 ${folder.length}개를 담은 ` : tool === "Antigravity" ? "Antigravity로 만든 " : ""}${what} <b>ver${ver}</b>을 올리고 <b>${wkName(W.w)} v${v}</b>로 제출했어요. <a href="${hubUrl(W.st)}versions.html" target="_blank" rel="noopener">내 게임 페이지 열기 ↗</a> (반영까지 1~2분 걸릴 수 있어요)`;
    msg.className = "wr-status ok";
  }catch(e){ msg.textContent = e.message || "게임을 올리지 못했어요."; msg.className = "wr-status err"; }
}
/* 썸네일: 붙여 넣거나 고른 화면 사진을 PNG(가로 최대 960px)로 바꿔 thumbnail.png로 올려요 */
async function toPng(file){
  let bmp; try{ bmp = await createImageBitmap(file); }catch(_){ throw new Error("이 그림은 열 수 없어요. png나 jpg로 올려 주세요."); }
  const sc = Math.min(1, 960 / bmp.width), cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise(res => cv.toBlob(res, "image/png"));
  const b64 = await new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.readAsDataURL(blob); });
  return { blob, b64 };
}
async function uploadThumb(file, box){
  const m = box.querySelector("[data-tmsg]");
  if(!getKey(W.st.repo)){ m.textContent = "먼저 위에서 열쇠(코드)를 넣어 주세요."; m.className = "wr-status err"; return; }
  m.textContent = "화면 사진을 올리는 중…"; m.className = "wr-status";
  try{ const im = await toPng(file); await putFile("thumbnail.png", im.b64, "게임 화면 사진(썸네일) 올리기 (사이트에서)");
    box.querySelector("[data-tprev]").innerHTML = `<img src="${URL.createObjectURL(im.blob)}" alt="내 게임 화면">`;
    m.textContent = "✅ 올렸어요! 마을과 주차 카드에 내 게임 화면이 보여요. (반영까지 1~2분)"; m.className = "wr-status ok"; }
  catch(e){ m.textContent = e.message || "올리지 못했어요."; m.className = "wr-status err"; }
}

/* ⑦ 소감 */
async function loadReviews(box){
  const m = box.querySelector("[data-vmsg]"), list = box.querySelector("[data-vlist]");
  if(!window.Reviews){ m.textContent = "소감 기능을 불러오지 못했어요. 새로고침해 주세요."; m.className = "wr-status err"; return null; }
  m.textContent = "친구들 소감을 모으는 중…"; m.className = "wr-status";
  const A = await Reviews.all(), me = W.st.repo, got = Reviews.received(A, me), gave = Reviews.given(A, me);
  const avg = Reviews.average(got);
  list.innerHTML = `<div class="wr-friends">${S.students.filter(s => s.repo !== me).map(s => { const n = gave.filter(g => g.to === s.repo).length, r = Reviews.received(A, s.repo).length;
      return `<a class="wr-friend${n ? " done" : ""}" href="${hubUrl(s)}versions.html#reviews" target="_blank" rel="noopener"><b>🎮 ${esc(label(s))}</b><small>${n ? "✅ 소감 남김" : "아직 안 남김"} · 소감 ${r}개</small></a>`; }).join("")}</div>`;
  m.textContent = `내가 남긴 소감 ${new Set(gave.map(g => g.to)).size}명 / 받은 소감 ${got.length}개${avg ? ` · 평균 ⭐${avg.avg.toFixed(1)}` : ""}`; m.className = "wr-status ok";
  return { got, gave };
}
function mergeReviews(R){
  const log = [];
  const t6 = segUnder(/친구들이 남긴/, s => s.t === "table");
  if(t6) R.got.forEach(g => {
    const who = g.name || Reviews.who(g.from), key = normName(g.good).slice(0, 20);
    if(t6.rows.some(r => normName(cellV(r[2])).slice(0, 20) === key && key)) return;
    let r = t6.rows.find(r => r.every(c => c.ro || !(c.val || "").trim())); if(!r){ r = t6.head.map(() => ({ ro:false, ph:"", val:"" })); t6.rows.push(r); }
    [who, g.stars ? "⭐" + g.stars : "", g.good, g.idea || ""].forEach((v, i) => { if(r[i] && !r[i].ro && v){ r[i].val = v; r[i].hl = "new"; } });
    log.push(`🆕 받은 소감: ${who}`);
  });
  const t7 = segUnder(/내가 남긴/, s => s.t === "table");
  if(t7) R.gave.forEach(g => {
    const who = Reviews.who(g.to), key = normName(g.good).slice(0, 20);
    if(t7.rows.some(r => normName(cellV(r[2])).slice(0, 20) === key && key)) return;
    let r = t7.rows.find(r => r.every(c => c.ro || !(c.val || "").trim())); if(!r){ r = t7.head.map(() => ({ ro:false, ph:"", val:"" })); t7.rows.push(r); }
    [who, g.stars ? "⭐" + g.stars : "", g.good].forEach((v, i) => { if(r[i] && !r[i].ro && v){ r[i].val = v; r[i].hl = "new"; } });
    log.push(`🆕 내가 남긴 소감: ${who}`);
  });
  return log;
}

function finalSlotHtml(ag){
  const id = ag ? "f5ver-ag" : "f5ver";
  return `<div class="wr-slot" data-fslot="${ag ? "Antigravity" : "Gemini"}">
      <div class="wr-ai-drop"><label class="btn${ag ? " primary" : ""}"><input type="file" accept=".html,.htm,.txt" data-gfile hidden>📄 ${ag ? "내 게임 폴더의 game.html 고르기" : "내려받은 html 파일 고르기"}</label><span class="hint" data-gname style="margin:0">${ag ? "또는 Antigravity 편집기에서 game.html 코드를 전체 복사해 붙여 넣어요" : "또는 아래 칸에 마지막 코드를 붙여 넣어요"}</span></div>
      <textarea class="wr-in mono wr-ai-paste" rows="4" data-gcode placeholder="${ag ? "game.html 파일을 고르면 코드가 여기에 들어와요" : "Gemini Canvas의 마지막 코드(</>)를 전체 선택해 복사한 뒤 여기에 붙여 넣어요"}"></textarea>
      <div class="btns"><button class="btn" type="button" data-gprev>▶ 미리 해 보기</button><button class="btn" type="button" data-gdl>💾 html 내려받기</button></div>
      <div class="wr-game-prev" data-gbox hidden><iframe sandbox="allow-scripts allow-pointer-lock" title="완성 버전 미리 보기" data-gframe></iframe></div>
      <div class="wr-ver-row"><label class="wr-label" for="${id}">🏷️ 완성 버전 번호</label> ver <input id="${id}" type="number" min="2" max="99" data-fver> <span class="hint" style="margin:0">${ag ? "1부에서 ver3을 올렸다면 ver4예요. 또 고쳐서 올리면 ver5, ver6…" : "4주차 ver2 다음이면 ver3이에요. 또 고쳐서 올리면 ver4, ver5…"}</span></div>
      <details class="wr-ai-peek"${ag ? "" : " open"}><summary>📜 함께 올라갈 패치노트 (개발일지 4️⃣에서 고쳐요)</summary><pre class="wr-ai-out" data-fpeek></pre></details>
      <div class="btns" style="margin-top:8px"><button class="btn primary" type="button" data-fup>${ag ? "🛸 Antigravity 게임 올리고 제출하기" : "🚀 완성 버전 올리고 제출하기"}</button></div>
      <p class="wr-status" data-gmsg></p>
    </div>`;
}
function drawPatchPeek(){
  document.querySelectorAll("#wrFinal [data-fslot], #wrFinal [data-upslot]").forEach(sl => {
    const el = sl.querySelector("[data-fpeek]"), v = +sl.querySelector("[data-fver]").value || F5.ver + 1;
    el.textContent = onDevlog5() ? patchMd(v) : "개발일지를 불러오는 중…";
  });
}
/* 6단계(Gemini) · 11단계(Antigravity) 올리기 칸을 같은 방법으로 연결해요 */
function mountSlot(sl){
  const tool = sl.dataset.fslot, code = sl.querySelector("[data-gcode]"), gmsg = sl.querySelector("[data-gmsg]"), frame = sl.querySelector("[data-gframe]"), pbox = sl.querySelector("[data-gbox]"), verIn = sl.querySelector("[data-fver]");
  verIn.value = F5.ver + 1;
  sl.querySelector("[data-gfile]").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if(!f) return; code.value = await f.text(); sl.querySelector("[data-gname]").textContent = "📄 " + f.name;
    const refs = localRefs(cleanCode(code.value));
    if(refs.length){ gmsg.innerHTML = `⚠️ 이 게임은 <b>${esc(refs.slice(0, 3).join(", "))}</b>${refs.length > 3 ? " 등" : ""} 다른 파일을 함께 써요. 여기서는 html 하나만 올라가니, 그림·소리까지 올리려면 왼쪽 메뉴 <b>🏁 마지막 업그레이드</b>에서 게임 폴더째 올려요.`; gmsg.className = "wr-status warn"; }
    else { gmsg.textContent = "📄 파일을 넣었어요. ▶ 미리 해 보기로 끝까지 해 본 다음 올려요."; gmsg.className = "wr-status ok"; } };
  const get = () => { const s = cleanCode(code.value); if(!looksGame(s)){ gmsg.textContent = "게임 코드가 아닌 것 같아요. <html>부터 </html>까지 전체 코드를 넣어 주세요."; gmsg.className = "wr-status err"; return null; } return s; };
  sl.querySelector("[data-gprev]").onclick = () => { const s = get(); if(!s) return; pbox.hidden = false; frame.srcdoc = s; setTimeout(() => frame.focus(), 300); };
  sl.querySelector("[data-gdl]").onclick = () => { const s = get(); if(!s) return; dl(`ver${+verIn.value || 3}.html`, new Blob([s], { type:"text/html;charset=utf-8" })); gmsg.textContent = "💾 내려받았어요. 컴퓨터에 잘 보관해 두세요."; gmsg.className = "wr-status ok"; };
  verIn.oninput = drawPatchPeek;
  sl.querySelector("[data-fpeek]").closest("details").ontoggle = drawPatchPeek;
  sl.querySelector("[data-fup]").onclick = async ev => { const s = get(); if(!s) return; const v = Math.max(2, Math.round(+verIn.value || 3)); const b = ev.currentTarget; b.disabled = true;
    await uploadFinal(v, s, gmsg, tool); b.disabled = false; };
}
function finalBox(lite, st){
  st = st || W.st;
  const gem = `<a href="https://gemini.google.com/" target="_blank" rel="noopener">Gemini ↗</a>`;
  if(lite) return `<section class="wr-ai" id="wrFinal">
    <div class="wr-ai-title">🚀 내 게임 완성하고 올리기 <span>4주차 게임 → Gemini 보완 → Antigravity로 더 만들기 → 패치노트 → 완성 버전 → 플레이 소감</span></div>
    <p class="hint">5주차는 <b>작성하기 화면</b>에서 단계별로 진행해요. 4주차 게임 불러오기부터 완성 버전 올리기, 친구 소감 불러오기까지 한 화면에 있어요.</p>
    <div class="btns"><a class="btn primary" href="#/write/${W.w.week}/${esc(st.repo)}/0">✏️ 작성하기에서 시작하기</a><a class="btn" href="${hubUrl(st)}versions.html#reviews" target="_blank" rel="noopener">🎮 내 게임 페이지 · 받은 소감</a></div>
  </section>`;
  return `<section class="wr-ai" id="wrFinal">
    <div class="wr-ai-title">🚀 내 게임 완성하고 올리기 <span>4주차 게임 → Gemini 보완 → Antigravity로 더 만들기 → 패치노트 → 완성 버전 → 플레이 소감</span></div>
    <p class="wr-label" style="margin:2px 0 6px">🤖 1부 · Gemini로 4주차 게임 보완하기 <span class="hint">멘토 피드백부터 고쳐요</span></p>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>1</i>4주차 게임 불러오기 <span>지금 올라가 있는 내 게임(ver2)</span></div>
      <div class="btns"><button class="btn primary" type="button" data-fload>📥 4주차 게임 불러오기</button></div>
      <p class="wr-status" data-fmsg></p>
      <div data-fgame hidden>
        <div class="wr-game-prev"><iframe sandbox="allow-scripts allow-pointer-lock" title="4주차 게임" data-fframe></iframe></div>
        <div class="btns"><button class="btn" type="button" data-fdl>💾 지금 게임 내려받기</button></div>
        <div data-fleft></div>
      </div>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>2</i>4주차 피드백 불러오고 보완 목록 정하기 <span>개발일지 🧑‍🏫 · 1️⃣ · 2️⃣</span></div>
      <p class="hint">먼저 <b>📥 4주차 피드백 불러오기</b>를 눌러요. 멘토 선생님의 🛠 고칠 점 · 💡 제안이 개발일지 <b>🧑‍🏫 4주차 피드백 반영</b> 표와 <b>2️⃣ 보완 목록 맨 위</b>에 들어가요.</p>
      <div class="btns"><button class="btn primary" type="button" data-fbload>📥 4주차 피드백 불러오기</button></div>
      <p class="wr-status" data-fbmsg></p>
      <div data-fblist></div>
      <p class="hint">그다음 위 게임을 <b>처음 하는 친구</b>처럼 해 보고 <b>1️⃣ 출시 전 점검</b> 표를 채우고, <b>2️⃣ 보완 목록</b>을 중요한 순서대로 3~5개로 정리해요. <b>🛠 피드백을 가장 먼저</b> 고쳐요. (4주차에 남은 문제는 1단계에서 자동으로 들어가요)</p>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>3</i>Gemini에서 이어 만들기 <span>게임 코드 + 보완 목록이 함께 들어가요</span></div>
      <details class="wr-ai-peek"><summary>프롬프트 보기</summary><pre class="wr-ai-out" data-fout>먼저 1단계에서 4주차 게임을 불러와 주세요.</pre></details>
      <div class="btns"><button class="btn primary" type="button" data-fcopy disabled>📋 이어 만들기 프롬프트 복사 (게임 코드 포함)</button></div>
      <ol class="wr-ai-steps">
        <li>${gem} 에서 <b>새 채팅</b>을 열고 <b>도구 → Canvas</b>를 켜요.</li>
        <li>복사한 프롬프트를 붙여 넣고 보내요. 코드가 길어도 그대로 붙여 넣으면 돼요.</li>
        <li>Canvas에 내 ver2 게임이 그대로 열렸는지 먼저 확인해요. 다르면 "내가 보낸 코드를 바꾸지 말고 그대로 열어 줘"라고 말해요.</li>
      </ol>
      <p class="hint">복사하면 아래 개발일지 <b>3️⃣</b>에도 들어가요. (게임 코드는 빼고 저장돼요)</p>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>4</i>보완 목록을 하나씩 요청하기 <span>같은 Gemini 채팅에서</span></div>
      <p class="hint">2️⃣ 보완 목록 1번부터 하나씩 요청하고, 고쳐질 때마다 Canvas에서 바로 해 봐요. 결과(✅/🔺/❌)를 Gemini에게도 말해 주면 5단계 패치노트가 정확해져요.</p>
      ${reqHtml()}
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>5</i>패치노트 받기 <span>같은 채팅에 보내요</span></div>
      <details class="wr-ai-peek"><summary>프롬프트 보기</summary><pre class="wr-ai-out">${esc(PATCH_PROMPT)}</pre></details>
      <div class="btns"><button class="btn" type="button" data-pcopy>📋 패치노트 요청 프롬프트 복사</button></div>
      <p class="hint">Word 파일을 올리거나, Gemini가 글로 보여 준 답을 복사해 아래 칸에 붙여 넣어요. 개발일지 <b>4️⃣ 패치노트 · 5️⃣ 게임 소개 · 2️⃣ 결과</b>에 채워져요.</p>
      <div class="wr-ai-drop"><label class="btn primary"><input type="file" accept=".docx,.txt,.md" data-pfile hidden>📄 Word · 텍스트 파일 올리기 (.docx · .txt)</label><span data-pname class="hint" style="margin:0"></span></div>
      <div class="wr-ai-or">또는 <b>Gemini가 글로 정리해 준 답</b>을 복사해서 붙여 넣어요</div>
      <textarea class="wr-in wr-ai-paste" rows="5" data-ppaste placeholder="[게임 제목] ... [새로 추가] ... 처럼 시작하는 Gemini 답을 통째로 붙여 넣어요"></textarea>
      <div class="btns"><button class="btn primary" type="button" data-pfill>✍️ 붙여 넣은 글을 개발일지에 반영하기</button></div>
      <p class="wr-status" data-pmsg></p>
      <div class="wr-ai-log" data-plist></div>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>6</i>보완한 게임 올리기 <span>1부 결과 중간 저장 · 2부 뒤에 다시 올려요</span></div>
      <p class="hint">Gemini Canvas의 <b>마지막 코드</b>를 넣고 <b>▶ 미리 해 보기</b>로 끝까지 해 본 다음 올려요. 올리면 <b>내 게임 · 게임 소개(5️⃣) · 패치노트(4️⃣)</b>가 함께 올라가고 5주차로 제출돼요.</p>
      <p class="hint">💡 1부 결과를 먼저 올려 두면(예: ver3) 2부 Antigravity 작업이 잘 안 돼도 제출한 게임이 남아요. 2부를 마치면 <b>11단계</b>에서 다음 버전(예: ver4)으로 올려요.</p>
      ${finalSlotHtml()}
      <div class="wr-thumb" data-thumbbox>
        <div class="wr-label" style="margin:12px 0 4px">📸 게임 화면 사진 올리기 <span class="hint">(마을·전시용 썸네일)</span></div>
        <p class="hint">게임 화면에서 <b>Win + Shift + S</b>로 캡처한 뒤 아래 상자를 누르고 <b>Ctrl + V</b>로 붙여 넣거나, 사진 파일을 골라요.</p>
        <div class="wr-paste" tabindex="0" data-tpaste>📋 여기를 누르고 Ctrl + V <label class="btn" style="margin-left:8px"><input type="file" accept="image/*" data-tfile hidden>🖼️ 사진 고르기</label></div>
        <div data-tprev class="wr-tprev"></div>
        <p class="wr-status" data-tmsg></p>
      </div>
    </div>
    <div class="wr-ai-step" data-agbox><p class="wr-label" style="margin:2px 0 6px">🛸 2부 · Antigravity로 더 만들기 <span class="hint">1부에서 원하는 게임이 나온 다음에 해요</span></p>
      <div class="wr-ai-h"><i>7</i>Antigravity 설치하고 로그인하기 <span>처음 한 번만</span></div>
      <p class="hint">자료실의 설치 가이드를 보고 따라 해요. <b>학교 Google 계정(edu)</b>과 <b>Chrome</b>이 필요해요. (Google AI 유료 요금제를 쓰는 개인 계정이 있으면 그 계정도 좋아요)</p>
      <div class="btns"><a class="btn" href="${AG_GUIDE}" target="_blank" rel="noopener">📚 Antigravity 설치 가이드 열기 ↗</a></div>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>8</i>내 게임 폴더 만들기 <span>game.html + 기획서.md</span></div>
      <ol class="wr-ai-steps">
        <li>바탕 화면에 <b>영어 이름 폴더</b>를 하나 만들어요. (예: <code>my-game</code>)</li>
        <li>아래 버튼으로 <b>지금 올라가 있는 게임(game.html)</b>과 <b>기획서.md</b>를 내려받아 그 폴더로 옮겨요. 6단계에서 올리지 않았다면 6단계 <b>💾 html 내려받기</b>로 받은 파일 이름을 <code>game.html</code>로 바꿔서 넣어요.</li>
        <li>Antigravity 왼쪽 <b>프로젝트</b>에서 <b>새 프로젝트</b>를 만들고 이 폴더를 골라요.</li>
      </ol>
      <div class="btns"><button class="btn primary" type="button" data-agdl>💾 game.html · 기획서.md 내려받기</button></div>
      <p class="wr-status" data-amsg></p>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>9</i>에이전트에게 이어서 만들기 맡기기 <span>먼저 계획을 보고 골라요</span></div>
      <details class="wr-ai-peek"><summary>프롬프트 보기</summary><pre class="wr-ai-out">${esc(AG_PROMPT)}</pre></details>
      <div class="btns"><button class="btn primary" type="button" data-agcopy>📋 Antigravity 프롬프트 복사</button></div>
      <ol class="wr-ai-steps">
        <li>프로젝트에서 <b>새 대화</b>를 열고, 복사한 프롬프트를 붙여 넣고 보내요.</li>
        <li>에이전트가 보여 준 <b>비교표와 제안 3가지</b>를 읽고, 만들 것을 골라 "1번, 3번 좋아"처럼 말해요.</li>
        <li>파일을 고치거나 명령을 실행해도 되는지 물어보면 내용을 읽어 보고 허락해요.</li>
      </ol>
      <p class="hint">복사하면 아래 개발일지 <b>🛸 Antigravity 작업 기록</b>에도 들어가요. 에이전트의 제안과 내가 고른 것을 그 표에 적어요.</p>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>10</i>직접 해 보고 패치노트 받기 <span>같은 대화에서</span></div>
      <ol class="wr-ai-steps">
        <li>폴더의 <b>game.html</b>을 더블클릭해 Chrome에서 직접 해 봐요. 이상한 곳은 하나씩 말해서 고쳐요.</li>
        <li>다 되면 아래 패치노트 프롬프트를 보내요. 에이전트가 <b>patchnote.txt</b>를 만들어 줘요.</li>
        <li>폴더에 생긴 <b>patchnote.txt</b>를 아래에서 올리거나, 에이전트가 보여 준 글을 붙여 넣어요. 개발일지 <b>4️⃣ 패치노트 · 5️⃣ 게임 소개 · 2️⃣ 결과</b>에 채워져요.</li>
      </ol>
      <details class="wr-ai-peek"><summary>프롬프트 보기</summary><pre class="wr-ai-out">${esc(AG_PATCH)}</pre></details>
      <div class="btns"><button class="btn" type="button" data-agpatch>📋 패치노트 요청 프롬프트 복사</button></div>
      <div class="wr-ai-drop" style="margin-top:10px"><label class="btn primary"><input type="file" accept=".txt,.md,.docx" data-agpfile hidden>📄 patchnote.txt 올리기</label><span data-agpname class="hint" style="margin:0"></span></div>
      <div class="wr-ai-or">또는 <b>에이전트가 글로 보여 준 패치노트</b>를 복사해서 붙여 넣어요</div>
      <textarea class="wr-in wr-ai-paste" rows="4" data-agppaste placeholder="[게임 제목] ... [새로 추가] ... 처럼 시작하는 답을 통째로 붙여 넣어요"></textarea>
      <div class="btns"><button class="btn primary" type="button" data-agpfill>✍️ 붙여 넣은 글을 개발일지에 반영하기</button></div>
      <p class="wr-status" data-agpmsg></p>
      <div class="wr-ai-log" data-agplist></div>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>11</i>Antigravity로 만든 게임 올리기 <span>폴더의 game.html → 다음 버전</span></div>
      <ol class="wr-ai-steps">
        <li><b>📄 game.html 고르기</b>를 누르고 바탕 화면의 <b>내 게임 폴더</b>에서 <code>game.html</code>을 골라요. (<code>game-backup.html</code>은 처음 게임이니 고르지 않아요)</li>
        <li><b>▶ 미리 해 보기</b>로 시작 → 플레이 → 클리어/게임오버 → 다시 하기까지 해 봐요.</li>
        <li>버전 번호를 확인하고 <b>🛸 올리고 제출하기</b>를 눌러요. 내 게임 · 게임 소개(5️⃣) · 패치노트(4️⃣)가 함께 올라가고 5주차로 제출돼요.</li>
      </ol>
      <p class="hint">💡 여기서는 <b>html 파일 하나만</b> 올라가요. 그림 · 소리 · style.css · script.js 같은 파일을 따로 쓰는 게임은 왼쪽 메뉴 <b>🏁 마지막 업그레이드</b>에서 게임 폴더째 올려요. 게임 화면 사진(썸네일)은 6단계 📸 칸에서 바꿀 수 있어요.</p>
      ${finalSlotHtml(true)}
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>12</i>친구 게임 플레이하고 소감 남기기 <span>3명 이상</span></div>
      <p class="hint">친구 게임을 끝까지 해 보고, 게임 페이지 맨 아래 <b>💬 플레이 소감</b>에 내 게임 번호 · 학번 · 이름 · ⭐ 별점 · 👍 재미있던 요소 · 💡 추가되면 좋을 요소를 남겨요. (열쇠는 필요 없어요) 소감은 <b>구체적으로</b>: "재밌어요" 대신 "어떤 순간이 왜 재밌었는지".</p>
      <div class="btns"><button class="btn" type="button" data-vload>🔄 친구 게임 목록 · 소감 현황 보기</button><button class="btn primary" type="button" data-vfill>📥 받은 소감 · 내가 남긴 소감 불러오기</button><a class="btn" href="${hubUrl(st)}versions.html#reviews" target="_blank" rel="noopener">🎮 내 게임 페이지</a></div>
      <p class="wr-status" data-vmsg></p>
      <div data-vlist></div>
      <div class="wr-ai-log" data-vlog></div>
      <p class="hint">마지막으로 <b>6️⃣ 반영? · 🙌 · 🔜 · 🤔 돌아보기</b>를 내 말로 쓰고 💾 저장 → 📮 제출해요.</p>
    </div>
  </section>`;
}
function mountFinal(){
  const box = document.getElementById("wrFinal"); if(!box || !box.querySelector("[data-fload]")) return;
  if(F5.repo !== W.st.repo){ Object.assign(F5, { repo:null, code:"", ver:2, left:[], next:[], fb:[] }); }
  const $ = s => box.querySelector(s), msg = $("[data-fmsg]"), out = $("[data-fout]"), cp = $("[data-fcopy]");
  const ready = () => {
    $("[data-fgame]").hidden = !F5.code; if(F5.code) $("[data-fframe]").srcdoc = F5.code;
    const L = F5.left.concat(F5.next);
    $("[data-fleft]").innerHTML = (L.length ? `<p class="hint" style="margin-top:10px">📌 <b>4주차에 남긴 문제 · 다음에 할 일</b></p><ul class="wr-ai-steps">${L.map(x => `<li>${x[0] ? `[${esc(x[0])}] ` : ""}${esc(x[1])}</li>`).join("")}</ul>` : "");
    out.textContent = F5.code ? contPrompt(false).replace(/\(ver\d+ 게임 코드 (\d+)줄을 함께 보냈어요\)$/, "```html\n(내 게임 코드 $1줄이 여기에 들어가요)\n```") : "4주차 게임이 아직 없어서 프롬프트를 만들 수 없어요.";
    cp.disabled = !F5.code; box.querySelectorAll("[data-fver]").forEach(x => { x.value = Math.max(+x.value || 0, F5.ver + 1); }); drawPatchPeek();
  };
  $("[data-fload]").onclick = async () => {
    msg.textContent = "4주차 게임을 불러오는 중…"; msg.className = "wr-status";
    try{
      await loadFinal(); ready();
      if(!F5.code){ msg.innerHTML = `⚠️ 아직 올린 게임이 없어요. <a href="#/write/4/${esc(W.st.repo)}/0">4주차 작성하기</a>에서 ver1·ver2를 먼저 올려 주세요.`; msg.className = "wr-status warn"; return; }
      const n = prefillFixes();
      msg.textContent = `✅ ver${F5.ver} 게임을 불러왔어요. 아래에서 바로 해 볼 수 있어요.` + (n ? ` 4주차에 남은 문제 ${n}개를 2️⃣ 보완 목록에 넣었어요 (초록 칸).` : "") + " 2단계에서 🧑‍🏫 4주차 피드백도 불러와요.";
      msg.className = "wr-status ok";
    }catch(_){ msg.textContent = "게임을 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요."; msg.className = "wr-status err"; }
  };
  if(F5.repo === W.st.repo && F5.code) ready();
  $("[data-fdl]").onclick = () => dl(`ver${F5.ver}.html`, new Blob([F5.code], { type:"text/html;charset=utf-8" }));
  cp.onclick = () => { if(!F5.code) return; copyText(contPrompt(true), cp); out.textContent = contPrompt(false); if(putContInLog()) setStatus("프롬프트를 개발일지 3️⃣에 넣었어요. 💾 저장하기를 눌러 주세요", "warn"); };
  mountReq(box);
  /* 2 🧑‍🏫 4주차 피드백 */
  $("[data-fbload]").onclick = async e => { const b = e.currentTarget; b.disabled = true; await loadFeedback(box); b.disabled = false; };
  /* 5 패치노트 */
  $("[data-pcopy]").onclick = e => copyText(PATCH_PROMPT, e.currentTarget);
  const pmsg = $("[data-pmsg]"), plist = $("[data-plist]"), ppaste = $("[data-ppaste]");
  $("[data-pfile]").onchange = async e => {
    const f = e.target.files[0]; if(!f) return; e.target.value = ""; $("[data-pname]").textContent = "📄 " + f.name;
    try{ ppaste.value = /\.docx$/i.test(f.name) ? await docxText(await f.arrayBuffer()) : await f.text(); }
    catch(_){ pmsg.textContent = "파일을 읽지 못했어요. Word(.docx) 파일인지 확인하거나, 아래 '붙여 넣기'를 이용해 주세요."; pmsg.className = "wr-status err"; return; }
    runPatch(ppaste.value, pmsg, plist);
  };
  $("[data-pfill]").onclick = () => runPatch(ppaste.value, pmsg, plist);
  /* 6 · 11 완성 버전 올리기 (Gemini · Antigravity) */
  box.querySelectorAll("[data-fslot]").forEach(mountSlot); mountUpgrade(box); drawPatchPeek();
  /* 썸네일 */
  const tb = $("[data-thumbbox]"), tp = $("[data-tpaste]");
  tp.addEventListener("paste", e => { const it = [...(e.clipboardData || {}).items || []].find(x => /^image\//.test(x.type)); if(it){ e.preventDefault(); uploadThumb(it.getAsFile(), tb); } else { const m = tb.querySelector("[data-tmsg]"); m.textContent = "복사한 그림이 없어요. Win + Shift + S로 먼저 캡처해 주세요."; m.className = "wr-status warn"; } });
  $("[data-tfile]").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if(f) uploadThumb(f, tb); };
  /* 7~10 Antigravity */
  $("[data-agdl]").onclick = () => dlAgFiles(box);
  $("[data-agcopy]").onclick = e => { copyText(AG_PROMPT, e.currentTarget); if(putAgInLog()) setStatus("프롬프트를 개발일지 🛸 Antigravity 작업 기록에 넣었어요. 💾 저장하기를 눌러 주세요", "warn"); };
  $("[data-agpatch]").onclick = e => copyText(AG_PATCH, e.currentTarget);
  const agmsg = $("[data-agpmsg]"), aglist = $("[data-agplist]"), agpaste = $("[data-agppaste]");
  $("[data-agpfile]").onchange = async e => {
    const f = e.target.files[0]; if(!f) return; e.target.value = ""; $("[data-agpname]").textContent = "📄 " + f.name;
    try{ agpaste.value = /\.docx$/i.test(f.name) ? await docxText(await f.arrayBuffer()) : await f.text(); }
    catch(_){ agmsg.textContent = "파일을 읽지 못했어요. 아래 칸에 글을 붙여 넣어 주세요."; agmsg.className = "wr-status err"; return; }
    runPatch(agpaste.value, agmsg, aglist);
  };
  $("[data-agpfill]").onclick = () => runPatch(agpaste.value, agmsg, aglist);
  /* 12 소감 */
  $("[data-vload]").onclick = () => loadReviews(box);
  $("[data-vfill]").onclick = async () => {
    const R = await loadReviews(box); if(!R) return;
    const vlog = $("[data-vlog]");
    if(!onDevlog5()){ vlog.textContent = "개발일지를 아직 불러오지 못했어요."; return; }
    W.segs.forEach(s => { delete s.hl; if(s.rows) s.rows.forEach(r => r.forEach(c => delete c.hl)); });
    const log = mergeReviews(R); renderSegs(document.getElementById("wrDoc"));
    if(!log.length){ vlog.innerHTML = `<p class="hint">새로 채울 소감이 없어요.${R.got.length ? "" : " 아직 받은 소감이 없어요. 친구들이 남기면 다시 눌러 주세요."}</p>`; return; }
    markDirty(); vlog.innerHTML = `<ul>${log.map(x => `<li>${esc(x)}</li>`).join("")}</ul><p class="hint">6️⃣ <b>반영?</b> 칸은 내가 직접 골라요. 💾 저장하기를 잊지 마세요.</p>`;
  };
  setTimeout(drawPatchPeek, 600);
}

/* ---------- 🏁 13단계 마지막 게임 업그레이드: 그림·소리·css·js까지 게임 폴더째 올리기 ----------
   학생이 게임 폴더를 고르면(또는 끌어다 놓으면) 올릴 파일을 고르고, 코드가 부르는 파일이 다 있는지 점검하고,
   미리 해 본 뒤 play/ 폴더를 한 번의 커밋으로 통째로 바꿔요. 시작 파일(game.html 등)은 play/index.html이 돼요.
   그다음 game.json · 개발일지 · 5주차 제출(릴리스)은 6·11단계와 같은 방법(uploadFinal)으로 해요. */
const UP = { files:[], skip:[], entry:"", tops:[], issues:[], notes:[], err:"" };
const UP_MAX_FILE = 25 * 1024 * 1024, UP_MAX_TOTAL = 60 * 1024 * 1024, UP_MAX_COUNT = 300;
const UP_ASSET = "png|jpe?g|gif|webp|svg|bmp|ico|mp3|wav|ogg|oga|m4a|aac|flac|webm|mp4|ttf|otf|woff2?|json|css|m?js|glb|gltf|bin|obj|mtl|atlas|fnt|csv|xml|tmx|tsx|txt";
const UP_OK = new RegExp(`\\.(html?|${UP_ASSET})$`, "i");
const UP_SKIP_DIR = /(^|\/)(\.[^/]*|node_modules|__MACOSX)(\/|$)/i;
const UP_MIME = { png:"image/png", jpg:"image/jpeg", jpeg:"image/jpeg", gif:"image/gif", webp:"image/webp", svg:"image/svg+xml", bmp:"image/bmp", ico:"image/x-icon",
  mp3:"audio/mpeg", wav:"audio/wav", ogg:"audio/ogg", oga:"audio/ogg", m4a:"audio/mp4", aac:"audio/aac", flac:"audio/flac", webm:"video/webm", mp4:"video/mp4",
  ttf:"font/ttf", otf:"font/otf", woff:"font/woff", woff2:"font/woff2", json:"application/json", css:"text/css", js:"text/javascript", mjs:"text/javascript",
  html:"text/html", htm:"text/html", txt:"text/plain", csv:"text/csv", xml:"application/xml" };
const extOf = p => (/\.([a-z0-9]+)$/i.exec(p) || [, ""])[1].toLowerCase();
const dirOf = p => p.includes("/") ? p.replace(/[^/]*$/, "") : "";
const isTextAsset = p => /\.(css|m?js|html?)$/i.test(p);
const mb = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + "KB" : (n / 1048576).toFixed(1) + "MB";

const UP_PROMPT = `이제 내 게임을 마지막으로 업그레이드할 거야. 지금 폴더의 game.html을 이어서 고쳐 줘. 이번에는 그림·소리 파일을 따로 만들어 써도 돼.

[이번에 하고 싶은 것] ← 내가 고쳐 써요
- (예: 주인공과 적을 도형 대신 그림으로 바꾸기)
- (예: 배경 음악과 점프·점수 효과음 넣기)

[파일 규칙] 내 게임 사이트에 폴더째 올릴 거라서 꼭 지켜 줘.
- 시작 파일은 game.html 하나야. 그림·소리·글꼴 파일은 assets 폴더 안에 넣어. (예: assets/player.png, assets/jump.mp3)
- 파일을 부를 때는 "assets/player.png"처럼 game.html 기준 상대 경로로 써. "/"나 "C:\\"로 시작하는 경로는 쓰지 마.
- 파일 이름은 영어 소문자·숫자·-·_ 만 쓰고, 코드에 쓴 이름과 실제 파일 이름의 대소문자를 똑같이 맞춰.
- 그림은 png·jpg·webp·svg, 소리는 mp3·ogg·wav로 해. 파일 하나는 5MB보다 작게, 폴더 전체는 30MB보다 작게 해.
- 그림·소리는 직접 만들거나(코드로 그린 png·svg 등), 무료로 써도 되는 것만 써. 가져온 것이 있으면 출처를 credits.txt에 적어 줘.
- 소리는 첫 클릭이나 키 입력 뒤에 재생되게 해. (브라우저가 자동 재생을 막아요)
- 그림·소리 파일을 아직 못 불러왔을 때도 게임이 멈추지 않게 해.
- 고치기 전에 game.html을 game-backup.html로 복사해 둬.

다 만들면 브라우저로 직접 실행해서 그림·소리가 잘 나오는지 확인하고, 폴더에 있는 파일 목록과 각 파일을 어디에 썼는지 표로 알려 줘.`;

/* 끌어다 놓은 폴더 안의 파일을 모두 꺼내요 */
async function upDropped(dt){
  const ens = [...(dt.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if(!ens.length) return [...(dt.files || [])].map(f => ({ path:f.name, file:f }));
  const out = [];
  const walk = async (en, pre) => {
    if(en.isFile){ out.push({ path:pre + en.name, file:await new Promise((res, rej) => en.file(res, rej)) }); return; }
    if(!en.isDirectory) return;
    const rd = en.createReader(); let b;
    do{ b = await new Promise((res, rej) => rd.readEntries(res, rej)); for(const e of b) await walk(e, pre + en.name + "/"); }while(b.length && out.length < 3000);
  };
  for(const en of ens) await walk(en, "");
  return out;
}

/* 고른 파일 → 올릴 것 / 안 올릴 것 / 시작 파일 */
function upSet(raw){
  Object.assign(UP, { files:[], skip:[], entry:"", tops:[], issues:[], notes:[], err:"" });
  let list = raw.map(x => ({ path:String(x.path || x.file.name).replace(/\\/g, "/").replace(/^\/+/, ""), file:x.file }));
  const tops = new Set(list.map(x => x.path.includes("/") ? x.path.split("/")[0] : ""));
  if(tops.size === 1 && !tops.has("")){ const t = [...tops][0] + "/"; list.forEach(x => { x.path = x.path.slice(t.length); }); }   // 바깥 폴더 이름(my-game/)은 빼요
  const keep = [];
  list.forEach(x => {
    const name = x.path.split("/").pop(); let why = "";
    if(UP_SKIP_DIR.test(x.path)) why = "숨김·설정 파일";
    else if(/^game-backup.*\.html?$|backup\.html?$/i.test(name)) why = "백업 파일";
    else if(/^patchnote\.txt$/i.test(name) || /\.(md|docx?|hwpx?)$/i.test(name)) why = "기획서·패치노트 (개발일지에 반영해요)";
    else if(!UP_OK.test(name)) why = "올리지 않는 파일 종류";
    else if(x.file.size > UP_MAX_FILE) why = `너무 커요 (${mb(x.file.size)}, 25MB까지)`;
    if(why) UP.skip.push({ path:x.path, why, size:x.file.size }); else keep.push(x);
  });
  const htmls = keep.filter(x => /\.html?$/i.test(x.path));
  if(!htmls.length){ UP.err = "폴더에 게임 html 파일이 없어요. game.html이 들어 있는 게임 폴더를 골라 주세요."; return; }
  const depth = p => p.split("/").length, minD = Math.min(...htmls.map(x => depth(x.path)));
  if(minD > 1){       // html이 하위 폴더에만 있으면 그 폴더를 게임 폴더로 봐요 (예: my-game/dist/index.html)
    const pick = htmls.filter(x => depth(x.path) === minD).sort((a, b) => entryRank(a.path) - entryRank(b.path))[0], root = dirOf(pick.path);
    for(let i = keep.length - 1; i >= 0; i--){ const x = keep[i]; if(x.path.startsWith(root)) x.path = x.path.slice(root.length); else { UP.skip.push({ path:x.path, why:"게임 폴더 밖", size:x.file.size }); keep.splice(i, 1); } }
    UP.notes.push(`게임 시작 파일이 <code>${esc(root)}</code> 안에 있어서 그 폴더를 올려요.`);
  }
  UP.files = keep;
  UP.tops = keep.filter(x => !x.path.includes("/") && /\.html?$/i.test(x.path)).map(x => x.path).sort((a, b) => entryRank(a) - entryRank(b));
  UP.entry = UP.tops[0] || "";
}
function entryRank(p){ const n = p.split("/").pop().toLowerCase(); return n === "game.html" ? 0 : n === "index.html" ? 1 : /\.html?$/.test(n) ? 2 : 9; }
/* 시작 파일은 index.html로 올라가요. 시작 파일이 index.html이 아니면, 원래 있던 index.html은 겹쳐서 빼요 */
function upFinalList(){
  return UP.files.filter(x => !(UP.entry !== "index.html" && x.path.toLowerCase() === "index.html"))
    .map(x => ({ path:x.path === UP.entry ? "index.html" : x.path, file:x.file, entry:x.path === UP.entry }));
}

/* 코드가 부르는 파일 경로 찾기: 따옴표 속 "assets/a.png" · url(...) · @import */
const REF_LIT = new RegExp(`(["'\`])((?:\\.{1,2}\\/|\\/)?[^"'\`\\s<>{}$|*?]+?\\.(?:${UP_ASSET}|html?))(?:[?#][^"'\`\\s]*)?\\1`, "gi");
const REF_URL = /url\(\s*(?!["'])([^)\s]+)\s*\)/gi;
function findRefs(text){
  const out = new Set(); let m;
  REF_LIT.lastIndex = 0; while((m = REF_LIT.exec(text))) out.add(m[2]);
  REF_URL.lastIndex = 0; while((m = REF_URL.exec(text))) out.add(m[1].replace(/[?#].*$/, ""));
  return [...out].filter(u => !/^(https?:|data:|blob:|\/\/|#|javascript:|mailto:|about:)/i.test(u));
}
/* base 폴더 기준으로 경로 풀기. 게임 폴더 밖으로 나가면 null */
function resolveRef(base, ref){
  let r = ref.replace(/[?#].*$/, ""); try{ r = decodeURIComponent(r); }catch(_){}
  const parts = (base + r).split("/"), out = [];
  for(const p of parts){ if(p === "" || p === ".") continue; if(p === ".."){ if(!out.length) return null; out.pop(); } else out.push(p); }
  return out.join("/");
}
async function upCheck(){
  UP.issues = [];
  const byPath = new Map(UP.files.map(x => [x.path, x])), lower = new Map(UP.files.map(x => [x.path.toLowerCase(), x.path]));
  const seen = new Set();
  for(const x of UP.files.filter(f => isTextAsset(f.path) && (f.path === UP.entry || !/\.html?$/i.test(f.path)))){
    let text = ""; try{ text = await x.file.text(); }catch(_){ continue; }
    const css = /\.css$/i.test(x.path), js = /\.m?js$/i.test(x.path);
    for(const ref of findRefs(text)){
      const from = x.path === UP.entry ? "시작 html" : x.path, key = from + "|" + ref; if(seen.has(key)) continue; seen.add(key);
      if(/^[a-z]:[\\/]|\\/i.test(ref)){ UP.issues.push({ ref, from, why:'내 컴퓨터 경로(C:\\…)예요. "assets/그림.png"처럼 상대 경로로 바꿔야 해요.' }); continue; }
      if(ref.startsWith("/")){ UP.issues.push({ ref, from, why:'"/"로 시작해서 사이트에서는 못 찾아요. 맨 앞 "/"를 빼 달라고 요청해요.' }); continue; }
      const bases = css ? [dirOf(x.path)] : js ? ["", dirOf(x.path)] : [""];
      const tries = bases.map(b => resolveRef(b, ref));
      if(tries.every(t => t === null)){ UP.issues.push({ ref, from, why:"게임 폴더 밖의 파일을 불러요. 그 파일을 게임 폴더 안으로 옮겨야 해요." }); continue; }
      if(tries.some(t => t !== null && byPath.has(t))) continue;
      const ci = tries.map(t => t !== null && lower.get(t.toLowerCase())).find(Boolean);
      if(ci){ UP.issues.push({ ref, from, why:`실제 파일 이름은 <code>${esc(ci)}</code>예요. 대소문자가 다르면 내 컴퓨터에서는 되지만 사이트에서는 안 나와요.` }); continue; }
      if(/\.html?$/i.test(ref)) continue;        // 다른 페이지 링크는 넘어가요
      UP.issues.push({ ref, from, why:"이 파일이 폴더에 없어요." + (js ? " (코드 안 글자라서 실제로 쓰지 않는 경로일 수도 있어요)" : "") });
    }
  }
}

/* 미리 보기: 코드가 부르는 파일을 data: 주소로 바꿔 넣은 html을 만들어요 (실제 사이트처럼 대소문자까지 똑같아야 나와요) */
async function upPreviewHtml(){
  const byPath = new Map(upFinalList().map(x => [x.path, x])), done = new Map(), busy = new Set();
  const asData = async (bytesOrText, mime) => {
    if(typeof bytesOrText === "string") return `data:${mime};charset=utf-8;base64,${b64enc(bytesOrText)}`;
    return `data:${mime};base64,` + await new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.readAsDataURL(bytesOrText); });
  };
  const urlOf = async p => {
    if(done.has(p)) return done.get(p); if(busy.has(p)) return null; busy.add(p);
    const x = byPath.get(p), mime = UP_MIME[extOf(p)] || "application/octet-stream";
    const u = /\.(css|m?js)$/i.test(p) ? await asData(await rewrite(await x.file.text(), p), mime) : await asData(x.file, mime);
    done.set(p, u); busy.delete(p); return u;
  };
  async function rewrite(text, own){
    const css = /\.css$/i.test(own), js = /\.m?js$/i.test(own), map = new Map();
    for(const ref of findRefs(text)){
      if(/\.html?$/i.test(ref)) continue;
      const bases = css ? [dirOf(own)] : js ? ["", dirOf(own)] : [""];
      const hit = bases.map(b => resolveRef(b, ref)).find(t => t !== null && byPath.has(t));
      if(hit){ const u = await urlOf(hit); if(u) map.set(ref, u); }
    }
    if(!map.size) return text;
    return text.replace(REF_LIT, (all, q, p) => map.has(p) ? q + map.get(p) + q : all)
               .replace(REF_URL, (all, p) => { const k = p.replace(/[?#].*$/, ""); return map.has(k) ? `url(${map.get(k)})` : all; });
  }
  const entry = byPath.get("index.html");
  return rewrite(await entry.file.text(), "index.html");
}

/* play/ 폴더를 한 번의 커밋으로 바꿔요 (git 데이터 API · 열쇠의 Contents 쓰기 권한으로 돼요). 예전 play/ 파일 중 이번에 없는 것은 지워요 */
async function ghJson(path, opt){
  const r = await gh(path, opt && opt.body ? { ...opt, headers:{ "Content-Type":"application/json" } } : opt);
  if(r.status === 401 || r.status === 403 || r.status === 404) throw new Error("저장 권한이 없어요. 열쇠를 확인해 주세요.");
  if(!r.ok){ const e = new Error("올리지 못했어요. 잠시 뒤 다시 해 주세요."); e.status = r.status; throw e; }
  return r.json();
}
async function putFolder(files, message, prog){
  const P = repoPath(), blobs = new Array(files.length); let n = 0, i = 0;
  const b64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(f); });
  const worker = async () => { while(i < files.length){ const k = i++;
    const b = await ghJson(`${P}/git/blobs`, { method:"POST", body:JSON.stringify({ content:await b64(files[k].file), encoding:"base64" }) });
    blobs[k] = b.sha; prog && prog(++n, files.length); } };
  await Promise.all([worker(), worker(), worker()]);
  for(let attempt = 0; ; attempt++){
    const head = (await ghJson(`${P}/git/ref/heads/main`)).object.sha;
    const base = (await ghJson(`${P}/git/commits/${head}`)).tree.sha;
    const old = (await ghJson(`${P}/git/trees/${base}?recursive=1`)).tree.filter(t => t.type === "blob" && t.path.startsWith("play/")).map(t => t.path);
    const tree = files.map((f, k) => ({ path:"play/" + f.path, mode:"100644", type:"blob", sha:blobs[k] }));
    const keep = new Set(tree.map(t => t.path)); old.filter(p => !keep.has(p)).forEach(p => tree.push({ path:p, mode:"100644", type:"blob", sha:null }));
    const nt = await ghJson(`${P}/git/trees`, { method:"POST", body:JSON.stringify({ base_tree:base, tree }) });
    const nc = await ghJson(`${P}/git/commits`, { method:"POST", body:JSON.stringify({ message, tree:nt.sha, parents:[head] }) });
    try{ await ghJson(`${P}/git/refs/heads/main`, { method:"PATCH", body:JSON.stringify({ sha:nc.sha }) }); return; }
    catch(e){ if(e.status === 422 && attempt < 2) continue; throw e; }       // 그사이 다른 저장이 있었으면 다시 해요
  }
}

/* 🏁 마지막 업그레이드 기록 (weeks.json의 week 7 · label "🏁 마지막 업그레이드") — 5주차와 따로 쓰는 공간이에요 */
const UPG_WEEKS = [7];
const UPG_DOC = "devlog/final-upgrade.md";
const UPG_MD = `<div align="center">

# 🏁 마지막 게임 업그레이드

### 그림 · 소리까지 넣어서 내 게임 완성하기

\`FINAL\` · \`그림 · 소리 · 글꼴\` · \`게임 폴더째 올리기\`

</div>

5주차까지 만든 게임에 **그림 · 소리 · 글꼴 파일**을 넣어 마지막으로 업그레이드해요.
이번에는 html 하나가 아니라 **게임 폴더 전체**를 올려서, 친구들이 그림과 소리가 들어간 게임을 플레이할 수 있어요.

> ✏️ **작성 방법:** 위쪽 **🏁 마지막 게임 업그레이드**를 1단계부터 순서대로 따라 해요. 프롬프트·패치노트·게임 소개·넣은 파일 목록은 자동으로 채워져요. 나머지 빈칸은 내 말로 적고 저장(제출)하세요.

---

| 📅 날짜 | 🕹️ 내 게임 제목 | 🏷️ 마지막 버전 |
|:---:|:---:|:---:|
|  |  |  |

---

## 1️⃣ 업그레이드 계획

> 무엇을 바꾸면 내 게임이 가장 좋아질지 **3~5개** 골라요. 결과는 업그레이드한 뒤에 적어요.
> 종류: **그림** / **소리** / **글꼴** / **기능**

| 종류 | 🎨 이렇게 바꿀래요 | 결과 |
|---|---|:---:|
| (그림 / 소리 / 글꼴 / 기능) | (예: 주인공 네모를 직접 그린 고양이 그림으로) | (✅ / 🔺 / ❌) |
|  |  |  |
|  |  |  |
|  |  |  |

---

## 🛸 Antigravity 작업 기록

> **🏁 → 3단계**에서 업그레이드 프롬프트를 복사하면 아래 칸에 자동으로 들어가요. (이번에 하고 싶은 것은 내 말로 고쳐 써요)

\`\`\`text
(Antigravity에게 보낸 업그레이드 프롬프트가 자동으로 들어가요)
\`\`\`

**🙋 에이전트에게 추가로 요청한 것:**

---

## 2️⃣ 넣은 그림 · 소리 파일

> **🏁 → 5단계**에서 게임 폴더를 고르면 파일 이름이 자동으로 들어가요. 어디에 썼는지, 직접 만들었는지 적어요. 가져온 파일은 **출처**를 꼭 적어요.

| 📁 파일 | 어디에 썼나요 | 직접 만듦 / 가져옴(출처) |
|---|---|---|
|  |  |  |
|  |  |  |
|  |  |  |
|  |  |  |

---

## 3️⃣ 📜 패치노트

> **🏁 → 4단계**에서 받은 패치노트를 올리면 채워져요. 게임을 올리면 이 내용이 **게임 페이지(버전별 플레이)**에 그대로 보여요.

**🏷️ 버전:**

**✨ 새로 추가:**

**🔧 바뀐 점:**

**🐞 고친 버그:**

**⚠️ 아직 남은 문제:**

---

## 4️⃣ 게임 소개 (게임 페이지 맨 위에 보여요)

**🕹️ 한 줄 소개:**

**🎯 목표 (이기는 방법):**

| ⌨️ 키 | 동작 |
|---|---|
|  |  |
|  |  |

---

## 🤔 마지막 돌아보기

**🎨 그림 · 소리를 넣고 가장 달라진 점:**

**😅 파일을 다루면서 어려웠던 점과 해결한 방법:**

**🏆 완성한 내 게임에서 가장 자랑하고 싶은 점:**

**🌱 게임을 만들면서 나에 대해 새로 알게 된 점:**
`;
const AST_RE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|mp3|wav|ogg|oga|m4a|aac|flac|webm|mp4|ttf|otf|woff2?|glb|gltf)$/i;
/* 고른 폴더의 그림·소리·글꼴 파일 이름을 개발일지 2️⃣ 표에 넣어요 (이미 있는 이름은 건너뛰어요) */
function fillAssetTable(){
  if(!(W.doc && W.doc.path === UPG_DOC && W.segs.length)) return 0;
  const t = segUnder(/넣은 그림/, s => s.t === "table"); if(!t) return 0;
  const have = new Set(t.rows.map(r => cellV(r[0])).filter(Boolean)); let n = 0;
  upFinalList().filter(x => AST_RE.test(x.path)).forEach(x => {
    if(have.has(x.path)) return; have.add(x.path);
    let r = t.rows.find(r => r.every(c => c.ro || !(c.val || "").trim())); if(!r){ r = t.head.map(() => ({ ro:false, ph:"", val:"" })); t.rows.push(r); }
    if(r[0] && !r[0].ro){ r[0].val = x.path; r[0].hl = "new"; n++; }
  });
  if(n){ renderSegs(document.getElementById("wrDoc")); markDirty(); }
  return n;
}
function upgradeBox(lite, st){
  st = st || W.st;
  const title = `<div class="wr-ai-title">🏁 마지막 게임 업그레이드 <span>지금 게임 내려받기 → 계획 → Antigravity로 그림·소리 넣기 → 패치노트 → 게임 폴더 점검 → 미리 해 보고 올리기</span></div>`;
  if(lite) return `<section class="wr-ai" id="wrFinal">${title}
    <p class="hint">마지막 업그레이드는 <b>작성하기 화면</b>에서 단계별로 진행해요. 그림·소리·글꼴 파일까지 <b>게임 폴더째</b> 올릴 수 있어요.</p>
    <div class="btns"><a class="btn primary" href="#/write/${W.w.week}/${esc(st.repo)}/0">✏️ 작성하기에서 시작하기</a><a class="btn" href="${hubUrl(st)}versions.html" target="_blank" rel="noopener">🎮 내 게임 페이지</a></div>
  </section>`;
  return `<section class="wr-ai" id="wrFinal">${title}
    <p class="hint">5주차까지는 <b>html 파일 하나</b>만 올라갔어요. 여기서는 <b>게임 폴더 전체</b>(html + 그림 · 소리 · 글꼴 · css · js)를 올려요. 폴더 모양 그대로 내 게임 주소(<code>play/</code>)에 들어가고, 시작 파일(<code>game.html</code>)은 <code>index.html</code>로 올라가요.</p>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>1</i>내 게임 폴더 준비하기 <span>5주차 폴더가 있으면 그대로 써요</span></div>
      <p class="hint">5주차에 쓰던 <b>내 게임 폴더</b>(바탕 화면의 <code>my-game</code> 등)가 있으면 그대로 써요. 없으면 아래 버튼으로 <b>지금 올라가 있는 게임(game.html)</b>과 <b>기획서.md</b>를 내려받아 새 영어 이름 폴더에 넣고, Antigravity에서 그 폴더로 프로젝트를 열어요.</p>
      <div class="btns"><button class="btn" type="button" data-agdl>💾 game.html · 기획서.md 내려받기</button></div>
      <p class="wr-status" data-amsg></p>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>2</i>업그레이드 계획 세우기 <span>개발일지 1️⃣</span></div>
      <p class="hint">지금 게임을 해 보고, 무엇을 그림·소리로 바꾸면 가장 좋아질지 아래 개발일지 <b>1️⃣ 업그레이드 계획</b>에 3~5개 적어요. 직접 그린 그림이나 녹음한 소리가 있으면 게임 폴더 안 <code>assets</code> 폴더에 넣어 둬요.</p>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>3</i>Antigravity에 업그레이드 요청하기 <span>같은 프로젝트에서</span></div>
      <details class="wr-ai-peek"><summary>업그레이드 프롬프트 보기</summary><pre class="wr-ai-out">${esc(UP_PROMPT)}</pre></details>
      <div class="btns"><button class="btn primary" type="button" data-upcopy>📋 업그레이드 프롬프트 복사</button></div>
      <ol class="wr-ai-steps">
        <li>프로젝트에서 <b>새 대화</b>를 열고 프롬프트를 붙여 넣어요. <b>[이번에 하고 싶은 것]</b>은 1️⃣ 계획을 보고 내 말로 고쳐 써요.</li>
        <li>직접 만든 파일이 있으면 "assets/cat.png를 주인공 그림으로 써 줘"처럼 파일 이름을 알려 줘요.</li>
        <li>폴더의 <b>game.html</b>을 더블클릭해 Chrome에서 해 보고, 이상한 곳은 하나씩 말해서 고쳐요.</li>
      </ol>
      <p class="hint">복사하면 아래 개발일지 <b>🛸 Antigravity 작업 기록</b>에도 들어가요.</p>
    </div>
    <div class="wr-ai-step"><div class="wr-ai-h"><i>4</i>패치노트 받기 <span>같은 대화에서</span></div>
      <details class="wr-ai-peek"><summary>프롬프트 보기</summary><pre class="wr-ai-out">${esc(AG_PATCH)}</pre></details>
      <div class="btns"><button class="btn" type="button" data-agpatch>📋 패치노트 요청 프롬프트 복사</button></div>
      <div class="wr-ai-drop" style="margin-top:10px"><label class="btn primary"><input type="file" accept=".txt,.md,.docx" data-agpfile hidden>📄 patchnote.txt 올리기</label><span data-agpname class="hint" style="margin:0"></span></div>
      <div class="wr-ai-or">또는 <b>에이전트가 글로 보여 준 패치노트</b>를 복사해서 붙여 넣어요</div>
      <textarea class="wr-in wr-ai-paste" rows="4" data-agppaste placeholder="[게임 제목] ... [새로 추가] ... 처럼 시작하는 답을 통째로 붙여 넣어요"></textarea>
      <div class="btns"><button class="btn primary" type="button" data-agpfill>✍️ 붙여 넣은 글을 개발일지에 반영하기</button></div>
      <p class="wr-status" data-agpmsg></p>
      <div class="wr-ai-log" data-agplist></div>
    </div>
    ${upgradeSlotHtml()}
    <div class="wr-ai-step"><div class="wr-ai-h"><i>7</i>게임 화면 사진 바꾸기 <span>마을·전시용 썸네일 · 선택</span></div>
      <div class="wr-thumb" data-thumbbox>
        <p class="hint">그림이 들어간 게임 화면을 <b>Win + Shift + S</b>로 캡처한 뒤 아래 상자를 누르고 <b>Ctrl + V</b>로 붙여 넣거나, 사진 파일을 골라요.</p>
        <div class="wr-paste" tabindex="0" data-tpaste>📋 여기를 누르고 Ctrl + V <label class="btn" style="margin-left:8px"><input type="file" accept="image/*" data-tfile hidden>🖼️ 사진 고르기</label></div>
        <div data-tprev class="wr-tprev"></div>
        <p class="wr-status" data-tmsg></p>
      </div>
      <p class="hint">마지막으로 개발일지 <b>1️⃣ 결과 · 2️⃣ 어디에 썼나요 · 🤔 마지막 돌아보기</b>를 내 말로 쓰고 💾 저장 → 📮 제출해요.</p>
    </div>
  </section>`;
}
function upgradeSlotHtml(){
  return `<div class="wr-ai-step" data-upslot><div class="wr-ai-h"><i>5</i>게임 폴더 고르고 점검하기 <span>html + 그림 · 소리 · 글꼴</span></div>
      <p class="hint"><b>📁 게임 폴더 고르기</b>로 내 게임 폴더를 통째로 골라요. 폴더를 아래 점선 칸에 끌어다 놓아도 돼요. 고른 그림·소리 파일 이름은 개발일지 <b>2️⃣</b>에 자동으로 들어가요.</p>
      <div class="wr-paste wr-updrop" data-updrop>
        <label class="btn primary"><input type="file" webkitdirectory directory multiple hidden data-updir>📁 게임 폴더 고르기</label>
        <label class="btn"><input type="file" multiple hidden data-upfiles>📄 파일 여러 개 고르기 <small>(하위 폴더 없는 게임만)</small></label>
        <div class="hint" style="margin:8px 0 0">또는 게임 폴더를 여기로 끌어다 놓아요 · 폴더를 고르면 브라우저가 "업로드할까요?"라고 물어요 → <b>업로드</b></div>
      </div>
      <div data-uplist></div>
      <div class="wr-ai-h" style="margin-top:14px"><i>6</i>미리 해 보고 올리기 <span>내 게임 · 게임 소개 · 패치노트가 함께 올라가요</span></div>
      <div class="btns"><button class="btn" type="button" data-upprev disabled>▶ 미리 해 보기</button></div>
      <div class="wr-game-prev" data-upgbox hidden><iframe sandbox="allow-scripts allow-pointer-lock" title="마지막 업그레이드 미리 보기" data-upframe></iframe></div>
      <p class="hint" data-upprevhint hidden>미리 보기는 내 컴퓨터 파일로 보여 줘요. 여기서 안 나오는 그림·소리는 올린 뒤에도 안 나와요. 소리는 한 번 클릭하거나 키를 누른 뒤에 나와요.</p>
      <div class="wr-ver-row"><label class="wr-label" for="f5ver-up">🏷️ 버전 번호</label> ver <input id="f5ver-up" type="number" min="2" max="99" data-fver>
        <label class="wr-label" for="f5tool-up" style="margin-left:10px">🛠 만든 도구</label>
        <select id="f5tool-up" data-uptool class="wr-sel"><option>Antigravity</option><option>Gemini</option><option value="직접">직접 · 기타</option></select>
        <span class="hint" style="margin:0">5주차 마지막 버전 다음 번호예요. 또 고쳐서 올리면 하나씩 올려요.</span></div>
      <details class="wr-ai-peek"><summary>📜 함께 올라갈 패치노트 (개발일지 3️⃣에서 고쳐요)</summary><pre class="wr-ai-out" data-fpeek></pre></details>
      <div class="btns" style="margin-top:8px"><button class="btn primary" type="button" data-upgo disabled>🏁 마지막 업그레이드 올리고 제출하기</button></div>
      <p class="wr-status" data-upmsg></p>
    </div>`;
}
function mountUpgradePage(){
  const box = document.getElementById("wrFinal"); if(!box || !box.querySelector("[data-upslot]")) return;
  const $ = s => box.querySelector(s);
  if(F5.repo !== W.st.repo) Object.assign(F5, { repo:W.st.repo, code:"", ver:2, left:[], next:[], fb:[] });
  Object.assign(UP, { files:[], skip:[], entry:"", tops:[], issues:[], notes:[], err:"" });
  mountUpgrade(box);
  fetchDoc("game.json").then(t => { const m = /ver\s*(\d+)/i.exec((t && JSON.parse(t).ver) || ""); if(m){ F5.ver = +m[1]; const v = $("[data-fver]"); v.value = Math.max(+v.value || 0, F5.ver + 1); drawPatchPeek(); } }).catch(() => {});
  $("[data-agdl]").onclick = () => dlAgFiles(box);
  $("[data-agpatch]").onclick = e => copyText(AG_PATCH, e.currentTarget);
  const agmsg = $("[data-agpmsg]"), aglist = $("[data-agplist]"), agpaste = $("[data-agppaste]");
  $("[data-agpfile]").onchange = async e => {
    const f = e.target.files[0]; if(!f) return; e.target.value = ""; $("[data-agpname]").textContent = "📄 " + f.name;
    try{ agpaste.value = /\.docx$/i.test(f.name) ? await docxText(await f.arrayBuffer()) : await f.text(); }
    catch(_){ agmsg.textContent = "파일을 읽지 못했어요. 아래 칸에 글을 붙여 넣어 주세요."; agmsg.className = "wr-status err"; return; }
    runPatch(agpaste.value, agmsg, aglist);
  };
  $("[data-agpfill]").onclick = () => runPatch(agpaste.value, agmsg, aglist);
  const tb = $("[data-thumbbox]"), tp = $("[data-tpaste]");
  tp.addEventListener("paste", e => { const it = [...(e.clipboardData || {}).items || []].find(x => /^image\//.test(x.type)); if(it){ e.preventDefault(); uploadThumb(it.getAsFile(), tb); } else { const m = tb.querySelector("[data-tmsg]"); m.textContent = "복사한 그림이 없어요. Win + Shift + S로 먼저 캡처해 주세요."; m.className = "wr-status warn"; } });
  $("[data-tfile]").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if(f) uploadThumb(f, tb); };
  setTimeout(drawPatchPeek, 600);
}
function drawUpList(box){
  const L = box.querySelector("[data-uplist]"), m = box.querySelector("[data-upmsg]");
  const go = box.querySelector("[data-upgo]"), pv = box.querySelector("[data-upprev]");
  if(UP.err){ L.innerHTML = ""; m.textContent = UP.err; m.className = "wr-status err"; go.disabled = pv.disabled = true; return; }
  const fl = upFinalList(), total = fl.reduce((s, x) => s + x.file.size, 0);
  const big = total > UP_MAX_TOTAL || fl.length > UP_MAX_COUNT;
  const dropped = UP.entry !== "index.html" && UP.files.some(x => x.path.toLowerCase() === "index.html");
  const kinds = { "🖼️ 그림":/\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i, "🔊 소리":/\.(mp3|wav|ogg|oga|m4a|aac|flac)$/i, "🔤 글꼴":/\.(ttf|otf|woff2?)$/i, "📜 코드":/\.(css|m?js|json|html?)$/i };
  const count = Object.entries(kinds).map(([k, re]) => [k, fl.filter(x => re.test(x.path)).length]).filter(x => x[1]).map(x => `${x[0]} ${x[1]}`).join(" · ");
  L.innerHTML = `<div class="wr-upsum">
      <div><b>📦 올릴 파일 ${fl.length}개</b> · 모두 ${mb(total)} <span class="hint" style="margin:0">${count}</span></div>
      ${UP.tops.length > 1 ? `<div style="margin-top:6px"><label class="wr-label" for="upEntry">▶ 시작 파일</label> <select id="upEntry" class="wr-sel" data-upentry>${UP.tops.map(p => `<option${p === UP.entry ? " selected" : ""}>${esc(p)}</option>`).join("")}</select> <span class="hint" style="margin:0">→ <code>index.html</code>로 올라가요</span></div>`
        : `<div class="hint" style="margin:6px 0 0">▶ 시작 파일: <code>${esc(UP.entry)}</code>${UP.entry !== "index.html" ? " → <code>index.html</code>로 올라가요" : ""}</div>`}
      ${UP.notes.map(n => `<div class="hint" style="margin:4px 0 0">ℹ️ ${n}</div>`).join("")}
      ${dropped ? `<div class="hint" style="margin:4px 0 0">ℹ️ 원래 있던 <code>index.html</code>은 시작 파일과 이름이 겹쳐서 올리지 않아요.</div>` : ""}
      ${big ? `<div class="wr-status err" style="margin-top:6px">파일이 너무 많거나 커요 (${UP_MAX_COUNT}개 · 60MB까지). 쓰지 않는 그림·소리는 폴더에서 빼거나, 에이전트에게 "그림·소리 용량을 줄여 줘"라고 요청해요.</div>` : ""}
      <details class="wr-ai-peek" style="margin-top:6px"><summary>올릴 파일 목록 보기</summary><ul class="wr-upfiles">${fl.map(x => `<li><code>${esc(x.entry ? x.path + "  ← " + UP.entry : x.path)}</code> <span>${mb(x.file.size)}</span></li>`).join("")}</ul></details>
      ${UP.skip.length ? `<details class="wr-ai-peek"><summary>올리지 않는 파일 ${UP.skip.length}개</summary><ul class="wr-upfiles">${UP.skip.slice(0, 200).map(x => `<li><code>${esc(x.path)}</code> <span>${esc(x.why)}</span></li>`).join("")}</ul></details>` : ""}
    </div>
    <div class="wr-upcheck">${UP.issues.length
      ? `<b>⚠️ 점검 결과: 고쳐야 할 곳 ${UP.issues.length}개</b><ul>${UP.issues.slice(0, 30).map(x => `<li><code>${esc(x.ref)}</code> <small>(${esc(x.from)})</small> — ${x.why}</li>`).join("")}</ul>
         <p class="hint" style="margin:4px 0 0">에이전트에게 위 내용을 그대로 복사해 주고 "이 파일 경로를 고쳐 줘"라고 요청한 뒤 폴더를 다시 골라요.</p>`
      : `<b>✅ 점검 결과: 코드가 부르는 파일이 모두 폴더에 있어요.</b>`}</div>`;
  const sel = L.querySelector("[data-upentry]");
  if(sel) sel.onchange = async () => { UP.entry = sel.value; await upCheck(); drawUpList(box); };
  go.disabled = big || !fl.length; pv.disabled = !fl.length;
  m.textContent = big ? "" : "📦 파일을 넣었어요. ▶ 미리 해 보기로 끝까지 해 본 다음 올려요."; m.className = big ? "wr-status" : "wr-status ok";
}
function mountUpgrade(box){
  const sl = box.querySelector("[data-upslot]"); if(!sl) return;
  const $ = s => sl.querySelector(s), m = $("[data-upmsg]"), frame = $("[data-upframe]");
  $("[data-fver]").value = F5.ver + 1;
  $("[data-fver]").oninput = drawPatchPeek;
  $("[data-fpeek]").closest("details").ontoggle = drawPatchPeek;
  const cp = box.querySelector("[data-upcopy]"); if(cp) cp.onclick = e => { copyText(UP_PROMPT, e.currentTarget); if(putAgInLog(UP_PROMPT)) setStatus("프롬프트를 개발일지 🛸 Antigravity 작업 기록에 넣었어요. 💾 저장하기를 눌러 주세요", "warn"); };
  const take = async raw => {
    if(!raw.length) return;
    m.textContent = `파일 ${raw.length}개를 살펴보는 중…`; m.className = "wr-status";
    $("[data-upgbox]").hidden = true; $("[data-upprevhint]").hidden = true;
    upSet(raw); if(!UP.err) await upCheck(); drawUpList(sl);
    const n = UP.err ? 0 : fillAssetTable(); if(n) setStatus(`그림·소리 파일 ${n}개를 개발일지 2️⃣에 넣었어요. 💾 저장하기를 눌러 주세요`, "warn");
  };
  $("[data-updir]").onchange = e => { const fs = [...e.target.files].map(f => ({ path:f.webkitRelativePath || f.name, file:f })); e.target.value = ""; take(fs); };
  $("[data-upfiles]").onchange = e => { const fs = [...e.target.files].map(f => ({ path:f.name, file:f })); e.target.value = ""; take(fs); };
  const dz = $("[data-updrop]");
  dz.addEventListener("dragover", e => { e.preventDefault(); dz.classList.add("on"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("on"));
  dz.addEventListener("drop", async e => { e.preventDefault(); dz.classList.remove("on"); take(await upDropped(e.dataTransfer)); });
  $("[data-upprev]").onclick = async () => {
    m.textContent = "미리 보기를 만드는 중…"; m.className = "wr-status";
    try{ const h = await upPreviewHtml(); if(frame.dataset.url) URL.revokeObjectURL(frame.dataset.url);
      const u = URL.createObjectURL(new Blob([h], { type:"text/html;charset=utf-8" })); frame.dataset.url = u; frame.src = u;
      $("[data-upgbox]").hidden = false; $("[data-upprevhint]").hidden = false; setTimeout(() => frame.focus(), 300);
      m.textContent = "▶ 끝까지 해 보고 그림·소리가 잘 나오는지 확인해요."; m.className = "wr-status ok"; }
    catch(_){ m.textContent = "미리 보기를 만들지 못했어요. 폴더를 다시 골라 주세요."; m.className = "wr-status err"; }
  };
  $("[data-upgo]").onclick = async ev => {
    const fl = upFinalList(); if(!fl.length) return;
    if(UP.issues.length && !confirm(`점검에서 ⚠️ ${UP.issues.length}곳이 나왔어요. 그대로 올리면 그 그림·소리가 게임에서 안 나올 수 있어요.\n그래도 올릴까요?`)) return;
    const entry = fl.find(x => x.entry); let code = ""; try{ code = await entry.file.text(); }catch(_){}
    const v = Math.max(2, Math.round(+$("[data-fver]").value || F5.ver + 1)), b = ev.currentTarget; b.disabled = true;
    await uploadFinal(v, code, m, $("[data-uptool]").value || "Antigravity", fl); b.disabled = false;
  };
}

/* ---------- 페이지 ---------- */
function view(n, repo, docIdx){
  const w = findWeek(n), st = findStu(repo);
  if(!w || !st) return `<div class="empty">페이지를 찾을 수 없어요.</div>`;
  const di = Math.min(+docIdx || 0, w.docs.length - 1), d = w.docs[di];
  return `<div class="crumb"><a href="#/">홈</a> › <a href="#/week/${w.week}">${wkName(w)}</a> › <a href="#/week/${w.week}/${esc(st.repo)}">${esc(label(st))}</a> › 작성하기</div>
    <div class="row-head"><h2>✏️ ${wkName(w)} · ${esc(d.name)} <em>${esc(label(st))}</em></h2></div>
    ${w.docs.length > 1 ? `<div class="doc-bar">${w.docs.map((x, i) => `<a class="tab ${i === di ? "on" : ""}" href="#/write/${w.week}/${esc(st.repo)}/${i}">${esc(x.name)}</a>`).join("")}</div>` : ""}
    <div id="wrKey"></div>
    ${REVIEW_WEEKS.includes(w.week) ? reviewBox() : ""}
    ${GAME_WEEKS.includes(w.week) && d.path === DEVLOG4 ? gameBox() : ""}
    ${FINAL_WEEKS.includes(w.week) && d.path === DEVLOG5 ? finalBox(false, st) : ""}
    ${UPG_WEEKS.includes(w.week) && d.path === UPG_DOC ? upgradeBox(false, st) : ""}
    <div class="paper wr"><div id="wrDoc"></div></div>
    ${REVIEW_WEEKS.includes(w.week) && d.path === PLAN_PATH ? picBox() : ""}
    <div class="wr-bar">
      <span id="wrStatus" class="wr-status"></span>
      <a class="btn" href="${repoUrl(st)}/edit/main/${esc(d.path)}" target="_blank" rel="noopener" title="GitHub 화면에서 직접 고치기">GitHub에서 열기</a>
      <button class="btn" id="wrSubmit">📮 제출하기</button>
      <button class="btn primary" id="wrSave">💾 저장하기</button>
    </div>`;
}
function mount(n, repo, docIdx){
  const w = findWeek(n), st = findStu(repo); if(!w || !st) return;
  W.w = w; W.st = st; W.doc = w.docs[Math.min(+docIdx || 0, w.docs.length - 1)];
  drawKey(); load(); mountReview(); mountPic(); mountGame(); mountFinal(); mountUpgradePage();
  document.getElementById("wrSave").onclick = () => save();
  document.getElementById("wrSubmit").onclick = openSubmit;
}

/* 작업실(게임방)에서 코드 넣기 */
function keyDialog(repo, onDone){
  const has = !!getKey(repo);
  const dlg = document.createElement("div"); dlg.className = "wr-modal";
  dlg.innerHTML = `<div class="wr-dialog" role="dialog" aria-modal="true">
    <h3>🔑 내 열쇠</h3>
    ${has ? `<p>열쇠가 연결되어 있어요. 책상에서 과제를 쓰고 바로 저장·제출할 수 있어요.</p>
      <div class="btns" style="justify-content:flex-end"><button class="btn" data-out>열쇠 빼기</button><button class="btn primary" data-x>닫기</button></div>`
    : `<p>선생님께 받은 <b>내 코드</b>를 넣어 주세요. 복사해서 붙여 넣어도 돼요.</p>
      <div class="wr-key-row"><input type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-1234" aria-label="내 코드"><button class="btn primary" data-ok>확인</button></div>
      <label class="wr-remember"><input type="checkbox"> 이 컴퓨터에 기억하기 (내 컴퓨터일 때만 체크)</label>
      <p class="wr-status" data-msg></p>
      <div class="btns" style="justify-content:flex-end"><button class="btn" data-x>닫기</button></div>`}
  </div>`;
  document.body.appendChild(dlg);
  const close = () => { dlg.remove(); if(onDone) onDone(!!getKey(repo)); };
  dlg.querySelectorAll("[data-x]").forEach(b => b.onclick = close);
  dlg.onclick = e => { if(e.target === dlg) close(); };
  const out = dlg.querySelector("[data-out]"); if(out) out.onclick = () => { clearKey(repo); close(); };
  const inp = dlg.querySelector("input[type=text]"); if(!inp) return;
  const msg = dlg.querySelector("[data-msg]"); inp.focus();
  const go = async () => {
    msg.textContent = "코드를 확인하는 중…"; msg.className = "wr-status";
    try{ await connect(repo, inp.value, dlg.querySelector(".wr-remember input").checked);
      dlg.querySelector(".wr-dialog").innerHTML = `<h3>🎉 열쇠 연결 완료!</h3><p>이제 책상에서 과제를 쓰고 바로 저장·제출할 수 있어요.</p><div class="btns" style="justify-content:flex-end"><button class="btn primary" data-x>확인</button></div>`;
      dlg.querySelector("[data-x]").onclick = close;
    }catch(e){ msg.textContent = e.message; msg.className = "wr-status err"; }
  };
  dlg.querySelector("[data-ok]").onclick = go;
  inp.onkeydown = e => { e.stopPropagation(); if(e.key === "Enter") go(); };
  inp.onkeyup = e => e.stopPropagation();
}

/* 학생 상세 페이지(#/week/N/repo)에도 같은 🤖 상자를 보여 줘요. 4단계 채우기는 작성하기 화면으로 넘어가서 채워요. */
function reviewFor(n, repo){ const w = findWeek(n), st = findStu(repo); if(!w) return "";
  if(REVIEW_WEEKS.includes(w.week)) return reviewBox();
  if(GAME_WEEKS.includes(w.week) && st){ W.w = w; W.st = st; return gameBox(true); }
  if(FINAL_WEEKS.includes(w.week) && st){ W.w = w; W.st = st; return finalBox(true, st); }
  if(UPG_WEEKS.includes(w.week) && st){ W.w = w; W.st = st; return upgradeBox(true, st); }
  return ""; }
function mountReviewFor(n, repo){
  const w = findWeek(n), st = findStu(repo); if(!w || !st || !(REVIEW_WEEKS.includes(w.week) || GAME_WEEKS.includes(w.week))) return;   // 5주차는 링크만 있어서 mount가 필요 없어요
  W.w = w; W.st = st; W.doc = null; W.segs = []; W.dirty = false;
  if(REVIEW_WEEKS.includes(w.week)) mountReview(); else mountGame();
}

window.Writer = { view, mount, keyDialog, reviewFor, mountReviewFor, hasKey: repo => !!getKey(repo), isDirty: () => W.dirty, reset: () => { W.dirty = false; }, _parse: parseMd, _toMd: segs => { W.segs = segs; return toMd(); } };
})();

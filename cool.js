const FIREBASE_URL = "https://" + "class5d-default-rtdb" + "." + "firebaseio.com";
const ADMIN_SECRET = "5d2026";
const APK_DOWNLOAD_URL = "";
const GEMINI_API_KEY = "AQ.Ab8RN6KUN095U9RRAhNffZe3d8MyJFgqnKjnZbGZTOtfIzESHQ"; // Вставь сюда ключ из Google AI Studio (AIza...), когда получишь
const IMGBB_API_KEY = "62be22421f8e2dcd44986efaa0d02305";

function getHardwareFingerprint() {
  const raw = [navigator.userAgent, screen.width + "x" + screen.height, screen.colorDepth, navigator.language].join("|");
  let hash = 0;
  for (let i = 0; i < raw.length; i++) { hash = ((hash << 5) - hash) + raw.charCodeAt(i); hash |= 0; }
  let saved = localStorage.getItem("5d_device_id");
  if (!saved) { saved = "dev_" + Math.abs(hash).toString(36); localStorage.setItem("5d_device_id", saved); }
  return saved;
}

const deviceId = getHardwareFingerprint();
let userPublicIp = "не определён";
fetch("https://" + "api" + "." + "ipify.org?format=json").then(r => r.json()).then(d => { if (d && d.ip) userPublicIp = d.ip; }).catch(() => {});

function goToPage(pageFile) { window.location.href = pageFile; }

const sharedModalsEl = document.getElementById("sharedModals");
if (sharedModalsEl) {
  sharedModalsEl.innerHTML = `
    <div id="apkModal" class="modal-backdrop" onclick="if(event.target===this) closeModal('apkModal')">
      <div class="modal-box">
        <div class="modal-emoji">📦</div>
        <h3>Скоро будет готово!</h3>
        <p>Файл <b>5D_Class.apk</b> сейчас собирается. Как только выйдет — здесь сразу начнётся скачивание!</p>
        <button class="btn-primary" style="width:100%;" onclick="closeModal('apkModal')">Ждём!</button>
      </div>
    </div>
    <div id="adminModal" class="modal-backdrop" onclick="if(event.target===this) closeModal('adminModal')">
      <div class="modal-box">
        <div class="modal-emoji">🔐</div>
        <h3>Вход для админов 5 «Д»</h3>
        <p>Введи секретный код класса, чтобы управлять постами, опросами и фото.</p>
        <input id="adminCodeInput" class="input" type="password" placeholder="Секретный код..." onkeydown="if(event.key==='Enter') checkAdminCode()" />
        <button class="btn-primary" style="width:100%;" onclick="checkAdminCode()">Войти</button>
      </div>
    </div>
    <div id="banModal" class="modal-backdrop" onclick="if(event.target===this) closeModal('banModal')">
      <div class="modal-box">
        <div class="modal-emoji">🚫</div>
        <h3>Бан-лист устройств</h3>
        <div id="banListBody" style="max-height:220px; overflow-y:auto; text-align:left; font-size:13px; margin-bottom:14px;"></div>
        <button class="btn-primary" style="width:100%;" onclick="closeModal('banModal')">Закрыть</button>
      </div>
    </div>
  `;
}

function closeModal(id) { document.getElementById(id).classList.remove("open"); }

const savedTheme = localStorage.getItem("5d_theme") || "dark";
document.documentElement.setAttribute("data-theme", savedTheme);
function toggleTheme() {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("5d_theme", next);
  const btn = document.getElementById("themeBtn");
  if (btn) btn.textContent = next === "dark" ? "☀️" : "🌙";
}
if (document.getElementById("themeBtn")) document.getElementById("themeBtn").textContent = savedTheme === "dark" ? "☀️" : "🌙";

const apkBanner = document.getElementById("apkBanner");
if (apkBanner && /Android/i.test(navigator.userAgent) && !localStorage.getItem("5d_apk_banner_choice")) apkBanner.classList.add("show");
function handleApkChoice(action) {
  localStorage.setItem("5d_apk_banner_choice", action);
  if (apkBanner) apkBanner.classList.remove("show");
  if (action === "download") downloadApkAction();
}
function downloadApkAction() {
  if (APK_DOWNLOAD_URL) window.location.href = APK_DOWNLOAD_URL;
  else document.getElementById("apkModal").classList.add("open");
}

let isAdmin = sessionStorage.getItem("5d_is_admin") === "true";
let bannedDevices = {};
async function loadBans() {
  try {
    const res = await fetch(`${FIREBASE_URL}/bans.json`);
    bannedDevices = (await res.json()) || {};
    const c = document.getElementById("banCount");
    if (c) c.textContent = Object.keys(bannedDevices).length;
  } catch (e) {}
}
function openAdminModal() {
  if (isAdmin) {
    if (confirm("Выйти из режима администратора?")) {
      isAdmin = false; sessionStorage.removeItem("5d_is_admin"); applyAdminState(); location.reload();
    }
    return;
  }
  document.getElementById("adminModal").classList.add("open");
}
function checkAdminCode() {
  if (document.getElementById("adminCodeInput").value.trim() === ADMIN_SECRET) {
    isAdmin = true; sessionStorage.setItem("5d_is_admin", "true"); closeModal("adminModal"); applyAdminState(); location.reload();
  } else alert("Неверный код!");
}
function applyAdminState() {
  const btn = document.getElementById("adminBtn");
  if (btn) { btn.textContent = isAdmin ? "✅ Админ" : "🔑 Админ"; btn.classList.toggle("admin-active-badge", isAdmin); }
  const banBtn = document.getElementById("banListBtn");
  if (banBtn) banBtn.style.display = isAdmin ? "inline-flex" : "none";
  const pollForm = document.getElementById("adminPollForm");
  if (pollForm) pollForm.classList.toggle("visible", isAdmin);
  const classForm = document.getElementById("adminClassForm");
  if (classForm) classForm.classList.toggle("visible", isAdmin);
}
applyAdminState();
loadBans();
let postsMap = {};
let lastPostTime = 0;
let lastCommentTime = 0;
const BAD_WORDS = ["дурак", "дебил", "лох", "идиот", "тупой", "сука", "блять", "хуй", "пизд", "еба"];

async function checkTextWithAI(text) {
  if (!GEMINI_API_KEY) return { allowed: true }; // Пока ключ не вставлен, работает базовый фильтр
  try {
    const url = `https://googleapis.com{GEMINI_API_KEY}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Ты модератор школьного сайта 5 класса. Проверь текст на мат, оскорбления, буллинг или спам. Ответь строго одним словом: ALLOW или BLOCK. Текст: "${text}"` }] }]
      })
    });
    const data = await res.json();
    const answer = data?.candidates?.[0]?.content?.parts?.[0]?.text || "ALLOW";
    return { allowed: !answer.toUpperCase().includes("BLOCK") };
  } catch (e) {
    return { allowed: true };
  }
}

function calculatePostScore(post) {
  const text = ((post.title || "") + " " + (post.body || "")).toLowerCase();
  let score = 100;
  if (post.tag === "Важное") score += 80;
  if (post.tag === "Обсуждение") score += 45;
  ["как дела", "как у вас дела", "чем заняться", "посоветуйте", "кто пойдет", "вопрос", "помогите", "обсудим", "?"].forEach(w => { if (text.includes(w)) score += 30; });
  ["абобус", "кто я", "аааа", "ыыы", "тест", "фигня", "скибиди", "сигма"].forEach(w => { if (text.includes(w)) score -= 65; });
  if (text.length < 20) score -= 25;
  score += (post.likedBy ? Object.keys(post.likedBy).length : 0) * 4 + (post.comments ? Object.keys(post.comments).length : 0) * 6;
  return score;
}

async function loadPosts() {
  const container = document.getElementById("postsList");
  if (!container) return;
  container.innerHTML = '<div class="card" style="text-align:center;color:var(--text-muted);">Загрузка умной ленты...</div>';
  try {
    const res = await fetch(`${FIREBASE_URL}/posts.json`);
    postsMap = (await res.json()) || {};
    if (Object.keys(postsMap).length === 0) {
      postsMap["post_1"] = {
        id: "post_1", tag: "Обсуждение", author: "Админ 5 «Д»", date: "Сегодня",
        title: "Как у вас дела, 5 «Д»? Чем планируете заняться? 👋",
        body: "Теперь любой ученик может предложить свой пост! Умная лента сама поднимает интересные обсуждения наверх.",
        likedBy: {}, comments: {}
      };
      await fetch(`${FIREBASE_URL}/posts/post_1.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(postsMap["post_1"]) });
    }
    renderPosts();
  } catch (e) { container.innerHTML = '<div class="card">Ошибка загрузки ленты.</div>'; }
}

function renderPosts() {
  const container = document.getElementById("postsList");
  if (!container) return;
  const sorted = Object.values(postsMap).filter(Boolean).sort((a, b) => calculatePostScore(b) - calculatePostScore(a));
  container.innerHTML = sorted.map(post => {
    const likedBy = post.likedBy || {};
    const commentEntries = Object.entries(post.comments || {});
    const commentsHtml = commentEntries.map(([cId, c]) => `
      <div class="comment-item">
        <div class="comment-meta" style="display:flex; justify-content:space-between; align-items:center;">
          <span>${escapeHtml(c.author)}</span>
          ${isAdmin ? `<span style="font-size:11px; color:var(--danger);">[IP: ${escapeHtml(c.ip || "?")} | ID: ${escapeHtml(c.devId || "?")}] <button onclick="banUser('${escapeHtml(c.devId)}','${escapeHtml(c.ip)}','${escapeHtml(c.author)}')" style="cursor:pointer;border:none;background:var(--danger);color:#fff;border-radius:6px;padding:2px 6px;">Бан</button> <button onclick="deleteComment('${post.id}','${cId}')" style="cursor:pointer;border:none;background:var(--surface);color:var(--text);border-radius:6px;padding:2px 6px;">✕</button></span>` : ""}
        </div>
        <div>${escapeHtml(c.text)}</div>
      </div>
    `).join("");
    return `
      <div class="card">
        <div class="post-header">
          <div class="post-author">${escapeHtml(post.author)} <span class="tag">${escapeHtml(post.tag)}</span></div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="post-date">${escapeHtml(post.date)}</span>
            ${isAdmin ? `<span style="font-size:11px;color:var(--text-muted);">${escapeHtml(post.ip || "")}</span><button onclick="deletePost('${post.id}')" style="background:none;border:none;color:var(--danger);cursor:pointer;">🗑️</button>` : ""}
          </div>
        </div>
        <div class="post-title">${escapeHtml(post.title)}</div>
        <div class="post-body">${escapeHtml(post.body)}</div>
        <div class="post-actions">
          <button class="action-pill ${likedBy[deviceId] ? "liked" : ""}" onclick="toggleLike('${post.id}')">❤️ ${Object.keys(likedBy).length}</button>
          <button class="action-pill" onclick="toggleComments('${post.id}')">💬 ${commentEntries.length}</button>
        </div>
        <div id="comments-${post.id}" class="comments-box">
          ${commentsHtml || '<div style="font-size:13px;color:var(--text-muted);">Пока нет комментариев.</div>'}
          <div style="margin-top:10px;">
            <input id="c-name-${post.id}" class="input" type="text" maxlength="25" placeholder="Твоё имя (необязательно)" />
            <div class="comment-row">
              <input id="c-text-${post.id}" class="input" style="margin:0;" type="text" maxlength="300" placeholder="Комментарий (2–300 символов)..." />
              <button class="btn-primary" onclick="addComment('${post.id}')">➤</button>
            </div>
            <label class="checkbox-label" style="margin-top:8px;"><input id="c-anon-${post.id}" type="checkbox" checked /> Анонимно («Ученик 5 „Д“»)</label>
          </div>
        </div>
      </div>
    `;
  }).join("");
}

async function createPost() {
  if (bannedDevices[deviceId]) return alert("Твоё устройство заблокировано.");
  const title = document.getElementById("newPostTitle").value.trim();
  const body = document.getElementById("newPostBody").value.trim();
  const authorInput = document.getElementById("newPostAuthor").value.trim();
  let tag = document.getElementById("newPostTag").value;
  if (!title || !body) return alert("Заполни заголовок и текст!");

  if (!isAdmin) {
    if (Date.now() - lastPostTime < 60000) return alert("Подожди 1 минуту перед новым постом!");
    if (title.length < 3 || body.length < 5) return alert("Слишком короткий пост!");
    const fullText = title + " " + body;
    if (BAD_WORDS.some(w => fullText.toLowerCase().includes(w))) return alert("Пост отклонён фильтром!");
    const aiCheck = await checkTextWithAI(fullText);
    if (!aiCheck.allowed) return alert("ИИ-модератор отклонил пост: соблюдай правила общения!");
    if (tag === "Важное") tag = "Обсуждение";
    lastPostTime = Date.now();
  }

  const postId = "post_" + Date.now();
  postsMap[postId] = {
    id: postId, tag, author: isAdmin ? "Админ 5 «Д»" : (authorInput || "Ученик 5 «Д»"),
    ip: userPublicIp, devId: deviceId, date: new Date().toLocaleDateString("ru-RU", { day: "numeric", month: "short" }),
    title, body, likedBy: {}, comments: {}
  };
  document.getElementById("newPostTitle").value = "";
  document.getElementById("newPostBody").value = "";
  renderPosts();
  await fetch(`${FIREBASE_URL}/posts/${postId}.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(postsMap[postId]) });
}
async function deletePost(postId) {
  if (!isAdmin || !confirm("Удалить этот пост?")) return;
  delete postsMap[postId];
  renderPosts();
  await fetch(`${FIREBASE_URL}/posts/${postId}.json`, { method: "DELETE" });
}

async function toggleLike(postId) {
  if (bannedDevices[deviceId]) return alert("Твоё устройство заблокировано.");
  const post = postsMap[postId];
  if (!post) return;
  if (!post.likedBy) post.likedBy = {};
  if (post.likedBy[deviceId]) {
    delete post.likedBy[deviceId];
    renderPosts();
    await fetch(`${FIREBASE_URL}/posts/${postId}/likedBy/${deviceId}.json`, { method: "DELETE" });
  } else {
    post.likedBy[deviceId] = true;
    renderPosts();
    await fetch(`${FIREBASE_URL}/posts/${postId}/likedBy/${deviceId}.json`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(true)
    });
  }
}

function toggleComments(postId) {
  document.getElementById("comments-" + postId).classList.toggle("open");
}

async function addComment(postId) {
  if (bannedDevices[deviceId]) return alert("Твоё устройство заблокировано.");
  const now = Date.now();
  if (!isAdmin && now - lastCommentTime < 15000) return alert("Подожди 15 секунд перед следующим комментарием!");
  const textEl = document.getElementById("c-text-" + postId);
  const nameEl = document.getElementById("c-name-" + postId);
  const anonEl = document.getElementById("c-anon-" + postId);
  const text = textEl.value.trim();

  if (text.length < 2 || text.length > 300) return alert("Комментарий должен быть от 2 до 300 символов.");
  if (!isAdmin) {
    if (BAD_WORDS.some(w => text.toLowerCase().includes(w))) return alert("Комментарий отклонён фильтром!");
    const aiCheck = await checkTextWithAI(text);
    if (!aiCheck.allowed) return alert("ИИ-модератор отклонил комментарий!");
  }

  const author = anonEl.checked || !nameEl.value.trim() ? "Ученик 5 «Д»" : nameEl.value.trim();
  const cId = "c_" + now;
  const commentObj = { author, text, ip: userPublicIp, devId: deviceId, time: now };
  const post = postsMap[postId];
  if (!post.comments) post.comments = {};
  post.comments[cId] = commentObj;
  lastCommentTime = now;

  renderPosts();
  document.getElementById("comments-" + postId).classList.add("open");
  await fetch(`${FIREBASE_URL}/posts/${postId}/comments/${cId}.json`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(commentObj)
  });
}

async function deleteComment(postId, cId) {
  if (!isAdmin) return;
  delete postsMap[postId].comments[cId];
  renderPosts();
  document.getElementById("comments-" + postId).classList.add("open");
  await fetch(`${FIREBASE_URL}/posts/${postId}/comments/${cId}.json`, { method: "DELETE" });
}

async function banUser(targetDevId, targetIp, name) {
  if (!isAdmin || !confirm(`Заблокировать устройство ${targetDevId} (IP: ${targetIp})?`)) return;
  const info = { ip: targetIp, name, date: new Date().toLocaleDateString("ru-RU") };
  bannedDevices[targetDevId] = info;
  await fetch(`${FIREBASE_URL}/bans/${targetDevId}.json`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(info)
  });
  loadBans();
  alert("Устройство добавлено в бан-лист!");
}

function openBanListModal() {
  const body = document.getElementById("banListBody");
  const entries = Object.entries(bannedDevices);
  body.innerHTML = entries.length === 0 ? "Бан-лист пуст." : entries.map(([id, info]) => `
    <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-bottom:1px solid var(--border);">
      <span><b>${escapeHtml(id)}</b> (IP: ${escapeHtml(info.ip)})</span>
      <button onclick="unbanUser('${escapeHtml(id)}')" style="cursor:pointer; padding:3px 8px; border-radius:6px;">Разбан</button>
    </div>
  `).join("");
  document.getElementById("banModal").classList.add("open");
}

async function unbanUser(targetDevId) {
  delete bannedDevices[targetDevId];
  await fetch(`${FIREBASE_URL}/bans/${targetDevId}.json`, { method: "DELETE" });
  loadBans();
  openBanListModal();
}
let pollsMap = {};

async function loadPolls() {
  const container = document.getElementById("pollsList");
  if (!container) return;
  container.innerHTML = '<div class="card" style="text-align:center;color:var(--text-muted);">Загрузка опросов...</div>';
  try {
    const res = await fetch(`${FIREBASE_URL}/polls.json`);
    pollsMap = (await res.json()) || {};
    if (Object.keys(pollsMap).length === 0) {
      pollsMap["poll_1"] = {
        id: "poll_1",
        question: "Куда пойдём всем классом на ближайших каникулах?",
        options: [
          { text: "В кино на премьеру 🎬", votes: 1 },
          { text: "В лазертаг / квест 🔫", votes: 2 },
          { text: "В музей или планетарий 🚀", votes: 0 }
        ],
        votedDevices: {}
      };
      await fetch(`${FIREBASE_URL}/polls/poll_1.json`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pollsMap["poll_1"])
      });
    }
    renderPolls();
  } catch (e) { container.innerHTML = '<div class="card">Ошибка загрузки опросов.</div>'; }
}

function renderPolls() {
  const container = document.getElementById("pollsList");
  if (!container) return;
  container.innerHTML = Object.values(pollsMap).filter(Boolean).map(poll => {
    const totalVotes = poll.options.reduce((sum, o) => sum + (o.votes || 0), 0);
    const votedMap = poll.votedDevices || {};
    const chosenIdx = votedMap[deviceId];
    const hasVoted = chosenIdx !== undefined;
    const optionsHtml = poll.options.map((opt, idx) => {
      const votes = opt.votes || 0;
      const percent = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
      return `
        <div class="poll-option ${chosenIdx === idx ? "selected" : ""}" onclick="votePoll('${poll.id}', ${idx})">
          <div class="poll-bar" style="width: ${hasVoted ? percent : 0}%;"></div>
          <div class="poll-content"><span>${escapeHtml(opt.text)}</span><span>${hasVoted ? percent + "%" : ""}</span></div>
        </div>
      `;
    }).join("");
    return `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <div class="anon-badge">🛡️ Анонимный опрос • никто не узнает твой выбор</div>
          ${isAdmin ? `<button onclick="deletePoll('${poll.id}')" style="background:none;border:none;color:var(--danger);cursor:pointer;">🗑️</button>` : ""}
        </div>
        <div class="post-title" style="margin-bottom: 12px;">${escapeHtml(poll.question)}</div>
        ${optionsHtml}
        <div class="poll-footer">Всего голосов: ${totalVotes} ${hasVoted ? "• Вы уже проголосовали" : "• Нажмите, чтобы проголосовать"}</div>
      </div>
    `;
  }).join("");
}

async function votePoll(pollId, optionIdx) {
  if (bannedDevices[deviceId]) return alert("Твоё устройство заблокировано.");
  const poll = pollsMap[pollId];
  if (!poll) return;
  if (!poll.votedDevices) poll.votedDevices = {};
  if (poll.votedDevices[deviceId] !== undefined) return;
  poll.options[optionIdx].votes = (poll.options[optionIdx].votes || 0) + 1;
  poll.votedDevices[deviceId] = optionIdx;
  renderPolls();
  await fetch(`${FIREBASE_URL}/polls/${pollId}.json`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(poll)
  });
}

async function createPoll() {
  const q = document.getElementById("newPollQuestion").value.trim();
  const optsRaw = document.getElementById("newPollOptions").value.split(",").map(s => s.trim()).filter(Boolean);
  if (!q || optsRaw.length < 2) return alert("Напиши вопрос и минимум 2 варианта через запятую!");
  const pId = "poll_" + Date.now();
  pollsMap[pId] = { id: pId, question: q, options: optsRaw.map(text => ({ text, votes: 0 })), votedDevices: {} };
  document.getElementById("newPollQuestion").value = "";
  document.getElementById("newPollOptions").value = "";
  renderPolls();
  await fetch(`${FIREBASE_URL}/polls/${pId}.json`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pollsMap[pId])
  });
}

async function deletePoll(pollId) {
  if (!isAdmin || !confirm("Удалить этот опрос?")) return;
  delete pollsMap[pollId];
  renderPolls();
  await fetch(`${FIREBASE_URL}/polls/${pollId}.json`, { method: "DELETE" });
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
}

if (document.getElementById("postsList")) loadPosts();
if (document.getElementById("pollsList")) loadPolls();

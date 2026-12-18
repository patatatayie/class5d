if (typeof isAdmin !== "undefined" && isAdmin && document.getElementById("adminClassForm")) {
  document.getElementById("adminClassForm").classList.add("visible");
}

let photosMap = {};
let currentPhotoTab = "5d";
let localVisionModel = null;

function loadScriptSafe(src) {
  return new Promise(resolve => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = resolve;
    document.head.appendChild(s);
  });
}

function compressImageToBase64(file, maxWidth = 800, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) { h = Math.round((h * maxWidth) / w); w = maxWidth; }
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function processAndGetImageUrl(file) {
  const base64DataUrl = await compressImageToBase64(file);
  if (typeof IMGBB_API_KEY === "undefined" || !IMGBB_API_KEY) return base64DataUrl;
  const formData = new FormData();
  formData.append("image", base64DataUrl.split(",")[1]);
  const apiUrl = "https://" + "api" + "." + "imgbb.com" + "/1/upload?key=" + IMGBB_API_KEY;
  const res = await fetch(apiUrl, { method: "POST", body: formData });
  const data = await res.json();
  return data?.data?.url || base64DataUrl;
}

async function classifyPhotoWithAI(base64DataUrl, caption) {
  const pureBase64 = base64DataUrl.split(",")[1];
  const prompt = `Ты модератор фотогалереи 5 «Д» класса. Посмотри на картинку и описание: "${caption}".
1. Если на фото насилие, 18+, оскорбления — ответь: BLOCK
2. Если на фото люди, школьники, соревнования ИЛИ символика/текст про 5Д, класс, школу — ответь: 5d
3. Если это мем, прикол, смешная картинка — ответь: memes
4. Если на фото просто предмет, еда или рандомный скрин без людей и отношения к классу — ответь: other
Ответь ТОЛЬКО одним словом: BLOCK, 5d, memes, other.`;

  if (typeof GEMINI_API_KEY !== "undefined" && GEMINI_API_KEY) {
    try {
      const host = "generativelanguage" + "." + "googleapis.com";
      const path = "/v1beta/models/gemini-1.5-flash:generateContent?key=" + GEMINI_API_KEY;
      const res = await fetch("https://" + host + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: "image/jpeg", data: pureBase64 } }] }]
        })
      });
      if (res.ok) {
        const data = await res.json();
        const ans = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim().toLowerCase();
        if (ans.includes("block")) return { allowed: false };
        if (ans.includes("5d")) return { allowed: true, category: "5d" };
        if (ans.includes("memes")) return { allowed: true, category: "memes" };
        if (ans.includes("other")) return { allowed: true, category: "other" };
      }
    } catch (e) {}
  }

  const low = (caption || "").toLowerCase();
  if (low.includes("мем") || low.includes("прикол") || low.includes("ржу")) return { allowed: true, category: "memes" };
  if (low.includes("5д") || low.includes("5 д") || low.includes("класс") || low.includes("учител") || low.includes("борьб")) return { allowed: true, category: "5d" };

  try {
    const cdn = "https://" + "cdn" + "." + "jsdelivr.net/npm/";
    await loadScriptSafe(cdn + "@tensorflow/tfjs@4.17.0/dist/tf.min.js");
    await loadScriptSafe(cdn + "@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js");
    if (typeof cocoSsd !== "undefined") {
      if (!localVisionModel) localVisionModel = await cocoSsd.load();
      const imgEl = new Image();
      imgEl.src = base64DataUrl;
      await new Promise(r => { imgEl.onload = r; });
      const predictions = await localVisionModel.detect(imgEl);
      if (predictions.some(p => p.class === "person" && p.score > 0.4)) return { allowed: true, category: "5d" };
    }
  } catch (e) {}

  return { allowed: true, category: "other" };
}
async function loadPhotos() {
  const classContainer = document.getElementById("classPhotosList");
  const userContainer = document.getElementById("userPhotosList");
  if (!classContainer && !userContainer) return;

  if (classContainer) classContainer.innerHTML = '<div class="card" style="text-align:center;color:var(--text-muted);">Загрузка альбома класса...</div>';
  if (userContainer) userContainer.innerHTML = '<div class="card" style="text-align:center;color:var(--text-muted);">Загрузка галереи...</div>';

  try {
    const res = await fetch(`${FIREBASE_URL}/photos.json`);
    photosMap = (await res.json()) || {};
    renderAllPhotos();
  } catch (e) {
    if (classContainer) classContainer.innerHTML = '<div class="card">Ошибка загрузки фото.</div>';
    if (userContainer) userContainer.innerHTML = '<div class="card">Ошибка загрузки фото.</div>';
  }
}

function switchPhotoTab(tab) {
  currentPhotoTab = tab;
  ["5d", "memes", "other"].forEach(t => {
    const btn = document.getElementById("tab-" + t);
    if (!btn) return;
    btn.className = t === tab ? "btn-primary" : "icon-btn";
    btn.style.flex = "1";
    btn.style.justifyContent = "center";
  });
  renderAllPhotos();
}

function renderAllPhotos() {
  const all = Object.values(photosMap).filter(Boolean).sort((a, b) => (b.time || 0) - (a.time || 0));
  const classContainer = document.getElementById("classPhotosList");
  if (classContainer) {
    const classPhotos = all.filter(p => p.section === "official_class");
    classContainer.innerHTML = classPhotos.length === 0
      ? '<div class="card" style="text-align:center;color:var(--text-muted);">Официальных фото пока нет. Админ скоро добавит!</div>'
      : classPhotos.map(p => renderPhotoCard(p, true)).join("");
  }
  const userContainer = document.getElementById("userPhotosList");
  if (userContainer) {
    const filtered = all.filter(p => p.section === "gallery" && (p.category || "other") === currentPhotoTab);
    userContainer.innerHTML = filtered.length === 0
      ? '<div class="card" style="text-align:center;color:var(--text-muted);">В этом разделе пока пусто. Загрузи первое фото!</div>'
      : filtered.map(p => renderPhotoCard(p, false)).join("");
  }
}

function renderPhotoCard(p, isOfficial) {
  const catNames = { "5d": "Об 5 «Д»", "memes": "Мемы", "other": "Неважное" };
  const reportsMap = p.reports || {};
  const reportCount = Object.keys(reportsMap).length;
  const alreadyReported = Boolean(reportsMap[deviceId]);

  const adminControls = isAdmin ? `
    <div style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border); display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
      <span style="font-size:11px; color:var(--danger);">IP: ${escapeHtml(p.ip || "?")}</span>
      ${!isOfficial ? `
        <button class="icon-btn" style="height:30px; font-size:12px;" onclick="movePhotoCategory('${p.id}', '5d')">→ Об 5 «Д»</button>
        <button class="icon-btn" style="height:30px; font-size:12px;" onclick="movePhotoCategory('${p.id}', 'memes')">→ Мемы</button>
        <button class="icon-btn" style="height:30px; font-size:12px;" onclick="movePhotoCategory('${p.id}', 'other')">→ Неважное</button>
      ` : ""}
      <button class="icon-btn" style="height:30px; font-size:12px; color:var(--danger);" onclick="deletePhoto('${p.id}')">🗑️ Удалить</button>
    </div>
  ` : "";

  const userReportBtn = !isOfficial ? `
    <div style="margin-top:10px; display:flex; justify-content:flex-end;">
      <button class="action-pill ${alreadyReported ? "liked" : ""}" style="font-size:12px; padding:5px 10px;" onclick="voteDeletePhoto('${p.id}')">
        🚩 ${alreadyReported ? "Голос учтён" : "Удалить мусор"} (${reportCount}/5)
      </button>
    </div>
  ` : "";

  return `
    <div class="card">
      <div class="post-header">
        <div class="post-author">${escapeHtml(p.author || "Ученик 5 «Д»")} ${!isOfficial ? `<span class="tag">${catNames[p.category] || "Фото"}</span>` : ""}</div>
        <div class="post-date">${escapeHtml(p.date || "")}</div>
      </div>
      <img src="${p.imageUrl}" alt="Фото" style="width:100%; border-radius:14px; margin-bottom:10px; max-height:420px; object-fit:cover;" />
      ${p.caption ? `<div class="post-body">${escapeHtml(p.caption)}</div>` : ""}
      ${userReportBtn}
      ${adminControls}
    </div>
  `;
}
async function voteDeletePhoto(photoId) {
  if (bannedDevices[deviceId]) return alert("Твоё устройство заблокировано.");
  const photo = photosMap[photoId];
  if (!photo) return;
  if (!photo.reports) photo.reports = {};
  if (photo.reports[deviceId]) return alert("Ты уже проголосовал за удаление этого фото!");

  photo.reports[deviceId] = true;
  const count = Object.keys(photo.reports).length;

  if (count >= 5) {
    delete photosMap[photoId];
    renderAllPhotos();
    await fetch(`${FIREBASE_URL}/photos/${photoId}.json`, { method: "DELETE" });
    alert("Фото набрало 5 жалоб от класса и было автоматически удалено!");
  } else {
    renderAllPhotos();
    await fetch(`${FIREBASE_URL}/photos/${photoId}/reports/${deviceId}.json`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(true)
    });
  }
}

async function uploadClassPhoto() {
  if (!isAdmin) return alert("Только для админов!");
  const title = document.getElementById("classPhotoTitle").value.trim();
  const fileInput = document.getElementById("classPhotoFile");
  const btn = document.getElementById("classUploadBtn");
  if (!fileInput.files || !fileInput.files[0]) return alert("Выбери файл картинки!");
  btn.disabled = true; btn.textContent = "Загрузка...";
  try {
    const imageUrl = await processAndGetImageUrl(fileInput.files[0]);
    const photoId = "photo_" + Date.now();
    const photoObj = { id: photoId, section: "official_class", author: "Админ 5 «Д»", caption: title, imageUrl, ip: userPublicIp, time: Date.now(), date: new Date().toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) };
    photosMap[photoId] = photoObj;
    await fetch(`${FIREBASE_URL}/photos/${photoId}.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(photoObj) });
    document.getElementById("classPhotoTitle").value = ""; fileInput.value = "";
    renderAllPhotos();
  } catch (e) { alert("Ошибка загрузки!"); } finally { btn.disabled = false; btn.textContent = "Опубликовать фото"; }
}

async function uploadUserPhotoWithAI() {
  if (bannedDevices[deviceId]) return alert("Твоё устройство заблокировано.");
  const author = document.getElementById("userPhotoAuthor").value.trim() || "Ученик 5 «Д»";
  const caption = document.getElementById("userPhotoCaption").value.trim();
  const fileInput = document.getElementById("userPhotoFile");
  const btn = document.getElementById("userUploadBtn");
  if (!fileInput.files || !fileInput.files[0]) return alert("Выбери фото!");
  btn.disabled = true; btn.textContent = "ИИ проверяет фото... ✨";
  try {
    const base64Preview = await compressImageToBase64(fileInput.files[0]);
    const aiVerdict = await classifyPhotoWithAI(base64Preview, caption);
    if (!aiVerdict.allowed) return alert("ИИ-модератор отклонил фото!");
    const finalUrl = await processAndGetImageUrl(fileInput.files[0]);
    const photoId = "photo_" + Date.now();
    const photoObj = { id: photoId, section: "gallery", category: aiVerdict.category, author: isAdmin ? "Админ 5 «Д»" : author, caption, imageUrl: finalUrl, ip: userPublicIp, devId: deviceId, reports: {}, time: Date.now(), date: new Date().toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) };
    photosMap[photoId] = photoObj;
    await fetch(`${FIREBASE_URL}/photos/${photoId}.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(photoObj) });
    document.getElementById("userPhotoCaption").value = ""; fileInput.value = "";
    switchPhotoTab(aiVerdict.category);
    const names = { "5d": "Об 5 «Д»", "memes": "Мемы", "other": "Неважное" };
    alert(`Фото загружено! ИИ определил его в раздел: «${names[aiVerdict.category]}»`);
  } catch (e) { alert("Ошибка загрузки!"); } finally { btn.disabled = false; btn.textContent = "Загрузить через ИИ ✨"; }
}

async function movePhotoCategory(photoId, newCategory) {
  if (!isAdmin || !photosMap[photoId]) return;
  photosMap[photoId].category = newCategory;
  renderAllPhotos();
  await fetch(`${FIREBASE_URL}/photos/${photoId}/category.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(newCategory) });
}

async function deletePhoto(photoId) {
  if (!isAdmin || !confirm("Удалить это фото?")) return;
  delete photosMap[photoId];
  renderAllPhotos();
  await fetch(`${FIREBASE_URL}/photos/${photoId}.json`, { method: "DELETE" });
}

loadPhotos();

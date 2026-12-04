import { downloadMaterial, materialMime, materialUrl } from "/academia-materiais.js";

const byId = id => document.getElementById(id);
const course = byId("course");
const lesson = byId("lesson");
const form = byId("lesson-form");
const upload = byId("upload-form");
const inviteForm = byId("invite-form");
const invitePeriod = byId("invite-period");
const inviteExpiry = byId("invite-expires-on");
const status = byId("editor-status");
const feedback = byId("editor-feedback");
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const videoProvider = byId("lesson-video-provider");
const videoInput = byId("lesson-video");
const streamPattern = /^[a-f0-9]{32}$/i;
const mediaPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
let config;
let token;
let lessons = [];
let editorView = "content";
let busy = false;

async function data(table, { filters = {}, method = "GET", body } = {}) {
  const url = new URL("/rest/v1/" + table, config.url);
  url.search = new URLSearchParams(filters);
  const headers = { apikey: config.key, Authorization: "Bearer " + token };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    headers.Prefer = "return=representation";
  }
  const response = await fetch(url, { method, headers, body: JSON.stringify(body), cache: "no-store" });
  if (response.status === 401) throw new Error("Sessão expirada. Volte à Academia para entrar novamente.");
  if (!response.ok) throw new Error("O painel não conseguiu concluir esta operação.");
  return response.status === 204 ? undefined : response.json();
}

async function perform(action) {
  if (busy) return;
  busy = true;
  for (const id of ["course", "lesson-search", "lesson-status", "new-lesson", "lesson-fields", "upload-fields"]) byId(id).disabled = true;
  feedback.textContent = "";
  try {
    await action();
  } catch (error) {
    feedback.textContent = error instanceof Error ? error.message : "Não foi possível concluir a operação.";
  } finally {
    for (const id of ["course", "lesson-search", "lesson-status", "new-lesson", "lesson-fields", "upload-fields"]) byId(id).disabled = false;
    busy = false;
  }
}

function mediaId(value) {
  if (!value) return null;
  if (mediaPattern.test(value)) return value;
  let parsed;
  try { parsed = new URL(value); } catch { return null; }
  const id = parsed.pathname.slice(1).replace(/\/$/, "");
  return parsed.origin === "https://player.safevideo.com" && mediaPattern.test(id) ? id : null;
}

function streamId(value) {
  if (streamPattern.test(value)) return value.toLowerCase();
  let parsed;
  try { parsed = new URL(value); } catch { return null; }
  if (parsed.protocol !== "https:" || parsed.port || !/^customer-[a-z0-9-]+\.cloudflarestream\.com$/.test(parsed.hostname)) return null;
  return /^\/([a-f0-9]{32})\/(?:watch|iframe)\/?$/i.exec(parsed.pathname)?.[1].toLowerCase() ?? null;
}

function updateVideoPlaceholder() {
  videoInput.placeholder = videoProvider.value === "cloudflare"
    ? "Cole o ID do vídeo ou o link do player do Stream"
    : "Cole o link do player ou o ID do SafeVideo";
}

videoProvider.addEventListener("change", updateVideoPlaceholder);

function lessonFilters() {
  return { course_slug: "eq." + course.value, lesson_slug: "eq." + lesson.value };
}

async function updateMaterials() {
  const list = byId("material-list");
  list.replaceChildren();
  if (!lesson.value) return;
  const materials = await data("academia_lesson_materials", {
    filters: { select: "id,filename,object_path", ...lessonFilters(), order: "created_at.asc" },
  });
  if (!materials.length) {
    const empty = document.createElement("li");
    empty.textContent = "Nenhum arquivo anexado.";
    list.append(empty);
    return;
  }
  for (const material of materials) {
    const row = document.createElement("li");
    row.className = "row";
    const name = document.createElement("span");
    name.textContent = material.filename;
    const download = document.createElement("button");
    download.className = "secondary";
    download.textContent = "Baixar";
    download.addEventListener("click", () => perform(async () => {
      try { await downloadMaterial(config, token, material); }
      catch { throw new Error("Não foi possível baixar o arquivo."); }
    }));
    const remove = document.createElement("button");
    remove.className = "secondary";
    remove.textContent = "Remover da aula";
    remove.addEventListener("click", () => perform(async () => {
      await data("academia_lesson_materials", { method: "DELETE", filters: { id: "eq." + material.id } });
      await updateMaterials();
      feedback.textContent = "Arquivo removido da aula.";
    }));
    row.append(name, download, remove);
    list.append(row);
  }
}

async function showLesson() {
  const entry = lessons.find(item => item.slug === lesson.value);
  byId("lesson-title").value = entry?.title ?? "";
  byId("lesson-module").value = entry?.module_title ?? "";
  byId("lesson-slug").value = entry?.slug ?? "";
  byId("lesson-slug").readOnly = Boolean(entry);
  byId("lesson-position").value = entry?.position ?? (lessons.length ? lessons.at(-1).position + 1 : 0);
  videoProvider.value = entry?.cloudflare_stream_uid ? "cloudflare" : "safevideo";
  videoInput.value = entry?.cloudflare_stream_uid ?? entry?.safevideo_media_id ?? "";
  updateVideoPlaceholder();
  byId("lesson-body").value = entry?.body ?? "";
  byId("lesson-published").checked = entry?.published ?? false;
  byId("editing-title").textContent = entry?.title ?? "Nova aula";
  renderLessons();
  showEditorView(editorView);
  upload.reset();
  await updateMaterials();
}

async function loadLessons(selected = "") {
  lessons = await data("academia_lessons", { filters: {
    select: "slug,title,body,position,safevideo_media_id,cloudflare_stream_uid,published,module_title",
    course_slug: "eq." + course.value,
    order: "position.asc,slug.asc",
  } });
  lesson.value = lessons.some(entry => entry.slug === selected) ? selected : "";
  await showLesson();
}

course.addEventListener("change", () => perform(async () => {
  editorView = "content";
  await loadLessons();
}));
function showEditorView(view) {
  editorView = view;
  const content = view === "content";
  form.hidden = !content;
  byId("attachments").hidden = content;
  byId("attachment-help").hidden = Boolean(lesson.value);
  upload.hidden = !lesson.value;
  byId("content-view").setAttribute("aria-pressed", String(content));
  byId("materials-view").setAttribute("aria-pressed", String(!content));
}

const normalize = value => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function renderLessons() {
  const query = normalize(byId("lesson-search").value.trim());
  const filter = byId("lesson-status").value;
  const entries = lessons.filter(entry =>
    (!filter || (entry.published ? "published" : "draft") === filter) &&
    normalize(entry.title + " " + entry.slug).includes(query));
  const list = byId("lesson-list");
  list.replaceChildren();
  for (const entry of entries) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lesson-row";
    button.dataset.published = String(entry.published);
    button.setAttribute("aria-current", String(entry.slug === lesson.value));
    const title = document.createElement("strong");
    title.textContent = entry.title;
    const state = document.createElement("small");
    state.textContent = entry.published ? "Publicada" : "Rascunho";
    button.append(title, state);
    button.addEventListener("click", () => perform(async () => {
      lesson.value = entry.slug;
      editorView = "content";
      await showLesson();
      byId("lesson-title").focus();
    }));
    item.append(button);
    list.append(item);
  }
  if (!entries.length) {
    const empty = document.createElement("li");
    empty.className = "subtle";
    empty.textContent = lessons.length ? "Nenhuma aula encontrada." : "Este curso ainda não tem aulas.";
    list.append(empty);
  }
}

byId("lesson-search").addEventListener("input", renderLessons);
byId("lesson-status").addEventListener("change", renderLessons);
byId("content-view").addEventListener("click", () => showEditorView("content"));
byId("materials-view").addEventListener("click", () => showEditorView("materials"));
byId("new-lesson").addEventListener("click", () => perform(async () => {
  lesson.value = "";
  editorView = "content";
  await showLesson();
  byId("lesson-title").focus();
}));

form.addEventListener("submit", event => {
  event.preventDefault();
  perform(async () => {
    const title = byId("lesson-title").value.trim();
    const slug = byId("lesson-slug").value.trim();
    const video = videoInput.value.trim();
    const cloudflare = videoProvider.value === "cloudflare";
    const id = cloudflare ? streamId(video) : mediaId(video);
    if (!title || !slugPattern.test(slug)) throw new Error("Informe o título e um identificador com letras minúsculas, números e hífens.");
    if (video && !id) throw new Error(cloudflare ? "Informe um ID ou link válido do Cloudflare Stream." : "Informe um ID ou link válido do player SafeVideo.");
    const body = {
      title, safevideo_media_id: cloudflare ? null : id,
      cloudflare_stream_uid: cloudflare ? id : null, body: byId("lesson-body").value,
      module_title: byId("lesson-module").value.trim() || null,
      position: Number(byId("lesson-position").value), published: byId("lesson-published").checked,
    };
    if (lesson.value) {
      const updated = await data("academia_lessons", { method: "PATCH", body, filters: { course_slug: "eq." + course.value, slug: "eq." + lesson.value } });
      if (!updated.length) throw new Error("A aula não pôde ser alterada.");
    } else {
      await data("academia_lessons", { method: "POST", body: { ...body, slug, course_slug: course.value } });
    }
    await loadLessons(slug);
    feedback.textContent = "Aula salva.";
  });
});

upload.addEventListener("submit", event => {
  event.preventDefault();
  perform(async () => {
    const file = byId("file").files[0];
    if (!file || !lesson.value) return;
    const extension = file.name.split(".").pop().toLowerCase();
    const type = Object.hasOwn(materialMime, extension) && materialMime[extension];
    if (!type || !file.size || file.size > 25 * 1024 * 1024 || file.name.length > 255) {
      throw new Error("Escolha um arquivo compatível de até 25 MB.");
    }
    const path = course.value + "/" + lesson.value + "/" + crypto.randomUUID() + "." + extension;
    const response = await fetch(materialUrl(config, path), {
      method: "POST",
      headers: {
        apikey: config.key, Authorization: "Bearer " + token, "Content-Type": type, "x-upsert": "false",
      },
      body: file,
    });
    if (!response.ok) throw new Error("O arquivo não pôde ser enviado ao armazenamento da Academia.");
    await data("academia_lesson_materials", { method: "POST", body: {
      course_slug: course.value, lesson_slug: lesson.value, filename: file.name, object_path: path,
    } });
    upload.reset();
    await updateMaterials();
    feedback.textContent = "Arquivo anexado.";
  });
});

function showInviteDate() {
  const custom = invitePeriod.value === "date";
  byId("invite-expiry-field").hidden = !custom;
  inviteExpiry.disabled = !custom;
  inviteExpiry.required = custom;
  if (custom) {
    inviteExpiry.min = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
  }
}

byId("invite-purpose").addEventListener("change", () => {
  invitePeriod.value = byId("invite-purpose").value === "test" ? "week" : "year";
  showInviteDate();
});
invitePeriod.addEventListener("change", showInviteDate);

inviteForm.addEventListener("submit", async event => {
  event.preventDefault();
  const button = byId("invite-submit");
  const feedback = byId("invite-feedback");
  if (button.disabled) return;
  button.disabled = true;
  feedback.textContent = "Enviando convite…";
  try {
    const response = await fetch("/api/admin/invitations", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: byId("invite-email").value,
        course: byId("invite-course").value,
        purpose: byId("invite-purpose").value,
        period: invitePeriod.value,
        expiresOn: invitePeriod.value === "date" ? inviteExpiry.value : null,
      }),
      cache: "no-store",
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Não foi possível enviar o convite.");
    if (result.delivery === "sent") {
      feedback.textContent = "Convite enviado. O acesso usa o e-mail informado.";
      inviteForm.reset();
      showInviteDate();
    } else {
      feedback.textContent = "Acesso registrado. Aguarde dois minutos antes de tentar reenviar o convite.";
    }
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

try {
  token = sessionStorage.getItem("academia.pilot.session");
  if (!token) {
    status.textContent = "Entre pela página da Academia para acessar o painel.";
  } else {
    const response = await fetch("/api/pilot/config", { cache: "no-store" });
    if (!response.ok) throw new Error("Configuração do painel indisponível.");
    config = await response.json();
    const staff = await data("academia_staff", { filters: { select: "user_id", limit: "1" } });
    if (!staff.length) {
      status.textContent = "Esta conta não tem permissão para editar aulas.";
    } else {
      const courses = await data("academia_courses", { filters: { select: "slug,title,published", order: "title.asc" } });
      if (!courses.length) throw new Error("Nenhum curso cadastrado.");
      course.replaceChildren(...courses.map(item => new Option(item.title, item.slug)));
      byId("invite-course").append(...courses.filter(item => item.published).map(item => new Option(item.title, item.slug)));
      await loadLessons("primeira-aula");
      status.textContent = "";
      byId("editor").hidden = false;
    }
  }
} catch (error) {
  status.textContent = error instanceof Error ? error.message : "O painel está indisponível.";
}

import { downloadMaterial } from "/academia-materiais.js";

const byId = id => document.getElementById(id);
const emailForm = byId("email-form");
const codeForm = byId("code-form");
const session = byId("session");
const classroom = byId("classroom");
const trail = byId("course-trail");
const lessonTitle = byId("lesson-title");
const lessonText = byId("lesson-text");
const lessonMaterials = byId("lesson-materials");
let lessonRequest = 0;
const retryAccess = byId("retry-access");
const player = byId("player");
const verifierKey = "academia.pilot.pkce";
const sessionKey = "academia.pilot.session";
let config;
let email;
let token;
let busy = false;

function message(text) {
  byId("status").textContent = text;
}

function show(step) {
  emailForm.hidden = step !== "email";
  codeForm.hidden = step !== "code";
  session.hidden = step !== "session";
  if (step === "session") void updateStaffLink();
}

async function auth(path, data) {
  return fetch(new URL("/auth/v1/" + path, config.url), {
    method: "POST",
    headers: { apikey: config.key, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

function readData(table, params) {
  const url = new URL("/rest/v1/" + table, config.url);
  url.search = new URLSearchParams(params);
  return fetch(url, {
    headers: { apikey: config.key, Authorization: "Bearer " + token },
  });
}

async function run(button, task) {
  if (busy) return;
  busy = true;
  button.disabled = true;
  try {
    await task();
  } catch {
    message("Serviço temporariamente indisponível. Tente novamente.");
  } finally {
    busy = false;
    button.disabled = false;
  }
}

function resetSession(text) {
  lessonRequest += 1;
  byId("admin-link").hidden = true;
  lessonMaterials.hidden = true;
  token = undefined;
  localStorage.removeItem(verifierKey);
  sessionStorage.removeItem(sessionKey);
  classroom.hidden = true;
  byId("title").textContent = "Aula piloto do Palio";
  retryAccess.hidden = true;
  player.replaceChildren();
  trail.replaceChildren();
  show("email");
  message(text);
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function requestLogin() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const redirect = new URL("/piloto.html", location.origin);
  const response = await auth("otp?redirect_to=" + encodeURIComponent(redirect.href), {
    email,
    create_user: false,
    code_challenge: base64url(new Uint8Array(digest)),
    code_challenge_method: "s256",
  });
  if (response.ok) localStorage.setItem(verifierKey, verifier);
  return response;
}

async function updateStaffLink() {
  const current = token;
  try {
    const response = await readData("academia_staff", { select: "user_id", limit: "1" });
    if (!response.ok) return;
    const staff = await response.json();
    if (current === token) byId("admin-link").hidden = !staff.length;
  } catch {
    if (current === token) byId("admin-link").hidden = true;
  }
}

async function showMaterials(lesson, request) {
  lessonMaterials.hidden = true;
  const list = byId("downloads");
  list.replaceChildren();
  try {
    const response = await readData("academia_lesson_materials", {
      select: "id,filename,object_path", course_slug: "eq.palio",
      lesson_slug: "eq." + lesson.slug, order: "created_at.asc",
    });
    if (!response.ok) throw new Error("Downloads unavailable");
    const entries = await response.json();
    if (request !== lessonRequest || !entries.length) return;
    for (const material of entries) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary";
      button.textContent = "Baixar " + material.filename;
      button.addEventListener("click", () => run(button, async () => {
        try { await downloadMaterial(config, token, material); }
        catch { message("Não foi possível baixar o arquivo. Confira a sessão e tente novamente."); }
      }));
      item.append(button);
      list.append(item);
    }
    lessonMaterials.hidden = false;
  } catch {
    if (request !== lessonRequest) return;
    const error = document.createElement("li");
    error.textContent = "Não foi possível carregar os downloads desta aula.";
    list.replaceChildren(error);
    lessonMaterials.hidden = false;
  }
}

function openLesson(lesson, selected) {
  const request = ++lessonRequest;
  lessonTitle.textContent = lesson.title;
  lessonText.textContent = lesson.body;
  lessonText.hidden = !lesson.body.trim();
  void showMaterials(lesson, request);
  for (const button of trail.children) {
    button.classList.toggle("current", button === selected);
    button.setAttribute("aria-pressed", String(button === selected));
  }
  player.replaceChildren();
  const mediaId = lesson.safevideo_media_id;
  if (typeof mediaId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(mediaId)) {
    player.hidden = true;
    return;
  }
  player.hidden = false;
  const iframe = document.createElement("iframe");
  iframe.src = "https://player.safevideo.com/" + mediaId;
  iframe.title = lesson.title;
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = "origin";
  player.replaceChildren(iframe);
}

function openCourse(lessons) {
  byId("title").textContent = "Curso de Direção Hidráulica do Palio";
  message(lessons.length ? "" : "As aulas deste curso ainda não foram publicadas.");
  if (!lessons.length) return;
  const buttons = lessons.map(lesson => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = lesson.title;
    button.addEventListener("click", () => openLesson(lesson, button));
    return button;
  });
  trail.replaceChildren(...buttons);
  classroom.hidden = false;
  openLesson(lessons[0], buttons[0]);
}

async function checkAccess() {
  classroom.hidden = true;
  retryAccess.hidden = true;
  message("Verificando o acesso ao curso…");
  try {
    const response = await readData("academia_entitlements", {
      select: "course_slug", course_slug: "eq.palio", limit: "1",
    });
    if (response.status === 401) {
      resetSession("Sua sessão expirou. Solicite um novo link para entrar.");
      return;
    }
    if (!response.ok) throw new Error("Access check failed");
    const courses = await response.json();
    if (!courses.some(course => course.course_slug === "palio")) {
      message("Esta conta ainda não tem acesso ao curso do Palio.");
      return;
    }
    const lessons = await readData("academia_lessons", {
      select: "slug,title,body,safevideo_media_id", course_slug: "eq.palio",
      published: "eq.true", order: "position.asc,slug.asc",
    });
    if (lessons.status === 401) {
      resetSession("Sua sessão expirou. Solicite um novo link para entrar.");
      return;
    }
    if (!lessons.ok) throw new Error("Lesson list request failed");
    openCourse(await lessons.json());
  } catch {
    retryAccess.hidden = false;
    message("Você entrou na Academia. A consulta de acesso falhou. Tente verificar novamente nesta tela.");
  }
}

async function openSession(response) {
  const data = await response.json();
  if (!data.access_token) throw new Error("Missing session");
  token = data.access_token;
  sessionStorage.setItem(sessionKey, token);
  show("session");
  await checkAccess();
}

retryAccess.addEventListener("click", () => run(retryAccess, checkAccess));

async function finishLogin(code) {
  const verifier = localStorage.getItem(verifierKey);
  if (!verifier) {
    resetSession("Abra o link no mesmo navegador ou solicite um novo link.");
    return;
  }
  const response = await auth("token?grant_type=pkce", { auth_code: code, code_verifier: verifier });
  if (!response.ok) {
    resetSession("Link inválido ou expirado. Solicite um novo link.");
    return;
  }
  localStorage.removeItem(verifierKey);
  await openSession(response);
}

emailForm.addEventListener("submit", event => {
  event.preventDefault();
  run(emailForm.querySelector("button"), async () => {
    email = byId("email").value.trim();
    const response = await requestLogin();
    if (!response.ok) {
      if (response.status === 429) {
        message("O limite de envio de e-mails foi atingido. Se você recebeu um link recente, use esse link. Caso contrário, aguarde antes de solicitar outro.");
      } else {
        message("Não foi possível enviar o link. Confira o e-mail de teste ou tente novamente mais tarde.");
      }
      return;
    }
    codeForm.reset();
    show("code");
    message("Abra o link recebido no mesmo navegador. Se o e-mail mostrar um código, digite-o abaixo.");
    byId("code").focus();
  });
});

codeForm.addEventListener("submit", event => {
  event.preventDefault();
  run(codeForm.querySelector("button"), async () => {
    const response = await auth("verify", { email, token: byId("code").value.trim(), type: "email" });
    if (!response.ok) {
      message("Código inválido ou expirado. Confira a mensagem ou solicite um novo código.");
      return;
    }
    localStorage.removeItem(verifierKey);
    await openSession(response);
  });
});

byId("change-email").addEventListener("click", () => {
  if (!busy) resetSession("Informe o e-mail da conta de teste.");
});
byId("exit").addEventListener("click", () => {
  if (!busy) resetSession("Você saiu desta sessão de teste.");
});

const callback = new URL(location.href);
const callbackCode = callback.searchParams.get("code");
const callbackError = callback.searchParams.has("error") || new URLSearchParams(callback.hash.slice(1)).has("error");
if (callbackCode || callbackError || callback.hash) history.replaceState(null, "", callback.pathname);

try {
  const response = await fetch("/api/pilot/config");
  if (!response.ok) throw new Error("Missing configuration");
  config = await response.json();
  if (callbackCode && !callbackError) {
    message("Validando o link de acesso…");
    await finishLogin(callbackCode);
  } else if (!callbackError && (token = sessionStorage.getItem(sessionKey))) {
    show("session");
    await checkAccess();
  } else {
    show("email");
    message(callbackError ? "O link expirou ou é inválido. Solicite um novo link." : "Entre com uma conta cadastrada para testar o acesso.");
  }
} catch {
  if (config) resetSession("Não foi possível concluir o login. Solicite um novo link.");
  else message("O login do piloto aguarda a configuração do Supabase.");
}

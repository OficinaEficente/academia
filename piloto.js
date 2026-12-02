import { downloadMaterial } from "/academia-materiais.js";

const byId = id => document.getElementById(id);
const emailForm = byId("email-form");
const codeForm = byId("code-form");
const linkForm = byId("link-form");
const passwordForm = byId("new-password-form");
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
const refreshKey = "academia.pilot.refresh";
const passwordStepKey = "academia.pilot.password-step";
let config;
let email;
let linkMode = "first";
let token;
let busy = false;

function message(text) {
  byId("status").textContent = text;
}

function show(step) {
  emailForm.hidden = step !== "email";
  linkForm.hidden = step !== "link";
  codeForm.hidden = step !== "code";
  passwordForm.hidden = step !== "password";
  session.hidden = step !== "session";
  if (step === "session") void updateStaffLink();
}

function auth(path, data, { method = "POST", authenticated = false } = {}) {
  const headers = { apikey: config.key, "Content-Type": "application/json" };
  if (authenticated) headers.Authorization = "Bearer " + token;
  return fetch(new URL("/auth/v1/" + path, config.url), {
    method, headers, body: JSON.stringify(data), cache: "no-store",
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
  for (const key of [sessionKey, refreshKey, passwordStepKey]) sessionStorage.removeItem(key);
  passwordForm.reset();
  classroom.hidden = true;
  byId("title").textContent = "Entre na Academia";
  retryAccess.hidden = true;
  player.replaceChildren();
  trail.replaceChildren();
  show("email");
  message(text);
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function requestLink() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const redirect = new URL("/piloto.html", location.origin);
  const endpoint = linkMode === "recovery" ? "recover" : "otp";
  const response = await auth(endpoint + "?redirect_to=" + encodeURIComponent(redirect.href), {
    email,
    ...(linkMode === "first" ? { create_user: false } : {}),
    code_challenge: base64url(new Uint8Array(digest)),
    code_challenge_method: "s256",
  });
  if (response.ok) localStorage.setItem(verifierKey, JSON.stringify({ verifier, purpose: linkMode }));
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

function storeSession(data) {
  if (!data.access_token) throw new Error("Missing session");
  token = data.access_token;
  sessionStorage.setItem(sessionKey, token);
  if (data.refresh_token) {
    const expiresAt = data.expires_at ?? Math.floor(Date.now() / 1000) + Number(data.expires_in ?? 3600);
    sessionStorage.setItem(refreshKey, JSON.stringify({ token: data.refresh_token, expiresAt }));
  } else {
    sessionStorage.removeItem(refreshKey);
  }
}

function showPasswordStep(purpose) {
  sessionStorage.setItem(passwordStepKey, purpose);
  byId("title").textContent = purpose === "recovery" ? "Crie uma nova senha" : "Crie sua senha";
  passwordForm.reset();
  show("password");
  message("Escolha a senha que você usará para entrar na Academia.");
  byId("new-password").focus();
}

async function showAccount() {
  byId("title").textContent = "Academia da Direção Hidráulica";
  show("session");
  await checkAccess();
}

async function openSession(response, purpose) {
  storeSession(await response.json());
  if (purpose === "first" || purpose === "recovery") {
    showPasswordStep(purpose);
  } else {
    sessionStorage.removeItem(passwordStepKey);
    await showAccount();
  }
}

async function resumeSession() {
  token = sessionStorage.getItem(sessionKey);
  if (!token) return false;
  const refresh = JSON.parse(sessionStorage.getItem(refreshKey) || "null");
  if (refresh && refresh.expiresAt <= Date.now() / 1000 + 30) {
    const response = await auth("token?grant_type=refresh_token", { refresh_token: refresh.token });
    if (!response.ok) {
      resetSession("Sua sessão expirou. Entre novamente.");
      return true;
    }
    storeSession(await response.json());
  }
  const purpose = sessionStorage.getItem(passwordStepKey);
  if (purpose === "first" || purpose === "recovery") showPasswordStep(purpose);
  else await showAccount();
  return true;
}

async function finishLogin(code) {
  const stored = localStorage.getItem(verifierKey);
  if (!stored) {
    resetSession("Abra o link no mesmo navegador em que foi solicitado ou peça um novo.");
    return;
  }
  const pending = stored.startsWith("{") ? JSON.parse(stored) : { verifier: stored };
  const response = await auth("token?grant_type=pkce", { auth_code: code, code_verifier: pending.verifier });
  if (!response.ok) {
    resetSession("Link inválido ou expirado. Solicite um novo link.");
    return;
  }
  localStorage.removeItem(verifierKey);
  await openSession(response, pending.purpose);
}

function startLinkRequest(purpose) {
  linkMode = purpose;
  byId("title").textContent = purpose === "first" ? "Primeiro acesso" : "Recupere sua senha";
  byId("link-email").value = byId("email").value;
  show("link");
  message(purpose === "first"
    ? "Informe o e-mail usado na compra para receber o link e definir sua senha."
    : "Informe o e-mail da sua conta para receber um link de recuperação.");
  byId("link-email").focus();
}

byId("first-access").addEventListener("click", () => {
  if (!busy) startLinkRequest("first");
});
byId("forgot-password").addEventListener("click", () => {
  if (!busy) startLinkRequest("recovery");
});
for (const back of document.querySelectorAll("[data-back-login]")) {
  back.addEventListener("click", () => {
    if (!busy) resetSession("Entre com seu e-mail e senha.");
  });
}

emailForm.addEventListener("submit", event => {
  event.preventDefault();
  run(emailForm.querySelector("button"), async () => {
    const password = byId("password");
    const response = await auth("token?grant_type=password", {
      email: byId("email").value.trim(), password: password.value,
    });
    password.value = "";
    if (!response.ok) {
      message(response.status === 429
        ? "Muitas tentativas. Aguarde antes de tentar novamente."
        : "E-mail ou senha inválidos. Se for seu primeiro acesso, use Criar minha senha.");
      return;
    }
    await openSession(response);
  });
});

linkForm.addEventListener("submit", event => {
  event.preventDefault();
  run(linkForm.querySelector("button"), async () => {
    email = byId("link-email").value.trim();
    const response = await requestLink();
    if (!response.ok) {
      message(response.status === 429
        ? "O limite de envio foi atingido. Use o último link válido ou aguarde para solicitar outro."
        : "Não foi possível enviar o link agora. Tente novamente mais tarde.");
      return;
    }
    codeForm.reset();
    show("code");
    message("Se o e-mail estiver cadastrado, você receberá um link. Abra-o no mesmo navegador em que fez o pedido.");
  });
});

codeForm.addEventListener("submit", event => {
  event.preventDefault();
  run(codeForm.querySelector("button"), async () => {
    const response = await auth("verify", {
      email, token: byId("code").value.trim(), type: linkMode === "recovery" ? "recovery" : "email",
    });
    if (!response.ok) {
      message("Código inválido ou expirado. Volte ao login para solicitar outro.");
      return;
    }
    localStorage.removeItem(verifierKey);
    await openSession(response, linkMode);
  });
});

passwordForm.addEventListener("submit", event => {
  event.preventDefault();
  run(byId("save-password"), async () => {
    const password = byId("new-password").value;
    if (password.length < 8 || password !== byId("confirm-password").value) {
      message("Use pelo menos 8 caracteres e confirme a mesma senha.");
      return;
    }
    const response = await auth("user", { password }, { method: "PUT", authenticated: true });
    if (response.status === 401) {
      resetSession("Sua sessão expirou. Solicite um novo link.");
      return;
    }
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      message(error.code === "same_password"
        ? "A nova senha deve ser diferente da atual."
        : "O Supabase não aceitou a senha. Escolha outra e tente novamente.");
      return;
    }
    passwordForm.reset();
    sessionStorage.removeItem(passwordStepKey);
    await showAccount();
  });
});

async function signOut() {
  try {
    if (token) await auth("logout?scope=local", undefined, { authenticated: true });
  } finally {
    resetSession("Você saiu da Academia.");
  }
}

for (const id of ["exit", "cancel-password"]) {
  const button = byId(id);
  button.addEventListener("click", () => run(button, signOut));
}
retryAccess.addEventListener("click", () => run(retryAccess, checkAccess));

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
  } else if (callbackError || !(await resumeSession())) {
    show("email");
    message(callbackError ? "O link expirou ou é inválido. Solicite um novo link." : "");
  }
} catch {
  if (config) resetSession("Não foi possível concluir o login. Solicite um novo link.");
  else message("O login do piloto aguarda a configuração do Supabase.");
}

import { downloadMaterial } from "/academia-materiais.js";

const byId = id => document.getElementById(id);
const emailForm = byId("email-form");
const codeForm = byId("code-form");
const linkForm = byId("link-form");
const passwordForm = byId("new-password-form");
const inviteForm = byId("invite-form");
const newPassword = byId("new-password");
const passwordToggles = document.querySelectorAll("[data-password-toggle]");
const session = byId("session");
const classroom = byId("classroom");
const trail = byId("course-trail");
const lessonTitle = byId("lesson-title");
const lessonText = byId("lesson-text");
const lessonMaterials = byId("lesson-materials");
let lessonRequest = 0;
let activeCourse;
let activeLesson;
let savedProgress = [];
let publishedCourses = new Map();
let ownedCourses = new Set();
let courseAccess = new Map();
let expiryTimer;
const displayDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });
let writes = Promise.resolve();
const completion = byId("complete-lesson");
const courseOffers = [["palio","Família Palio"],["gol","Gol G5"],["fiesta","Fiesta Rocam"],["s10","S10 e Blazer"],["corsa","Corsa DHB"],["monza","Monza Tubarão"],["peugeot","Peugeot 206"],["civic","Honda Civic"],["escort","Ford Escort"],["astra","Chevrolet Astra 2011"],["diagnostico","Diagnóstico e reparo de direção hidráulica"]];
const courseDescriptions = {
  "palio": "Reparo da caixa de direção hidráulica da família Fiat Palio, da desmontagem ao teste de bancada.",
  "gol": "Reparo da caixa KOYO/JTEKT. Remoção no carro, desmontagem na bancada, montagem e reinstalação.",
  "fiesta": "Reparo da caixa Visteon do Fiesta, com identificação das peças, montagem, teste e colocação dos braços axiais.",
  "s10": "Reparo e regulagem da caixa de direção hidráulica de setor e sem-fim da Chevrolet S10.",
  "corsa": "Reparo das variantes DHB de 22 mm da família Corsa, da identificação das peças ao teste da caixa.",
  "monza": "Reparo da caixa DHB do Monza Tubarão, com análise dos componentes, montagem e regulagem na bancada.",
  "peugeot": "Identificação e reparo da caixa JTEKT/Koyo do Peugeot 206, com o kit KR0199 e teste da caixa.",
  "civic": "Reparo da caixa SHOWA do Civic 1992–1995, com cremalheira de 24 mm e kit KR0143.",
  "astra": "Curso de direção hidráulica do Chevrolet Astra 2011.",
  "escort": "Reparo da caixa de direção do Escort, com desmontagem, identificação de peças e montagem na bancada.",
  "diagnostico": "Funcionamento da direção hidráulica, identificação dos componentes e diagnóstico de defeitos."
};
const retryAccess = byId("retry-access");
const player = byId("player");
const verifierKey = "academia.pilot.pkce";
const sessionKey = "academia.pilot.session";
const refreshKey = "academia.pilot.refresh";
const passwordStepKey = "academia.pilot.password-step";
let config;
let email;
let linkMode = "first";
let inviteSession;
let claimedSession;
let token;
let busy = false;

function passwordVisibility(button, visible) {
  byId(button.getAttribute("aria-controls")).type = visible ? "text" : "password";
  button.textContent = visible ? "Ocultar" : "Mostrar";
  button.setAttribute("aria-label", button.textContent + " " + button.dataset.passwordToggle);
}

for (const button of passwordToggles) {
  button.addEventListener("click", () => {
    const input = byId(button.getAttribute("aria-controls"));
    passwordVisibility(button, input.type === "password");
  });
}

function updatePasswordTips() {
  const value = newPassword.value;
  const checks = [
    ["password-length", value.length >= 8],
    ["password-uppercase", /\p{Lu}/u.test(value)],
    ["password-symbol", /[\p{P}\p{S}]/u.test(value)],
  ];
  for (const [id, valid] of checks) {
    const tip = byId(id);
    tip.classList.toggle("valid", valid);
    tip.firstElementChild.textContent = valid ? "✓" : "○";
  }
  const feedback = byId("password-feedback");
  const summary = checks.filter(([, valid]) => valid).length + " de 3 dicas atendidas.";
  if (feedback.textContent !== summary) feedback.textContent = summary;
}

function resetPasswordFields() {
  passwordForm.reset();
  for (const button of passwordToggles) passwordVisibility(button, false);
  updatePasswordTips();
}

newPassword.addEventListener("input", updatePasswordTips);
newPassword.addEventListener("change", updatePasswordTips);

function message(text) {
  byId("status").textContent = text;
}

function show(step) {
  emailForm.hidden = step !== "email";
  linkForm.hidden = step !== "link";
  codeForm.hidden = step !== "code";
  passwordForm.hidden = step !== "password";
  inviteForm.hidden = step !== "invite";
  session.hidden = step !== "session";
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
  activeCourse = undefined;
  activeLesson = undefined;
  savedProgress = [];
  clearTimeout(expiryTimer);
  ownedCourses.clear();
  courseAccess.clear();
  publishedCourses.clear();
  byId("my-courses").hidden = true;
  renderCatalog();
  byId("admin-link").hidden = true;
  lessonMaterials.hidden = true;
  token = undefined;
  inviteSession = undefined;
  claimedSession = undefined;
  inviteForm.reset();
  for (const key of [sessionKey, refreshKey, passwordStepKey]) sessionStorage.removeItem(key);
  resetPasswordFields();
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

async function hasStaffAccess() {
  try {
    const response = await readData("academia_staff", { select: "user_id", limit: "1" });
    return response.ok && (await response.json()).length > 0;
  } catch {
    return false;
  }
}

async function showMaterials(lesson, request, courseSlug) {
  lessonMaterials.hidden = true;
  const list = byId("downloads");
  list.replaceChildren();
  try {
    const response = await readData("academia_lesson_materials", {
      select: "id,filename,object_path", course_slug: "eq." + courseSlug,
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
  if (Date.parse(courseAccess.get(activeCourse)?.expires_at) <= Date.now()) {
    void checkAccess(activeCourse);
    return;
  }
  const request = ++lessonRequest;
  activeLesson = lesson.slug;
  const courseSlug = activeCourse;
  byId("progress-status").textContent = "";
  renderProgress();
  completion.hidden = Boolean(courseAccess.get(courseSlug)?.staffPreview);
  if (!completion.hidden) {
    void saveProgress(courseSlug, lesson.slug).catch(() => {
      if (request === lessonRequest) byId("progress-status").textContent = "Não foi possível salvar a última aula aberta.";
    });
  }
  lessonTitle.textContent = lesson.title;
  lessonText.textContent = lesson.body;
  lessonText.hidden = !lesson.body.trim();
  void showMaterials(lesson, request, courseSlug);
  for (const button of trail.querySelectorAll("button[data-slug]")) {
    button.classList.toggle("current", button === selected);
    button.setAttribute("aria-pressed", String(button === selected));
  }
  player.replaceChildren();
  player.hidden = true;
  if (lesson.cloudflare_stream_uid) {
    void openStreamLesson(lesson, courseSlug, request);
  } else if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(lesson.safevideo_media_id ?? "")) {
    showPlayer("https://player.safevideo.com/" + lesson.safevideo_media_id, lesson.title);
  }
}

function showPlayer(url, title) {
  const iframe = document.createElement("iframe");
  iframe.src = url;
  iframe.title = title;
  iframe.allow = "autoplay; encrypted-media; picture-in-picture";
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = "origin";
  player.replaceChildren(iframe);
  player.hidden = false;
}

async function openStreamLesson(lesson, courseSlug, request) {
  try {
    const path = "/api/courses/" + courseSlug + "/lessons/" + lesson.slug + "/player";
    const response = await fetch(path, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
    if (request !== lessonRequest) return;
    if (response.status === 401) {
      resetSession("Sua sessão expirou. Entre novamente.");
      return;
    }
    if (!response.ok) throw new Error("Stream player unavailable");
    const { playerUrl } = await response.json();
    if (request !== lessonRequest) return;
    const url = new URL(playerUrl);
    if (url.protocol !== "https:" || url.port || !/^customer-[a-z0-9-]+\.cloudflarestream\.com$/.test(url.hostname)) {
      throw new Error("Unexpected Stream player origin");
    }
    showPlayer(url.href, lesson.title);
  } catch {
    if (request !== lessonRequest) return;
    player.textContent = "O vídeo está indisponível. Selecione a aula novamente para tentar.";
    player.hidden = false;
  }
}

function openCourse(lessons) {
  byId("title").textContent = activeCourse === "palio" ? "Curso de Direção Hidráulica do Palio" : publishedCourses.get(activeCourse).title;
  message(lessons.length ? "" : "As aulas deste curso ainda não foram publicadas.");
  if (!lessons.length) return;
  const items = document.createDocumentFragment();
  let currentModule;
  const buttons = lessons.map(lesson => {
    if (lesson.module_title !== currentModule) {
      currentModule = lesson.module_title;
      if (currentModule) {
        const heading = document.createElement("h4");
        heading.textContent = currentModule;
        items.append(heading);
      }
    }
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.slug = lesson.slug;
    button.textContent = lesson.title;
    button.addEventListener("click", () => openLesson(lesson, button));
    items.append(button);
    return button;
  });
  trail.replaceChildren(items);
  classroom.hidden = false;
  const last = savedProgress.find(item => item.course_slug === activeCourse);
  const index = Math.max(0, lessons.findIndex(lesson => lesson.slug === last?.lesson_slug));
  openLesson(lessons[index], buttons[index]);
}

function courseProgress(courseSlug, lessonSlug) {
  return savedProgress.find(item => item.course_slug === courseSlug && item.lesson_slug === lessonSlug);
}

function renderProgress() {
  const completed = Boolean(courseProgress(activeCourse, activeLesson)?.completed);
  completion.textContent = completed ? "Desmarcar conclusão" : "Marcar como concluída";
  completion.setAttribute("aria-pressed", String(completed));
  for (const button of trail.querySelectorAll("button[data-slug]")) {
    button.classList.toggle("completed", Boolean(courseProgress(activeCourse, button.dataset.slug)?.completed));
  }
}

function saveProgress(courseSlug, lessonSlug, completed) {
  const currentToken = token;
  const save = writes.then(async () => {
    if (currentToken !== token) return;
    const response = await fetch(new URL("/rest/v1/rpc/academia_record_progress", config.url), {
      method: "POST",
      headers: { apikey: config.key, Authorization: "Bearer " + currentToken, "Content-Type": "application/json" },
      body: JSON.stringify({ p_course_slug: courseSlug, p_lesson_slug: lessonSlug, p_completed: completed }),
    });
    if (!response.ok) throw new Error("Progress write failed");
    if (currentToken !== token) return;
    const prior = courseProgress(courseSlug, lessonSlug);
    savedProgress = [
      { course_slug: courseSlug, lesson_slug: lessonSlug, completed: completed ?? prior?.completed ?? false },
      ...savedProgress.filter(item => item !== prior),
    ];
    renderProgress();
    renderCatalog();
  });
  writes = save.catch(() => {});
  return save;
}

completion.addEventListener("click", () => run(completion, async () => {
  const courseSlug = activeCourse;
  const lessonSlug = activeLesson;
  if (!courseSlug || !lessonSlug || courseAccess.get(courseSlug)?.staffPreview) return;
  const completed = !courseProgress(courseSlug, lessonSlug)?.completed;
  try {
    await saveProgress(courseSlug, lessonSlug, completed);
    if (courseSlug === activeCourse && lessonSlug === activeLesson) {
      byId("progress-status").textContent = completed ? "Aula concluída." : "Conclusão removida.";
    }
  } catch {
    byId("progress-status").textContent = "Não foi possível salvar a conclusão. Tente novamente.";
  }
}));

function catalogCard(slug, title, owned) {
  const access = courseAccess.get(slug);
  const expired = access && !access.active;
  const comingSoon = !publishedCourses.has(slug);
  const price = slug === "diagnostico" ? "R$ 497" : "R$ 89";
  const card = document.createElement("article");
  card.className = "pilot-course-card";
  const description = Object.hasOwn(courseDescriptions, slug) ? courseDescriptions[slug] : "";
  if (description) {
    const cover = document.createElement("img");
    cover.src = "/assets/" + slug + "-cover.webp";
    cover.alt = "";
    cover.loading = "lazy";
    if (!owned) cover.className = "locked-cover";
    card.append(cover);
  }
  const heading = document.createElement("h3");
  heading.textContent = title;
  const status = document.createElement("p");
  status.textContent = access?.staffPreview ? "Acesso de administrador"
    : owned ? "Liberado até " + displayDate.format(new Date(access.expires_at))
    : expired ? "Acesso vencido" : comingSoon ? "Em breve" : "Curso avulso · " + price;
  let action;
  if (owned) {
    action = document.createElement("button");
    action.type = "button";
    action.textContent = savedProgress.some(row => row.course_slug === slug) ? "Continuar curso" : "Abrir curso";
    action.addEventListener("click", async () => {
      if (busy) return;
      await run(action, () => checkAccess(slug));
      byId("title").scrollIntoView({ block: "start" });
    });
  } else if (!comingSoon) {
    action = document.createElement("a");
    action.href = publishedCourses.get(slug)?.sales_url ?? "https://" + (slug === "s10" ? "caixas10" : slug) + ".oficinaeficiente.com.br/";
    action.textContent = expired ? "Renovar acesso" : "Comprar curso";
  }
  card.append(heading);
  if (description) {
    const summary = document.createElement("p");
    summary.textContent = description;
    card.append(summary);
  }
  card.append(status);
  if (action) {
    action.className = owned ? "primary" : "secondary";
    card.append(action);
  }
  return card;
}

function renderCatalog() {
  const courses = new Map(courseOffers);
  for (const [slug, course] of publishedCourses) courses.set(slug, course.title);
  const catalog = [...courses];
  byId("all-courses").replaceChildren(...catalog.map(([slug, title]) => catalogCard(slug, title, ownedCourses.has(slug))));
  const mine = catalog.filter(([slug]) => courseAccess.has(slug));
  byId("owned-courses").replaceChildren(...mine.map(([slug, title]) => catalogCard(slug, title, ownedCourses.has(slug))));
  byId("owned-empty").hidden = Boolean(mine.length);
}

function monitorExpiration(courseSlug) {
  const remaining = Date.parse(courseAccess.get(courseSlug).expires_at) - Date.now();
  expiryTimer = setTimeout(() => {
    if (courseSlug !== activeCourse) return;
    if (Date.parse(courseAccess.get(courseSlug).expires_at) <= Date.now()) void checkAccess(courseSlug);
    else monitorExpiration(courseSlug);
  }, Math.min(Math.max(remaining, 250), 86400000));
}

async function checkAccess(requestedCourse) {
  clearTimeout(expiryTimer);
  classroom.hidden = true;
  activeLesson = undefined;
  ++lessonRequest;
  player.replaceChildren();
  retryAccess.hidden = true;
  message("Verificando o acesso aos cursos…");
  try {
    let reconciliationFailed = false;
    if (token !== claimedSession) {
      const claim = await fetch("/api/me/claim-access", {
        method: "POST", headers: { Authorization: "Bearer " + token }, cache: "no-store",
      }).catch(() => null);
      if (claim?.status === 401) {
        resetSession("Sua sessão expirou. Entre novamente.");
        return;
      }
      reconciliationFailed = !claim?.ok && claim?.status !== 403;
      if (!reconciliationFailed) claimedSession = token;
    }
    const currentToken = token;
    const staff = await hasStaffAccess();
    if (currentToken !== token) return;
    byId("admin-link").hidden = !staff;
    const [access, catalog] = await Promise.all([
      readData("academia_my_course_access", { select: "course_slug,active,expires_at" }),
      readData("academia_courses", { select: "slug,title,sales_url,published", ...(!staff && { published: "eq.true" }) }),
    ]);
    if (currentToken !== token) return;
    if (access.status === 401 || catalog.status === 401) {
      resetSession("Sua sessão expirou. Entre novamente.");
      return;
    }
    if (!access.ok || !catalog.ok) throw new Error("Access check failed");
    const courses = await catalog.json();
    publishedCourses = new Map(courses.map(course => [course.slug, course]));
    courseAccess = new Map((await access.json()).filter(row => publishedCourses.has(row.course_slug)).map(row => [row.course_slug, row]));
    if (staff) {
      for (const course of courses) {
        if (!courseAccess.get(course.slug)?.active) {
          courseAccess.set(course.slug, { course_slug: course.slug, active: true, staffPreview: true });
        }
      }
    }
    ownedCourses = new Set([...courseAccess.values()].filter(row => row.active).map(row => row.course_slug));
    const courseSlug = requestedCourse ?? (ownedCourses.has(activeCourse) ? activeCourse : [...ownedCourses][0]);
    byId("my-courses").hidden = false;
    renderCatalog();
    if (!ownedCourses.has(courseSlug)) {
      byId("title").textContent = "Academia Oficina Eficiente";
      const expired = requestedCourse && courseAccess.get(requestedCourse)?.active === false;
      retryAccess.hidden = !reconciliationFailed;
      message(reconciliationFailed ? "Não foi possível verificar compras ou convites agora. Tente novamente."
        : expired ? "O acesso a este curso venceu. Veja a opção de renovação em Meus cursos."
        : ownedCourses.size ? "Este curso ainda não está liberado para a sua conta." : "");
      return;
    }
    activeCourse = courseSlug;
    const staffPreview = courseAccess.get(courseSlug)?.staffPreview;
    const lessons = await readData("academia_lessons", {
      select: "slug,title,body,safevideo_media_id,cloudflare_stream_uid,module_title", course_slug: "eq." + courseSlug,
      ...(staffPreview ? { or: "(safevideo_media_id.not.is.null,cloudflare_stream_uid.not.is.null)" } : { published: "eq.true" }),
      order: "position.asc,slug.asc",
    });
    if (currentToken !== token) return;
    if (lessons.status === 401) {
      resetSession("Sua sessão expirou. Entre novamente.");
      return;
    }
    if (!lessons.ok) throw new Error("Lesson list request failed");
    try {
      await writes;
      const progress = await readData("academia_progress", {
        select: "course_slug,lesson_slug,completed,opened_at", order: "opened_at.desc,lesson_slug.asc",
      });
      if (progress.ok) savedProgress = await progress.json();
    } catch {}
    const courseLessons = await lessons.json();
    if (currentToken !== token) return;
    renderCatalog();
    openCourse(courseLessons);
    if (!staffPreview) monitorExpiration(courseSlug);
  } catch {
    retryAccess.hidden = false;
    message("Você entrou na Academia. Tente verificar o acesso novamente.");
  }
}

renderCatalog();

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
  resetPasswordFields();
  show("password");
  message("Escolha a senha que você usará para entrar na Academia.");
  byId("new-password").focus();
}

async function showAccount() {
  byId("title").textContent = "Academia Oficina Eficiente";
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

async function prepareInvite(fragment) {
  const accessToken = fragment.get("access_token");
  const refreshToken = fragment.get("refresh_token");
  if (!accessToken || !refreshToken) throw new Error("Missing invitation session");
  const response = await fetch(new URL("/auth/v1/user", config.url), {
    headers: { apikey: config.key, Authorization: "Bearer " + accessToken },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Invalid invitation");
  const user = await response.json();
  if (!user.id || !user.email || !user.email_confirmed_at) throw new Error("Invalid invitation account");
  inviteSession = { id: user.id, email: user.email.toLowerCase(), refreshToken, type: fragment.get("type") };
  byId("title").textContent = "Confirme seu acesso";
  message("Informe o e-mail que recebeu este link para continuar.");
  show("invite");
  byId("invite-email").focus();
}

inviteForm.addEventListener("submit", event => {
  event.preventDefault();
  run(byId("accept-invite"), async () => {
    const invited = inviteSession;
    if (!invited || byId("invite-email").value.trim().toLowerCase() !== invited.email) {
      message("Informe o mesmo e-mail que recebeu o link.");
      return;
    }
    const response = await auth("token?grant_type=refresh_token", { refresh_token: invited.refreshToken });
    if (!response.ok) {
      resetSession("O link perdeu a validade. Use Criar minha senha para solicitar outro.");
      return;
    }
    const data = await response.json();
    if (data.user?.id !== invited.id) {
      resetSession("Não foi possível confirmar este link. Solicite outro.");
      return;
    }
    inviteSession = undefined;
    inviteForm.reset();
    storeSession(data);
    sessionStorage.removeItem(passwordStepKey);
    if (invited.type === "invite") showPasswordStep("first");
    else await showAccount();
  });
});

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
    for (const toggle of passwordToggles) passwordVisibility(toggle, false);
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
    if (!response.ok && linkMode === "first" && response.status !== 429) {
      await fetch("/api/first-access", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }), cache: "no-store",
      });
      show("email");
      message("Se houver acesso reservado para este e-mail, você receberá um convite. Confira sua caixa de entrada.");
      return;
    }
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
      const code = error.error_code ?? error.code ?? response.headers.get("x-sb-error-code");
      if (code === "same_password") message("Você já usa essa senha. Escolha uma senha diferente da atual.");
      else if (code === "weak_password") message("Essa senha é fraca. Use as dicas abaixo para criar uma senha mais forte.");
      else message("Não foi possível salvar a senha. Tente novamente.");
      return;
    }
    resetPasswordFields();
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
const callbackFragment = new URLSearchParams(callback.hash.slice(1));
const callbackError = callback.searchParams.has("error") || callbackFragment.has("error");
const callbackInvite = ["invite", "magiclink"].includes(callbackFragment.get("type"));
if (callbackCode || callbackError || callback.hash) history.replaceState(null, "", callback.pathname);

try {
  const response = await fetch("/api/pilot/config");
  if (!response.ok) throw new Error("Missing configuration");
  config = await response.json();
  if (callbackCode && !callbackError) {
    message("Validando o link de acesso…");
    await finishLogin(callbackCode);
  } else if (callbackInvite && !callbackError) {
    await prepareInvite(callbackFragment);
  } else if (callbackError || !(await resumeSession())) {
    show("email");
    message(callbackError ? "O link expirou ou é inválido. Solicite um novo link." : "");
  }
} catch {
  if (config) resetSession("Não foi possível concluir o login. Solicite um novo link.");
  else message("O login do piloto aguarda a configuração do Supabase.");
}

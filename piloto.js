const byId = id => document.getElementById(id);
const emailForm = byId("email-form");
const codeForm = byId("code-form");
const session = byId("session");
const watch = byId("watch");
const retryAccess = byId("retry-access");
const player = byId("player");
const verifierKey = "academia.pilot.pkce";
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
}

async function auth(path, data) {
  return fetch(new URL("/auth/v1/" + path, config.url), {
    method: "POST",
    headers: { apikey: config.key, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

async function api(path) {
  return fetch(path, { headers: { Authorization: "Bearer " + token } });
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
  token = undefined;
  localStorage.removeItem(verifierKey);
  watch.hidden = true;
  retryAccess.hidden = true;
  player.replaceChildren();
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

async function checkAccess() {
  watch.hidden = true;
  retryAccess.hidden = true;
  message("Verificando o acesso ao curso…");
  try {
    const url = new URL("/rest/v1/academia_entitlements", config.url);
    url.search = new URLSearchParams({ select: "course_slug", course_slug: "eq.palio", limit: "1" });
    const response = await fetch(url, {
      headers: { apikey: config.key, Authorization: "Bearer " + token },
    });
    if (response.status === 401) {
      resetSession("Sua sessão expirou. Solicite um novo link para entrar.");
      return;
    }
    if (!response.ok) throw new Error("Access check failed");
    const courses = await response.json();
    watch.hidden = !courses.some(course => course.course_slug === "palio");
    message(watch.hidden ? "Esta conta ainda não tem acesso ao curso do Palio." : "Curso do Palio liberado.");
  } catch {
    retryAccess.hidden = false;
    message("Você entrou na Academia. A consulta de acesso falhou. Tente verificar novamente nesta tela.");
  }
}

async function openSession(response) {
  const data = await response.json();
  if (!data.access_token) throw new Error("Missing session");
  token = data.access_token;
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

watch.addEventListener("click", () => {
  run(watch, async () => {
    player.replaceChildren();
    const response = await api("/api/courses/palio/lessons/primeira-aula/player");
    if (response.status === 401) {
      resetSession("Sua sessão expirou. Entre novamente.");
      return;
    }
    if (response.status === 404) {
      message("Aula indisponível para esta conta.");
      return;
    }
    if (!response.ok) {
      message("O player está indisponível. Confira a configuração do piloto.");
      return;
    }
    const { playerUrl } = await response.json();
    const iframe = document.createElement("iframe");
    iframe.src = playerUrl;
    iframe.title = "Aula piloto do Palio";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "origin";
    player.replaceChildren(iframe);
    message("Player da aula carregado.");
  });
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
  } else {
    show("email");
    message(callbackError ? "O link expirou ou é inválido. Solicite um novo link." : "Entre com uma conta cadastrada para testar o acesso.");
  }
} catch {
  if (config) resetSession("Não foi possível concluir o login. Solicite um novo link.");
  else message("O login do piloto aguarda a configuração do Supabase.");
}

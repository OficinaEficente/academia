const byId = id => document.getElementById(id);
const emailForm = byId("email-form");
const codeForm = byId("code-form");
const session = byId("session");
const watch = byId("watch");
const player = byId("player");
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
  watch.hidden = true;
  player.replaceChildren();
  show("email");
  message(text);
}

emailForm.addEventListener("submit", event => {
  event.preventDefault();
  run(emailForm.querySelector("button"), async () => {
    email = byId("email").value.trim();
    const response = await auth("otp", { email, create_user: false });
    if (!response.ok) {
      message("Não foi possível enviar o código. Confira o e-mail de teste ou tente novamente mais tarde.");
      return;
    }
    codeForm.reset();
    show("code");
    message("Confira seu e-mail e digite o código nesta página.");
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
    const data = await response.json();
    if (!data.access_token) throw new Error("Missing session");
    token = data.access_token;
    const access = await api("/api/me/courses");
    if (access.status === 401) {
      resetSession("Entre novamente para continuar.");
      return;
    }
    if (!access.ok) throw new Error("Access check failed");
    const { courses } = await access.json();
    watch.hidden = !courses.includes("palio");
    show("session");
    message(watch.hidden ? "Esta conta ainda não tem acesso ao curso do Palio." : "Curso do Palio liberado.");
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

try {
  const response = await fetch("/api/pilot/config");
  if (!response.ok) throw new Error("Missing configuration");
  config = await response.json();
  show("email");
  message("Entre com uma conta cadastrada para testar o acesso.");
} catch {
  message("O login do piloto aguarda a configuração do Supabase.");
}

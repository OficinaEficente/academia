import { supabase } from "./supabase-server.mjs";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const coursePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const validityOptions = new Set(["week", "month", "quarter", "year", "date"]);

function isCalendarDate(value) {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}

function auth(env, path, { key = env.SUPABASE_PUBLISHABLE_KEY, token, body, redirectTo } = {}) {
  const url = new URL("/auth/v1/" + path, env.SUPABASE_URL);
  if (redirectTo) url.searchParams.set("redirect_to", redirectTo);
  const headers = { apikey: key, "User-Agent": "Academia Oficina Eficiente" };
  if (token) headers.Authorization = token;
  if (body) headers["Content-Type"] = "application/json";
  return fetch(url, {
    method: body ? "POST" : "GET",
    headers,
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
  });
}

function rpc(env, name, body) {
  return supabase(env, "rpc/" + name, null, body);
}

export async function sendAcademiaInvite(env, email, { orderId = null, existing = false, selfService = false } = {}) {
  if (!env.ACADEMIA_INVITE_URL) throw new Error("invite_url_missing");
  const attempt = await rpc(env, "academia_begin_invite_delivery", {
    p_email: email, p_order_id: orderId, p_self_service: selfService,
  });
  if (!attempt) return "recent";

  const redirectTo = env.ACADEMIA_INVITE_URL;
  let response;
  if (!existing) {
    const key = env.SUPABASE_WBUY_SECRET_KEY;
    response = await auth(env, "invite", { key, token: "Bearer " + key, body: { email }, redirectTo });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      existing = ["email_exists", "user_already_exists"].includes(detail.error_code ?? detail.code);
      if (!existing) throw new Error("invite_delivery");
      if (orderId || selfService) return "recent";
    }
  }
  if (existing) {
    response = await auth(env, "otp", { body: { email, create_user: false }, redirectTo });
    if (!response.ok) throw new Error("magic_link_delivery");
  }

  await rpc(env, "academia_complete_invite_delivery", { p_email: email, p_attempt_id: attempt });
  return "sent";
}

export async function handleOnboarding(request, env, json, isStaffInvite) {
  if (request.method !== "POST") return json({ error: "Método inválido." }, 405, { Allow: "POST" });
  const token = request.headers.get("Authorization");
  if (!token || !/^Bearer \S+$/i.test(token)) return json({ error: "Entre na sua conta." }, 401);
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !env.SUPABASE_WBUY_SECRET_KEY?.startsWith("sb_secret_") ||
      (isStaffInvite && !env.ACADEMIA_INVITE_URL)) {
    return json({ error: "Convites em configuração." }, 503);
  }

  try {
    const response = await auth(env, "user", { token });
    if (response.status === 401 || response.status === 403) return json({ error: "Sessão inválida." }, 401);
    if (!response.ok) throw new Error("auth_lookup");
    const user = await response.json();
    if (!user.id || !user.email || !user.email_confirmed_at) return json({ error: "Confirme seu e-mail." }, 403);
    if (!isStaffInvite) {
      const claimed = await rpc(env, "academia_claim_access", { p_user_id: user.id, p_email: user.email });
      return json({ claimed });
    }

    const data = await request.json().catch(() => null);
    const email = typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
    if (!emailPattern.test(email) || email.length > 254 || typeof data?.course !== "string" ||
        !coursePattern.test(data.course) || data.course.length > 100 || !["external", "test"].includes(data.purpose)) {
      return json({ error: "Confira o e-mail, o curso e o tipo de acesso." }, 400);
    }
    const period = data.period ?? null;
    const expiresOn = data.expiresOn ?? null;
    if ((period !== null && !validityOptions.has(period)) ||
        (period === "date" ? !isCalendarDate(expiresOn) : expiresOn !== null)) {
      return json({ error: "Escolha um prazo ou uma data de vencimento válida." }, 400);
    }
    const result = await rpc(env, "academia_prepare_invitation", {
      p_staff_id: user.id, p_email: email, p_course: data.course, p_purpose: data.purpose,
      p_period: period, p_expires_on: expiresOn,
    });
    if (result === "forbidden") return json({ error: "Sua conta não pode enviar convites." }, 403);
    if (result === "invalid") return json({ error: "Selecione um curso publicado." }, 400);
    if (result === "invalid_expiry") return json({ error: "Escolha uma validade que ainda esteja em vigor." }, 400);
    if (result !== "new" && result !== "existing") throw new Error("prepare_invitation");
    try {
      const delivery = await sendAcademiaInvite(env, email, { existing: result === "existing" });
      return json({ delivery });
    } catch {
      return json({ error: "Acesso registrado. O e-mail não pôde ser confirmado. Aguarde dois minutos e reenvie." }, 502);
    }
  } catch {
    return json({ error: "Não foi possível concluir a operação. Tente novamente." }, 502);
  }
}

export async function handleFirstAccess(request, env, json) {
  if (request.method !== "POST") return json({ error: "Método inválido." }, 405, { Allow: "POST" });
  const data = await request.json().catch(() => null);
  const email = typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
  if (email.length <= 254 && emailPattern.test(email) && env.SUPABASE_WBUY_SECRET_KEY?.startsWith("sb_secret_")) {
    try {
      await sendAcademiaInvite(env, email, { selfService: true });
    } catch {
      console.warn("academia_first_access_delivery_failed");
    }
  }
  return json({ ok: true });
}

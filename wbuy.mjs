import { sendAcademiaInvite } from "./onboarding.mjs";
import { supabase } from "./supabase-server.mjs";

const orderEndpoint = "https://sistema.sistemawbuy.com.br/api/v1/order/";
const pendingStatuses = new Set(["1", "2", "8", "11", "12"]);
const fulfillmentStatuses = new Set(["4", "5", "7", "9", "13", "14", "15", "16", "17"]);
const revokedStatuses = new Set(["6", "10"]);
const maxEventBytes = 256 * 1024;
const encoder = new TextEncoder();

function numericId(value) {
  if (typeof value === "number" && !Number.isSafeInteger(value)) return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const id = String(value);
  return /^[1-9]\d{0,29}$/.test(id) ? id : null;
}

function orderDate(value, offset) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return null;
  const utc = new Date(value.replace(" ", "T") + "Z");
  if (!Number.isFinite(+utc) || utc.toISOString().slice(0, 19).replace("T", " ") !== value) return null;
  return new Date(value.replace(" ", "T") + offset).toISOString();
}

export function normalizeWbuyOrder(order, offset) {
  const status = numericId(order.status?.id);
  const updatedAt = orderDate(order.status_data ?? order.status?.data, offset);
  const email = typeof order.cliente?.email === "string" ? order.cliente.email.trim().toLowerCase() : "";
  const products = Array.isArray(order.produtos) ? order.produtos.map(item => numericId(item?.produto_id)) : null;
  if (!updatedAt || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email) ||
      !products || products.length > 100 || products.includes(null)) {
    throw new Error("invalid_order");
  }

  const history = Array.isArray(order.historico) ? order.historico : [];
  const partialReturn = status === "18" || history.some(entry => numericId(entry?.status) === "18");
  let state;
  let paidAt = null;
  if (revokedStatuses.has(status)) {
    state = "revoked";
  } else if (!partialReturn && (status === "3" || fulfillmentStatuses.has(status))) {
    const paymentDates = history
      .filter(entry => numericId(entry?.status) === "3")
      .map(entry => orderDate(entry.data, offset))
      .filter(Boolean);
    if (status === "3") paymentDates.push(updatedAt);
    paidAt = paymentDates.sort()[0] ?? null;
    if (paidAt && paidAt > updatedAt) throw new Error("invalid_payment_date");
    if (paidAt) state = "paid";
  } else if (!partialReturn && pendingStatuses.has(status)) {
    state = "pending";
  }

  return {
    p_order_id: numericId(order.id),
    p_buyer_email: email,
    p_state: state ?? null,
    p_product_ids: [...new Set(products)],
    p_updated_at: updatedAt,
    p_paid_at: paidAt,
  };
}

async function readEvent(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxEventBytes) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch {
    return null;
  }
}

async function getOrder(id, token) {
  const url = new URL(orderEndpoint);
  url.searchParams.set("id", id);
  const signal = AbortSignal.timeout(8000);
  let response;
  try {
    response = await fetch(url, {
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "Academia Oficina Eficiente (eficienteoficina@gmail.com)",
      },
      redirect: "manual",
      signal,
    });
  } catch {
    throw new Error(signal.aborted ? "wbuy_timeout" : "wbuy_fetch_failed");
  }
  if (!response.ok) throw new Error("wbuy_" + response.status);

  let order;
  try {
    order = await response.json();
  } catch {
    throw new Error(signal.aborted ? "wbuy_timeout" : "wbuy_non_json");
  }
  const data = order?.data;
  if (order?.code !== "010" || !Array.isArray(data) || data.length !== 1 || numericId(data[0]?.id) !== id) {
    throw new Error("order_mismatch");
  }
  return data[0];
}

async function isAcademiaOrder(env, snapshot) {
  if (snapshot.p_product_ids.length) {
    const mappings = await supabase(env, "academia_wbuy_products", {
      select: "product_id",
      product_id: "in.(" + snapshot.p_product_ids.join(",") + ")",
      limit: "1",
    });
    if (mappings.length) return true;
  }
  const orders = await supabase(env, "academia_wbuy_orders", {
    select: "order_id",
    order_id: "eq." + snapshot.p_order_id,
    limit: "1",
  });
  return orders.length > 0;
}

export async function handleWbuyWebhook(request, env, json) {
  if (request.method !== "POST" && request.method !== "PUT") {
    return json({ error: "Método inválido." }, 405, { Allow: "POST, PUT" });
  }
  const { WBUY_LID: lid, WBUY_WEBHOOK_SECRET: secret, WBUY_API_TOKEN: token } = env;
  const offset = env.WBUY_UTC_OFFSET ?? "-03:00";
  if (!numericId(lid) || !secret || secret.length < 32 || !token || !env.SUPABASE_URL ||
      !env.SUPABASE_WBUY_SECRET_KEY?.startsWith("sb_secret_") ||
      !/^[+-](?:0\d|1[0-3]):[0-5]\d$/.test(offset)) {
    return json({ error: "Integração em configuração." }, 503);
  }

  const supplied = encoder.encode(request.headers.get("X-Academia-Webhook-Secret") ?? "");
  const expected = encoder.encode(secret);
  if (supplied.length !== expected.length || !crypto.subtle.timingSafeEqual(supplied, expected)) {
    return json({ error: "Notificação não autorizada." }, 401);
  }
  const event = await readEvent(request);
  const newOrder = event?.type === "order" && request.method === "POST";
  const statusChange = event?.type === "order_status";
  const data = event?.data;
  const rows = Array.isArray(data) ? data : data?.data;
  const id = numericId(data?.pedido_id ?? data?.id ?? (rows?.length === 1 ? rows[0]?.id : undefined));
  if (!newOrder && !statusChange) {
    return json({ error: "Tipo de notificação inválido.", code: "invalid_event_type" }, 400);
  }
  if (numericId(event.lid) !== String(lid)) {
    return json({ error: "Loja da notificação inválida.", code: "invalid_store" }, 400);
  }
  if (!id) {
    return json({ error: "Identificador do pedido ausente ou inválido.", code: "invalid_order_id" }, 400);
  }

  let failureStage = "wbuy";
  try {
    const order = await getOrder(id, token);
    failureStage = "snapshot";
    const snapshot = normalizeWbuyOrder(order, offset);
    const eventDate = statusChange ? orderDate(event.data.status_data, offset) : null;
    if (eventDate && snapshot.p_updated_at < eventDate) throw new Error("order_not_updated");
    failureStage = "mapping";
    if (!await isAcademiaOrder(env, snapshot)) return json({ ok: true });
    if (!snapshot.p_state) {
      console.warn("wbuy_order_needs_review", { orderId: id, status: numericId(order.status?.id) });
      return json({ ok: true });
    }

    failureStage = "reconciliation";
    const result = await supabase(env, "rpc/academia_reconcile_wbuy_order", null, snapshot);
    if (result === "awaiting_account") {
      try {
        await sendAcademiaInvite(env, snapshot.p_buyer_email, { orderId: id });
      } catch {
        console.warn("wbuy_invitation_delivery_failed", { orderId: id });
      }
    }
    if (result === "awaiting_account" || result === "unmapped") {
      console.info("wbuy_order_needs_follow_up", { orderId: id, result });
    }
    return json({ ok: true });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    const code = /^(?:wbuy_[1-5]\d\d|wbuy_timeout|wbuy_fetch_failed|wbuy_non_json|supabase_timeout|supabase_fetch_failed|supabase_non_json|supabase_[1-5]\d\d|order_mismatch|invalid_order|invalid_payment_date|order_not_updated)$/.test(detail)
      ? detail : "reconciliation_unavailable";
    console.warn("wbuy_reconciliation_failed", { orderId: id, stage: failureStage, code });
    return json({ error: "Conciliação temporariamente indisponível.", stage: failureStage, code }, 503);
  }
}

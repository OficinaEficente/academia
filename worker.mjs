import { handleFirstAccess, handleOnboarding } from "./onboarding.mjs";
import { handleWbuyWebhook } from "./wbuy.mjs";

const lessonRoute = /^\/api\/courses\/([a-z0-9]+(?:-[a-z0-9]+)*)\/lessons\/([a-z0-9]+(?:-[a-z0-9]+)*)\/player$/;

function json(data, status = 200, extraHeaders = {}) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extraHeaders },
  });
}

async function getRows(env, token, table, filters) {
  const url = new URL(`/rest/v1/${table}`, env.SUPABASE_URL);
  url.search = new URLSearchParams(filters);
  const response = await fetch(url, {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: token },
    redirect: "manual",
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Supabase request failed");
  return response.json();
}

async function getPlayer(env, mediaId) {
  if (!env.SAFEVIDEO_ACCESS_TOKEN) return null;
  const endpoint = `https://api.eduzz.com/safevideo/v1/medias/${encodeURIComponent(mediaId)}/embed`;
  const response = await fetch(endpoint, {
    headers: { Accept: "application/json", Authorization: `Bearer ${env.SAFEVIDEO_ACCESS_TOKEN}` },
    redirect: "manual",
  });
  if (!response.ok) throw new Error("SafeVideo request failed");
  const { link } = await response.json();
  const source = /^\s*<iframe\b[^>]*?\ssrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(link ?? "");
  if (!source) throw new Error("Invalid SafeVideo embed");
  const url = new URL(source[1] ?? source[2] ?? source[3]);
  if (url.origin !== "https://player.safevideo.com" || url.username || url.password) {
    throw new Error("Unexpected SafeVideo player origin");
  }
  return url.href;
}

const streamHost = /^customer-[a-z0-9-]+\.cloudflarestream\.com$/;
const streamUid = /^[a-f0-9]{32}$/i;

async function getStreamPlayer(env, uid) {
  if (!env.STREAM || !streamUid.test(uid)) return null;
  const video = env.STREAM.video(uid);
  const details = await video.details();
  if (details.requireSignedURLs !== true || details.readyToStream !== true) return null;
  const playback = new URL(details.hlsPlaybackUrl);
  if (playback.protocol !== "https:" || playback.port || !streamHost.test(playback.hostname)) return null;
  const token = await video.generateToken();
  return new URL("/" + encodeURIComponent(token) + "/iframe", playback.origin).href;
}

async function handleApi(request, env, pathname) {
  if (pathname === "/api/first-access") return handleFirstAccess(request, env, json);
  if (pathname === "/api/webhooks/wbuy") return handleWbuyWebhook(request, env, json);
  if (pathname === "/api/me/claim-access" || pathname === "/api/admin/invitations") {
    return handleOnboarding(request, env, json, pathname === "/api/admin/invitations");
  }
  const route = lessonRoute.exec(pathname);
  if (pathname !== "/api/me/courses" && pathname !== "/api/pilot/config" && !route) return json({ error: "Rota indisponível." }, 404);
  if (request.method !== "GET") return json({ error: "Método inválido." }, 405, { Allow: "GET" });
  if (pathname === "/api/pilot/config") {
    const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = env;
    if (!url || !key || !key.startsWith("sb_publishable_")) {
      return json({ error: "Login do piloto em configuração." }, 503);
    }
    return json({ url, key });
  }
  const token = request.headers.get("Authorization");
  if (!token || !/^Bearer \S+$/i.test(token)) return json({ error: "Entre na sua conta." }, 401);
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return json({ error: "Integração em configuração." }, 503);
  }

  try {
    if (!route) {
      const rows = await getRows(env, token, "academia_my_course_access", {
        select: "course_slug", active: "eq.true",
        order: "course_slug.asc",
      });
      if (!rows) return json({ error: "Entre na sua conta." }, 401);
      return json({ courses: [...new Set(rows.map(row => row.course_slug))] });
    }

    const [, course, lesson] = route;
    const rows = await getRows(env, token, "academia_lessons", {
      select: "safevideo_media_id,cloudflare_stream_uid", course_slug: `eq.${course}`, slug: `eq.${lesson}`, limit: "1",
    });
    if (!rows) return json({ error: "Entre na sua conta." }, 401);
    if (!rows.length) return json({ error: "Aula indisponível para esta conta." }, 404);
    const { safevideo_media_id: mediaId, cloudflare_stream_uid: streamId } = rows[0];
    if (streamId) {
      const playerUrl = await getStreamPlayer(env, streamId);
      return playerUrl ? json({ playerUrl }) : json({ error: "Vídeo do Cloudflare Stream indisponível." }, 503);
    }
    const pilotEmbed = course === "palio" && lesson === "primeira-aula" &&
      typeof mediaId === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(mediaId);
    const playerUrl = pilotEmbed
      ? "https://player.safevideo.com/" + mediaId
      : await getPlayer(env, mediaId);
    if (!playerUrl) return json({ error: "Player em configuração." }, 503);
    return json({ playerUrl });
  } catch {
    return json({ error: "Serviço temporariamente indisponível." }, 502);
  }
}

async function servePilotAsset(request, env) {
  const url = new URL(request.url);
  url.search = "";
  const headers = new Headers(request.headers);
  headers.delete("If-None-Match");
  headers.delete("If-Modified-Since");
  const asset = await env.ASSETS.fetch(new Request(url, { method: request.method, headers }));
  const response = new Response(asset.body, asset);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathname === "/") {
      return env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
    }
    if (pathname === "/oferta-pack" || pathname === "/oferta-pack/") {
      const offerAsset = new URL("/oferta-pack.html", request.url);
      return env.ASSETS.fetch(new Request(offerAsset, request));
    }
    if (pathname === "/diagnostico" || pathname === "/diagnostico/") {
      return env.ASSETS.fetch(new Request(new URL("/diagnostico.html", request.url), request));
    }
    if (pathname.startsWith("/api/")) return handleApi(request, env, pathname);
    if (pathname === "/piloto.html" || pathname === "/piloto.js") return servePilotAsset(request, env);
    return env.ASSETS.fetch(request);
  },
};

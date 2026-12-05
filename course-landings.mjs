import { serveMarketing } from "./landings-marketing.mjs";

const academyOrigin = "https://academia.oficinaeficiente.com.br";
const storefrontOrigin = "https://cursos.oficinaeficiente.com.br";
const legacyHosts = new Map(
  ["palio", "gol", "fiesta", "caixas10", "corsa", "monza", "peugeot", "civic", "escort", "astra"]
    .map(host => [host + ".oficinaeficiente.com.br", host === "caixas10" ? "s10" : host]),
);
const courseSlugs = new Set([...legacyHosts.values(), "diagnostico"]);
const marketingPaths = new Set(["/config.js", "/api/track", "/api/rioone/events"]);

function redirect(origin, pathname, search, status = 302) {
  const target = new URL(pathname, origin);
  target.search = search;
  return new Response(null, {
    status,
    headers: { Location: target.href, "Cache-Control": "no-store" },
  });
}

function serveFile(request, env, pathname) {
  const asset = new URL(request.url);
  asset.pathname = pathname;
  asset.search = "";
  return env.ASSETS.fetch(new Request(asset, request));
}

export function serveCourseLanding(request, env, url) {
  const { origin, hostname, pathname, search } = url;
  const isStorefront = origin === storefrontOrigin;
  const canNavigate = request.method === "GET" || request.method === "HEAD";
  const legacySlug = legacyHosts.get(hostname);
  if (legacySlug && canNavigate && (pathname === "/" || pathname === "/index.html")) {
    return redirect(academyOrigin, "/" + legacySlug, search, 301);
  }

  const match = /^\/(?:cursos\/)?([a-z0-9-]+)(?:\/index\.html|\/)?$/.exec(pathname);
  const slug = match?.[1] === "caixas10" ? "s10" : match?.[1];
  if (canNavigate && courseSlugs.has(slug)) {
    if (slug === "diagnostico" && isStorefront) return redirect(academyOrigin, "/diagnostico", search);
    if (slug !== "diagnostico" && !isStorefront) return redirect(storefrontOrigin, "/" + slug, search);
    if (pathname !== "/" + slug) return redirect(origin, "/" + slug, search);
    return serveFile(request, env, `/cursos/${slug}/index.html`);
  }

  if (pathname.startsWith("/cursos/")) {
    if (canNavigate && (isStorefront || pathname === "/cursos/diagnostico/styles.css")) {
      return serveFile(request, env, pathname);
    }
    return new Response("Página não encontrada.", { status: 404 });
  }

  if (pathname === "/diagnostico.html" && canNavigate) {
    return redirect(academyOrigin, "/diagnostico", search, 301);
  }
  if (pathname === "/diagnostico.css" && canNavigate) {
    return serveFile(request, env, "/cursos/diagnostico/styles.css");
  }

  if (!isStorefront) return;
  // Vendor scripts run on the storefront origin. The authenticated app and its
  // endpoints are served only on the Academy origin or on dedicated previews.
  if (marketingPaths.has(pathname)) return serveMarketing(request, env, pathname);
  if (canNavigate && !pathname.startsWith("/api/") && !pathname.startsWith("//")) {
    return redirect(academyOrigin, pathname, search);
  }
  return new Response("Página não encontrada.", { status: 404 });
}

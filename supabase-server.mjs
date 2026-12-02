export async function supabase(env, path, parameters, payload) {
  const url = new URL("/rest/v1/" + path, env.SUPABASE_URL);
  if (parameters) url.search = new URLSearchParams(parameters);
  const headers = { apikey: env.SUPABASE_WBUY_SECRET_KEY, Accept: "application/json", "User-Agent": "Academia Oficina Eficiente" };
  if (payload) headers["Content-Type"] = "application/json";
  const response = await fetch(url, {
    method: payload ? "POST" : "GET",
    headers,
    body: payload ? JSON.stringify(payload) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("supabase_" + response.status);
  return response.status === 204 ? null : response.json();
}

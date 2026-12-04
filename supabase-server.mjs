export async function supabase(env, path, parameters, payload) {
  const url = new URL("/rest/v1/" + path, env.SUPABASE_URL);
  if (parameters) url.search = new URLSearchParams(parameters);
  const headers = { apikey: env.SUPABASE_WBUY_SECRET_KEY, Accept: "application/json", "User-Agent": "Academia Oficina Eficiente" };
  if (payload) headers["Content-Type"] = "application/json";
  const signal = AbortSignal.timeout(5000);
  let response;
  try {
    response = await fetch(url, {
      method: payload ? "POST" : "GET",
      headers,
      body: payload ? JSON.stringify(payload) : undefined,
      redirect: "manual",
      signal,
    });
  } catch {
    throw new Error(signal.aborted ? "supabase_timeout" : "supabase_fetch_failed");
  }
  if (!response.ok) throw new Error("supabase_" + response.status);
  if (response.status === 204) return null;
  try {
    return await response.json();
  } catch {
    throw new Error(signal.aborted ? "supabase_timeout" : "supabase_non_json");
  }
}

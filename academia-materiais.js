export const materialsBucket = "academia-materiais";
export const materialMime = {
  pdf: "application/pdf",
  zip: "application/zip",
  txt: "text/plain",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export function materialUrl(config, path, authenticated = false) {
  const objectPath = path.split("/").map(encodeURIComponent).join("/");
  return new URL("/storage/v1/object/" + (authenticated ? "authenticated/" : "") + materialsBucket + "/" + objectPath, config.url);
}

export async function downloadMaterial(config, token, material) {
  const response = await fetch(materialUrl(config, material.object_path, true), {
    headers: { apikey: config.key, Authorization: "Bearer " + token },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Download failed");
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = material.filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

"use client";

/**
 * Reduz a foto no próprio celular antes de subir: lado maior até `max` px, WEBP (ou JPEG
 * se o navegador não gerar WEBP). Uma foto de 4 MB da câmera vira algo perto de 150 KB,
 * o que poupa o armazenamento do Supabase e deixa o app mais rápido.
 */
export async function compressImage(file: File, max = 1080, quality = 0.82): Promise<File> {
  return (await compressImageWithSize(file, max, quality)).file;
}

export async function compressImageWithSize(
  file: File,
  max = 1080,
  quality = 0.82,
): Promise<{ file: File; width: number; height: number }> {
  if (!file.type.startsWith("image/")) throw new Error("Escolha uma imagem.");
  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não deu para preparar a imagem.");
  ctx.drawImage(bitmap, 0, 0, w, h);
  if ("close" in bitmap) bitmap.close();

  for (const type of ["image/webp", "image/jpeg"]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));
    if (blob && blob.type === type) {
      return { file: new File([blob], `foto.${type === "image/webp" ? "webp" : "jpg"}`, { type }), width: w, height: h };
    }
  }
  throw new Error("Não deu para preparar a imagem.");
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Alguns iPhones antigos não aceitam as opções: cai no <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

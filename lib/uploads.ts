"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { safeFileName } from "@/lib/chat/format";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;

export type UploadBucket = "avatars" | "banners" | "server-assets";

const LIMITS: Record<UploadBucket, number> = {
  avatars: 5 * 1024 * 1024,
  banners: 10 * 1024 * 1024,
  "server-assets": 10 * 1024 * 1024,
};

/**
 * Envia uma imagem (GIF e WebP animados são aceitos sem conversão) e
 * devolve a URL pública. O nome é único para não sofrer com cache.
 * As políticas do Storage garantem a pasta correta (usuário/servidor).
 */
export async function uploadImage(bucket: UploadBucket, folder: string, file: File): Promise<string> {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
    throw new Error("Use uma imagem PNG, JPG, GIF ou WebP.");
  }
  if (file.size > LIMITS[bucket]) {
    throw new Error(`A imagem pode ter no máximo ${LIMITS[bucket] / 1024 / 1024} MB.`);
  }
  const supabase = getSupabaseBrowserClient();
  const path = `${folder}/${Date.now()}-${safeFileName(file.name)}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    contentType: file.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw new Error("Não foi possível enviar a imagem. Tente novamente.");
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

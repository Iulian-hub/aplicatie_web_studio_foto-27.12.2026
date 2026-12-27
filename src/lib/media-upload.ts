// Browser-side image pipeline: downscale to a preview and a thumbnail before
// uploading, so the gallery grid never touches originals.
import { supabase } from "@/integrations/supabase/client";
import { reserveClientUpload, releaseClientUploadReservation } from "@/lib/admin.functions";

export const PREVIEW_MAX = 2000;
export const THUMB_MAX = 400;

async function resize(file: File, max: number, quality: number) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob: Blob = await new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Encode failed"))), "image/jpeg", quality),
  );
  return { blob, width, height };
}

export type UploadTarget = { clientId: string; eventId: string; albumId: string };

export async function uploadPhoto(file: File, target: UploadTarget, sortOrder: number) {
  const base = `${target.clientId}/${target.eventId}/${target.albumId}`;
  const id = crypto.randomUUID();
  const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");

  const original = `${base}/originals/${id}.${ext || "jpg"}`;
  const previewPath = `${base}/previews/${id}.jpg`;
  const thumbPath = `${base}/thumbnails/${id}.jpg`;

  const preview = await resize(file, PREVIEW_MAX, 0.85);
  const thumb = await resize(file, THUMB_MAX, 0.8);

  const reservation = await reserveClientUpload({
    data: {
      clientId: target.clientId,
      bytes: file.size + preview.blob.size + thumb.blob.size,
      photos: 1,
    },
  });

  try {
    const uploads = await Promise.all([
      supabase.storage.from("media").upload(original, file, { upsert: false }),
    supabase.storage.from("media").upload(previewPath, preview.blob, {
      upsert: false,
      contentType: "image/jpeg",
    }),
    supabase.storage.from("media").upload(thumbPath, thumb.blob, {
      upsert: false,
      contentType: "image/jpeg",
    }),
    ]);

    const failed = uploads.find((u) => u.error);
    if (failed?.error) throw new Error(failed.error.message);

    const { error } = await supabase.from("media").insert({
      album_id: target.albumId,
      type: "photo",
      original_file_path: original,
      preview_file_path: previewPath,
      thumbnail_file_path: thumbPath,
      original_size_bytes: file.size,
      preview_size_bytes: preview.blob.size,
      thumbnail_size_bytes: thumb.blob.size,
      filename: file.name,
      width: preview.width,
      height: preview.height,
      sort_order: sortOrder,
    });
    if (error) throw new Error(error.message);

    await releaseClientUploadReservation({ data: { reservationId: reservation.reservationId } });
  } catch (error) {
    await supabase.storage.from("media").remove([original, previewPath, thumbPath]);
    await releaseClientUploadReservation({ data: { reservationId: reservation.reservationId } }).catch(() => {});
    throw error;
  }
}

/** Runs the queue with limited concurrency; resolves when everything settles. */
export async function runQueue<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
  shouldStop: () => boolean,
) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length && !shouldStop()) {
      const index = cursor++;
      await worker(items[index] as T, index);
    }
  });
  await Promise.all(runners);
}

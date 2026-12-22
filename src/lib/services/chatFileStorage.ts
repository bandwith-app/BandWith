/**
 * Files in the chat, in the private bucket chat-files (migration 299,
 * feedback 12-20 #223, #224). Uploads go to <chat id>/<sender id>/…; a file
 * is read through a short signed link, only by who can read its message.
 */
import { supabase } from '@/lib/supabase';
import { CHAT_FILES_BUCKET } from '@/lib/chatFiles';

/**
 * The body to send: Storage takes a File as a multipart part and checks the
 * part's OWN type (the contentType option is ignored for files), so a file
 * the device typed oddly or not at all (a .docx on a computer without
 * Office, a .heic, audio/vnd.wave) goes under the type the chat checked.
 */
export const typedChatFile = (file: Blob, mime: string): Blob =>
  file.type === mime
    ? file
    : typeof File !== 'undefined' && file instanceof File
      ? new File([file], file.name, { type: mime, lastModified: file.lastModified })
      : new Blob([file], { type: mime });

/** Puts the file in the sender's folder of the chat. Never overwrites. */
export async function uploadChatFile(path: string, file: Blob, mime: string): Promise<{ error: Error | null }> {
  try {
    const { error } = await supabase.storage
      .from(CHAT_FILES_BUCKET)
      .upload(path, typedChatFile(file, mime), { contentType: mime, upsert: false, cacheControl: '3600' });
    return { error: error ? new Error(error.message) : null };
  } catch (e) {
    return { error: e instanceof Error ? e : new Error(String(e)) };
  }
}

/** Takes back an upload whose message was never saved (best effort). */
export async function removeChatFile(path: string): Promise<void> {
  try {
    await supabase.storage.from(CHAT_FILES_BUCKET).remove([path]);
  } catch {
    /* nobody reads it: no message points at it */
  }
}

/** A link to read the file for an hour (the bucket is private). Null: not readable (gone, or not yours to read). */
export async function chatFileUrl(path: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.storage.from(CHAT_FILES_BUCKET).createSignedUrl(path, 3600);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

/** The file itself (to open it in another app, or download it). */
export async function chatFileBlob(url: string, mime?: string | null): Promise<Blob | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return mime && blob.type !== mime ? new Blob([blob], { type: mime }) : blob;
  } catch {
    return null;
  }
}

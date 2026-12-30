/** Photos and PDFs picked for a song's score, read on this device: what can't be opened here is said now, not at Save. */
import { t } from '@/lib/i18n';
import { PICKED_MAX_BYTES } from '@/lib/pickedMax';
import { prepareChatPhoto } from '@/lib/chatPhoto';
import { prepareSongFile, SONG_CHART_MAX_BYTES } from '@/lib/services/songFiles';
import { UserError } from '@/lib/userError';
import { openPages } from './draw';
import { MOST_PAGES } from './paper';

/** What the bucket takes (336). */
const TAKES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

export interface PickedFile {
  file: File;
  count: number;
  w: number;
  h: number;
}

const isHeic = (f: File) => /\.hei[cf]$/i.test(f.name) || /^image\/hei[cf]/i.test(f.type);

async function readOne(picked: File): Promise<PickedFile> {
  if (!picked.size) throw new UserError(t('{name} is empty.', { name: picked.name }));
  if (/^(audio|video)\//.test(picked.type)) throw new UserError(t('Choose a PDF or photos.'));
  if (picked.size > PICKED_MAX_BYTES) throw new UserError(t('This file is too large.'));
  // A photo is made smaller, as in the chat; an iPhone's becomes a JPEG wherever it can be read.
  const smaller = await prepareChatPhoto(picked);
  if (isHeic(smaller)) throw new UserError(t('This device can’t open “{name}”: it is a HEIC photo. Save it as JPEG and try again.', { name: picked.name }));
  const { file, error } = await prepareSongFile(smaller);
  if (error !== null) throw new UserError(error);
  if (!TAKES.includes(file.type)) throw new UserError(t('Choose a PDF or photos.'));
  if (file.size > SONG_CHART_MAX_BYTES) throw new UserError(t('File too large: max {mb} MB for charts.', { mb: 20 }));
  try {
    const open = await openPages(file);
    open.close();
    return { file, count: open.count, w: open.w, h: open.h };
  } catch (e) {
    const why = (e as Error).message;
    if (why === 'missing') throw new UserError(t('Couldn’t open “{name}”. Try again when you’re online.', { name: picked.name }));
    throw new UserError(why === 'password' ? t('“{name}” has a password. Save a copy without it and add that.', { name: picked.name }) : t('Couldn’t open “{name}”.', { name: picked.name }));
  }
}

/**
 * One after the other, in the order they were picked. All of them or none: a
 * book with a page missing is worse than one to pick again. `room`: how many
 * pages can still come in; none said, any number.
 */
export async function readPicked(files: readonly File[], step: (n: number, of: number) => void, room: number | null = null): Promise<PickedFile[]> {
  const out: PickedFile[] = [];
  let pages = 0;
  for (const [i, f] of files.entries()) {
    step(i + 1, files.length);
    const one = await readOne(f);
    pages += one.count;
    if (room !== null && pages > room) throw new UserError(t('A song holds {max} pages. Take some out, or add fewer.', { max: MOST_PAGES }));
    out.push(one);
  }
  return out;
}

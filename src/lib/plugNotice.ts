/**
 * "How do you plug in?" (361) inside this app. The notice's stored words send
 * to "the updated app": they are for phones still on 2.0.2 and for the push.
 * Here the reader is in it already, so the words are made from the notice.
 */
type Tr = (s: string, v?: Record<string, string | number>) => string;

export const isPlugNotice = (n: { data?: Record<string, unknown> | null }): boolean => n.data?.kind === 'plug_in';

/** `byHand`: the band's list was made before these choices, so no gig starts from them; null: not read yet. */
export function plugWords(data: Record<string, unknown> | null | undefined, byHand: boolean | null, t: Tr, stored: string): string {
  const name = typeof data?.by_name === 'string' ? data.by_name : '';
  if (!name) return stored;
  const asks = t('{name} asks.', { name });
  return byHand === null ? asks : `${asks} ${byHand ? t('Choose once.') : t('Choose once: every gig’s input list starts from it.')}`;
}

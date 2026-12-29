import { expect } from '@playwright/test';
import { eventDetail } from '../support/flows';
import type { Person } from './people';

/** A gig's Rider & stage, from the gig's page on a phone. */
export async function openRiderStage(p: Person) {
  const tile = eventDetail(p).getByRole('button', { name: `${p.t('OPEN')}: ${p.t('RIDER & STAGE')}` });
  const row = eventDetail(p).getByRole('button', { name: new RegExp(`^${p.t('Rider & stage')}`) });
  await tile.or(row).first().click();
  await expect(p.page.getByRole('dialog', { name: p.t('Rider & stage') }).first()).toBeVisible();
  await p.settle();
}

/** The words of a PDF, read on this computer. */
export async function pdfText(path: string): Promise<string> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { readFileSync } = await import('node:fs');
  const doc = await getDocument({ data: new Uint8Array(readFileSync(path)) }).promise;
  let out = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const { items } = await (await doc.getPage(i)).getTextContent();
    out += items.map((x) => ('str' in x ? x.str : '')).join(' ') + '\n';
  }
  return out.replace(/\s+/g, ' ');
}

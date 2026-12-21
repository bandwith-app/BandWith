import { test, expect, FIXED_NOW, type App } from '../fixtures';
import { openChatTab } from '../support/hub';
import { mkdirSync } from 'node:fs';

/**
 * Feedback 12-20, block 8 "Files and links":
 *  - 223: the chat composer has "+ File" (Word, Excel, PowerPoint, text, PDF,
 *    audio, video); a message with a file shows a row (name, size, Open /
 *    Play); an https link in a message is a link.
 *  - 224: tapping the file opens it inside the app (the detail column on a
 *    tablet, the Duo and a computer, the whole screen on a phone); Close goes
 *    back to the same message.
 *  - 225: a file too large says so in the composer, before anything is sent,
 *    with "Send a link instead".
 *  - 227: a search result opens the chat at that message, highlighted, even
 *    when it is pages back.
 * Screens for the drawings: e2e/.results/shots/ (CI artifact e2e-shots-<shard>).
 */

const MB = 1024 * 1024;
const composer = (app: App) => app.page.getByRole('textbox', { name: app.t('Message') });
const chatDetail = (app: App) => app.page.locator('.bw-chat-detail');
const fileInput = (app: App) => chatDetail(app).locator('input[type="file"]');

const shot = async (app: App, name: string) => {
  const dir = 'e2e/.results/shots';
  mkdirSync(dir, { recursive: true });
  await app.settle();
  await app.page.waitForTimeout(400);
  await app.page.screenshot({ path: `${dir}/${test.info().project.name}-${name}.png` });
};

async function openVelvetStatic(app: App) {
  await openChatTab(app);
  await app.page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first().click();
  await expect(composer(app)).toBeVisible();
  await expect(app.page.getByText('+1, then straight into September').first()).toBeVisible();
  await app.settle();
}

/**
 * A real two-page PDF (the viewer shows it): Letter pages, text in Helvetica,
 * not embedded, so pdf.js draws it with the standard fonts the app carries.
 */
function twoPagePdf(): Buffer {
  const content = (title: string) => {
    const lines = [title, 'Velvet Static - stage and sound', 'Vocals x2, guitar, bass, drums, keys', 'Load-in 5 PM, soundcheck 6 PM'];
    const ops = lines.map((line, i) => `BT /F1 ${i ? 22 : 34} Tf 56 ${700 - i * 56} Td (${line}) Tj ET`).join('\n') + '\n56 420 500 6 re f';
    return `<</Length ${ops.length}>>stream\n${ops}\nendstream`;
  };
  const sheet = (n: number) => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents ${n} 0 R/Resources<</Font<</F1 7 0 R>>>>>>`;
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>',
    sheet(5),
    sheet(6),
    content('Rider - page one'),
    content('Stage plot - page two'),
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
const PDF = twoPagePdf();

test.describe('files and links in the chat', () => {
  test.use({ role: 'admin' });

  test('@smoke 223 + 224: a PDF goes with "+ File", shows as a row, opens inside the app and Close comes back to it', async ({ app }) => {
    const { page } = app;
    await openVelvetStatic(app);

    // 223: the attach button, next to the message field.
    const attach = page.getByRole('button', { name: app.t('Attach a file'), exact: true });
    await expect(attach).toBeVisible();
    await expect(attach).toHaveAttribute('title', app.t('Attach a file'));
    const paperclip = (await attach.boundingBox())!;
    expect(Math.min(paperclip.width, paperclip.height), 'a full tap').toBeGreaterThanOrEqual(44);
    await fileInput(app).setInputFiles({ name: 'Rider.pdf', mimeType: 'application/pdf', buffer: PDF });

    // The message: a file row with its name, size and Open.
    const open = page.getByRole('button', { name: app.t('Open {name}', { name: 'Rider.pdf' }) });
    await expect(open).toBeVisible({ timeout: 15_000 });
    const row = page.locator('[data-chat-file]').filter({ hasText: 'Rider.pdf' }).last();
    await expect(row).toContainText('1 KB');
    await shot(app, '223-file-sent');

    // A link in a message is a link.
    await composer(app).fill('Stage plot here: https://www.dropbox.com/s/velvet-static/stage-plot.pdf');
    await page.getByRole('button', { name: app.t('Send message'), exact: true }).click();
    const link = page.getByRole('link', { name: 'https://www.dropbox.com/s/velvet-static/stage-plot.pdf' });
    await expect(link).toBeVisible();
    await shot(app, '223-link');

    // 224: open it. It covers the chat (the detail column on wide screens),
    // with Close, the name and where it came from.
    await row.scrollIntoViewIfNeeded();
    await open.click();
    const viewer = page.getByRole('dialog', { name: 'Rider.pdf' });
    await expect(viewer).toBeVisible();
    await expect(viewer).toContainText(app.t('From {chat}', { chat: 'Velvet Static' }));
    // The PDF itself: in a frame on a computer, page by page (pdf.js) in a
    // phone or tablet browser. The way to open it elsewhere is in the header.
    const touchDevice = await page.evaluate(
      () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1),
    );
    if (touchDevice) {
      await expect(viewer.getByText(app.t('Page {n} of {total}', { n: 1, total: 2 }))).toBeVisible({ timeout: 20_000 });
      await expect(viewer.getByText(app.t('Page {n} of {total}', { n: 2, total: 2 }))).toHaveCount(1);
      await expect(viewer.locator('iframe')).toHaveCount(0);
      // Page one is really drawn: dark ink on the white sheet, not a blank canvas.
      const first = viewer.locator('[data-pdf-page="1"] canvas');
      await expect
        .poll(
          () =>
            first.evaluate((c: HTMLCanvasElement) => {
              const data = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
              let ink = 0;
              for (let i = 0; data && i < data.length; i += 4) if (data[i + 3] > 200 && data[i] + data[i + 1] + data[i + 2] < 200) ink++;
              return ink;
            }),
          { timeout: 20_000 },
        )
        .toBeGreaterThan(200);
      // Fit to width: nothing cut off at the side, and both zoom buttons are a full tap.
      const sheetBox = (await viewer.locator('[data-pdf-page="1"]').boundingBox())!;
      const viewerBox = (await viewer.boundingBox())!;
      expect(sheetBox.x).toBeGreaterThanOrEqual(viewerBox.x);
      expect(sheetBox.x + sheetBox.width).toBeLessThanOrEqual(viewerBox.x + viewerBox.width + 1);
      // Nor under the Duo's rail: the page stays in the room the chat itself keeps.
      const room = await chatDetail(app)
        .first()
        .evaluate((el) => {
          const box = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return { left: box.left + parseFloat(style.paddingLeft), right: box.right - parseFloat(style.paddingRight) };
        });
      expect(sheetBox.x, 'clear of the rail on the left').toBeGreaterThanOrEqual(room.left);
      expect(sheetBox.x + sheetBox.width, 'clear of the rail on the right').toBeLessThanOrEqual(room.right + 1);
      for (const name of ['Zoom in', 'Zoom out']) {
        const box = (await viewer.getByRole('button', { name: app.t(name), exact: true }).boundingBox())!;
        expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(44);
      }
      mkdirSync('e2e/.results/shots', { recursive: true });
      await app.settle();
      await page.screenshot({ path: `e2e/.results/shots/224-pdf-${test.info().project.name}.png` });
    } else {
      await expect(viewer.locator('iframe')).toHaveCount(1, { timeout: 15_000 });
    }
    await expect(viewer.getByRole('button', { name: app.t('Download') }).first()).toBeVisible();
    const vb = (await viewer.boundingBox())!;
    const cb = (await chatDetail(app).first().boundingBox())!;
    // Where the chat was: same column, not beyond it.
    expect(Math.abs(vb.x - cb.x), 'viewer starts where the chat starts').toBeLessThanOrEqual(2);
    expect(Math.abs(vb.width - cb.width), 'viewer as wide as the chat').toBeLessThanOrEqual(2);
    await app.check('File viewer');
    await shot(app, '224-viewer');

    await viewer.getByRole('button', { name: app.t('Close'), exact: true }).click();
    await expect(viewer).toHaveCount(0);
    // Back to the same chat, the message still on screen.
    await expect(composer(app)).toBeVisible();
    await expect(open).toBeInViewport();
    await shot(app, '224-closed');
  });

  test('@smoke 225: a file too large says so before it is sent, with "Send a link instead"', async ({ app }) => {
    const { page } = app;
    await openVelvetStatic(app);
    const before = await page.locator('[data-chat-file]').count();

    await fileInput(app).setInputFiles({
      name: 'Stage plan.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      buffer: Buffer.alloc(8 * MB, 1),
    });
    const alert = page.getByRole('alert').filter({ hasText: 'Stage plan.pptx' });
    await expect(alert).toHaveText(new RegExp(app.t('{name} is {size}. The limit is {limit}.', { name: 'Stage plan.pptx', size: '8 MB', limit: '5 MB' }).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    const instead = page.getByRole('button', { name: app.t('Send a link instead') });
    await expect(instead).toBeVisible();
    // Nothing was sent.
    await expect(page.locator('[data-chat-file]')).toHaveCount(before);
    await app.check('File too large');
    await shot(app, '225-too-large');

    await instead.click();
    await expect(alert).toHaveCount(0);
    await expect(composer(app)).toBeFocused();
    await expect(composer(app)).toHaveAttribute('placeholder', app.t('Paste a link to the file…'));
  });

  test('@smoke 227: a search result opens the chat at that message, highlighted', async ({ app }) => {
    const { page } = app;
    // 70 newer messages: the one found is two pages back.
    await app.editDb((db) => {
      const msgs = db.messages as Record<string, unknown>[];
      const first = msgs.find((m) => (m.content as string) === 'Load-in is at 5 PM today, right?')!;
      const others = msgs.filter((m) => m.chat_id === first.chat_id).map((m) => m.sender_id as string);
      // The app's clock (FIXED_NOW): "3 days ago" as the chat sees it.
      const at = (minutesAgo: number) => new Date(FIXED_NOW.getTime() - minutesAgo * 60_000).toISOString();
      msgs.push({ ...first, id: 'b8000227-0000-4000-8000-000000000001', content: 'Can we try it in G?', created_at: at(60 * 24 * 3) });
      for (let i = 0; i < 70; i++) {
        msgs.push({
          ...first,
          id: `b8000227-0000-4000-8000-${String(100 + i).padStart(12, '0')}`,
          sender_id: others[i % others.length],
          content: `Rehearsal note ${i + 1}: tighten the bridge`,
          created_at: at(60 * 24 * 2 - i * 20),
        });
      }
    });
    await openChatTab(app);

    // On the Duo the search field sits in the rail, behind its Search button.
    const railSearch = page.getByRole('button', { name: app.t('Search chats') }).filter({ visible: true });
    if (await railSearch.count()) await railSearch.first().click();
    const search = page
      .getByRole('textbox', { name: app.t('Search chats') })
      .or(page.getByRole('searchbox', { name: app.t('Search chats') }))
      .filter({ visible: true })
      .first();
    await search.fill('try it in G');
    const result = page.getByRole('button').filter({ hasText: 'Can we try it in G?' }).first();
    await expect(result).toBeVisible({ timeout: 15_000 });
    await shot(app, '227-search');
    await result.click();

    const found = page.locator('[data-message-id="b8000227-0000-4000-8000-000000000001"]');
    await expect(found).toBeVisible({ timeout: 15_000 });
    await expect(found).toHaveAttribute('data-highlighted', 'true');
    await expect(found).toBeInViewport();
    // Not the end of the chat: its newest message is far below.
    await expect(page.locator('.bw-chat-detail').getByText('Rehearsal note 70: tighten the bridge')).not.toBeInViewport();
    await shot(app, '227-at-message');
  });
});

test.describe('on a computer', () => {
  test.use({ role: 'admin', viewport: { width: 1600, height: 900 }, screen: { width: 1600, height: 900 }, isMobile: false, hasTouch: false });
  test.beforeEach(async ({}, info) => test.skip(info.project.name !== 'ipad-landscape', 'desktop window: once'));

  test('223 + 224 + 225 on a computer: the file opens in the detail column', async ({ app }) => {
    const { page } = app;
    await openVelvetStatic(app);
    await fileInput(app).setInputFiles({ name: 'Rider.pdf', mimeType: 'application/pdf', buffer: PDF });
    const open = page.getByRole('button', { name: app.t('Open {name}', { name: 'Rider.pdf' }) });
    await expect(open).toBeVisible({ timeout: 15_000 });
    await shot(app, 'desktop-223-file-sent');
    await open.click();
    const viewer = page.getByRole('dialog', { name: 'Rider.pdf' });
    await expect(viewer).toBeVisible();
    const vb = (await viewer.boundingBox())!;
    expect(vb.x, 'in the detail column, the list stays on screen').toBeGreaterThan(200);
    await shot(app, 'desktop-224-viewer');
    await viewer.getByRole('button', { name: app.t('Close'), exact: true }).click();
    await expect(viewer).toHaveCount(0);

    await fileInput(app).setInputFiles({
      name: 'Stage plan.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      buffer: Buffer.alloc(8 * MB, 1),
    });
    await expect(page.getByRole('button', { name: app.t('Send a link instead') })).toBeVisible();
    await shot(app, 'desktop-225-too-large');
  });
});

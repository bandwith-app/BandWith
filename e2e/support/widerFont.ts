import type { Page } from '@playwright/test';

/** Letters as wide as on a machine without the app's fonts, and more: a bar that only just fits its words moves here. */
export const widerFont = (page: Page) => page.addStyleTag({ content: 'button, button * { letter-spacing: 0.06em !important; }' });

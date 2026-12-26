import { describe, expect, it } from 'vitest';

/**
 * Dec 26: no black sheet opens over a light page. The sheets of Chat, Members and subs, Files, Gear,
 * To-do lists and Switch band are as light or dark as the app, and so is what is in them.
 */
const SOURCES = import.meta.glob<string>('/src/app/{components,views}/**/*.tsx', { query: '?raw', import: 'default' });
const FILES = [
  'components/band/AskDeputySheet',
  'components/band/BandFilesPage',
  'components/band/DeputiesSection',
  'components/band/PendingInvitesSection',
  'components/band/TellSubsSheet',
  'components/chat/ChatPeopleSheet',
  'components/chat/DeleteChatSheet',
  'components/chat/NewChatModal',
  'components/gear/GearFields',
  'components/gear/KitSheets',
  'components/gear/useAddGear',
  'components/layout/BandRow',
  'components/layout/SwitchBandPopup',
  'views/BandMembersView',
  'views/BandTodosView',
  'views/InventoryView',
  'views/TaskTemplatesView',
];

describe('sheets as light or dark as the app', () => {
  it.each(FILES)('%s', async (file) => {
    const code = await SOURCES[`/src/app/${file}.tsx`]();
    // Every sheet says so; none paints with a black sheet's own colors.
    expect(code.match(/tone="light"/g)?.length ?? 0).toBe(code.match(/<BwSheet\b/g)?.length ?? 0);
    expect(code).not.toMatch(/(?:bg|text|border|divide|ring)-sheet\b|(?:text|border|bg)-white\/|tone="sheet"|variant="(?:sheet|white)"/);
  });
});

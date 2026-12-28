import { describe, expect, it } from 'vitest';
import {
  chatFileSaveName,
  chatFileName,
  CHAT_FILE_ACCEPT,
  DOCUMENT_LIMIT,
  MEDIA_LIMIT,
  chatFileKind,
  chatFilePath,
  checkChatFile,
  formatFileSize,
  formatOverLimit,
  linkParts,
} from '@/lib/chatFiles';

/**
 * Feedback 12-20, cases 223 and 225: files in the chat. The owner's limits:
 * documents (Word, Excel, PowerPoint, text, PDF) up to 5 MB, audio and video
 * up to 25 MB; a file too large says so before it is sent.
 */
const MB = 1024 * 1024;
const file = (name: string, size: number, type = '') => ({ name, size, type });

describe('what the chat takes (223)', () => {
  it('knows each kind by its type, or by its name when the phone gives no type', () => {
    expect(chatFileKind('application/pdf', 'Rider.pdf')).toBe('pdf');
    expect(chatFileKind('', 'Rider.PDF')).toBe('pdf');
    expect(chatFileKind('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Contract.docx')).toBe('word');
    expect(chatFileKind('', 'Old contract.doc')).toBe('word');
    expect(chatFileKind('', 'Budget.xlsx')).toBe('excel');
    expect(chatFileKind('application/vnd.ms-excel', 'Budget.xls')).toBe('excel');
    expect(chatFileKind('', 'Stage plan.pptx')).toBe('powerpoint');
    expect(chatFileKind('text/plain', 'Setlist.txt')).toBe('text');
    expect(chatFileKind('audio/mpeg', 'Intro idea.mp3')).toBe('audio');
    expect(chatFileKind('', 'Voice memo.m4a')).toBe('audio');
    expect(chatFileKind('video/quicktime', 'Soundcheck.mov')).toBe('video');
    expect(chatFileKind('image/jpeg', 'Stage.jpg')).toBe('image');
  });

  it('refuses what it cannot show or that a browser would run', () => {
    expect(chatFileKind('application/zip', 'Stems.zip')).toBeNull();
    expect(chatFileKind('text/html', 'page.html')).toBeNull();
    expect(chatFileKind('image/svg+xml', 'logo.svg')).toBeNull();
    expect(chatFileKind('', 'setup.exe')).toBeNull();
    // Another name for a type the chat takes: its extension decides (review of #726).
    expect(chatFileKind('audio/wave', 'Take 2.wav')).toBe('audio');
    expect(chatFileKind('image/heif', 'Stage.heic')).toBe('image');
    expect(checkChatFile(file('Take 2.wav', 10, 'audio/vnd.wave'))).toEqual({ ok: true, kind: 'audio', mime: 'audio/wav' });
    expect(checkChatFile(file('Stems.zip', 10, 'application/zip'))).toEqual({ ok: false, reason: 'type' });
  });

  it('documents up to 5 MB, audio and video up to 25 MB', () => {
    expect(DOCUMENT_LIMIT).toBe(5 * MB);
    expect(MEDIA_LIMIT).toBe(25 * MB);
    expect(checkChatFile(file('Rider.pdf', 5 * MB, 'application/pdf'))).toMatchObject({ ok: true, kind: 'pdf' });
    expect(checkChatFile(file('Rider.pdf', 5 * MB + 1, 'application/pdf'))).toMatchObject({ ok: false, reason: 'too-big', limit: 5 * MB });
    expect(checkChatFile(file('Intro idea.mp3', 20 * MB, 'audio/mpeg'))).toMatchObject({ ok: true, kind: 'audio' });
    expect(checkChatFile(file('Soundcheck.mp4', 26 * MB, 'video/mp4'))).toMatchObject({ ok: false, reason: 'too-big', limit: 25 * MB });
    expect(checkChatFile(file('Empty.pdf', 0, 'application/pdf'))).toEqual({ ok: false, reason: 'empty' });
  });

  it('gives the type the server expects when the phone gives none', () => {
    expect(checkChatFile(file('Stage plan.pptx', MB, ''))).toMatchObject({
      ok: true,
      mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    });
    expect(checkChatFile(file('Voice memo.m4a', MB, ''))).toMatchObject({ ok: true, mime: 'audio/mp4' });
  });

  it('the picker offers the same kinds', () => {
    for (const ext of ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', 'audio/*', 'video/*']) {
      expect(CHAT_FILE_ACCEPT.split(',')).toContain(ext);
    }
  });

  it('stores it in the chat, in the sender’s folder, without the name in the path', () => {
    const p = chatFilePath('chat-1', 'user-1', 'Stage plan (final).pptx', 'abc');
    expect(p).toBe('chat-1/user-1/abc.pptx');
  });
});

describe('sizes as people read them (225)', () => {
  it('"8 MB", "1.2 MB", "640 KB"', () => {
    expect(formatFileSize(8 * MB)).toBe('8 MB');
    expect(formatFileSize(5 * MB)).toBe('5 MB');
    expect(formatFileSize(1.2 * MB)).toBe('1.2 MB');
    expect(formatFileSize(3.84 * MB)).toBe('3.8 MB');
    expect(formatFileSize(640 * 1024)).toBe('640 KB');
    expect(formatFileSize(300)).toBe('1 KB');
  });

  it('in the reader’s numbers', () => {
    expect(formatFileSize(1.2 * MB, 'it-IT')).toBe('1,2 MB');
  });
});

describe('links in a message (223)', () => {
  it('an https link becomes a link; the words around it stay words', () => {
    expect(linkParts('Rider: https://dropbox.com/s/rider.pdf, thanks')).toEqual([
      { text: 'Rider: ' },
      { text: 'https://dropbox.com/s/rider.pdf', href: 'https://dropbox.com/s/rider.pdf' },
      { text: ', thanks' },
    ]);
  });

  it('a link at the end of a sentence leaves its period out', () => {
    expect(linkParts('See https://www.ultimate-guitar.com/tab/123.')).toEqual([
      { text: 'See ' },
      { text: 'https://www.ultimate-guitar.com/tab/123', href: 'https://www.ultimate-guitar.com/tab/123' },
      { text: '.' },
    ]);
  });

  it('keeps balanced parentheses, drops a closing one that wraps the link', () => {
    expect(linkParts('(https://en.wikipedia.org/wiki/Take_Five_(song))')).toEqual([
      { text: '(' },
      { text: 'https://en.wikipedia.org/wiki/Take_Five_(song)', href: 'https://en.wikipedia.org/wiki/Take_Five_(song)' },
      { text: ')' },
    ]);
  });

  it('only web links (https, http, www.): no javascript:, no data:, no bare words', () => {
    const not = 'javascript:alert(1), data:text/html,hi and example.com or me@www.example.com';
    expect(linkParts(not)).toEqual([{ text: not }]);
    expect(linkParts('http://old.example.com')[0]).toMatchObject({ href: 'http://old.example.com' });
    expect(linkParts('Map: www.example.com/a.')).toEqual([{ text: 'Map: ' }, { text: 'www.example.com/a', href: 'https://www.example.com/a' }, { text: '.' }]);
    expect(linkParts('https://www.example.com')).toEqual([{ text: 'https://www.example.com', href: 'https://www.example.com' }]);
  });

  it('plain text is one part', () => {
    expect(linkParts('Load-in at 5 PM')).toEqual([{ text: 'Load-in at 5 PM' }]);
  });
});

describe('chatFileName', () => {
  it('keeps a name up to 200 characters, cuts a longer one and keeps its extension', () => {
    expect(chatFileName('Rider.pdf')).toBe('Rider.pdf');
    const long = `${'a'.repeat(300)}.pptx`;
    const cut = chatFileName(long);
    expect(Array.from(cut)).toHaveLength(200);
    expect(cut.endsWith('….pptx')).toBe(true);
  });
});

describe('formatOverLimit', () => {
  it('a size just over the limit reads over it', () => {
    expect(formatOverLimit(5 * 1024 * 1024 + 1, 5 * 1024 * 1024, 'en-US')).toBe('5.1 MB');
    expect(formatOverLimit(8 * 1024 * 1024, 5 * 1024 * 1024, 'en-US')).toBe('8 MB');
  });
});

describe('chatFileSaveName (review of #726)', () => {
  it('keeps a name that matches what the file is', () => {
    expect(chatFileSaveName('Rider.pdf', 'application/pdf')).toBe('Rider.pdf');
    expect(chatFileSaveName('Take 2.WAV', 'audio/wav')).toBe('Take 2.WAV');
  });
  it('never saves a file under an extension it is not', () => {
    expect(chatFileSaveName('Setlist.html', 'text/plain')).toBe('Setlist.txt');
    expect(chatFileSaveName('Rider.exe', 'application/pdf')).toBe('Rider.pdf');
    expect(chatFileSaveName('Rider', 'application/pdf')).toBe('Rider.pdf');
  });
});

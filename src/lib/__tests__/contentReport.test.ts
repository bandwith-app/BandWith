// The email to us about a report (314): what, why, where; never from whom.
import { describe, expect, it } from 'vitest';
import { CONTENT_REPORT_COLUMNS, contentReportEmail, reportInbox, type ContentReportRow } from '../../../supabase/functions/_shared/content-report';
import sendEmail from '../../../supabase/functions/send-email/index.ts?raw';

const row: ContentReportRow = {
  id: '3f2b8c1e-1d2a-4b5c-9e8f-0a1b2c3d4e5f',
  created_at: '2026-12-23T20:05:00Z',
  kind: 'message',
  reason: 'harassment',
  note: 'Second time this week',
  content: 'I know where you park <b>',
  file_name: null,
  written_at: '2026-12-23T19:00:00Z',
  content_id: '11111111-1d2a-4b5c-9e8f-0a1b2c3d4e5f',
  reported_id: '22222222-1d2a-4b5c-9e8f-0a1b2c3d4e5f',
  reported_name: 'Jonah P.',
  band_id: '33333333-1d2a-4b5c-9e8f-0a1b2c3d4e5f',
  chat_id: null,
  also_blocked: true,
  came_from: null,
  emailed_at: null,
  revision: 1,
};

describe('the email about a report', () => {
  it('says what, why and by when, in New York time', () => {
    const { subject, text } = contentReportEmail(row);
    expect(subject).toBe('Report: Harassment or threats (chat message)');
    expect(text).toContain('I know where you park <b>');
    expect(text).toContain('Their note: Second time this week');
    expect(text).toContain('Reported person: Jonah P.');
    expect(text).toContain('Reported: Dec 23, 2026, 3:05 PM ET. We promised to look at it by Dec 24, 2026, 3:05 PM ET.');
    expect(text).toContain(`Report ${row.id}`);
    expect(text).not.toMatch(/null|undefined|\n\n\n/);
    expect(text).not.toContain('changed the report');
    expect(contentReportEmail({ ...row, revision: 2 }).text).toContain('They changed the report after sending it');
  });

  it('a block on its own says so, with where and no message', () => {
    const { subject, text } = contentReportEmail({ ...row, kind: 'person', reason: 'block', note: null, content: null, written_at: null, came_from: 'card' });
    expect(subject).toBe('A person was blocked');
    expect(text).toContain("Somebody blocked a person. They didn't report anything: no message comes with it.\n\nBlocked person: Jonah P.\nFrom: their card in a band\n\nBlocked: Dec 23, 2026, 3:05 PM ET. We promised to look at it by Dec 24, 2026, 3:05 PM ET.\nDon't tell the band, or the person, that somebody blocked them.");
    expect(text).not.toMatch(/null|undefined|\n\n\n|What it says|Why:|They also blocked|reported/);
  });

  it('never reads who reported it', () => {
    expect(CONTENT_REPORT_COLUMNS).not.toMatch(/reporter/);
    const fn = sendEmail.slice(sendEmail.indexOf('async function sendContentReport'), sendEmail.indexOf('serve(async (req)'));
    expect(fn).toContain('select(CONTENT_REPORT_COLUMNS)');
    expect(fn).not.toMatch(/reporter/);
  });

  it('a person or a file with nothing written has no empty lines', () => {
    const { text } = contentReportEmail({ ...row, kind: 'person', note: null, content: null, written_at: null, band_id: null, also_blocked: false });
    expect(text).not.toContain('What it says');
    expect(text).not.toMatch(/null|undefined|\n\n\n/);
  });

  it('goes only to our inbox, and only when the database asks', () => {
    expect(reportInbox('BandWith <ciao@bandwith.fun>')).toBe('ciao@bandwith.fun');
    expect(reportInbox('ciao@bandwith.fun')).toBe('ciao@bandwith.fun');
    expect(reportInbox(undefined)).toBe('ciao@bandwith.fun');
    expect(reportInbox('not an address')).toBe('ciao@bandwith.fun');
    expect(sendEmail).toMatch(/=== "content_report"\) \{\s*if \(!dispatchSecret\) throw new HttpError\(403/);
  });
});

/**
 * Song editor redesign (12-15): the shared Key, Duration and BPM controls.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { KeyField } from '../KeyField';
import { DurationField } from '../DurationField';
import { BpmField } from '../BpmField';

afterEach(cleanup);

describe('KeyField', () => {
  it('offers sharps and flats, major and minor, shown as written', () => {
    render(<KeyField label="Key" value="" onChange={() => {}} />);
    const select = screen.getByLabelText('Key') as HTMLSelectElement;
    const texts = Array.from(select.options).map((o) => o.text);
    expect(texts).toEqual(expect.arrayContaining(['Bb', 'A#', 'Gb', 'F#', 'Dm', 'Bbm', 'C#m', 'Dbm']));
    expect(select.options.length).toBe(1 + 17 * 2);
  });
  it('shows "C maj" as C, keeps "A#" as A#, and an unusual key as it is', () => {
    const { rerender } = render(<KeyField label="Key" value="C maj" onChange={() => {}} />);
    const select = () => screen.getByLabelText('Key') as HTMLSelectElement;
    expect(select().value).toBe('C');
    rerender(<KeyField label="Key" value="A#" onChange={() => {}} />);
    expect(select().value).toBe('A#');
    rerender(<KeyField label="Key" value="C7" onChange={() => {}} />);
    expect(select().value).toBe('C7');
  });
  it('picks a key', () => {
    const onChange = vi.fn();
    render(<KeyField label="Key" value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'Ebm' } });
    expect(onChange).toHaveBeenCalledWith('Ebm');
  });
});

describe('DurationField', () => {
  it('reads "330" as 3:30, not 330 seconds, and tidies it on blur', () => {
    const onChange = vi.fn();
    render(<DurationField label="Duration" seconds={undefined} onChange={onChange} />);
    const box = screen.getByLabelText('Duration') as HTMLInputElement;
    fireEvent.change(box, { target: { value: '330' } });
    expect(onChange).toHaveBeenLastCalledWith(210);
    fireEvent.blur(box);
    expect(box.value).toBe('3:30');
  });
  it('reads "3:30" typed with a colon', () => {
    const onChange = vi.fn();
    render(<DurationField label="Duration" seconds={undefined} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '4:05' } });
    expect(onChange).toHaveBeenLastCalledWith(245);
  });
  it('says so when the seconds are over 59', () => {
    const onChange = vi.fn();
    render(<DurationField label="Duration" seconds={undefined} onChange={onChange} />);
    const box = screen.getByLabelText('Duration');
    fireEvent.change(box, { target: { value: '3:75' } });
    fireEvent.blur(box);
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    expect(screen.getByRole('alert').textContent).toMatch(/3:30/);
  });
  it('a wrong length never erases the one the song had (Codex audit 12-17, 03 #7)', () => {
    const onChange = vi.fn();
    render(<DurationField label="Duration" seconds={210} onChange={onChange} />);
    const box = screen.getByLabelText('Duration') as HTMLInputElement;
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '3:7' } });
    fireEvent.change(box, { target: { value: '3:75' } });
    fireEvent.blur(box);
    expect(onChange).not.toHaveBeenCalledWith(undefined);
    expect(onChange).toHaveBeenLastCalledWith(210);
    expect(box.value).toBe('3:30');
    expect(screen.getByRole('alert').textContent).toMatch(/3:30/);
  });
  it('shows a length set from outside (a catalogue pick)', () => {
    const { rerender } = render(<DurationField label="Duration" seconds={undefined} onChange={() => {}} />);
    rerender(<DurationField label="Duration" seconds={185} onChange={() => {}} />);
    expect((screen.getByLabelText('Duration') as HTMLInputElement).value).toBe('3:05');
  });
});

describe('BpmField', () => {
  it('halves and doubles the tempo', () => {
    const onChange = vi.fn();
    render(<BpmField value="120" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Half tempo' }));
    expect(onChange).toHaveBeenLastCalledWith('60');
    fireEvent.click(screen.getByRole('button', { name: 'Double tempo' }));
    expect(onChange).toHaveBeenLastCalledWith('240');
  });
  it('has Tap, and no ÷2 / ×2 without a tempo', () => {
    render(<BpmField value="" onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Tap the tempo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Half tempo' })).toBeNull();
  });
  it('keeps digits only', () => {
    const onChange = vi.fn();
    render(<BpmField value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('BPM'), { target: { value: '9a6' } });
    expect(onChange).toHaveBeenLastCalledWith('96');
  });
});

// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useBackOnline } from '../useBackOnline';

afterEach(cleanup);
const back = () => act(() => { window.dispatchEvent(new Event('online')); });
const useIt = (again: () => void) => renderHook(({ when }) => useBackOnline(again, when), { initialProps: { when: false } }); // eslint-disable-line

it('reads again when the signal is back, only while something is missing', () => {
  const again = vi.fn();
  const { rerender } = useIt(again);
  rerender({ when: true });
  expect(again).not.toHaveBeenCalled();
  back();
  expect(again).toHaveBeenCalledTimes(1);
  rerender({ when: false });
  back();
  expect(again).toHaveBeenCalledTimes(1);
});

it('back just before the failed read lands: asked again once, not for ever', () => {
  const again = vi.fn();
  const { rerender } = useIt(again);
  back();
  rerender({ when: true });
  expect(again).toHaveBeenCalledTimes(1);
  rerender({ when: true });
  rerender({ when: false });
  rerender({ when: true });
  expect(again).toHaveBeenCalledTimes(1);
});

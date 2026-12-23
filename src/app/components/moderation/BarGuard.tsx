import React from 'react';
import { createPortal } from 'react-dom';

/**
 * A sheet's shade ends at the docked nav of a tablet (tablet.css) and at an
 * open Duo's other column, which stay live: a tap there changed page and left
 * the question on top of it. Over the whole window, just under the shade: that
 * tap closes the sheet, as the shade does. (A Duo's rail, z 190, is above it.)
 */
export const BarGuard: React.FC<{ open: boolean; onClose: () => void; zIndex: number }> = ({ open, onClose, zIndex }) =>
  open && typeof document !== 'undefined'
    ? // Not `inset-0`: the shades' rules would end this one there too.
      createPortal(<div data-bar-guard aria-hidden className="fixed inset-x-0 inset-y-0" style={{ zIndex }} onClick={onClose} />, document.body)
    : null;

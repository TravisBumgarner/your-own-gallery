import { useEffect, useRef } from 'react';

// Everything open that Escape can close, in the order it was opened.
const open: (() => void)[] = [];

function handleKey(e: KeyboardEvent) {
  const close = open.at(-1);
  if (e.key !== 'Escape' || e.isComposing || !close) return;
  // One press closes one thing, so nothing underneath sees it.
  e.stopPropagation();
  close();
}

/** While `active`, Escape calls `onClose`. The most recently opened goes first. */
export function useEscape(active: boolean, onClose: () => void) {
  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!active) return;
    const close = () => latest.current();
    if (open.length === 0) window.addEventListener('keydown', handleKey, true);
    open.push(close);
    return () => {
      open.splice(open.indexOf(close), 1);
      if (open.length === 0) {
        window.removeEventListener('keydown', handleKey, true);
      }
    };
  }, [active]);
}

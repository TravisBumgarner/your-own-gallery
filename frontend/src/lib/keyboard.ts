import { useEffect, useState } from 'react';

/**
 * How much of the bottom of the screen the on-screen keyboard covers, in px
 * (0 when it is closed). The phone's filter panel lifts itself by this much so its
 * search box and first results stay visible while typing.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    // Mobile browsers don't resize the page for the keyboard; the visual
    // viewport is the part of it still showing.
    const viewport =
      typeof window === 'undefined' ? null : window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      setInset(covered > 80 ? Math.round(covered) : 0);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);

  return inset;
}

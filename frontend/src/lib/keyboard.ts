import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * How much of the bottom of the screen the on-screen keyboard covers, in px
 * (0 when it is closed). A bottom sheet lifts itself by this much so its
 * search box and first results stay visible while typing.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    if (Platform.OS === 'web') {
      // Mobile browsers don't resize the page for the keyboard; the visual
      // viewport is the part of it still showing.
      const viewport =
        typeof window === 'undefined' ? null : window.visualViewport;
      if (!viewport) return;
      const update = () => {
        const covered =
          window.innerHeight - viewport.height - viewport.offsetTop;
        setInset(covered > 80 ? Math.round(covered) : 0);
      };
      update();
      viewport.addEventListener('resize', update);
      viewport.addEventListener('scroll', update);
      return () => {
        viewport.removeEventListener('resize', update);
        viewport.removeEventListener('scroll', update);
      };
    }

    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (event) => setInset(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setInset(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return inset;
}

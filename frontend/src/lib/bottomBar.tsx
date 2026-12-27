import type { MaterialIcons } from '@expo/vector-icons';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from 'react';

/** One left-side action in the shared bottom bar (screen-specific). */
export interface BottomBarItem {
  key: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  label: string;
  active?: boolean;
  onPress: () => void;
  /**
   * `wide` draws the item as a search-box-shaped button that fills the spare
   * width, showing its label inside. Used for the phone bar's main action.
   */
  variant?: 'wide';
  /** A small count shown on the button, e.g. how many filters are on. */
  badge?: number;
  /**
   * Wide items only: shows an X inside the button that calls this, for
   * clearing what the button is displaying (the current search).
   */
  onClear?: () => void;
}

/** What a screen can ask of the bar besides its left-side items. */
export interface BottomBarOptions {
  /** Hide the bar, e.g. while a bottom sheet covers where it sits. */
  hidden?: boolean;
  /** Adds a Settings entry to the menu that opens this screen's settings. */
  onOpenSettings?: () => void;
}

interface BottomBarContextValue {
  items: BottomBarItem[];
  setItems: (items: BottomBarItem[]) => void;
  options: BottomBarOptions;
  setOptions: (options: BottomBarOptions) => void;
}

const NO_OPTIONS: BottomBarOptions = {};

const BottomBarContext = createContext<BottomBarContextValue | null>(null);

// The bar itself lives once in the root layout so the menu button never
// remounts on navigation; only its left-side items change per screen. Screens
// publish those items through this provider.
export function BottomBarProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<BottomBarItem[]>([]);
  const [options, setOptions] = useState<BottomBarOptions>(NO_OPTIONS);
  return (
    <BottomBarContext.Provider value={{ items, setItems, options, setOptions }}>
      {children}
    </BottomBarContext.Provider>
  );
}

/** Read the active screen's bar items (used by the bar host). */
export function useBottomBarItems(): BottomBarItem[] {
  return useContext(BottomBarContext)?.items ?? [];
}

/**
 * Publish this screen's left-side bar actions. Pass a memoized array so the
 * effect only re-runs when the items actually change. There is deliberately no
 * unmount cleanup: the next screen overwrites the list, so the bar never blanks
 * mid-transition — the menu button stays put and nothing flashes.
 */
export function useSetBottomBarItems(items: BottomBarItem[]) {
  const setItems = useContext(BottomBarContext)?.setItems;
  useEffect(() => {
    setItems?.(items);
  }, [items, setItems]);
}

/** Read the active screen's bar options (used by the bar host). */
export function useBottomBarOptions(): BottomBarOptions {
  return useContext(BottomBarContext)?.options ?? NO_OPTIONS;
}

/**
 * Publish this screen's bar options. Pass a memoized object. Unlike the
 * items, these are cleared when the screen goes away, so one screen's hidden
 * bar or Settings entry never leaks onto the next.
 */
export function useSetBottomBarOptions(options: BottomBarOptions) {
  const setOptions = useContext(BottomBarContext)?.setOptions;
  useEffect(() => {
    setOptions?.(options);
    return () => setOptions?.(NO_OPTIONS);
  }, [options, setOptions]);
}

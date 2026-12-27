# Frontend audit — mobile, "find a photo fast"

Read from code, not from a running device. Paths are under `frontend/src/`.

## Verdict

The problem is structure, not polish. Finding a photo on a phone is split across five full-screen modals that each hide the grid, and almost every control inside them is half the size a thumb needs.

## 1. Structure (the big ones)

1. **Every tool hides the results.** Under 600px each panel is a full-screen modal (`components/SlidePanel.tsx:126`). Filters apply live, but behind the modal: change, close, look, reopen, repeat. The modal also covers the bottom bar, so going from Search to Filters means closing first.
2. **No result count anywhere.** Not on the grid, the chips, or the panels. You cannot tell whether a filter narrowed to 12 photos or 12,000 without closing and scrolling.
3. **Five tools plus a menu in one 350px bar** (`app/index.tsx:475-514`, `components/BottomBar.tsx:17`). Search and Filters overlap: picking a search suggestion sets the same people/dogs/keyword/camera filters. Settings holds a prime thumb slot. Sort is a whole screen for six rows and two buttons.
4. **Search closes after one pick on mobile** (`app/index.tsx:470`). "Alice + the dog + beach" is three rounds of open, type, pick.
5. **Enter always runs AI search** (`components/SearchPanel.tsx:365-376`). Plain filename search is only reachable by tapping a "file" suggestion. Nothing on screen says which kind of search you are about to run.
6. **The most useful filters are last.** Default order is media type, rating, label, aspect ratio, orientation, camera, lens, two date pickers, ISO, aperture, then keywords, people, dogs (`lib/settings.ts:28-43`), and all 14 start expanded (`lib/settings.ts:157`). People is several screens of scrolling down.
7. **No way to jump through time in the grid.** No date scrubber or year jump; reaching an old photo is infinite scroll at 100 per page, or a year → month → day drill-down inside the filter modal.
8. **Filters vanish on reload.** State lives only in `useState` (`app/index.tsx:112`); nothing is saved or put in the URL.

## 2. Tap targets and type (44px is the floor)

| Control | Size now | Where |
|---|---|---|
| Search suggestion / recent row | 28px tall, 12px text | `components/SearchPanel.tsx:682-698` |
| Filter chips (all sections) | ~24px tall, 12px text | `components/FilterPanel.tsx:1362-1368` |
| Active filter chips | ~24px tall, 12px text | `components/ActiveFilterChips.tsx:347-359` |
| Bottom bar buttons | ~34px tall, 10px caption | `components/BottomBar.tsx:225-234` |
| "Open full list" button | 22px, 14px glyph | `components/FilterPanel.tsx:1348-1353` |
| Clear-section badge | 18px | `components/FilterPanel.tsx:1341-1347` |
| Calendar year/month select | 22px | `components/FilterPanel.tsx:1398-1403` |
| Calendar day photo count | 8px text | `components/FilterPanel.tsx:1426-1429` |
| Range slider thumbs | 18px | `components/RangeSlider.tsx:21` |
| Folder rows / chevron | ~28px row, 20px chevron | `components/FolderTree.tsx:234-246` |
| Panel close button | 32px | `components/SlidePanel.tsx:186-191` |
| Grid section headers | 28px, 12px text | `components/PhotoGrid.tsx:341-359` |
| Expand all / Collapse all | 10px text | `components/FilterPanel.tsx:1335-1340` |

Root cause: `FONT_SIZES.TINY` (10) and `SMALL` (12) carry nearly all interactive text, and spacing jumps 4 → 10 → 20 (`styles/styleConsts.ts`).

## 3. Per-area findings

**Search panel**
- Empty state is one long list of every person, dog, keyword, camera and recent file at 28px rows (`SearchPanel.tsx:581-606`). No sections to jump between, no counts.
- Autofocus raises the keyboard over half of that list (`SearchPanel.tsx:139-142`).
- Input sits at the top of the screen; the bar that opened it is at the bottom.
- Suggestions need 2 characters and a 300ms wait (`SearchPanel.tsx:193-232`).
- Failed lookups and zero matches both show nothing (`SearchPanel.tsx:187`, `:230`).

**Filter panel**
- Long chip lists sit in a 160px scroll box inside the scrolling panel (`FilterPanel.tsx:848`, `:1359`). On a phone the inner box traps the scroll.
- No text search in People or Keywords, nor in the full-list dialog (`FilterListModal.tsx`), which is also a modal on top of a modal.
- The clear badge shows a filter icon and only turns into an X on hover (`FilterPanel.tsx:652-687`). On touch it is an unlabeled icon that deletes the section's filter.
- "Date range" and "Calendar" are two date filters that silently wipe each other (`FilterPanel.tsx:434-466`).
- Slider drags refetch the grid on every step, with no debounce (`RangeSlider.tsx:101-111`), and fight the panel's vertical scroll.
- "Reset" sits beside the close button and fires with no confirm or undo (`app/index.tsx:530-543`).
- Opening the panel refetches people, dogs and meta every time (`FilterPanel.tsx:180-233`); Folders refetches meta too.

**Active filter chips**
- One horizontally scrolling row; anything past the screen edge is invisible (`ActiveFilterChips.tsx:276-288`).
- The whole chip is the delete target, with no undo. A stray tap while scrolling removes a filter.
- Unlabeled values: rating shows as "4", lens as bare text, months as "2024-06" (`ActiveFilterChips.tsx:30-220`).
- "Clear all" exists only on the zero-results screen (`app/index.tsx:628-648`).

**Sort**
- Stays open after a pick on mobile, so a one-tap choice costs three taps.

**Folders**
- Expand chevron (20px) and select label sit side by side in a 28px row; mis-taps select and close the panel (`FolderTree.tsx:158-231`).
- No search, no photo counts.

**Grid**
- Phone default is 2 columns (`lib/settings.ts:51-56`): few photos per screen for scanning. Pinch changes one step per gesture.
- The floating bar covers the last row; the list has no bottom padding (`PhotoGrid.tsx:292-322`).

## 4. Fix order

1. One bottom sheet for search + filters over a visible grid, with a live "Show N photos" button. Removes items 1-4 above.
2. Raise every target in the table to 44px and interactive text to 15-16px.
3. Reorder filters: people, dogs, keywords, date first; collapse the rest by default; merge the two date filters.
4. Add text search to long lists; replace the nested 160px scroll boxes.
5. Move Sort into the grid header and Settings into the menu; bar becomes Search, Folders, Menu.
6. Result count in the chip bar, plus an always-present "Clear all".
7. Date scrubber on the grid.
8. Persist filters across reloads.

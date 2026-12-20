# Clean nav

The `collection-edit-clean` design plus navigation into the existing Pack screen. Everything not listed here is as in `../collection-edit-clean/SPEC.md`.

## Row rule (everywhere)
- **The circle on the left selects. The text opens.**
- Each row is two real buttons: "Select <name>" (checkbox) and "View cards in <name>" (or expand for cycles).

## Row anatomy
- Pack icons as in `clean`, placed between the left circle and the name. Cycles get no icon; their expand chevron sits in the icon column, as in `clean`. Packs inside a cycle have no extra indent: circle, icon and name line up with the cycle's circle, chevron and name; the tint marks them as children. The prototype shows a placeholder glyph instead of the real pack icons.

## Row types
- **Pack / single product** (Core Set (2026), Revised Core Set (2021), packs inside a cycle): left circle toggles; the name plus a trailing "›" opens the Pack screen.
- **Cycle**: left circle = select / clear the current release only (Campaign + Investigator Expansion; dash when partly selected; original release packs are selected individually, as in `clean`); the chevron, the name and the "n of m" expand/collapse it.
  - Expanded: the current-release packs as pack rows, the collapsible "Original release · YEAR" row (as in `clean`; when open, its packs follow as pack rows), then a "View all cards in <cycle>" link row (opens a cycle-wide card list).
- **Core Set (2016)**: no subtitle or detail text; left circle = owned; the name opens the `core` pack; the "2×" chip (only when owned) toggles `core`; a trailing "›" also opens the pack.

## Navigation
- Pack rows push the existing `Pack` screen (`navigate('Pack', { pack_code, pack_name })`). In the prototype it is a mock screen with the pack name and placeholder rows.
- "View all cards in <cycle>" needs a cycle-level card list. Today's `Pack` screen takes one `pack_code`. It needs either a cycle variant or a `baseQuery` for the cycle's packs.
- Draft mode: same layout. With "Use my collection" on, the circles are read-only but opening packs still works.

## State mapping
- Same as `clean`. Navigation doesn't change state.

## Edge cases
- Searching or filtering auto-expands matching cycles; "View all cards" still shows in an expanded cycle.
- Back from the Pack screen returns to the same scroll position and expanded state, including open "Original release" sections (the prototype keeps all of it).

## Accessibility
- The select buttons have a 50 px wide touch target over the full row height; nav buttons fill the rest of the row.
- The prototype's tri-state uses `role="checkbox"` with `aria-checked="mixed"`.
- In the app: the circle is `ArkhamSwitch` with the `mixed` prop; it keeps its `switch` role and reports `accessibilityState.checked = 'mixed'` (see [IMPLEMENTATION.md](../IMPLEMENTATION.md#newchanged-components)).

## Open questions
- Is a cycle-wide card list worth building, or should "View all cards" be dropped for now?
- Two "›" targets on the Core Set row (name and chevron) are redundant; is the trailing one needed when the chip is shown?

## Typography
- The prototype uses system fonts and pixel sizes. The app uses the `typography` styles from `StyleContext` (Alegreya, `fontScale`), as today's screen does; see the mapping in [IMPLEMENTATION.md](../IMPLEMENTATION.md#typography).

# Clean

A calmer visual design of the product-first structure. A tap anywhere on a row selects; there is no navigation into the pack screen (see `collection-edit-clean-nav` for that).

## Goal
- Fewer competing elements, a consistent row anatomy, and core handling that matches the data model.

## Screen anatomy
- Nav title: "Edit Collection" (collection mode, as today) / "Choose Packs" (draft mode).
- Collection mode top: segmented "My collection | All cards", then a summary line ("Only cards from what you own are shown · n of m packs").
  - "All cards": the list is hidden and a note explains that the collection is kept.
- Draft mode top: a card with an iOS-style switch "Use my collection" (+ description); when on, an "Edit collection" link below it pushes collection mode.
- Search field + one "Owned" (draft: "Selected") filter pill. Search field, pill and segmented control are all 40 pt high.
- Per chapter: a section header (today's `CardSectionHeader` style: larger, accent colour, not uppercase), then one rounded card holding its rows, separated by hairlines.
- After the chapters, fan-made content: one section per fan cycle ("Non-canon Content", "Fan-made Campaigns", "Fan-made Scenarios", "Fan-made Investigators", from `cycleName`), one row per pack. Only in collection mode; draft mode leaves fan content out (as today). The prototype shows a few mocked fan packs.
- Rows for a single pack or product start with its pack icon (`EncounterIcon`, as today, in the primary text colour): 24 pt on top-level rows (as today's `PackRow`), 20 pt on packs inside a cycle. Core Set (2016) uses `core`.
- Expandable cycles get no icon, so there's no "which pack's icon" choice; their expand chevron sits in the icon column, so all names line up.
- Every selectable single row has an icon, including draft mode's one-row campaign cycles (they write one code, the cycle's lead pack, e.g. `dwl`, and use its icon).
- Packs inside a cycle put their icon in the same column as the cycle's chevron, so their names line up with the cycle's name; the tint and the smaller icon mark them as children. Their names are the same size as top-level names.
  - The prototype shows a placeholder glyph (a diamond) for every row instead of the real pack icons.

## Row types
- Every circle in the prototype stands for the app's `ArkhamSwitch`; the dash for a partly selected cycle is its `mixed` prop (see [IMPLEMENTATION.md](../IMPLEMENTATION.md#newchanged-components)).
- **Single pack/product** (Core Set (2026), Revised Core Set (2021)): the whole row is a checkbox.
- **Cycle**: the chevron (in the icon column), the name and "n of m" (or "m packs") open/close it; the circle on the right selects or clears the current release (Campaign Expansion + Investigator Expansion), with a dash when partly selected. Cycles without a reprint (Return to…, Investigator Starter Decks) select all their packs.
  - Expanded: the current-release packs (no sub-heading), indented on a light tint. Pack names are shortened ("Campaign Expansion").
  - Below them, for cycles with a reprint (e.g. The Dunwich Legacy, The Path to Carcosa): a collapsible "Original release · YEAR" row with "n of m" (or "m packs") and a chevron. It replaces today's "Show original release packs" button.
    - Hidden by default; shown by default if any of its packs is selected (as today).
    - Tapping it shows or hides the packs. That choice wins over the default until the screen is left (the prototype resets it on "Reset state").
    - While searching or filtering it is always open and can't be closed.
- **Core Set (2016)** (original): the row or circle toggles owned; when owned, a "2×" chip toggles the second copy. No subtitle or detail text, in any state.

## State mapping (Redux)
- Collection mode writes `in_collection`; draft mode writes `draft`; in draft mode with "Use my collection" on, the view reads `in_collection` and is read-only (as `getDraftPacks` does).
- Core Set owned ⇔ `no_core !== true`. Turning it off sets `no_core: true, core: false`.
- "2×" ⇔ `core: true` (only reachable while owned).
- Revised Core Set ⇔ `rcore`, independent of the above. Both can be owned at the same time; no warning.
- Core Set (2026) ⇔ `core_2026` (Chapter 2, its own row).
- Cycle select-all sets only the current-release packs (Campaign Expansion + Investigator Expansion) in collection mode, or the lead pack in draft mode. Original release packs are never changed by it; they are selected one by one.
- The cycle's "n of m" and its circle state count the current release only. The "Original release" row has its own "n of m".
- "My collection / All cards" ⇔ `ignore_collection`; "Use my collection" ⇔ `!draftSeparatePacks`.

## Edge cases
- Search: matches a cycle name (shows all its packs) or a pack name (shows only matching packs); matching cycles open automatically while searching/filtering.
- The "Owned" filter hides unowned packs and the Core Set row if not owned.
- Empty result: "No packs match."
- The summary counts Core Set as one pack; the second copy doesn't add to the count.

## Copy changes (new translation strings)
- "My collection", "All cards", "Only cards from what you own are shown · %d of %d packs", the "All cards" note text.
- "Use my collection", "Drafting from the packs you own", "Choose packs for this draft below", "Edit collection".
- "Search", "Owned", "Selected", "%d of %d", "%d packs", "Original release · %s", "Original release" (no year known), "Core Set (2016)", "Revised Core Set (2021)", "2×", "No packs match.", "Fan-Made" (fan cycle without a known name).
- Accessibility labels: "Search packs and cycles", "Clear search", "Select all of %s", "Own the Core Set", "Second copy of the Core Set".

## Open questions
- No way to open a pack's card list from this screen (today you can). It's solved in `clean-nav`.
- Is "Use my collection" OK as a rename of "Draft from card collection"?

## Typography
- The prototype uses system fonts and pixel sizes. The app uses the `typography` styles from `StyleContext` (Alegreya, `fontScale`), as today's screen does; see the mapping in [IMPLEMENTATION.md](../IMPLEMENTATION.md#typography).

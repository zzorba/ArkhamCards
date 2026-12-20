# Implementation notes: Collection edit redesign

For building `collection-edit-clean-nav` (or `collection-edit-clean`) in the app. Written from a read of the current code; verify before relying on it.

## Files involved
- `src/components/settings/CollectionEditView.tsx`: the screen; the header (show all / draft from collection) and mode switching.
- `src/components/core/PackListComponent/index.tsx`: builds the sections (chapters via `getPackChapter`, cycles via `cycleName`, reprints via `SPECIAL_PACKS`, `cyclesOnly` for draft).
- `src/components/core/PackListComponent/PackRow.tsx`: row with a pack icon, `navigate('Pack')` on press, `ArkhamSwitch`, and the "Mark entire cycle?" `Alert`.
- `src/components/deck/controls/DeckCheckboxButton.tsx`, `src/components/core/ArkhamSwitch.tsx`: the current toggles.
- `src/components/settings/PackCardsView.tsx`: the `Pack` screen. Props are `pack_code`, `pack_name`, `baseQuery`.
- `src/reducers/index.ts` → `getDraftPacks`: reads `in_collection` when `!draftSeparatePacks`, else `draft`.
- `src/app_constants.ts`: `SPECIAL_PACKS` (reprint products), `cycleName`, `POOL_CORE_PACKS`, `POOL_CORE_CH2_PACKS = ['core_2026']`.
- `PackListComponent` is also used elsewhere. Check its other callers before changing it, or build a new component for this screen.

## Data
- The real reprint codes are `dwlp`/`dwlc`, `ptcp`/`ptcc`, `tfap`/`tfac`, `tcup`/`tcuc`, `tdep`/`tdec`, `ticp`/`ticc`, … (`SPECIAL_PACKS`).
  The prototype's `dwli`/`ptci` are made up. "Current release" = a cycle's `SPECIAL_PACKS` entries; "Original release" = its packs from the DB.
- Release year for "Original release · YEAR": take it from the pack's `available` date, if the `Pack` type has it. Otherwise drop the year.
- The core codes are `core` (2nd copy), `no_core` (virtual, inverted owned flag), `rcore`, and `core_2026` (Chapter 2).
  `core_ch2` also appears in the deck card pool code: check whether it matters for the collection.
- Many screens check `pack_code === 'core' && !in_collection.no_core`, so keep the `no_core` semantics; don't migrate.

## New/changed components
- **Grouped card container**: rounded section with hairline separators (could be a styled `View`; check `@styles/space` and `StyleContext` colors).
- **Tri-state check**: use the app's `ArkhamSwitch` (as the other screens do) and give it a `mixed` prop. Don't build a separate circle; the prototype's circle only stands in for it.
  - `mixed` only shows while `value` is false: a short horizontal dash inside the empty circle, in the check colour (the disabled colour when disabled), slightly wider on `large`.
  - Pressing a mixed switch reports `true` (select all); pressing a checked one reports `false`.
  - Keep `accessibilityRole="switch"` and set `accessibilityState={{ checked: mixed && !value ? 'mixed' : value, disabled }}`.
- **CycleRow**: select-all check, name + "n of m", expand chevron; children rendered inline (`useToggles` for the expanded state).
- **OriginalReleaseToggle**: collapsible row inside a CycleRow ("Original release · YEAR", "n of m", chevron) wrapping the original packs.
- **PackRow (new layout)**: check on the left, name + "›" to the right pushes `Pack`. Remove the `Alert` cycle prompt.
- **CoreRow**: owned check, name → `Pack` with `pack_code: 'core'`, "2×" chip toggling `core`.
- **Header**: segmented "My collection / All cards" (`ignore_collection` via `useRemoteSettingFlag`), search field, "Owned" pill.
- **Draft header**: a standard switch "Use my collection" (`draft_from_collection` setting), "Edit collection" link.

## Behaviour changes vs. today
- No "Mark entire cycle?" alert; the cycle's select-all circle replaces it. It selects the current release only (the cycle's `SPECIAL_PACKS` entries); original release packs are selected individually. Today's alert marks the original cycle, so this is a deliberate change.
- "Show original release packs" button replaced by a collapsible "Original release · YEAR" row inside the expanded cycle. Same default as today (shown if any original pack is selected), but it can also be hidden again. Keep its open state per cycle, like `showLegacy` in `PackListComponent` (`useToggles`).
- The core rows change from "Core Set (inverted) + Second Core Set (locked)" to "Core Set (owned) + 2× chip" and a separate Revised row.
- "View all cards in <cycle>" needs `Pack` with a `baseQuery` over the cycle's pack codes (or a new screen). It's optional: drop it if that's too much.
- Fan-made content (`z*` codes / cycle position ≥ 100) gets its own sections, one per cycle, after the chapters. Don't rely on `getPackChapter` for it: the server may give these packs a chapter. The cycles are 100 Non-canon Content (`zffg`), 110 Fan-made Campaigns (`zcam`), 120 Fan-made Scenarios (`zsid`), 130 Fan-made Investigators (`zinv`) (`arkham-cards-data/packs/cycles.json`). Draft mode leaves them out (`cycle_position < 70`), as today.
- Search and the "Owned" filter are new; they filter by client-side pack/cycle names (the localized names from `cycleName` / pack names).

## Existing issues seen while reading
- Screen title: `options()` says "Draft Pool" for draft mode, `useLayoutEffect` says "Choose Packs", so the title changes on mount. Use "Choose Packs" in both; keep "Edit Collection" for collection mode.
- **Possible reducer bug, fan pack cycle positions:** `getAllRealPacks` (`src/reducers/index.ts`) falls back to a hardcoded fan pack list when `packs.custom` is empty. That list gives every pack `cycle_position: 100`, so all fan content shows as one "Non-canon Content" group (today's screen does the same). Give each entry its real cycle position (100/110/120/130, as in `cycles.json`). Also check:
  - Why `packs.custom` is empty at all. It's normally filled from the server's translation data (`CUSTOM_PACKS_AVAILABLE` in `src/lib/publicApi.ts`); if it's empty, the fallback hides the real problem.
  - The fallback list is out of date compared with `arkham-cards-data/packs/packs.json`: there are no fan-made investigators, `zcf`, `zhod`, `zrttic`, `zoz`, `zbs`, `zai`, `zlf` and `ztg` are missing, and it has `zcx` where the data has `zcxc`. Update it or drop it.
- Draft mode `setCycleChecked` dispatches `setPackDraft(cycle_code)`, the same as `setChecked`. Confirm whether draft is meant to mark only the lead pack.
- `CollectionEditProps` is used by `src/navigation/types.ts` (`My.Collection`).

## Localisation
- New strings are listed in each variant's SPEC. Use `t` from ttag with placeholders (`t\`${n} of ${total}\``), and remember that the Korean and Simplified Chinese typography was recently adjusted.
- Avoid string concatenation for "View all cards in <cycle>".

## Accessibility
- Two touch targets per row (select / open) with explicit labels.
- Checks keep `ArkhamSwitch`'s `accessibilityRole="switch"` (as elsewhere in the app), with `accessibilityState={{ checked: true | false | 'mixed', disabled }}`. The prototypes use `role="checkbox"` only because HTML has no tri-state switch.
- Keep targets ≥ 44 pt; the left check column is ~50 pt wide.

## Suggested order
1. CoreRow + the `no_core`/`core`/`rcore` handling (smallest change, biggest clarity win; it can ship alone in today's list).
2. New PackRow layout (left check, navigate on text) and the tri-state check.
3. CycleRow grouping with SPECIAL_PACKS-based current/original split and the original-release toggle; remove the alert and the old legacy button.
4. Header (segmented control, search, filter) and the draft header.
5. Optional: the cycle-wide card list.

## Typography
The prototypes use system-font pixel sizes for readability only. In the app, use the existing `typography` styles from `StyleContext` (Alegreya, scaled by `fontScale`), as today's screen does; don't hard-code font families or sizes.

| Prototype element | App style |
|---|---|
| Row name (cycle, pack, Core Set) | `typography.large` (18, no size override) |
| Pack name inside a cycle | same as row name |
| "n of m" / "m packs", switch description | `typography.smallLabel` (`lightText`) |
| Chapter label | `typography.subHeaderText` (18, D10), as today's `CardSectionHeader` |
| "Original release · YEAR" | `typography.smallLabel` + `typography.uppercase` |
| Summary line, "All cards" note | `typography.small` (`lightText` for the summary) |
| "Use my collection" | `typography.large` (18) |
| "Edit collection" link | `typography.large` (`D20`) |
| Segmented control | `typography.text` (18) / `typography.bold` when selected |
| "Owned" pill, "2×" chip | `typography.small` / `typography.bold` when selected |
| Search field | `Alegreya-Regular`, as `SearchBox` |
| "No packs match." | `typography.small`, `lightText`, centered |
| Pack icon | `EncounterIcon` 24, `darkText` (20 for packs inside a cycle) |

Colors: use `colors` from `StyleContext` (`L30` cards, `background` ground, `L15`/`divider` hairlines, `D20` accent, `lightText` secondary), so dark mode keeps working.

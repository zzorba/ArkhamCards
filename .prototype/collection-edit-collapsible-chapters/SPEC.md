# Collapsible chapters

Today's screen (same rows, same core-set rows, same "Show original release packs" button) with one change to the chapter headers. Superseded by `collection-edit-clean` / `collection-edit-clean-nav`.

## Chapter header
- A chevron collapses or expands everything under "Chapter 1" / "Chapter 2". Collapsed state is kept separately for collection and draft mode.
- A count "n/m" of selected items.
- A select-all switch: checked, empty, or a dash when partly selected. Tapping it when empty or partly selected selects everything; tapping it when everything is selected clears everything.
- In draft mode with "Draft from card collection" on, the switch is read-only.

## State mapping
- Select-all writes `in_collection` (collection mode) or `draft` (draft mode) for every pack in the chapter.
- Collection mode includes the original release packs, even while hidden behind "Show original release packs"; they then show, because any selected original pack reveals them.
- The core set counts as two items: "Core Set" (`!no_core`) and "Second Core Set" (`core`). Selecting all sets `no_core: false, core: true`; clearing sets `no_core: true, core: false`.

## Known issues
- Clearing a chapter also removes the core set, which today's UI only allows in two steps.
- No confirmation, unlike "Mark entire cycle?".

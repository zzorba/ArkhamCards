# Prototypes

Standalone HTML click dummies. Open `index.html` in a browser; no build step.
The left panel switches the entry point (`My.Collection { draftMode }`), resets the demo data and shows the mocked Redux state.

All variants explore `src/components/settings/CollectionEditView.tsx`. Pack data is a small mocked subset, not the real pack list.
The baseline is today's screen in the app (the earlier `collection-edit-original` and `collection-edit-product-first` click dummies were removed).

| Variant | What it explores | Status | Spec |
|---|---|---|---|
| `collection-edit-collapsible-chapters/` | Today's screen + collapsible chapters with a select-all switch | Explored, superseded | [SPEC](collection-edit-collapsible-chapters/SPEC.md) |
| `collection-edit-clean/` | One row per cycle/product in a cleaner visual design; whole row selects; Core Set (2016) with a 2× chip, separate Revised Core Set (2021) row; original release packs behind a toggle | Candidate | [SPEC](collection-edit-clean/SPEC.md) |
| `collection-edit-clean-nav/` | Clean + navigation: left circle selects, text opens the pack screen | Candidate (recommended) | [SPEC](collection-edit-clean-nav/SPEC.md) |

Notes for building the chosen variant in the app: [IMPLEMENTATION.md](IMPLEMENTATION.md).

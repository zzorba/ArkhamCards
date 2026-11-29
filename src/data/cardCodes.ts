// Card codes that are read while other modules load (e.g. baked into SQL in
// @data/sqlite/query). This module must not import anything so it can never
// end up in an import cycle and be read before it is initialized.
export const RANDOM_BASIC_WEAKNESS = '01000';
export const ACE_OF_RODS_CODE = '05040';

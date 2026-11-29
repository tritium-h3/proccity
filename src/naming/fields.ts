// The rename field every named kind accepts. Display-only: a rename regenerates nothing and no other
// name borrows from it (naming reads generated names only), so renames never spread.

import type { SettingField } from '../stages/types.js';

export const NAME_FIELD: SettingField = { key: 'name', label: 'Name', type: 'text', default: '', display: true };

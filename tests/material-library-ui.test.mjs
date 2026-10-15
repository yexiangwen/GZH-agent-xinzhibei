import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('material library keeps filters on demand and exposes the selection workspace', async () => {
  const source = await readFile(new URL('../src/components/MaterialLibrary.jsx', import.meta.url), 'utf8');

  assert.match(source, /筛选条件/);
  assert.match(source, /aria-expanded=\{filtersOpen\}/);
  assert.match(source, /批量管理/);
  assert.match(source, /已选 \{batchSelected\.length\} 份/);
});

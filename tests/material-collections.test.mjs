import test from 'node:test';
import assert from 'node:assert/strict';
import { groupMaterialCollections } from '../src/materialCollections.js';

test('material collections separate images, documents and terminology while retaining relevance order', () => {
  const assets = [
    { id: 'doc', kind: 'document' }, { id: 'image-best', kind: 'image' },
    { id: 'term', kind: 'terminology' }, { id: 'image-next', kind: 'image' },
  ];
  const groups = groupMaterialCollections(assets);
  assert.deepEqual(groups.map(group => group.assets.map(asset => asset.id)), [['image-best', 'image-next'], ['doc'], ['term']]);
  assert.equal(groups.flatMap(group => group.assets).length, assets.length);
  assert.deepEqual(assets.map(asset => asset.id), ['doc', 'image-best', 'term', 'image-next']);
});

test('empty collections do not render sections or add materials to filtered results', () => {
  assert.deepEqual(groupMaterialCollections([]), []);
  assert.deepEqual(groupMaterialCollections([{ id: 'matching-doc', kind: 'document' }]).map(group => group.kind), ['document']);
});

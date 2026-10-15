export const materialCollections = [
  { kind: 'image', label: '图片', description: '活动现场、产品与日常记录', unit: '张' },
  { kind: 'document', label: '文档', description: '产品资料、活动大纲与说明', unit: '份' },
  { kind: 'terminology', label: '品牌术语', description: '品牌表达与常用文字', unit: '份' },
];

// Partition the filtered results without changing relevance order within a collection.
export function groupMaterialCollections(materials) {
  return materialCollections.map(collection => ({
    ...collection,
    assets: materials.filter(asset => asset.kind === collection.kind),
  })).filter(collection => collection.assets.length);
}

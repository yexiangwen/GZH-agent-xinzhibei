import { AppError } from './domain.mjs';

const genericFolders = new Set(['素材', '素材库', '本地素材库', '图片', '照片', '相册', '文件', '文件夹', 'images', 'image', 'photos', 'photo', 'pictures', 'picture', 'dcim', 'camera']);

export function topicFromRelativePath(relativePath, filename) {
  if (relativePath == null || relativePath === '') return [];
  if (typeof relativePath !== 'string' || relativePath.length > 1024 || relativePath.startsWith('/') || relativePath.includes('\\')) {
    throw new AppError('文件夹路径无效，请重新选择文件夹。', 400);
  }
  const parts = relativePath.split('/');
  if (parts.length < 2 || parts.length > 20 || parts.some(part => !part || part === '.' || part === '..' || /[\u0000-\u001f\u007f]/.test(part))) {
    throw new AppError('文件夹路径无效，请重新选择文件夹。', 400);
  }
  if (parts.at(-1).slice(0, 180).normalize('NFC') !== filename.normalize('NFC')) throw new AppError('文件与文件夹路径不匹配，请重新选择文件夹。', 400);
  return parts.slice(0, -1)
    .map(part => part.normalize('NFC').trim())
    .filter(part => part && !genericFolders.has(part.toLowerCase()) && !/^\d{4}(?:年)?$/.test(part))
    .slice(0, 4)
    .map(part => part.slice(0, 80));
}

export function applyFolderTopic(classification, topicPath) {
  if (!topicPath.length) return classification;
  return {
    ...classification,
    topicPath,
    folderTopicPath: topicPath,
    topicSource: 'folder',
    reviewReason: classification.status === 'queued'
      ? '已按文件夹名填写专题，AI 正在排队核对图片。'
      : '已按文件夹名填写专题；当前未接通 AI，可手动核对。',
  };
}

export function combineFolderAndAi(current, suggestion) {
  const combined = current.branding?.source === 'manual' ? {...suggestion,branding:current.branding} : suggestion;
  const folderTopicPath = current.folderTopicPath || [];
  const manual = current.topicSource === 'manual';
  if (!folderTopicPath.length && !manual) return combined;
  const topicPath = manual ? current.topicPath || [] : folderTopicPath;
  const aiTopicPath = suggestion.topicPath || [];
  const matches = JSON.stringify(topicPath) === JSON.stringify(aiTopicPath);
  return {
    ...combined,
    topicPath,
    folderTopicPath,
    topicSource: manual ? 'manual' : 'folder',
    aiTopicPath,
    status: manual ? topicPath.length ? 'confirmed' : 'needs-review' : matches ? 'suggested' : 'needs-review',
    reviewReason: manual
      ? '保留手动确认的专题；AI 已补充图片内容。'
      : matches
        ? 'AI 建议与文件夹专题一致，请核对图片内容。'
        : aiTopicPath.length
          ? `文件夹专题与 AI 建议不同；当前保留文件夹专题，AI 建议：${aiTopicPath.join(' / ')}。请核对。`
          : '已保留文件夹专题；AI 无法确认专题，请人工核对。',
  };
}

const MAX_FILES = 3;
const EXTENSION = /\.(pdf|txt|csv|jpe?g|png|webp)$/i;

export function getChatAttachments(current, history, appId, userId) {
  if (!Array.isArray(current) || current.length > MAX_FILES) return null;
  const prefix = `mp/private/${appId}/app-users/${userId}/`;
  const valid = (file) => {
    if (!appId || !userId || typeof file?.name !== 'string' || !file.name.trim() || file.name.length > 180 || !EXTENSION.test(file.name)) return false;
    if (typeof file.file_uri !== 'string' || file.file_uri.length > 512 || !file.file_uri.startsWith(prefix)) return false;
    const key = file.file_uri.slice(prefix.length);
    return /^[\da-f]{32}_[^/\\%?#\x00-\x1f]+$/i.test(key) && EXTENSION.test(key);
  };
  if (!current.every(valid)) return null;

  const selected = new Map();
  const add = file => {
    if (selected.size < MAX_FILES && !selected.has(file.file_uri)) selected.set(file.file_uri, file);
  };
  current.forEach(add);
  if (Array.isArray(history)) {
    for (let i = history.length - 1; i >= 0 && selected.size < MAX_FILES; i--) {
      const message = history[i];
      if (message?.role !== 'user' || !Array.isArray(message.attachments)) continue;
      message.attachments.slice(0, MAX_FILES).filter(valid).forEach(add);
    }
  }
  return [...selected.values()];
}
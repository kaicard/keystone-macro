import React, { useRef } from 'react';
import { Paperclip, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

const ACCEPT = '.pdf,.txt,.csv,.jpg,.jpeg,.png,.webp';
const SUPPORTED = /\.(pdf|txt|csv|jpe?g|png|webp)$/i;

export default function ChatAttachmentPicker({ files, onChange, onError, disabled, onRequestSignIn, children }) {
  const picker = useRef(null);
  const select = event => {
    const picked = Array.from(event.target.files || []);
    event.target.value = '';
    onError('');
    if (files.length + picked.length > 3) return onError('Attach up to 3 files per message.');
    if (picked.some(file => !SUPPORTED.test(file.name))) return onError('Choose a PDF, text file, CSV, JPG, PNG or WebP.');
    if (picked.some(file => !file.size || file.size > 5 * 1024 * 1024)) return onError('Each file must be non-empty and no larger than 5 MB.');
    if (picked.some(file => file.name.length > 180)) return onError('Please shorten file names to 180 characters or fewer.');
    onChange([...files, ...picked.map(file => ({ file, name: file.name, key: crypto.randomUUID() }))]);
  };

  return <>
    {files.length > 0 && <ul className="flex flex-wrap gap-2" aria-label="Files ready to attach">
      {files.map(item => <li key={item.key} className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs">
        <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate" title={item.name}>{item.name}</span>
        <button type="button" disabled={disabled} onClick={() => onChange(files.filter(file => file.key !== item.key))}
          aria-label={`Remove ${item.name}`} className="shrink-0 rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-50"><X className="h-3.5 w-3.5" /></button>
      </li>)}
    </ul>}
    <input hidden ref={picker} type="file" multiple accept={ACCEPT} onChange={select} disabled={disabled} />
    <div className="flex items-end gap-2">
    <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" disabled={disabled || files.length >= 3}
      onClick={() => onRequestSignIn ? onRequestSignIn() : picker.current?.click()} aria-label="Attach files" title="Attach PDF, TXT, CSV, JPG, PNG or WebP (up to 5 MB each)">
      <Paperclip className="h-4 w-4" />
    </Button>
    {children}
    </div>
  </>;
}
import React from 'react';
import ChatMarkdown from '@/components/ailab/ChatMarkdown';
import KeystoneIcon from '@/components/ailab/KeystoneIcon';
import { Paperclip } from 'lucide-react';

export default function ChatMessageBubble({ msg }) {
  if (msg.role === 'user') {
    return (
      <div className="flex min-w-0 justify-end">
        <div className="keystone-ai-bubble max-w-[90%] rounded-2xl rounded-tr-sm border border-border bg-muted px-4 py-3 text-sm leading-7 text-foreground sm:max-w-[80%]">
          {msg.attachments?.length > 0 && <ul aria-label="Attachments" className="mb-2 space-y-1 text-xs text-muted-foreground">
            {msg.attachments.map((file, index) => <li key={index} className="flex items-center gap-2">
              <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span className="break-all">{file.name}</span>
            </li>)}
          </ul>}
          <p className="whitespace-pre-wrap break-words">{msg.content}</p>
        </div>
      </div>
    );
  }
  return (
    <article className="min-w-0 w-full" aria-label="Keystone AI response">
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
        <KeystoneIcon className="h-4 w-4 text-primary" />Keystone AI
      </div>
      <ChatMarkdown content={msg.content} />
    </article>
  );
}
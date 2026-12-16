import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Send, RotateCcw, Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import PageBackground from '@/components/layout/PageBackground';
import ChatMessageBubble from '@/components/ailab/ChatMessageBubble';
import ChatTypingIndicator from '@/components/ailab/ChatTypingIndicator';
import KeystoneIcon from '@/components/ailab/KeystoneIcon';
import ChatHistorySidebar from '@/components/ailab/ChatHistorySidebar';
import useReplyReveal from '@/components/ailab/useReplyReveal';
import WeeklyChatSuggestions from '@/components/ailab/WeeklyChatSuggestions';
import OwnerInsightsShortcut from '@/components/ailab/OwnerInsightsShortcut';
import ChatAttachmentPicker from '@/components/ailab/ChatAttachmentPicker';
import '@/components/ailab/KeystoneAI.css';

// ─── Analyst Chat ────────────────────────────────────────────────────────────

function makeTitle(text) {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean.length > 45 ? clean.slice(0, 45) + '…' : clean;
}

export default function KeystoneAI() {
  const { user, isAuthenticated, navigateToLogin } = useAuth();
  const queryClient = useQueryClient();

  const [messages, setMessages] = useState([]);
  const { revealReply, cancelReveal } = useReplyReveal(setMessages);
  const [input, setInput] = useState('');
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sendError, setSendError] = useState('');
  const [activeId, setActiveId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, loading]);

  const { data: conversations = [], isLoading: loadingConvos } = useQuery({
    queryKey: ['chatConversations', user?.id],
    queryFn: () => base44.entities.ChatConversation.list('-updated_date', 50),
    enabled: isAuthenticated,
  });

  const persistConversation = async (allMessages, userMsg) => {
    if (!isAuthenticated) return;
    if (activeId) {
      await base44.entities.ChatConversation.update(activeId, { messages: allMessages });
    } else {
      const created = await base44.entities.ChatConversation.create({
        title: makeTitle(userMsg),
        messages: allMessages,
      });
      setActiveId(created.id);
    }
    queryClient.invalidateQueries({ queryKey: ['chatConversations', user?.id] });
  };

  const sendMessage = async (text) => {
    const pending = text ? [] : files;
    const userMsg = text || input.trim() || (pending.length ? 'Please review the attached files and summarise what they show.' : '');
    if (!userMsg || loading) return;
    if (!isAuthenticated) { navigateToLogin(); return; }
    setLoading(true);
    setSendError('');
    try {
      let attachments = [];
      if (pending.length) {
        setUploading(true);
        const results = await Promise.allSettled(pending.map(async item => {
          if (item.file_uri) return item;
          const extension = item.name.split('.').pop().toLowerCase();
          const upload = new File([item.file], `attachment.${extension}`, { type: item.file.type });
          const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file: upload });
          if (!file_uri) throw new Error('Upload failed');
          return { ...item, file_uri };
        }));
        const uploaded = results.map((result, index) => result.status === 'fulfilled' ? result.value : pending[index]);
        setFiles(uploaded);
        setUploading(false);
        if (uploaded.some(item => !item.file_uri)) {
          setSendError('Some files could not be uploaded. Try again or remove them.');
          return;
        }
        attachments = uploaded.map(({ name, file_uri }) => ({ name, file_uri }));
      }
      const userMsgObj = { role: 'user', content: userMsg, ...(attachments.length ? { attachments } : {}) };
      const newMessages = [...messages, userMsgObj];
      const isInsights = /^\/insights(?:\s|$)/i.test(userMsg);
      const history = messages.slice(-16).map(({ role, content, attachments: previous }) => ({ role, content: content.slice(-2500), ...(previous?.length ? { attachments: previous } : {}) }));
      if (!isInsights && !attachments.length) {
        const seen = new Set(history.flatMap(message => message.attachments?.map(file => file.file_uri) || []));
        const earlier = messages.slice(0, -16).reverse().flatMap(message => message.attachments || []).filter(file => !seen.has(file.file_uri)).slice(0, 3);
        if (earlier.length) history.unshift({ role: 'user', content: 'Earlier attachments in this conversation', attachments: earlier });
      }
      setMessages(newMessages);
      const response = await base44.functions.invoke('keystoneChat', { mode: 'analyst', message: userMsg, history, attachments, conversationId: activeId });
      const reply = response?.data?.reply;
      if (!reply) throw new Error('No response was returned. Please try again.');
      if (!text) { setInput(''); setFiles([]); }
      const finalMessages = [...newMessages, { role: 'assistant', content: reply }];
      if (await revealReply(newMessages, reply)) {
        try { await persistConversation(finalMessages, pending.length && !text && !input.trim() ? pending[0].name : userMsg); }
        catch { setSendError('The reply is ready, but this conversation could not be saved.'); }
      }
    } catch (error) {
      setMessages(messages);
      setSendError(error.response?.data?.error || 'Unable to get a response. Please try again.');
    } finally {
      setUploading(false);
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } };

  const handleNewChat = () => {
    if (loading) return;
    cancelReveal();
    setFiles([]);
    setInput('');
    setSendError('');
    setMessages([]);
    setActiveId(null);
    setSidebarOpen(false);
  };

  const handleSelectConversation = (conv) => {
    if (loading) return;
    cancelReveal();
    setFiles([]);
    setInput('');
    setSendError('');
    setMessages(conv.messages || []);
    setActiveId(conv.id);
    setSidebarOpen(false);
  };

  const handleDeleteConversation = async (id) => {
    if (loading) return;
    try {
      await base44.entities.ChatConversation.delete(id);
      if (id === activeId) handleNewChat();
      queryClient.invalidateQueries({ queryKey: ['chatConversations', user?.id] });
    } catch (err) {
      console.error('Delete failed:', err);
    }
  };

  return (
    <div className="keystone-ai pt-24 lg:pt-28 pb-10 min-h-screen relative">
      <PageBackground />
      <div className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 ${isAuthenticated ? 'lg:flex lg:gap-6' : ''}`}>

        {/* Sidebar for logged-in users */}
        {isAuthenticated && (
          <div className="lg:hidden mb-4 flex items-center justify-between">
            <button
              onClick={() => setSidebarOpen(true)}
              className="flex items-center gap-2 px-3 py-2 glass rounded-lg text-sm text-muted-foreground hover:text-foreground"
            >
              <Menu className="w-4 h-4" /> History
            </button>
            <Button variant="ghost" size="sm" onClick={handleNewChat} className="gap-1.5 text-muted-foreground">
              <RotateCcw className="w-3.5 h-3.5" /> New Chat
            </Button>
          </div>
        )}

        {isAuthenticated && (
          <ChatHistorySidebar
            conversations={conversations}
            activeId={activeId}
            loading={loadingConvos}
            onSelect={handleSelectConversation}
            onNewChat={handleNewChat}
            onDelete={handleDeleteConversation}
            open={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
          />
        )}

        <div className="flex-1 min-w-0">
          {/* Header */}
          <motion.div className="mb-4" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-lg bg-primary/[0.07] border border-primary/15 flex items-center justify-center">
                <KeystoneIcon className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">Keystone AI</h1>
                <p className="text-xs text-muted-foreground">Keystone Macro’s research assistant</p>
              </div>
            </div>
          </motion.div>

          <div className="keystone-ai-panel session-record-block flex flex-col overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-6" style={{ minHeight: 'calc(100vh - 230px)' }}>
            <div className="flex items-center justify-between gap-3 border-b border-border pb-4 mb-6">
              <p className="text-xs font-medium text-muted-foreground">Research conversation</p>
              {isAuthenticated && messages.length > 0 && (
                <Button variant="ghost" size="sm" onClick={handleNewChat} className="gap-1.5 text-muted-foreground hidden lg:flex">
                  <RotateCcw className="w-3.5 h-3.5" /> New Chat
                </Button>
              )}
            </div>

            <div className="flex-1 flex flex-col min-h-0">
              {messages.length === 0 ? (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex-1 flex flex-col items-center justify-center py-8 text-center">
                  <div className="w-12 h-12 rounded-xl border border-primary/15 bg-primary/[0.07] flex items-center justify-center mb-4">
                    <KeystoneIcon className="w-7 h-7 text-primary" />
                  </div>
                  <h2 className="font-display text-2xl font-semibold mb-2">Ask the Desk</h2>
                  <p className="text-muted-foreground mb-6 max-w-md text-sm">Ask about markets, policy, positioning, or portfolio construction.</p>
                  <WeeklyChatSuggestions onSelect={sendMessage} />
                  <OwnerInsightsShortcut user={user} onSelect={sendMessage} disabled={loading} />
                </motion.div>
              ) : (
                <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden space-y-8 pb-6 pr-1 sm:pr-3" style={{ maxHeight: 'calc(100dvh - 380px)' }} aria-live="polite" aria-busy={loading}>
                  {messages.map((msg, i) => <ChatMessageBubble key={i} msg={msg} />)}
                  {loading && messages[messages.length - 1]?.role !== 'assistant' && <ChatTypingIndicator />}
                  <div ref={bottomRef} />
                </div>
              )}

              <div className="pt-4 pb-2">
                {sendError && <p role="alert" className="mb-3 text-sm text-destructive">{sendError}</p>}
                {uploading && <p role="status" className="mb-2 text-xs text-muted-foreground">Uploading attachments…</p>}
                <div className="keystone-ai-composer flex flex-col gap-2 rounded-2xl border border-border bg-background p-3 sm:p-4">
                  <ChatAttachmentPicker files={files} onChange={setFiles} onError={setSendError} disabled={loading} onRequestSignIn={isAuthenticated ? undefined : navigateToLogin}>
                    <Textarea ref={textareaRef} value={input} onChange={e => setInput(e.target.value)} onKeyDown={handleKeyDown} disabled={loading}
                      aria-label="Message Keystone AI" placeholder="Ask a question or attach a file…"
                      className="min-w-0 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 p-0 text-sm min-h-[44px] max-h-36" rows={1} />
                    <Button aria-label="Send message" onClick={() => sendMessage()} disabled={(!input.trim() && !files.length) || loading} size="icon" className="rounded-xl h-9 w-9 shrink-0">
                      <Send className="w-4 h-4" />
                    </Button>
                  </ChatAttachmentPicker>
                </div>
                <p className="text-xs text-muted-foreground/50 text-center mt-2">
                  Keystone AI can make mistakes. Please double-check important information and verify figures before acting on them.
                </p>
                <p className="text-xs text-muted-foreground/40 text-center mt-1">
                  {isAuthenticated
                    ? 'Recent saved chats can inform new chats · For informational purposes only · Not financial advice'
                    : 'Sign in to use Keystone AI · For informational purposes only · Not financial advice'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
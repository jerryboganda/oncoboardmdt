import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Lock, Send, Users } from 'lucide-react';
import { useBoardSocket } from '../hooks/useBoardSocket';
import { api } from '../services/api';
import type { CaseMessage, MessageTag } from '../types';

interface CaseChatPanelProps {
  roomId: string;
  caseId: string | null;
  tokenVersion: string | null;
  title?: string;
  readOnly?: boolean;
}

const MESSAGE_TAGS: MessageTag[] = [
  'General',
  'Radiology Finding',
  'Pathology Update',
  'Action Item',
  'Urgent Handoff',
];

function mergeMessages(existing: CaseMessage[], incoming: CaseMessage[]): CaseMessage[] {
  const byId = new Map(existing.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function tagColor(tag: MessageTag): string {
  switch (tag) {
    case 'Urgent Handoff':
      return 'text-rose-700 dark:text-rose-400 font-semibold';
    case 'Radiology Finding':
      return 'text-blue-700 dark:text-sky-400 font-medium';
    case 'Pathology Update':
      return 'text-emerald-700 dark:text-emerald-400 font-medium';
    case 'Action Item':
      return 'text-amber-700 dark:text-amber-400 font-medium';
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}

export function CaseChatPanel(props: CaseChatPanelProps) {
  return <CaseChatThread key={JSON.stringify([props.roomId, props.caseId])} {...props} />;
}

function CaseChatThread({
  readOnly,
  roomId,
  caseId,
  tokenVersion,
  title = 'Secure MDT Clinical Communication',
}: CaseChatPanelProps) {
  const [messages, setMessages] = useState<CaseMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState('');
  const [tag, setTag] = useState<MessageTag>('General');
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const pendingMessages = useRef<CaseMessage[] | null>(null);
  const session = useRef(tokenVersion);
  const feedRef = useRef<HTMLDivElement | null>(null);
  // Only follow new messages while the reader is already at the bottom, so reading older notes is never interrupted.
  const nearBottomRef = useRef(true);

  useEffect(() => {
    const feed = feedRef.current;
    if (feed && nearBottomRef.current) feed.scrollTop = feed.scrollHeight;
  }, [messages, loading]);

  const syncMessages = useCallback(() => {
    const incoming: CaseMessage[] = [];
    pendingMessages.current = incoming;
    api
      .getMessages(roomId)
      .then((res) => {
        if (pendingMessages.current !== incoming) return;
        setMessages(mergeMessages(res.messages, incoming));
        setLoadError(null);
      })
      .catch((err) => {
        if (pendingMessages.current === incoming) setLoadError(err instanceof Error ? err.message : 'Unable to load thread.');
      })
      .finally(() => {
        if (pendingMessages.current !== incoming) return;
        pendingMessages.current = null;
        setLoading(false);
      });
  }, [roomId]);

  useEffect(() => {
    session.current = tokenVersion;
    setMessages([]);
    setBody('');
    setSending(false);
    setLoadError(null);
    setSendError(null);
    setLoading(true);
    syncMessages();
    return () => {
      session.current = null;
      pendingMessages.current = null;
    };
  }, [syncMessages, tokenVersion]);

  const { connected, presence } = useBoardSocket(roomId, tokenVersion, {
    onRoomReady: syncMessages,
    onChatMessage: (incoming) => {
      pendingMessages.current?.push(incoming);
      setMessages((previous) => mergeMessages(previous, [incoming]));
    },
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly || sending || !body.trim()) return;
    setSending(true);
    setSendError(null);
    const submitSession = session.current;
    try {
      const { message } = await api.sendMessage({
        roomId,
        caseId,
        tag,
        body: body.trim(),
      });
      if (submitSession !== session.current) return;
      nearBottomRef.current = true;
      pendingMessages.current?.push(message);
      setMessages((previous) => mergeMessages(previous, [message]));
      setBody((current) => current === body ? '' : current);
    } catch (err) {
      if (submitSession === session.current) setSendError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      if (submitSession === session.current) setSending(false);
    }
  };

  return (
    <div data-tour="discussion-panel" className="rounded-lg bg-panel border border-hairline flex flex-col h-[520px]">
      {/* Channel Header */}
      <div className="px-4 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          <h3 className="font-display text-xs font-semibold text-ink">
            {title}
          </h3>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-500'}`}
              aria-hidden="true"
            />
            <span>{connected ? 'Live Socket Connected' : 'Reconnecting'}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {presence.length || 1} active
          </span>
        </div>
      </div>

      {/* Messages Feed */}
      <div
        ref={feedRef}
        role="log"
        aria-live="polite"
        aria-label={`${title} messages`}
        onScroll={(e) => {
          const feed = e.currentTarget;
          nearBottomRef.current = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
        }}
        className="flex-1 overflow-y-auto p-4 space-y-3"
      >
        {loadError && <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">{loadError}</p>}
        {loading ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">Loading clinical thread...</p>
        ) : messages.length === 0 && !loadError ? (
          <div className="py-10 text-center">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              No multidisciplinary notes posted in this channel yet.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Share radiology impressions, pathology clarifications, or urgent clinical handoffs below.
            </p>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className="p-3.5 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-hairline space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-ink">
                    {m.senderName}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="text-ink-muted">{m.senderSpecialty}</span>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className={tagColor(m.tag)}>{m.tag}</span>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                {m.body}
              </p>
            </div>
          ))
        )}
      </div>

      {/* Composer */}
      {readOnly ? (
        <p className="p-3 border-t border-hairline text-xs text-slate-500 dark:text-slate-400">
          This channel is read-only because the case is archived or the board session has ended.
        </p>
      ) : (
      <form onSubmit={handleSubmit} className="p-3 border-t border-hairline space-y-2">
        {sendError && (
          <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
            {sendError}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`msg-tag-${roomId}`} className="sr-only">
            Clinical message category
          </label>
          <select
            id={`msg-tag-${roomId}`}
            value={tag}
            onChange={(e) => setTag(e.target.value as MessageTag)}
            className="px-2.5 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            {MESSAGE_TAGS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <label htmlFor={`msg-input-${roomId}`} className="sr-only">
            Type clinical message
          </label>
          <input
            id={`msg-input-${roomId}`}
            type="text"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Post clinical update or log handoff..."
            className="flex-1 min-w-[200px] px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink placeholder:text-slate-400"
          />

          <button
            type="submit"
            disabled={sending || !body.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Send</span>
          </button>
        </div>
      </form>
      )}
    </div>
  );
}

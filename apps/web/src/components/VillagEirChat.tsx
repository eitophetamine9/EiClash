import { useEffect, useRef, useState } from 'react';
import { Loader2, Send, ShieldCheck, Trash2, X } from 'lucide-react';
import {
  ApiError,
  sendVillagEirChat,
  type VillagEirChatTurn,
  type VillagEirVillageContext,
} from '../api';
import { ASSETS_BASE_URL } from '../assets';

export const VILLAGER_ICON_URL = `${ASSETS_BASE_URL}/stickers/villager_clapping.webp`;

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  guarded?: boolean;
}

interface VillagEirChatProps {
  villageContext?: VillagEirVillageContext;
  hasMobileNav?: boolean;
}

const STARTER_PROMPTS = [
  'Best attack army for my Town Hall?',
  'Best Hero Pet pairings?',
  'How do Ranked Battles leagues work?',
  'Where should I spend Magic Items?',
];

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    "Welcome Chief! I'm **VillagEirAI**, your Clash of Clans guide. Ask me about upgrades, attack armies, Hero Equipment, Magic Items, B.O.B, or Base Building!",
};

/** Safe inline bold formatter (`**text**` -> <strong>) without innerHTML. */
function FormattedText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((line, li) => {
        const parts = line.split(/(\*\*[^*]+\*\*)/g);
        return (
          <p key={li} className="leading-relaxed">
            {parts.map((part, pi) =>
              part.startsWith('**') && part.endsWith('**') ? (
                <strong key={pi} className="font-semibold text-[var(--text-primary)]">
                  {part.slice(2, -2)}
                </strong>
              ) : (
                <span key={pi}>{part}</span>
              ),
            )}
          </p>
        );
      })}
    </div>
  );
}

export function VillagEirChat({ villageContext, hasMobileNav = false }: VillagEirChatProps) {
  const [open, setOpen] = useState(false);
  const [conciseMode, setConciseMode] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
      window.setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [open, messages.length]);

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
    };
    const history: VillagEirChatTurn[] = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await sendVillagEirChat({
        message: text,
        history,
        villageContext,
        concise: conciseMode,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          guarded: res.guarded,
        },
      ]);
    } catch (err) {
      const errMsg =
        err instanceof ApiError && err.status === 429
          ? 'Slow down, Chief! Wait a minute before sending more messages.'
          : 'VillagEirAI could not reach the server right now. Please try again in a moment!';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: errMsg,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const bottomOffsetClass = hasMobileNav ? 'bottom-20 sm:bottom-5' : 'bottom-5';

  return (
    <div className={`fixed right-4 z-40 ${bottomOffsetClass}`}>
      {open && (
        <section
          role="dialog"
          aria-label="VillagEirAI Clash of Clans Assistant"
          className="animate-panel-enter mb-3 flex h-[min(520px,74vh)] w-[calc(100vw-32px)] max-w-[380px] flex-col overflow-hidden rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-surface)] shadow-2xl shadow-black/50 backdrop-blur-md"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-raised)] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <img
                src={VILLAGER_ICON_URL}
                alt="VillagEirAI Home Village Villager"
                width={38}
                height={38}
                className="h-9.5 w-9.5 shrink-0 rounded-full border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] object-cover p-0.5"
              />
              <div className="min-w-0">
                <h2 className="truncate font-display text-sm font-bold text-[var(--text-primary)]">
                  VillagEirAI
                </h2>
                <p className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                  <ShieldCheck className="h-3 w-3 text-[var(--accent-gold)]" aria-hidden="true" />
                  Clash of Clans helper
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setConciseMode((c) => !c)}
                aria-pressed={conciseMode}
                title={
                  conciseMode
                    ? 'Brief replies enabled — click for detailed replies'
                    : 'Switch to brief 1-2 sentence replies'
                }
                className={`inline-flex h-7 cursor-pointer items-center rounded-lg border px-2 text-[10px] font-bold transition-colors ${
                  conciseMode
                    ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {conciseMode ? 'Short: ON' : 'Short'}
              </button>
              {messages.length > 1 && (
                <button
                  type="button"
                  onClick={() => setMessages([WELCOME_MESSAGE])}
                  title="Clear chat"
                  aria-label="Clear chat"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-sunken)] hover:text-[var(--text-primary)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close VillagEirAI"
                aria-label="Close VillagEirAI"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-sunken)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3 text-xs">
            {messages.map((m, idx) => {
              const isLastAssistant =
                m.role === 'assistant' &&
                m.id !== 'welcome' &&
                !m.guarded &&
                idx === messages.length - 1 &&
                m.content.length > 170;
              return (
                <div key={m.id} className="space-y-1">
                  <div
                    className={`flex items-end gap-2 ${
                      m.role === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {m.role === 'assistant' && (
                      <img
                        src={VILLAGER_ICON_URL}
                        alt=""
                        width={24}
                        height={24}
                        aria-hidden="true"
                        className="h-6 w-6 shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--accent-gold-soft)] object-cover"
                      />
                    )}
                    <div
                      className={`max-w-[84%] rounded-2xl px-3 py-2 text-[12.5px] ${
                        m.role === 'user'
                          ? 'rounded-br-sm bg-[var(--accent-gold)] font-medium text-[var(--text-on-accent)]'
                          : m.guarded
                            ? 'rounded-bl-sm border border-[var(--status-warning)]/45 bg-[var(--bg-warning-card)] text-[var(--text-secondary)]'
                            : 'rounded-bl-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {m.role === 'assistant' ? <FormattedText text={m.content} /> : m.content}
                    </div>
                  </div>
                  {isLastAssistant && !sending && (
                    <div className="pl-8">
                      <button
                        type="button"
                        onClick={() => void sendMessage('Make that shorter please')}
                        className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-raised)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-muted)] transition-colors hover:border-[var(--border-gold)] hover:text-[var(--accent-gold-text)]"
                      >
                        Make shorter
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {messages.length === 1 && !sending && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-raised)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-gold)] hover:text-[var(--text-primary)]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {sending && (
              <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-gold)]" />
                <span>VillagEirAI is thinking…</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-raised)] p-2.5"
          >
            <label htmlFor="villageir-chat-input" className="sr-only">
              Ask VillagEirAI about Clash of Clans
            </label>
            <input
              ref={inputRef}
              id="villageir-chat-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={600}
              placeholder="Ask about Clash of Clans…"
              disabled={sending}
              className="min-h-[38px] min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-gold)] focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              aria-label="Send message"
              className="press-scale inline-flex h-9.5 w-9.5 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[var(--accent-gold)] text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      {/* Floating Villager Launcher Button */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? 'Close VillagEirAI chat' : 'Open VillagEirAI Clash of Clans assistant'}
          title="Ask VillagEirAI"
          className="press-scale group inline-flex items-center gap-2 rounded-full border border-[var(--border-gold)] bg-[var(--bg-surface)] py-1.5 pr-3.5 pl-1.5 shadow-xl shadow-black/40 transition-all hover:scale-[1.03] hover:bg-[var(--bg-surface-raised)]"
        >
          <img
            src={VILLAGER_ICON_URL}
            alt="VillagEirAI"
            width={40}
            height={40}
            className="h-10 w-10 rounded-full border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] object-cover p-0.5"
          />
          <span className="hidden font-display text-xs font-bold text-[var(--text-primary)] sm:inline">
            VillagEirAI
          </span>
        </button>
      </div>
    </div>
  );
}

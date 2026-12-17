import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Compass, X } from 'lucide-react';
import { clampStep, TOUR_STEPS, tourSelector } from '../tutorialSteps';
import { GameAsset } from './GameAsset';

interface InteractiveTutorialProps {
  onClose: (completed: boolean) => void;
  initialStep?: number;
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const SPOT_PAD = 10;
const CARD_WIDTH = 392;
const CARD_GAP = 14;

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function InteractiveTutorial({ onClose, initialStep = 0 }: InteractiveTutorialProps) {
  const [index, setIndex] = useState(() => clampStep(initialStep));
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardHeight, setCardHeight] = useState(220);
  const [viewport, setViewport] = useState(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
  }));
  const targetRef = useRef<HTMLElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const primaryRef = useRef<HTMLButtonElement | null>(null);

  const step = TOUR_STEPS[index]!;
  const isFirst = index === 0;
  const isLast = index === TOUR_STEPS.length - 1;

  const measure = useCallback(() => {
    const node = targetRef.current;
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    if (!node || !node.isConnected) {
      setRect(null);
      return;
    }
    const r = node.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, []);

  // Locate the target (retrying briefly while the dashboard mounts), highlight + scroll to it.
  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    let timer: number | undefined;

    const attach = () => {
      if (cancelled) return;
      const node = document.querySelector<HTMLElement>(tourSelector(step.target));
      if (!node) {
        attempts += 1;
        if (attempts < 25) timer = window.setTimeout(attach, 80);
        else setRect(null);
        return;
      }
      targetRef.current = node;
      node.setAttribute('data-tour-active', 'true');
      node.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'center',
      });
      measure();
    };
    attach();

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      targetRef.current?.removeAttribute('data-tour-active');
      targetRef.current = null;
    };
  }, [step.target, measure]);

  // Keep spotlight glued to the target during smooth scroll / resize / layout changes.
  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      if (!frame) {
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          measure();
        });
      }
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    if (ro) ro.observe(document.body);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      ro?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [measure]);

  useLayoutEffect(() => {
    if (cardRef.current) setCardHeight(cardRef.current.offsetHeight);
  }, [index, viewport.w]);

  useEffect(() => {
    primaryRef.current?.focus({ preventScroll: true });
  }, [index]);

  const next = useCallback(() => {
    if (isLast) onClose(true);
    else setIndex((i) => clampStep(i + 1));
  }, [isLast, onClose]);

  const back = useCallback(() => setIndex((i) => clampStep(i - 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose(false);
        return;
      }
      if (isTypingTarget(e.target)) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        back();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, back, onClose]);

  // Card placement: dock to bottom on phones or when the target fills the screen.
  const isNarrow = viewport.w < 640;
  let cardStyle: React.CSSProperties;
  if (!rect || isNarrow) {
    cardStyle = { left: 12, right: 12, bottom: 12 };
  } else {
    const width = Math.min(CARD_WIDTH, viewport.w - 24);
    const left = Math.min(Math.max(12, rect.left), viewport.w - width - 12);
    const below = rect.top + rect.height + SPOT_PAD + CARD_GAP;
    const above = rect.top - SPOT_PAD - CARD_GAP - cardHeight;
    if (below + cardHeight < viewport.h - 12) cardStyle = { left, top: below, width };
    else if (above > 12) cardStyle = { left, top: above, width };
    else cardStyle = { right: 16, bottom: 16, width };
  }

  const titleId = `tour-title-${step.id}`;

  return (
    <>
      {rect ? (
        <div
          className="tour-spotlight"
          aria-hidden="true"
          style={{
            top: rect.top - SPOT_PAD,
            left: rect.left - SPOT_PAD,
            width: rect.width + SPOT_PAD * 2,
            height: rect.height + SPOT_PAD * 2,
          }}
        />
      ) : (
        <div className="pointer-events-none fixed inset-0 z-[55] bg-[var(--bg-scrim)]" aria-hidden="true" />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={`${titleId}-body`}
        className="fixed z-[60] rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-surface)]/98 p-4 shadow-2xl shadow-black/60 backdrop-blur-md transition-[top,left,bottom] duration-300 ease-out sm:p-5"
        style={cardStyle}
      >
        <div key={step.id} className="animate-panel-enter">
          <div className="flex items-start gap-3">
            <GameAsset
              src={step.sprite}
              alt=""
              width={48}
              height={48}
              heroPedestal
              decorative
              priority
            />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--accent-gold-text)] uppercase">
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                Step {index + 1} of {TOUR_STEPS.length}
              </p>
              <h2
                id={titleId}
                className="mt-0.5 font-display text-base font-bold text-[var(--text-primary)] sm:text-lg"
              >
                {step.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onClose(false)}
              className="-mt-1 -mr-1 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)]"
              aria-label="Skip tour"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <p id={`${titleId}-body`} className="mt-2.5 text-sm text-[var(--text-secondary)]">
            {step.body}
          </p>
          {step.tryIt && (
            <p className="mt-2 rounded-lg border border-[var(--border-gold)]/60 bg-[var(--accent-gold-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-gold-text)]">
              {step.tryIt}
            </p>
          )}
          {!rect && step.id !== 'base-builder' && (
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Load a village to see this section live.
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex shrink-0 items-center gap-0.5" role="tablist" aria-label="Tour steps">
            {TOUR_STEPS.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`Go to step ${i + 1}: ${s.title}`}
                onClick={() => setIndex(i)}
                className="group inline-flex h-9 w-4 cursor-pointer items-center justify-center sm:h-8"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-300 ${
                    i === index
                      ? 'w-3.5 bg-[var(--accent-gold)]'
                      : i < index
                        ? 'w-1.5 bg-[var(--accent-gold)]/55'
                        : 'w-1.5 bg-[var(--border-strong)] group-hover:bg-[var(--text-muted)]'
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {!isLast && (
              <button
                type="button"
                onClick={() => onClose(false)}
                className="inline-flex min-h-[40px] cursor-pointer items-center rounded-xl px-2 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] sm:min-h-[36px]"
              >
                Skip
              </button>
            )}
            {!isFirst && (
              <button
                type="button"
                onClick={back}
                className="press-scale inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] sm:min-h-[36px]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back
              </button>
            )}
            <button
              ref={primaryRef}
              type="button"
              onClick={next}
              className="press-scale inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-xl bg-[var(--accent-gold)] px-3 text-xs font-bold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)] sm:min-h-[36px]"
            >
              {isLast ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Finish
                </>
              ) : (
                <>
                  Next
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

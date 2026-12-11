import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Info, MousePointerClick, X } from 'lucide-react';
import { PRIMARY_BUTTON } from '../lib/access';
import { stepsFor, type Locator, type Tour, type TourSection } from '../lib/tours';
import type { Clinician } from '../types';
import { VIEW_TRANSITION } from './MotionPrimitives';

// DESIGN_SYSTEM.md section 8.16. Content lives in src/lib/tours; this component only plays it.

const RESOLVE_TIMEOUT_MS = 12000;
// A step that carries its own fallback sentence is one that may legitimately be absent for this role, so it gives up sooner.
const FALLBACK_TIMEOUT_MS = 5000;
const HOLE_PAD = 4;
const SCRIM = 'absolute bg-slate-950/60 pointer-events-auto';
const SECONDARY_COMPACT = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap';

interface Rect { top: number; left: number; width: number; height: number }
type Status = 'loading' | 'ready' | 'missing';

const sameRect = (a: Rect, b: Rect) =>
  Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;

const isVisible = (el: Element) => el.getClientRects().length > 0 && !el.closest('[data-tour-layer]');

function findElement(locator: Locator): HTMLElement | null {
  const selector = typeof locator === 'string' ? locator : locator.sel;
  const text = typeof locator === 'string' ? '' : locator.text.toLowerCase();
  for (const el of document.querySelectorAll<HTMLElement>(selector)) {
    if (!isVisible(el)) continue;
    if (text && !(el.textContent ?? '').toLowerCase().includes(text)) continue;
    return el;
  }
  return null;
}

function scrollIntoViewIfNeeded(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  if (r.top < 72 || r.bottom > window.innerHeight - 24) el.scrollIntoView({ block: 'center', inline: 'nearest' });
}

interface GuidedTourProps {
  tour: Tour;
  clinician: Clinician;
  onNavigate: (section: TourSection) => void;
  onOpenCase: (kind: 'any' | 'editable' | 'led') => boolean;
  onMobileMenu: (open: boolean) => void;
  onEnd: (completed: boolean) => void;
}

export function GuidedTour({ tour, clinician, onNavigate, onOpenCase, onMobileMenu, onEnd }: GuidedTourProps) {
  const steps = useMemo(() => stepsFor(tour, clinician), [tour, clinician]);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<Status>('loading');
  const [rect, setRect] = useState<Rect | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  const elRef = useRef<HTMLElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const indexRef = useRef(0);
  const lockRef = useRef(false);
  const openedMenuRef = useRef(false);
  const latest = useRef({ onNavigate, onOpenCase, onMobileMenu, onEnd });
  latest.current = { onNavigate, onOpenCase, onMobileMenu, onEnd };
  indexRef.current = index;
  const step = steps[index];
  const last = index >= steps.length - 1;

  // Start on the tour's own screen, then restore focus and the drawer when the tour ends.
  useEffect(() => {
    if (tour.entry?.section) latest.current.onNavigate(tour.entry.section);
    if (tour.entry?.openCase) latest.current.onOpenCase(tour.entry.openCase);
    if (steps.length === 0) latest.current.onEnd(false);
  }, [tour, steps.length]);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      if (openedMenuRef.current) latest.current.onMobileMenu(false);
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const advance = useCallback(() => {
    if (lockRef.current) return;
    lockRef.current = true;
    if (indexRef.current >= steps.length - 1) latest.current.onEnd(true);
    else setIndex(indexRef.current + 1);
  }, [steps.length]);
  const back = useCallback(() => {
    if (lockRef.current || indexRef.current === 0) return;
    lockRef.current = true;
    setIndex(indexRef.current - 1);
  }, []);

  // Find the step's control (waiting for slow screens), follow it while it moves, and open the drawer when it lives there.
  useLayoutEffect(() => {
    if (!step) return;
    lockRef.current = false;
    const mobile = !window.matchMedia('(min-width: 1024px)').matches;
    if (mobile && step.menu) {
      openedMenuRef.current = true;
      latest.current.onMobileMenu(true);
    } else if (mobile && openedMenuRef.current) {
      openedMenuRef.current = false;
      latest.current.onMobileMenu(false);
    }
    if (!step.target) {
      elRef.current = null;
      setRect(null);
      setStatus('ready');
      return;
    }
    const target = step.target;
    elRef.current = null; // never reuse the previous step's control, even when it is still on screen
    const started = performance.now();
    let scrolled = false;
    let frame = 0;
    const tick = () => {
      let el = elRef.current;
      if (!el || !el.isConnected || !isVisible(el)) {
        el = findElement(target);
        elRef.current = el;
        scrolled = false;
      }
      if (el) {
        if (!scrolled) {
          scrollIntoViewIfNeeded(el);
          scrolled = true;
        }
        const r = el.getBoundingClientRect();
        const next = { top: r.top, left: r.left, width: r.width, height: r.height };
        setRect((previous) => (previous && sameRect(previous, next) ? previous : next));
        setStatus('ready');
      } else {
        setRect(null);
        setStatus(performance.now() - started > (step.fallback ? FALLBACK_TIMEOUT_MS : RESOLVE_TIMEOUT_MS) ? 'missing' : 'loading');
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [step]);

  // Pressing the highlighted navigation control moves on to the next step.
  useEffect(() => {
    if (!step?.click) return;
    const onClick = (e: MouseEvent) => {
      const el = elRef.current;
      if (el && e.target instanceof Node && el.contains(e.target)) window.setTimeout(advance, 0);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [step, advance]);

  // Focus moves to the card on every step so keyboard and screen-reader users land on it.
  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, [step]);

  const canBack = index > 0 && !steps[index - 1]?.click;
  const onNext = () => {
    const el = elRef.current;
    if (step?.click && status === 'ready' && el && el.isConnected && !(el instanceof HTMLButtonElement && el.disabled)) el.click();
    else advance();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (!cardRef.current?.contains(document.activeElement)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        latest.current.onEnd(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        document.querySelector<HTMLElement>('[data-tour-next]')?.click();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        back();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [back]);

  const hole = status === 'ready' && rect && step?.target
    ? (() => {
        const top = Math.max(0, rect.top - HOLE_PAD);
        const left = Math.max(0, rect.left - HOLE_PAD);
        return { top, left, bottom: Math.min(viewport.h, rect.top + rect.height + HOLE_PAD), right: Math.min(viewport.w, rect.left + rect.width + HOLE_PAD) };
      })()
    : null;
  const sheet = viewport.w < 640;
  const placement: 'center' | 'sheet' | 'anchored' = !hole ? 'center' : sheet ? 'sheet' : 'anchored';
  const sheetAtTop = Boolean(hole && (hole.top + hole.bottom) / 2 > viewport.h / 2);

  // Beside the control when there is room (right, below, left, above), kept inside the viewport.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || !hole || sheet) return;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const gap = 12;
    const options = [
      { left: hole.right + gap, top: hole.top },
      { left: hole.left, top: hole.bottom + gap },
      { left: hole.left - w - gap, top: hole.top },
      { left: hole.left, top: hole.top - h - gap },
    ];
    const fits = (o: { left: number; top: number }) => o.left >= 8 && o.top >= 8 && o.left + w <= viewport.w - 8 && o.top + h <= viewport.h - 8;
    const pick = options.find(fits) ?? options[1];
    const left = Math.min(Math.max(8, pick.left), Math.max(8, viewport.w - w - 8));
    const top = Math.min(Math.max(8, pick.top), Math.max(8, viewport.h - h - 8));
    setPos((previous) => (previous && previous.left === left && previous.top === top ? previous : { left, top }));
  }, [step, status, hole?.top, hole?.left, hole?.right, hole?.bottom, viewport.w, viewport.h, sheet]);

  if (!step) return null;
  const instruction = step.instruction ?? (step.click ? 'Click the highlighted control, or press Next.' : undefined);
  const holeStyle = hole ? { top: hole.top, left: hole.left, width: hole.right - hole.left, height: hole.bottom - hole.top } : undefined;

  return createPortal(
    <div data-tour-layer className="fixed inset-0 z-[55] pointer-events-none no-print">
      {hole && holeStyle ? (
        <>
          <div className={SCRIM} style={{ top: 0, left: 0, width: viewport.w, height: hole.top }} />
          <div className={SCRIM} style={{ top: hole.bottom, left: 0, width: viewport.w, height: Math.max(0, viewport.h - hole.bottom) }} />
          <div className={SCRIM} style={{ top: hole.top, left: 0, width: hole.left, height: holeStyle.height }} />
          <div className={SCRIM} style={{ top: hole.top, left: hole.right, width: Math.max(0, viewport.w - hole.right), height: holeStyle.height }} />
          {/* A step that does not ask for a click keeps the highlighted control inert so the tour stays on its path. */}
          {!step.click && <div className="absolute pointer-events-auto" style={holeStyle} />}
          <div data-tour-frame className="absolute rounded-md border-2 border-blue-700 dark:border-sky-400 pointer-events-none" style={holeStyle} />
        </>
      ) : (
        <div className={`${SCRIM} inset-0`} />
      )}

      <div className={placement === 'center' ? 'absolute inset-0 flex items-center justify-center p-4 pointer-events-none' : 'contents'}>
        <motion.div
          key={`${tour.id}:${step.id}`}
          ref={cardRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby="tour-step-title"
          tabIndex={-1}
          data-tour-card
          data-tour-id={tour.id}
          data-step-id={step.id}
          data-status={status}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={VIEW_TRANSITION}
          style={placement === 'anchored' && pos ? { left: pos.left, top: pos.top } : undefined}
          className={`rounded-lg bg-panel border border-hairline p-4 shadow-2xl pointer-events-auto outline-none ${
            placement === 'sheet'
              ? `fixed inset-x-3 ${sheetAtTop ? 'top-3' : 'bottom-3'}`
              : `w-[340px] max-w-[calc(100vw-1.5rem)] ${placement === 'anchored' ? 'fixed' : ''}`
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">Step {index + 1} of {steps.length}</p>
            <button
              type="button"
              onClick={() => latest.current.onEnd(false)}
              aria-label="End guided tour"
              className="p-1.5 -mr-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <h2 id="tour-step-title" className="mt-1 font-display text-sm font-semibold text-ink">{step.title}</h2>
          {status === 'loading' ? (
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">Loading this screen...</p>
          ) : status === 'missing' ? (
            <p className="mt-1.5 flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
              <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span>{step.fallback ?? 'This control is not on your screen right now. That can be normal for your role. Press Next to continue.'}</span>
            </p>
          ) : (
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{step.body}</p>
          )}
          {status === 'ready' && instruction && (
            <p className="mt-2.5 flex items-start gap-2 text-xs font-medium text-blue-700 dark:text-sky-400">
              <MousePointerClick className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{instruction}</span>
            </p>
          )}
          <div
            className="mt-3 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
            role="progressbar"
            aria-label="Tour progress"
            aria-valuemin={1}
            aria-valuemax={steps.length}
            aria-valuenow={index + 1}
          >
            <motion.div
              className="h-full w-full origin-left rounded-full bg-blue-700 dark:bg-sky-400"
              initial={false}
              animate={{ scaleX: (index + 1) / steps.length }}
              transition={VIEW_TRANSITION}
            />
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
            {last ? <span /> : (
              <button
                type="button"
                onClick={() => latest.current.onEnd(false)}
                className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 font-medium transition-colors"
              >
                Skip Tour
              </button>
            )}
            <div className="flex items-center gap-2">
              {canBack && (
                <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={back} className={SECONDARY_COMPACT}>
                  Back
                </motion.button>
              )}
              <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={onNext} data-tour-next className={PRIMARY_BUTTON}>
                {last ? 'Finish' : 'Next'}
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>
    </div>,
    document.body,
  );
}

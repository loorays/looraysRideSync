import { motion } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';

interface AppLogoProps {
  className?: string;
  onRandomizeTheme?: () => void;
  onResetTheme?: () => void;
  title?: string;
}

export function AppLogo({
  className = 'w-7 h-7',
  onRandomizeTheme,
  onResetTheme,
  title,
}: AppLogoProps) {
  const gradId = useId();
  const isInteractive = Boolean(onRandomizeTheme || onResetTheme);

  const [isPressing, setIsPressing] = useState(false);
  const [pulseSeq, setPulseSeq] = useState(0);
  const [pulseKind, setPulseKind] = useState<'click' | 'reset'>('click');
  const isPressingRef = useRef(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const bounceRef = useRef<HTMLSpanElement | null>(null);

  const clearTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => () => clearTimer(), []);

  const triggerBounce = (kind: 'click' | 'reset') => {
    setPulseKind(kind);
    setPulseSeq((s) => s + 1);
    const el = bounceRef.current;
    if (!el || typeof el.animate !== 'function') return;
    try {
      el.getAnimations().forEach((anim) => anim.cancel());
      if (kind === 'reset') {
        el.animate(
          [
            { transform: 'scale(0.84) rotate(-18deg)' },
            { transform: 'scale(1.16) rotate(12deg)', offset: 0.45 },
            { transform: 'scale(1) rotate(0deg)' },
          ],
          { duration: 480, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
      } else {
        el.animate(
          [
            { transform: 'scale(0.88) rotate(-8deg)' },
            { transform: 'scale(1.13) rotate(14deg)', offset: 0.45 },
            { transform: 'scale(1) rotate(0deg)' },
          ],
          { duration: 400, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
      }
    } catch {
      // Ignore animation errors in restricted environments
    }
  };

  const svgElement = (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--accent-light)' }} />
          <stop offset="50%" style={{ stopColor: 'var(--accent)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--accent-dark)' }} />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8.5" fill={`url(#${gradId})`} />
      <path
        d="M23.2 14.4A7.6 7.6 0 1 0 21.4 21.4"
        stroke="white"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M12.6 18.2L16 12.2L19.4 18.2"
        stroke="white"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  if (!isInteractive) {
    return <span className={`inline-block ${className}`}>{svgElement}</span>;
  }

  return (
    <button
      type="button"
      title={title}
      aria-label={title ?? 'Logo'}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        clearTimer();
        longPressFiredRef.current = false;
        isPressingRef.current = true;
        setIsPressing(true);
        longPressTimerRef.current = window.setTimeout(() => {
          longPressFiredRef.current = true;
          isPressingRef.current = false;
          setIsPressing(false);
          triggerBounce('reset');
          try {
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(18);
            }
          } catch {
            // Ignore vibration error
          }
          onResetTheme?.();
        }, 550);
      }}
      onPointerUp={() => {
        clearTimer();
        const wasPressing = isPressingRef.current;
        isPressingRef.current = false;
        setIsPressing(false);
        if (wasPressing && !longPressFiredRef.current) {
          triggerBounce('click');
          onRandomizeTheme?.();
        }
      }}
      onPointerLeave={() => {
        clearTimer();
        isPressingRef.current = false;
        setIsPressing(false);
      }}
      onPointerCancel={() => {
        clearTimer();
        isPressingRef.current = false;
        setIsPressing(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerBounce('click');
          onRandomizeTheme?.();
        }
      }}
      className={`relative inline-flex items-center justify-center select-none touch-none cursor-pointer focus:outline-none ${className}`}
    >
      {/* Expanding ripple feedback on click / long-press reset */}
      {pulseSeq > 0 && (
        <motion.span
          key={`${pulseKind}-${pulseSeq}`}
          aria-hidden="true"
          initial={{ scale: 0.9, opacity: 0.75 }}
          animate={{ scale: pulseKind === 'reset' ? 1.85 : 1.6, opacity: 0 }}
          transition={{ type: 'tween', duration: pulseKind === 'reset' ? 0.55 : 0.42, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-0 rounded-[9px] border-2 border-[var(--accent)]"
        />
      )}

      {/* Circular progress charge indicator during long-press */}
      {isPressing && (
        <svg
          viewBox="0 0 38 38"
          className="pointer-events-none absolute -inset-1 w-[calc(100%+8px)] h-[calc(100%+8px)] -rotate-90"
          aria-hidden="true"
        >
          <motion.rect
            x="2"
            y="2"
            width="34"
            height="34"
            rx="10"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.2"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0.4 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ type: 'tween', duration: 0.55, ease: 'linear' }}
          />
        </svg>
      )}

      {/* Springy press container + stable SVG bounce layer */}
      <motion.span
        animate={{ scale: isPressing ? 0.86 : 1 }}
        transition={{ type: 'spring', stiffness: 480, damping: 22 }}
        className="w-full h-full block rounded-[9px] overflow-hidden"
      >
        <span ref={bounceRef} className="w-full h-full block">
          {svgElement}
        </span>
      </motion.span>
    </button>
  );
}

import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import type { Translations } from '@/src/i18n/translations';

interface LogoGuideBubbleProps {
  open: boolean;
  t: Translations;
  onDismiss: () => void;
}

export function LogoGuideBubble({ open, t, onDismiss }: LogoGuideBubbleProps) {
  useEffect(() => {
    if (!open) return;

    const handleDocumentClick = () => {
      onDismiss();
    };

    // Defer binding by one macrotask so the click that navigated to dashboard does not immediately dismiss
    const timer = window.setTimeout(() => {
      document.addEventListener('click', handleDocumentClick, true);
    }, 50);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', handleDocumentClick, true);
    };
  }, [open, onDismiss]);

  return (
    <AnimatePresence>
      {open && (
        <motion.button
          type="button"
          onClick={onDismiss}
          initial={{ opacity: 0, y: -4, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -3, scale: 0.96 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="absolute left-0 top-full mt-[7px] z-50 inline-flex items-center px-4 py-2 rounded-full bg-white dark:bg-[#181D26] border border-[rgb(var(--accent-rgb)/0.32)] dark:border-[rgb(var(--accent-rgb)/0.42)] drop-shadow-[0_4px_16px_rgb(var(--accent-rgb)/0.26)] dark:drop-shadow-[0_4px_18px_rgb(var(--accent-rgb)/0.36)] whitespace-nowrap cursor-pointer select-none focus:outline-none"
        >
          {/* Seamlessly connected speech-bubble beak pointing at the center of the Logo */}
          <svg
            aria-hidden="true"
            viewBox="0 0 14 8"
            fill="none"
            className="absolute -top-[6.5px] left-4 -translate-x-1/2 w-3.5 h-2 pointer-events-none"
          >
            <path
              d="M0.5 8 L5.7 1.8 C6.4 1.1 7.6 1.1 8.3 1.8 L13.5 8 Z"
              fill="currentColor"
              className="text-white dark:text-[#181D26]"
            />
            <path
              d="M0.5 7 L5.7 1.8 C6.4 1.1 7.6 1.1 8.3 1.8 L13.5 7"
              stroke="currentColor"
              strokeWidth="1"
              strokeLinecap="round"
              className="text-[rgb(var(--accent-rgb)/0.32)] dark:text-[rgb(var(--accent-rgb)/0.42)]"
            />
          </svg>

          <span className="text-[11px] font-medium tracking-[0.01em] text-slate-600 dark:text-slate-300 leading-none">
            {t.dashboard.logoGuideTitle}
          </span>
        </motion.button>
      )}
    </AnimatePresence>
  );
}

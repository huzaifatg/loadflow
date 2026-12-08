'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { HelpCircle, X, ArrowRight, ExternalLink } from 'lucide-react';
import { CONTEXTUAL_HELP, type HelpTopicId } from '@/lib/guidance/help-content';
import { cn } from '@/lib/utils';

export interface ContextualHelpProps {
  topic: HelpTopicId;
  variant?: 'icon' | 'link';
  label?: string;
  align?: 'left' | 'right';
  /** Set true inside active forms so opening the Guide never risks unsaved edits. */
  preserveFormContext?: boolean;
  className?: string;
}

export function ContextualHelp({
  topic,
  variant = 'icon',
  label,
  align = 'left',
  preserveFormContext = false,
  className,
}: ContextualHelpProps) {
  const item = CONTEXTUAL_HELP[topic];
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!item) return null;

  const triggerLabel = label || (variant === 'link' ? 'How does this work?' : `Help: ${item.title}`);
  const guideHref = `/guide#${item.guideSectionId}`;

  return (
    <div ref={containerRef} className={cn('relative inline-flex items-center', className)}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={variant === 'icon' ? triggerLabel : undefined}
        title={variant === 'icon' ? item.title : undefined}
        className={cn(
          'inline-flex items-center gap-1.5 transition-colors cursor-pointer',
          variant === 'icon'
            ? 'h-6 w-6 justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700'
            : 'rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-600 shadow-2xs hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900',
          open && variant === 'icon' && 'bg-primary-50 text-primary-600',
          open && variant === 'link' && 'border-primary-300 bg-primary-50/40 text-primary-700'
        )}
      >
        <HelpCircle className={cn(variant === 'icon' ? 'h-4 w-4' : 'h-3.5 w-3.5 text-primary-600')} aria-hidden="true" />
        {variant === 'link' && <span>{triggerLabel}</span>}
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={item.title}
          className={cn(
            'absolute top-full mt-2 z-40 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-gray-200 bg-white p-4 text-left shadow-lg animate-pop-in',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-xs font-bold text-gray-900 leading-snug">
              {item.title}
            </h3>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
              aria-label="Close help"
              className="rounded-md p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <p className="mt-1.5 text-xs leading-relaxed text-gray-600">
            {item.summary}
          </p>

          <ul className="mt-2.5 space-y-1.5 text-[11px] leading-relaxed text-gray-600 list-disc pl-4">
            {item.bullets.map((bullet, idx) => (
              <li key={idx}>{bullet}</li>
            ))}
          </ul>

          <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between gap-2">
            <Link
              href={guideHref}
              onClick={() => setOpen(false)}
              target={preserveFormContext ? '_blank' : undefined}
              rel={preserveFormContext ? 'noopener noreferrer' : undefined}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-600 hover:text-primary-700 hover:underline"
            >
              <span>{item.guideLinkLabel}</span>
              {preserveFormContext ? (
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : (
                <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

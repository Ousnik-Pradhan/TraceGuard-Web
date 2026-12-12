import React from 'react';
import { Loader2, X } from 'lucide-react';
import type { InvestigationVerdict, ProjectStatus } from '../../types.ts';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  disabled,
  children,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium rounded border whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

  const sizes = {
    sm: 'h-8 px-3 text-xs',
    md: 'h-9 px-3.5 text-sm',
  }[size];

  const variants = {
    primary: 'bg-blue-700 text-white border-blue-800 hover:bg-blue-800',
    secondary: 'bg-white text-gray-800 border-gray-300 hover:bg-gray-50',
    ghost: 'bg-transparent text-gray-700 border-transparent hover:bg-gray-100',
    danger: 'bg-white text-red-700 border-red-300 hover:bg-red-50',
  }[variant];

  return (
    <button
      disabled={disabled || loading}
      className={`${base} ${sizes} ${variants} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );
}

export function ProjectStatusText({ status }: { status: ProjectStatus }) {
  if (status === 'active') {
    return <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">Active</span>;
  }
  if (status === 'draft') {
    return <span className="text-xs font-medium text-amber-700 whitespace-nowrap">Draft</span>;
  }
  return <span className="text-xs font-medium text-gray-500 whitespace-nowrap">Archived</span>;
}

export function VerdictText({ verdict }: { verdict: InvestigationVerdict }) {
  if (verdict === 'confirmed') {
    return (
      <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
        Confirmed Match
      </span>
    );
  }
  if (verdict === 'uncertain') {
    return (
      <span className="text-xs font-semibold text-amber-700 whitespace-nowrap">
        Uncertain Match
      </span>
    );
  }
  return (
    <span className="text-xs font-semibold text-gray-600 whitespace-nowrap">Inconclusive</span>
  );
}

export function NoticeBanner({
  tone = 'neutral',
  title,
  message,
  onDismiss,
}: {
  tone?: 'error' | 'success' | 'warning' | 'neutral';
  title?: string;
  message: string;
  onDismiss?: () => void;
}) {
  const styles = {
    error: 'bg-red-50 border-red-300 text-red-900',
    success: 'bg-emerald-50 border-emerald-300 text-emerald-900',
    warning: 'bg-amber-50 border-amber-300 text-amber-900',
    neutral: 'bg-gray-50 border-gray-300 text-gray-800',
  }[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 px-3.5 py-2.5 rounded border text-sm ${styles}`}
    >
      <div className="space-y-0.5 min-w-0">
        {title && <p className="font-semibold text-xs">{title}</p>}
        <p className="text-sm leading-snug">{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notice"
          className="p-0.5 rounded hover:bg-black/5 shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white border border-gray-300 rounded shadow-md overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 py-3.5 bg-gray-50 border-b border-gray-300">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
            {description && <p className="text-xs text-gray-600 mt-0.5">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 text-gray-500 hover:text-gray-900 rounded hover:bg-gray-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 4, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-gray-200">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div
          key={rIdx}
          className="grid gap-4 px-4 py-3"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: cols }).map((__, cIdx) => (
            <div key={cIdx} className="h-3.5 bg-gray-200 rounded-sm" />
          ))}
        </div>
      ))}
    </div>
  );
}

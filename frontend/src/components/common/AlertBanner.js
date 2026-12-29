import React from 'react';
import { CircleAlert, Info, TriangleAlert, X } from 'lucide-react';
import './AlertBanner.css';

export default function AlertBanner({ type = 'info', children, onDismiss }) {
  const Icon = type === 'error' ? CircleAlert : type === 'warning' ? TriangleAlert : Info;
  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`alert-banner alert-banner--${type}`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 break-words">{children}</div>
      </div>
      {onDismiss && (
        <button type="button" className="shrink-0" aria-label="Dismiss notification" onClick={onDismiss}>
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

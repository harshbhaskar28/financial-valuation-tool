import React from 'react';
import { X } from 'lucide-react';
import './AlertBanner.css';

export default function AlertBanner({ type = 'info', children, onDismiss }) {
  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`alert-banner alert-banner--${type}`}
    >
      <div className="min-w-0 break-words">{children}</div>
      {onDismiss && (
        <button type="button" className="shrink-0" aria-label="Dismiss notification" onClick={onDismiss}>
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

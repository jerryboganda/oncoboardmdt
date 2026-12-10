import { Component, type ErrorInfo, type ReactNode } from 'react';
import { SECONDARY_BUTTON } from '../lib/access';

interface State {
  failed: boolean;
}

// Last resort: a render error anywhere would otherwise leave a blank page with no way back.
export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[app] Render error', error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="min-h-screen bg-canvas text-ink p-6">
        <div role="alert" className="p-6 max-w-xl mx-auto mt-10 rounded-lg bg-panel border border-rose-300 dark:border-rose-800 space-y-2">
          <h1 className="font-display text-base font-semibold text-rose-700 dark:text-rose-400">
            Something went wrong
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            The screen could not be displayed. Saved clinical records are unaffected. Reload the page to continue.
          </p>
          <button type="button" className={`mt-2 ${SECONDARY_BUTTON}`} onClick={() => window.location.reload()}>
            Reload Page
          </button>
        </div>
      </div>
    );
  }
}

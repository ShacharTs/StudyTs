import { Component, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '../designNext/ui/Button';
import { EmptyState } from '../designNext/ui/EmptyState';
import { areaLog } from '../../core/logger';

const log = areaLog('window');

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  retryLabel?: string;
}

interface State {
  hasError: boolean;
  /** The crash message, shown under the title (Figma 02 Lobby · Something went wrong). */
  message?: string;
}

/** Catches render crashes in its subtree so one bad component can't white-screen the whole app. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error: unknown, errorInfo: { componentStack?: string | null }) {
    // Log the real stack + component stack, not just String(error) - a bare
    // "Maximum update depth exceeded" message names no component and makes
    // render-loop bugs unreadable (see todo/15-render-crash-on-load.md).
    log.error('A screen part crashed while drawing', { componentStack: errorInfo?.componentStack ?? undefined }, error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <EmptyState
          icon={AlertTriangle}
          title={this.props.fallbackTitle ?? 'Something went wrong rendering this content.'}
          hint={this.state.message}
          actions={
            <Button variant="primary" size="sm" icon={RefreshCw} onClick={() => this.setState({ hasError: false, message: undefined })}>
              {this.props.retryLabel ?? 'Try Again'}
            </Button>
          }
        />
      );
    }
    return this.props.children;
  }
}

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button, Card } from './ui';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected error' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFFFFF] dark:bg-[#150D09] p-6">
        <Card padding="lg" className="max-w-md w-full text-center space-y-4">
          <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-md bg-[#FDEEEC] dark:bg-[#2A1514] text-[#B42318] dark:text-[#F59C95]">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
            Something went wrong
          </h1>
          <p className="text-xs text-[#4F3629] dark:text-[#D9CBB5] break-words">
            {this.state.message.trim().startsWith('{') || this.state.message.includes('"authInfo"')
              ? 'An unexpected data error occurred. Please reload the page and try again.'
              : this.state.message}
          </p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => window.location.reload()}
          >
            Reload page
          </Button>
        </Card>
      </div>
    );
  }
}

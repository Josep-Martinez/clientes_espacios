import { Component, type ErrorInfo, type ReactNode } from "react";

type ViewErrorBoundaryProps = {
  children: ReactNode;
  fallback: ReactNode;
};

type ViewErrorBoundaryState = {
  hasError: boolean;
};

export class ViewErrorBoundary extends Component<
  ViewErrorBoundaryProps,
  ViewErrorBoundaryState
> {
  state: ViewErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ViewErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error("A BuqFit view could not render.", error, errorInfo);
  }

  render(): ReactNode {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

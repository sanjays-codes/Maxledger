import { Component, type ReactNode } from "react";

interface State {
  failed: boolean;
}

/**
 * Keeps a chart that fails to load (for example its code chunk) from taking
 * the whole screen down. The numbers are still in the "View as table" list
 * and the text summary next to it.
 */
export default class ChartBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <p className="an-chart-summary" role="status">
          The chart could not load. The same numbers are in the table below.
        </p>
      );
    }

    return this.props.children;
  }
}

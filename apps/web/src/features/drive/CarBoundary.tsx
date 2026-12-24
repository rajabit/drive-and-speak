import { Component, type ReactNode } from 'react'

/** The car file can fail to arrive. The learner then gets a way on instead of an empty page. */
export class CarBoundary extends Component<
  { fallback(retry: () => void): ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    return this.state.failed ? this.props.fallback(() => location.reload()) : this.props.children
  }
}

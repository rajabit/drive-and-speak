import { Component, type ReactNode } from 'react'

/** The street may not arrive, or the browser may not draw 3D. The screens beside it must stay. */
export class RoadBoundary extends Component<
  { onFail(): void; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch() {
    this.props.onFail()
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}

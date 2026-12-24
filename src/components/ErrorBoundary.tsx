import { Component, type ReactNode } from 'react'

/** Keeps one broken page from taking the whole site down. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="mx-auto my-16 max-w-lg border-l-2 border-down bg-card py-6 pl-6 pr-5">
        <h2 className="t-section">This page could not be shown</h2>
        <p className="mt-2 text-sm text-mute">Your saved strategies are not affected. Reload the page to try again.</p>
        <button className="btn-primary mt-5" onClick={() => window.location.reload()}>Reload page</button>
      </div>
    )
  }
}

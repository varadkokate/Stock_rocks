import { Component, type ReactNode } from 'react'

/** Keeps one broken page from taking the whole site down. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="mx-auto my-16 max-w-md rounded-xl border border-line bg-card p-6 text-center">
        <h2 className="text-lg font-semibold">This page could not be shown</h2>
        <p className="mt-2 text-sm text-mute">Your saved strategies are not affected. Reload the page to try again.</p>
        <button className="btn-primary mt-5" onClick={() => window.location.reload()}>Reload page</button>
      </div>
    )
  }
}

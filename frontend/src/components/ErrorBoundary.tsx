import { Component, type ErrorInfo, type ReactNode } from 'react'
import { describeError, reportCrash } from '../utils/crashReport'
import CrashScreen from './CrashScreen'

const CHUNK_RELOAD_KEY = 'eb-chunk-reload'

function isChunkLoadError(error: Error): boolean {
  return (
    error.name === 'ChunkLoadError' ||
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
      error.message,
    )
  )
}

/** The first missing file of a tab means a new version went out: reload into it, once. */
function claimReload(): boolean {
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_KEY)) return false
    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1')
    return true
  } catch {
    // Without storage there is no telling a first reload from the tenth.
    return false
  }
}

interface ErrorBoundaryProps {
  children: ReactNode
  /** A new value tries the children again: the page's address, so leaving a crashed page works. */
  resetKey?: string
}

interface ErrorBoundaryState {
  failed: boolean
  reloading: boolean
}

/** Shows the "something went wrong" screen for what crashed inside, and reports it. */
class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false, reloading: false }

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { failed: true }
  }

  componentDidCatch(thrown: unknown, info: ErrorInfo) {
    console.error('A page crashed:', thrown, info)
    if (thrown instanceof Error && isChunkLoadError(thrown) && claimReload()) {
      this.setState({ reloading: true })
      window.location.reload()
      return
    }
    const { message, source } = describeError(thrown)
    reportCrash(message || 'Unknown error', source)
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false, reloading: false })
  }

  render() {
    if (this.state.reloading) return null
    if (this.state.failed) return <CrashScreen />
    return this.props.children
  }
}

export default ErrorBoundary

import { Link } from 'react-router'
import { Heading } from '../ui'

export default function NotFound() {
  return (
    <div className="flex items-center justify-center py-16 px-4">
      <div className="max-w-md w-full text-center">
        <div className="mb-8">
          <Heading as="h1" size="hero" className="text-9xl text-track dark:text-ink-3">404</Heading>
          <div className="text-6xl mb-4">🏀</div>
        </div>
        
        <div className="mb-8">
          <Heading size="page" className="mb-2">
            Page Not Found
          </Heading>
          <p className="text-ink-4 mb-6">
            Looks like this play didn't make it to the court. The page you're looking for doesn't exist.
          </p>
        </div>
        
        <div className="space-y-4">
          <Link
            to="/"
            className="inline-flex items-center px-6 py-3 border border-transparent text-base font-medium rounded-md text-white bg-accent hover:bg-accent-hover transition-colors duration-200"
          >
            <span className="mr-2">🏠</span>
            Back to Dashboard
          </Link>
          
          <div className="text-sm text-muted">
            <Link to="/rankings" className="text-accent hover:text-focus mx-2">
              Rankings
            </Link>
            •
            <Link to="/trade" className="text-accent hover:text-focus mx-2">
              Trade Analyzer
            </Link>
            •
            <Link to="/analytics" className="text-accent hover:text-focus mx-2">
              Analytics
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
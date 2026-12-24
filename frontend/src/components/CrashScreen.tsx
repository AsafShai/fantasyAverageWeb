import { Button, Card, Heading } from '../ui'

/** Shown in place of a page that crashed. */
export default function CrashScreen() {
  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <Card role="alert" className="p-6 text-center">
        <Heading size="card">Something went wrong</Heading>
        <p className="mt-1 text-sm text-ink-4">This page ran into a problem. Reloading usually fixes it.</p>
        <Button variant="primary" className="mt-4" onClick={() => window.location.reload()}>Reload</Button>
      </Card>
    </div>
  )
}

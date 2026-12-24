const LoadingSpinner = () => {
  return (
    <div className="flex items-center justify-center py-12">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent"></div>
      <span className="ml-3 text-ink-4">Loading...</span>
    </div>
  )
}

export default LoadingSpinner
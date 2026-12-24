import { Heading } from '../ui'

interface ErrorMessageProps {
  message: string
}

const ErrorMessage = ({ message }: ErrorMessageProps) => {
  return (
    <div className="bg-tint-red border border-line-red rounded-md p-4">
      <div className="flex">
        <div className="ml-3">
          <Heading as="h3" size="small" className="font-medium text-on-chip-red">Error</Heading>
          <div className="mt-2 text-sm text-danger-strong">
            <p>{message}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ErrorMessage
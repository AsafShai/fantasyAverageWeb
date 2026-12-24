import React, { useState } from 'react';
import { Button } from '../ui'

interface CollapsibleTableProps {
  title: string;
  collapsedLabel?: string;
  children: React.ReactNode;
  defaultExpanded?: boolean;
}

export const CollapsibleTable: React.FC<CollapsibleTableProps> = ({
  title,
  collapsedLabel,
  children,
  defaultExpanded = false,
}) => {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  return (
    <div className="border border-line rounded-lg overflow-hidden">
      <Button variant="ghost" size="bare"
        onClick={() => setIsExpanded(!isExpanded)}
        aria-expanded={isExpanded}
        className="w-full rounded-none px-4 py-3 bg-sunken hover:bg-sunken-2 flex items-center justify-between text-left"
      >
        <div>
          <h3 className="font-medium text-ink">{title}</h3>
          {!isExpanded && collapsedLabel && (
            <p className="text-sm text-ink-4 mt-1">{collapsedLabel}</p>
          )}
        </div>
        <span
          aria-hidden="true"
          className={`transform transition-transform duration-200 text-muted ${
            isExpanded ? 'rotate-180' : ''
          }`}
        >
          ▼
        </span>
      </Button>
      
      {isExpanded && (
        <div className="bg-surface">
          {children}
        </div>
      )}
    </div>
  );
};
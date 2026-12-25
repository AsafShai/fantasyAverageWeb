import { memo } from 'react'
import type { StoredNotification } from '../../types/injury';
import { fmtTimestamp, formatNotification as formatMessage, notificationIcon as typeIcon } from './injuryFormat';
import { Card, Heading } from '../../ui'

interface Props {
  notifications: StoredNotification[];
}

function NotificationsPanel({ notifications }: Props) {
  return (
    <Card look="outlined" className="flex flex-col h-full shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-sunken sticky top-0 z-10">
        <Heading size="small" className="font-semibold text-ink-3">Notifications</Heading>
        {notifications.length > 0 && (
          <span className="bg-accent-bright text-white text-xs font-bold px-2 py-0.5 rounded-full">
            {notifications.length}
          </span>
        )}
      </div>

      <div className="lg:flex-1 lg:overflow-y-auto">
        {notifications.length === 0 ? (
          <div className="flex items-center justify-center h-full text-faint text-sm">
            No notifications yet
          </div>
        ) : (
          <ul className="divide-y divide-line-soft">
            {notifications.map(n => (
              <li key={n.id} className="px-3 py-3 hover:bg-sunken transition-colors">
                <div className="flex gap-2 items-start">
                  <span className="text-base leading-tight mt-0.5">{typeIcon(n.type)}</span>
                  <div className="min-w-0">
                    <p className="text-xs text-ink-2 leading-snug break-words">
                      {formatMessage(n)}
                    </p>
                    <p className="text-xs text-faint mt-0.5">{fmtTimestamp(n.timestamp)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

export default memo(NotificationsPanel)

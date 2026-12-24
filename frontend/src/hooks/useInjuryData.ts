import { useState, useEffect } from 'react';
import type { InjuryRecord, InjuryNotification } from '../types/injury';
import { injuryRecordKey } from '../utils/injuryBadges';
import { useInjuryNotifications } from './useInjuryNotifications';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api';
const HIGHLIGHT_MS = 30_000;
const EMPTY_RECORDS: InjuryRecord[] = [];
const EMPTY_HIGHLIGHTS: ReadonlyMap<string, number> = new Map();

interface InjurySnapshot {
  records: InjuryRecord[];
  recentlyUpdated: ReadonlyMap<string, number>;
}

function updateSnapshot(prev: InjurySnapshot | null, records: InjuryRecord[], now: number): InjurySnapshot {
  // The first successful load is the baseline, even if it is empty.
  if (!prev) return { records, recentlyUpdated: EMPTY_HIGHLIGHTS };

  const previousStatuses = new Map(prev.records.map(record => [injuryRecordKey(record), record.status]));
  const recentlyUpdated = new Map<string, number>();
  for (const record of records) {
    const key = injuryRecordKey(record);
    const expiresAt = previousStatuses.get(key) === record.status
      ? prev.recentlyUpdated.get(key)
      : now + HIGHLIGHT_MS;
    if (expiresAt !== undefined && expiresAt > now) recentlyUpdated.set(key, expiresAt);
  }
  return { records, recentlyUpdated };
}

export function useInjuryData() {
  const [snapshot, setSnapshot] = useState<InjurySnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastReportTime, setLastReportTime] = useState<string | null>(null);
  const { notifications, loadHistory, addNotification } = useInjuryNotifications();

  useEffect(() => {
    const initialRequest = new AbortController();
    let reportRequest: AbortController | undefined;
    let receivedReportUpdate = false;
    let reconnecting = false;

    async function refreshReport() {
      reportRequest?.abort();
      const request = new AbortController();
      reportRequest = request;
      try {
        const res = await fetch(`${API_BASE}/injuries/`, { signal: request.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const records: InjuryRecord[] = await res.json();
        if (request.signal.aborted) return;
        const now = Date.now();
        setSnapshot(prev => updateSnapshot(prev, records, now));
        setError(null);
      } catch {
        if (!request.signal.aborted) setError('Failed to load injury data. Retrying on reconnect.');
      }
    }

    void refreshReport();
    fetch(`${API_BASE}/injuries/notifications`, { signal: initialRequest.signal })
      .then(r => r.ok ? r.json() : [])
      .then((past: InjuryNotification[]) => {
        if (!initialRequest.signal.aborted) loadHistory(past);
      })
      .catch(() => {});
    fetch(`${API_BASE}/injuries/status`, { signal: initialRequest.signal })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!initialRequest.signal.aborted && !receivedReportUpdate && data?.last_report_time) {
          setLastReportTime(data.last_report_time);
        }
      })
      .catch(() => {});

    const es = new EventSource(`${API_BASE}/injuries/stream`);

    es.onmessage = event => {
      try {
        const notif: InjuryNotification = JSON.parse(event.data as string);
        addNotification(notif);
      } catch {
        // Malformed event — ignore
      }
    };

    es.addEventListener('fetch_update', (event: MessageEvent) => {
      try {
        const { report_time } = JSON.parse(event.data as string);
        if (typeof report_time === 'string') {
          receivedReportUpdate = true;
          setLastReportTime(report_time);
        }
      } catch {
        // Even without a usable timestamp, this signals a new snapshot.
      }
      // The server emits this after all player events for a report.
      void refreshReport();
    });

    es.onerror = () => {
      reconnecting = true;
    };
    es.onopen = () => {
      if (!reconnecting) return;
      reconnecting = false;
      void refreshReport();
    };

    return () => {
      es.close();
      initialRequest.abort();
      reportRequest?.abort();
    };
  }, [addNotification, loadHistory]);

  const recentlyUpdated = snapshot?.recentlyUpdated ?? EMPTY_HIGHLIGHTS;
  useEffect(() => {
    if (!recentlyUpdated.size) return;
    const nextExpiry = Math.min(...recentlyUpdated.values());
    const timer = window.setTimeout(() => {
      const now = Date.now();
      setSnapshot(prev => prev && {
        ...prev,
        recentlyUpdated: new Map([...prev.recentlyUpdated].filter(([, expiresAt]) => expiresAt > now)),
      });
    }, Math.max(0, nextExpiry - Date.now()));
    return () => window.clearTimeout(timer);
  }, [recentlyUpdated]);

  return {
    records: snapshot?.records ?? EMPTY_RECORDS,
    recentlyUpdated,
    loading: snapshot === null && error === null,
    error: snapshot === null ? error : null,
    notifications,
    lastReportTime,
  };
}

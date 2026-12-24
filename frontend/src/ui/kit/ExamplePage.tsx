import { useState } from 'react'
import ErrorMessage from '../../components/ErrorMessage'
import LoadingSpinner from '../../components/LoadingSpinner'
import { getErrorMessage } from '../../utils/errorMessage'
import { Card, Heading, SearchInput, SortHeader, Table, Toggle, Tray } from '..'

interface Row { id: number; team: string; points: number; change: number }

/** What a query hook of the store returns. */
interface Query { data?: Row[]; isLoading: boolean; error?: unknown }

/**
 * Copy this to start a desktop page. In a real page the first line is the
 * query hook (`const { data, isLoading, error } = useGet…Query()`).
 */
export default function ExamplePage({ data, isLoading, error }: Query) {
  const [period, setPeriod] = useState('Season')
  const [search, setSearch] = useState('')
  const [dir, setDir] = useState<'asc' | 'desc'>('desc')

  if (isLoading) return <LoadingSpinner />
  if (error || !data) return <ErrorMessage message={getErrorMessage(error, 'Failed to load the teams')} />

  const rows = data
    .filter(row => row.team.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => (dir === 'desc' ? b.points - a.points : a.points - b.points))

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Heading as="h1" size="page">Page title</Heading>
          <p className="mt-1 text-sm text-muted">One line on what this page answers.</p>
        </div>
        <Tray className="flex gap-1">
          {['Season', 'Last 7'].map(option => (
            <Toggle key={option} look="tray" on={period === option} onClick={() => setPeriod(option)} className="px-3 py-1.5 font-medium">{option}</Toggle>
          ))}
        </Tray>
      </header>

      <Card as="section" className="p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Heading size="card">Card title</Heading>
          <SearchInput value={search} onChange={setSearch} label="Search teams" placeholder="Search teams…" className="w-full sm:max-w-xs" />
        </div>
        <Table lines>
          <thead>
            <tr>
              <th scope="col">Team</th>
              <SortHeader active dir={dir} align="right" onSort={() => setDir(d => (d === 'desc' ? 'asc' : 'desc'))}>Points</SortHeader>
              <th scope="col" className="text-right">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id}>
                <td className="text-ink">{row.team}</td>
                <td className="text-right tabular-nums">{row.points}</td>
                <td className={`text-right tabular-nums ${row.change < 0 ? 'text-bad' : 'text-good'}`}>{row.change}</td>
              </tr>
            ))}
          </tbody>
        </Table>
        {rows.length === 0 && <p className="py-6 text-center text-sm text-muted">No team by that name.</p>}
      </Card>
    </div>
  )
}

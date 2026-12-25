import { useMemo, useState } from 'react';
import {
  useGetFeatureStorePlayersQuery,
  useGetFeatureStorePlayerStateQuery,
  useGetFeatureStoreTeamsQuery,
  useGetFeatureStoreTeamStateQuery,
} from '../store/api/fantasyApi';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import { getErrorMessage } from '../utils/errorMessage';
import { Toggle, Heading, TextInput, Select, Table } from '../ui'

const fmt = (v: number | null) => {
  if (v == null) return '—';
  return Math.abs(v) < 1 && v !== 0 ? v.toFixed(3) : v.toFixed(2);
};

const CARD = 'bg-surface shadow-lg rounded-lg border border-line';

/** Filterable table of a {feature: value} dict, with quick substring filters. */
function FeatureTable({ title, features, quicks }: { title: string; features: Record<string, number | null>; quicks: string[] }) {
  const [quick, setQuick] = useState('all');
  const [filter, setFilter] = useState('');

  const rows = useMemo(() => {
    let e = Object.entries(features);
    if (quick !== 'all') e = e.filter(([k]) => k.toLowerCase().includes(quick.toLowerCase()));
    if (filter) e = e.filter(([k]) => k.toLowerCase().includes(filter.toLowerCase()));
    return e.sort(([a], [b]) => a.localeCompare(b));
  }, [features, quick, filter]);

  const populated = Object.values(features).filter((v) => v != null).length;

  return (
    <div>
      <div className="px-1 py-2 flex flex-wrap items-center gap-2">
        <span className="font-medium text-ink-3 mr-2">{title}</span>
        {['all', ...quicks].map((q) => (
          <Toggle
            on={quick === q}
            key={q}
            onClick={() => setQuick(q)}
            className={`px-2.5 py-1 rounded-full text-xs font-medium ${quick === q ? '' : 'bg-sunken-2'}`}
          >
            {q}
          </Toggle>
        ))}
        <TextInput
          aria-label="Filter features"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="filter…"
          className="rounded-lg px-3 py-1 ml-auto"
        />
        <span className="text-xs text-faint w-full sm:w-auto">{populated} / {Object.keys(features).length} populated</span>
      </div>
      <Table aria-label={title} size="lg" head="plain" tall boxClassName="max-h-[50vh] border border-line-soft rounded">
        <thead>
          <tr>
            <th scope="col" className="py-2">Feature ({rows.length})</th>
            <th scope="col" className="text-right py-2">Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k} className="border-t border-line-soft">
              <th scope="row" className="ui-row-name py-1.5 font-mono text-xs text-ink-3">{k}</th>
              <td className={`py-1.5 text-right tabular-nums ${v == null ? 'text-ghost' : 'text-ink'}`}>{fmt(v)}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

function Badge({ label, value }: { label: string; value: string }) {
  return (
    <span className="text-sm">
      <span className="text-faint">{label}: </span>
      <span className="font-medium text-ink">{value}</span>
    </span>
  );
}

export default function FeatureStore() {
  const { data: list, isLoading, error } = useGetFeatureStorePlayersQuery();
  const { data: teamList } = useGetFeatureStoreTeamsQuery();
  const [playerId, setPlayerId] = useState<number | null>(null);
  const [teamId, setTeamId] = useState<number | null>(null);
  const [playerFilter, setPlayerFilter] = useState('');

  const { data: pState } = useGetFeatureStorePlayerStateQuery(playerId as number, { skip: playerId == null });
  const { data: tState } = useGetFeatureStoreTeamStateQuery(teamId as number, { skip: teamId == null });

  const visiblePlayers = useMemo(() => {
    const players = list?.players ?? [];
    const q = playerFilter.toLowerCase();
    return players.filter((p) => !q || p.player_name.toLowerCase().includes(q) || p.team_abbr.toLowerCase().includes(q));
  }, [list?.players, playerFilter]);

  if (isLoading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load the feature store. Is the backend running?')} />;

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <Heading as="h1" size="page">Feature Store</Heading>
        <p className="text-sm text-muted">
          The exact state stored per player and per team in the live nightly feature store.
          Empty (—) values are NaN.
        </p>
      </div>

      {/* ---- Player vector ---- */}
      <div className={`${CARD} p-4 flex flex-wrap items-end gap-4`}>
        <div className="flex-1 min-w-[220px]">
          <label className="block text-xs uppercase tracking-wide text-faint mb-1">Filter players</label>
          <TextInput
            aria-label="Filter players"
            value={playerFilter}
            onChange={(e) => setPlayerFilter(e.target.value)}
            placeholder="name or team…"
            className="rounded-lg px-3 py-2 text-base w-full"
          />
        </div>
        <div className="flex-1 min-w-[260px]">
          <label className="block text-xs uppercase tracking-wide text-faint mb-1">Player ({visiblePlayers.length})</label>
          <Select
            aria-label="Player"
            value={playerId ?? ''}
            onChange={(e) => setPlayerId(e.target.value ? Number(e.target.value) : null)}
            className="rounded-lg px-3 py-2 text-base w-full"
          >
            <option value="">— select a player —</option>
            {visiblePlayers.map((p) => (
              <option key={p.player_id} value={p.player_id}>{p.player_name} — {p.team_abbr} ({p.games_count}g){p.eligible ? '' : ' ⚠ low history'}</option>
            ))}
          </Select>
        </div>
      </div>

      {playerId != null && pState && (
        <div className={`${CARD} p-4`}>
          <div className="flex flex-wrap items-center gap-4 mb-2">
            <h2 className="font-semibold text-ink">{pState.player_name}</h2>
            <Badge label="Team" value={pState.team_abbr} />
            <Badge label="Pos" value={pState.position || '—'} />
            <Badge label="Games" value={String(pState.games_count)} />
            <Badge label="Last game" value={pState.last_game_date ?? '—'} />
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${pState.eligible ? 'bg-chip-green text-success-strong' : 'bg-chip-red text-danger-strong'}`}>
              {pState.eligible ? 'eligible' : 'insufficient history (<10)'}
            </span>
          </div>
          <FeatureTable title="Player features" features={pState.features} quicks={['global', 'w10', 'w5', 'rate', 'mean', 'var', 'EFF']} />
        </div>
      )}

      {/* ---- Team vectors (own offense + allowed defense) ---- */}
      <div className={`${CARD} p-4`}>
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[260px]">
            <label className="block text-xs uppercase tracking-wide text-faint mb-1">Team</label>
            <Select
              aria-label="Team"
              value={teamId ?? ''}
              onChange={(e) => setTeamId(e.target.value ? Number(e.target.value) : null)}
              className="rounded-lg px-3 py-2 text-base w-full"
            >
              <option value="">— select a team —</option>
              {(teamList?.teams ?? []).map((t) => (
                <option key={t.team_id} value={t.team_id}>{t.team_abbr}</option>
              ))}
            </Select>
          </div>
          <p className="text-xs text-faint flex-1 min-w-[220px]">
            <strong>Own</strong> = the team's offensive trends (used for the player's own-team context).
            <strong className="ml-2">Allowed</strong> = what this team gives up (used as the opponent's defensive context).
          </p>
        </div>

        {teamId != null && tState && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-4">
            <FeatureTable title={`${tState.team_abbr} — Own (offense)`} features={tState.own} quicks={['global', 'w10', 'w5', 'mean', 'var']} />
            <FeatureTable title={`${tState.team_abbr} — Allowed (defense)`} features={tState.allowed} quicks={['global', 'w10', 'w5', 'mean', 'var']} />
          </div>
        )}
      </div>
    </div>
  );
}

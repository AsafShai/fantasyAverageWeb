import { useLocation } from 'react-router'
import { Card, Heading, Loading, Skeleton, SkeletonRows } from '../ui'
import { useMobileRedesign } from '../mobile/flag'
import {
  PhoneBoxScoresSkeleton, PhoneFantasyNightSkeleton, PhoneHomeSkeleton, PhonePlayerSkeleton,
  PhonePlayersSkeleton, PhoneRankingsSkeleton, PhoneTeamSkeleton,
} from '../mobile/PhoneSkeletons'
import LoadingSpinner from './LoadingSpinner'

/*
 * Desktop placeholders for the main pages, sized like the pages so nothing
 * jumps when the content arrives. At least a screen tall: the footer stays
 * out of sight until the page has its real height.
 */

const PAGE = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'

export function TodayCardsSkeleton() {
  return (
    <Loading className="grid grid-cols-1 gap-4 md:grid-cols-[2fr_3fr]">
      {[0, 1].map(i => (
        <Card key={i} look="soft" className="p-4">
          <Skeleton className="h-6 w-40" />
          <SkeletonRows count={12} row="h-9" className="mt-6" />
        </Card>
      ))}
    </Loading>
  )
}

export function HomeSkeleton() {
  return (
    <div className={`${PAGE} min-h-screen space-y-4 sm:space-y-6`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex h-9 items-center gap-3">
          <Heading as="h1" className="sm:text-2xl">Today</Heading>
          <Skeleton className="h-8 w-20" />
        </div>
        <Skeleton className="h-3.5 w-28" />
      </div>
      <TodayCardsSkeleton />
      <Card look="soft" className="h-32 p-4"><Skeleton className="h-6 w-36" /></Card>
    </div>
  )
}

export function RankingsSkeleton() {
  return (
    <Loading className={`${PAGE} min-h-screen py-3`}>
      <Card look="raised">
        <div className="flex h-[94px] flex-col justify-center gap-3 rounded-t-lg border-b border-accent-deep bg-gradient-to-r from-brand-from to-accent-hover px-3">
          <Skeleton className="h-7 w-2/3 bg-white/25" />
          <Skeleton className="h-7 w-1/2 bg-white/25" />
        </div>
        <div className="h-10 border-b border-line bg-table-head" />
        <SkeletonRows count={12} row="h-[53px] border-b border-line-soft px-6" />
      </Card>
    </Loading>
  )
}

export function TeamSkeleton() {
  const panel = 'rounded-[14px]'
  return (
    <Loading className="-mt-5 flex min-h-screen flex-col gap-2.5 px-6">
      <Skeleton className="my-2 h-6 w-72" />
      <div className="grid items-start gap-3 min-[1280px]:grid-cols-[minmax(0,1fr)_300px] min-[1400px]:grid-cols-[minmax(0,1fr)_324px] min-[1400px]:gap-4">
        <Card look="outlined" className={`p-3 ${panel}`}>
          <Skeleton className="h-[70px] w-full" />
          <Skeleton className="mt-2 h-10 w-3/4" />
          <SkeletonRows count={14} row="h-10" className="mt-4" />
        </Card>
        <div className="flex flex-col gap-2.5">
          {['h-[125px]', 'h-[360px]', 'h-[150px]'].map(height => <Card key={height} look="outlined" className={`p-3 ${panel} ${height}`}><Skeleton className="h-5 w-32" /></Card>)}
        </div>
      </div>
    </Loading>
  )
}

/** The rows of the Players table; the filters above them are already there. */
export function PlayersTableSkeleton() {
  return (
    <Loading>
      <div className="h-10 border-b border-line" />
      <SkeletonRows count={14} row="h-[50px] border-b border-line px-2" />
    </Loading>
  )
}

function PlayersSkeleton() {
  return (
    <div className="mx-auto min-h-screen max-w-screen-2xl p-4">
      <Heading as="h1" size="page" className="mb-5">Players</Heading>
      <Card look="outlined" className="mb-6 h-[450px] rounded-xl p-3.5">
        <Skeleton className="h-9 w-80" />
        <Skeleton className="mt-9 h-9 w-1/2" />
        <Skeleton className="mt-9 h-9 w-3/4" />
        <Skeleton className="mt-9 h-9 w-1/2" />
        <Skeleton className="mt-9 h-9 w-full" />
      </Card>
      <Card look="outlined"><PlayersTableSkeleton /></Card>
    </div>
  )
}

export function PlayerSkeleton() {
  return (
    <Loading className="mx-auto min-h-screen max-w-5xl px-4">
      <Skeleton className="mb-4 h-5 w-14" />
      <div className="mb-8 flex flex-col items-start gap-6 sm:h-[214px] sm:flex-row">
        <Skeleton className="h-28 w-28 shrink-0 rounded-full sm:h-36 sm:w-36" />
        <div className="w-full">
          <Skeleton className="h-8 w-72 max-w-full" />
          <Skeleton className="mt-3 h-5 w-56 max-w-full" />
          <Skeleton className="mt-4 h-7 w-80 max-w-full" />
          <Skeleton className="mt-5 h-20 w-96 max-w-full" />
        </div>
      </div>
      <Skeleton className="mb-6 h-11 w-full rounded-xl" />
      <Skeleton className="mb-4 h-9 w-3/4" />
      <Card className="mb-4 h-[66px]" />
      <Card className="p-6">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="mt-6 h-24 w-full" />
        <SkeletonRows count={6} className="mt-6" />
      </Card>
    </Loading>
  )
}

/** Lines of the night, closed. */
export function LinesSkeleton() {
  return <Card aria-hidden="true" look="outlined" className="h-[62px] rounded-xl p-4 md:mb-5"><Skeleton className="h-7 w-52" /></Card>
}

/** The open game's box score. */
export function BoxPanelSkeleton() {
  return <Loading><Card look="outlined" className="rounded-xl p-4"><SkeletonRows count={12} row="h-9" /></Card></Loading>
}

/** The slate's game cards: the row they come in on. */
export function GameCardsSkeleton() {
  return (
    <Loading>
      <LinesSkeleton />
      <div className="flex min-h-[60vh] flex-wrap content-start items-start justify-center gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Card key={i} look="outlined" className="h-[94px] w-44 rounded-xl p-3">
            <Skeleton className="mx-auto h-2.5 w-10" />
            <Skeleton className="mt-4 h-7 w-full" />
          </Card>
        ))}
      </div>
    </Loading>
  )
}

function DatePickerSkeleton() {
  return (
    <div className="mb-4 flex justify-center gap-2">
      <Skeleton className="h-10 w-10 rounded-lg" />
      <Skeleton className="h-10 w-48 rounded-lg" />
      <Skeleton className="h-10 w-10 rounded-lg" />
    </div>
  )
}

const WIDE_PAGE = 'mx-auto min-h-screen max-w-screen-2xl px-4 pb-12 sm:px-6 lg:px-8'

function BoxScoresSkeleton() {
  return (
    <div className={WIDE_PAGE}>
      <div className="mb-5">
        <Heading as="h1" size="hero" brand>Box Scores</Heading>
        <p className="mt-1 text-sm text-muted">Every NBA game on the slate, with the full box.</p>
      </div>
      <DatePickerSkeleton />
      <GameCardsSkeleton />
    </div>
  )
}

/** Fantasy Night's list of teams (or players), closed as it opens. */
export function NightListSkeleton() {
  return (
    <Loading className="flex min-h-[70vh] flex-col gap-2.5 md:gap-3">
      {Array.from({ length: 10 }, (_, i) => (
        <Card key={i} look="outlined" className="flex h-[68px] items-center gap-3 rounded-xl px-4">
          <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-4 w-2/5 max-w-40" />
            <Skeleton className="mt-2 h-3 w-3/5 max-w-60" />
          </div>
          <Skeleton className="h-6 w-14 shrink-0" />
        </Card>
      ))}
    </Loading>
  )
}

function FantasyNightSkeleton() {
  return (
    <div className={WIDE_PAGE}>
      <Heading as="h1" size="hero" brand>Fantasy Night</Heading>
      <Skeleton className="mt-2 h-4 w-3/5" />
      <div className="mb-3 mt-6 flex justify-between"><Skeleton className="h-10 w-72" /><Skeleton className="h-10 w-96" /></div>
      <DatePickerSkeleton />
      <Card look="outlined" className="mb-4 mt-10 h-[66px] rounded-xl" />
      <NightListSkeleton />
    </div>
  )
}

const PAGES: [RegExp, () => React.JSX.Element, () => React.JSX.Element][] = [
  [/^\/$/, HomeSkeleton, PhoneHomeSkeleton],
  [/^\/rankings\/?$/, RankingsSkeleton, PhoneRankingsSkeleton],
  [/^\/team\//, TeamSkeleton, PhoneTeamSkeleton],
  [/^\/players\/?$/, PlayersSkeleton, PhonePlayersSkeleton],
  [/^\/player\//, PlayerSkeleton, PhonePlayerSkeleton],
  [/^\/box-scores\/?$/, BoxScoresSkeleton, PhoneBoxScoresSkeleton],
  [/^\/fantasy-night\/?$/, FantasyNightSkeleton, PhoneFantasyNightSkeleton],
]

/** What shows while a page's code loads: the page's own shape, or the spinner for the others. */
export default function PageSkeleton() {
  const { pathname } = useLocation()
  const phone = useMobileRedesign()
  const page = PAGES.find(([path]) => path.test(pathname))
  if (!page) return <LoadingSpinner />
  const Shape = phone ? page[2] : page[1]
  return <Shape />
}

import { Loading, PhoneCard, Skeleton, SkeletonRows } from '../ui'

/*
 * Phone placeholders for the main pages, sized like the pages so nothing jumps
 * when the content arrives. The desktop ones are in components/PageSkeleton.
 */

const PAGE = 'mr-root flex min-h-screen flex-col gap-3 px-3'
const SEGMENT = 'h-11 w-full rounded-xl'
const CONTROL = 'h-[38px] rounded-[10px]'

function TitleRow({ title }: { title?: string }) {
  return (
    <div className="flex h-11 items-center justify-between gap-2">
      {title ? <h1 className="mr-h1">{title}</h1> : <Skeleton className="h-6 w-48" />}
      <Skeleton className="h-10 w-20 rounded-[10px]" />
    </div>
  )
}

/** Rank movers and Roster health, while tonight's data loads. */
export function PhoneTodayCardsSkeleton() {
  return (
    <Loading className="flex flex-col gap-3">
      {['Rank movers', 'Roster health today'].map(title => (
        <PhoneCard key={title} title={title}>
          <Skeleton className="h-9 w-2/3 rounded-[10px]" />
          <SkeletonRows count={5} row="h-12" />
        </PhoneCard>
      ))}
    </Loading>
  )
}

export function PhoneHomeSkeleton() {
  return (
    <div className={PAGE}>
      <TitleRow title="Today" />
      <div className="flex h-[304px] flex-col gap-3 rounded-[18px] bg-[var(--mr-hero)] p-3.5 [&_.ui-skeleton]:bg-white/20">
        <Skeleton className="h-5 w-44" />
        <SkeletonRows count={5} row="h-7" className="flex flex-col gap-3" />
      </div>
      <PhoneTodayCardsSkeleton />
    </div>
  )
}

export function PhoneRankingsSkeleton() {
  return (
    <Loading className={PAGE}>
      <TitleRow />
      <Skeleton className="h-8 w-full" />
      <div className="flex items-end gap-2 pt-4">
        {[0, 1, 2].map(i => <Skeleton key={i} className="h-9 flex-1 rounded-xl" />)}
      </div>
      <Skeleton className={`${CONTROL} w-full`} />
      <div className="flex gap-2">
        {[0, 1].map(i => <PhoneCard key={i} className="h-[58px] flex-1" />)}
      </div>
      <PhoneCard><SkeletonRows count={12} row="h-7" className="flex flex-col gap-2.5" /></PhoneCard>
    </Loading>
  )
}

export function PhoneTeamSkeleton() {
  return (
    <Loading className={PAGE}>
      <PhoneCard className="h-[230px]">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-4 h-6 w-44" />
        <Skeleton className="mt-2 h-7 w-36" />
        <Skeleton className="mt-6 h-11 w-full" />
      </PhoneCard>
      <Skeleton className={SEGMENT} />
      <Skeleton className={SEGMENT} />
      <Skeleton className={`${CONTROL} w-full`} />
      <PhoneCard><SkeletonRows count={10} row="h-12" /></PhoneCard>
    </Loading>
  )
}

/** The rows of the Players table; the filters above them are already there. */
export function PhonePlayerRowsSkeleton() {
  return (
    <Loading className="min-h-screen">
      <PhoneCard><SkeletonRows count={14} row="h-[27px]" className="flex flex-col gap-2.5" /></PhoneCard>
    </Loading>
  )
}

export function PhonePlayersSkeleton() {
  return (
    <div className={PAGE}>
      <h1 className="mr-h1">Players</h1>
      <Skeleton className="h-10 w-full rounded-[10px]" />
      <Skeleton className="h-[34px] w-3/4 rounded-full" />
      <Skeleton className="h-3.5 w-28" />
      <div className="flex gap-2"><Skeleton className={SEGMENT} /><Skeleton className={SEGMENT} /></div>
      <Skeleton className="h-[34px] w-full rounded-full" />
      <PhonePlayerRowsSkeleton />
    </div>
  )
}

export function PhonePlayerSkeleton() {
  return (
    <Loading className={PAGE}>
      <Skeleton className="my-2 h-4 w-14" />
      <PhoneCard className="h-[188px]">
        <div className="flex items-center gap-4">
          <Skeleton className="h-[72px] w-[72px] shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-3">
            <Skeleton className="h-6 w-4/5" />
            <Skeleton className="h-3.5 w-3/5" />
            <Skeleton className="h-8 w-1/2" />
          </div>
        </div>
      </PhoneCard>
      <PhoneCard className="h-[60px]" />
      <Skeleton className={SEGMENT} />
      <Skeleton className="mt-4 h-[34px] w-full rounded-full" />
      <PhoneCard className="h-[64px]" />
      <PhoneCard><SkeletonRows count={8} /></PhoneCard>
    </Loading>
  )
}

function NightHeadSkeleton({ title }: { title: string }) {
  return (
    <>
      <h1 className="mr-page-title mr-gradient-text">{title}</h1>
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className={SEGMENT} />
      <div className="flex justify-center gap-2">
        <Skeleton className={`${CONTROL} w-10`} />
        <Skeleton className={`${CONTROL} w-48`} />
        <Skeleton className={`${CONTROL} w-10`} />
      </div>
    </>
  )
}

/** Lines of the night and the row of game cards. */
export function PhoneGameCardsSkeleton() {
  return (
    <Loading className="flex min-h-screen flex-col gap-3">
      <Skeleton className="h-12 w-full" />
      <PhoneCard className="h-[62px]" />
      <div className="mt-8 flex gap-2 overflow-hidden">
        {[0, 1, 2].map(i => (
          <PhoneCard key={i} className="h-20 w-[154px] shrink-0">
            <Skeleton className="mx-auto h-2.5 w-10" />
            <Skeleton className="h-7 w-full" />
          </PhoneCard>
        ))}
      </div>
    </Loading>
  )
}

export function PhoneBoxScoresSkeleton() {
  return (
    <div className={PAGE}>
      <NightHeadSkeleton title="Box Scores" />
      <PhoneGameCardsSkeleton />
    </div>
  )
}

export function PhoneNightListSkeleton() {
  return (
    <Loading className="flex min-h-screen flex-col gap-2.5">
      {Array.from({ length: 8 }, (_, i) => (
        <PhoneCard key={i} className="h-[72px] justify-center"><SkeletonRows count={1} /></PhoneCard>
      ))}
    </Loading>
  )
}

export function PhoneFantasyNightSkeleton() {
  return (
    <div className={PAGE}>
      <NightHeadSkeleton title="Fantasy Night" />
      <PhoneNightListSkeleton />
    </div>
  )
}

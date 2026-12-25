export const SCHEDULE_HORIZONS = [7, 14, 28] as const
export type ScheduleHorizon = (typeof SCHEDULE_HORIZONS)[number]

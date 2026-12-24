import { STAT_COLUMNS } from '../utils/statColumns'

/** The stat columns' headers, shared by the two tables of a suggestion. */
export const StatHeads = () => STAT_COLUMNS.map(col => (
  <th scope="col" key={col.key} className={`text-center text-ink border-b ${col.mobile ? '' : 'hidden sm:table-cell'}`}>{col.label}</th>
))

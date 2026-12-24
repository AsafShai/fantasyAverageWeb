/** `aria-sort` of a sortable column's `<th>`. */
export const ariaSort = (dir: 'asc' | 'desc' | null) => dir === null ? 'none' : dir === 'asc' ? 'ascending' : 'descending'

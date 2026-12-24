

export function B2bPlayersPager({
  total,
  start,
  shown,
  current,
  pageCount,
  onPage,
  mobile,
}: {
  total: number
  start: number
  shown: number
  current: number
  pageCount: number
  onPage: (page: number) => void
  mobile: boolean
}) {
  if (pageCount <= 1) return null
  const range =
    shown === 1 ? `${start + 1}` : `${start + 1}–${start + shown}`
  const pageBtn = mobile
    ? 'b2b-rest-pager-btn b2b-rest-pager-btn--mobile'
    : 'b2b-rest-pager-btn'
  return (
    <nav
      className={mobile ? 'b2b-rest-pager b2b-rest-pager--mobile' : 'b2b-rest-pager'}
      aria-label="B2B rest players pages"
    >
      <div className="b2b-rest-pager-copy">
        <p className="b2b-rest-pager-range" aria-live="polite">
          Showing <span className="b2b-rest-pager-range-strong">{range}</span> of{' '}
          <span className="b2b-rest-pager-range-strong">{total}</span> players · Page{' '}
          <span className="b2b-rest-pager-range-strong">{current + 1}</span> of {pageCount}
        </p>
      </div>
      <div className="b2b-rest-pager-nav" role="group" aria-label="Change page">
        <button
          type="button"
          className={pageBtn}
          disabled={current === 0}
          aria-label="Previous players page"
          onClick={() => onPage(current - 1)}
        >
          <span aria-hidden>‹</span>
          {!mobile ? <span className="b2b-rest-pager-btn-label">Prev</span> : null}
        </button>
        <button
          type="button"
          className={pageBtn}
          disabled={current >= pageCount - 1}
          aria-label="Next players page"
          onClick={() => onPage(current + 1)}
        >
          {!mobile ? <span className="b2b-rest-pager-btn-label">Next</span> : null}
          <span aria-hidden>›</span>
        </button>
      </div>
    </nav>
  )
}

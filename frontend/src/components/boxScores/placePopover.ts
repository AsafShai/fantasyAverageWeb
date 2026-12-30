/** Puts a fixed window under what opened it, above it when there is no room, and always inside the screen. */
export function placePopover(anchor: HTMLElement, popover: HTMLElement) {
  const box = anchor.getBoundingClientRect()
  const width = popover.offsetWidth
  const height = popover.offsetHeight
  const margin = 8
  let left = box.left
  if (left + width > window.innerWidth - margin) left = window.innerWidth - width - margin
  if (left < margin) left = margin
  const below = box.bottom + margin
  const above = box.top - margin - height
  const top = below + height <= window.innerHeight - margin ? below
    : above >= margin ? above
    : Math.max(margin, window.innerHeight - height - margin)
  popover.style.left = `${left}px`
  popover.style.top = `${top}px`
}

// Keep the sidebar at its previous offset in the grid while scrolling
// between the two sticky edges. The grid itself limits travel at either end.
export function sidebarPosition(
  grid: { top: number; height: number },
  height: number,
  viewport: number,
  gap: number,
  offset: number
) {
  const bottomInset = viewport - gap - height;
  const top = Math.min(gap, Math.max(bottomInset, grid.top + offset));
  return {
    top,
    offset: Math.max(0, Math.min(grid.height - height, top - grid.top)),
    atBottom: top === bottomInset && grid.top <= top,
  };
}

export function centerScrollTop(
  bodyScrollTop: number,
  bodyClientHeight: number,
  bodyScrollHeight: number,
  itemOffsetTop: number,
  itemHeight: number,
): number {
  const maxScroll = Math.max(0, bodyScrollHeight - bodyClientHeight);
  const centered = itemOffsetTop - (bodyClientHeight - itemHeight) / 2;
  return Math.max(0, Math.min(maxScroll, Math.round(centered)));
}

const finiteNonNegative = (value) => Number.isFinite(value) ? Math.max(0, value) : 0;

export const getProcessDetailViewportMetrics = (viewportTop, viewportHeight, gutter = 16) => {
  const safeGutter = finiteNonNegative(gutter);
  const top = Math.max(finiteNonNegative(viewportTop), safeGutter);
  const height = Math.max(0, finiteNonNegative(viewportHeight) - top);

  return {top, height};
};

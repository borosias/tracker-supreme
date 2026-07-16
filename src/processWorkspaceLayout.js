const finiteNonNegative = (value) => Number.isFinite(value) ? Math.max(0, value) : 0;

const ACTION_MENU_MAX_HEIGHT = 384;
const ACTION_MENU_VIEWPORT_GUTTER = 12;
const ACTION_MENU_GAP = 6;

export const getProcessDetailViewportMetrics = (viewportTop, viewportHeight, gutter = 16) => {
  const safeGutter = finiteNonNegative(gutter);
  const top = Math.max(finiteNonNegative(viewportTop), safeGutter);
  const height = Math.max(0, finiteNonNegative(viewportHeight) - top);

  return {top, height};
};

export const getActionMenuPlacement = (
  triggerTop,
  triggerBottom,
  viewportHeight,
  {forcePlacement} = {},
) => {
  const safeTop = finiteNonNegative(triggerTop);
  const safeBottom = Math.max(safeTop, finiteNonNegative(triggerBottom));
  const safeViewportHeight = finiteNonNegative(viewportHeight);
  const reservedSpace = ACTION_MENU_VIEWPORT_GUTTER + ACTION_MENU_GAP;
  const availableAbove = Math.max(0, safeTop - reservedSpace);
  const availableBelow = Math.max(0, safeViewportHeight - safeBottom - reservedSpace);
  const placement = ['top', 'bottom'].includes(forcePlacement)
    ? forcePlacement
    : availableBelow >= availableAbove ? 'bottom' : 'top';
  const availableHeight = placement === 'bottom' ? availableBelow : availableAbove;

  return {
    placement,
    maxHeight: Math.min(ACTION_MENU_MAX_HEIGHT, availableHeight),
  };
};

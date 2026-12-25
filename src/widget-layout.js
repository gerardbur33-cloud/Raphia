function getWidgetBounds(workArea, expanded) {
  const desiredWidth = expanded ? 420 : 304;
  const desiredHeight = expanded ? 520 : 248;
  const width = Math.max(1, Math.min(desiredWidth, workArea.width - 16));
  const height = Math.max(1, Math.min(desiredHeight, workArea.height - 16));

  return {
    x: workArea.x + Math.round((workArea.width - width) / 2),
    y: workArea.y + 12,
    width,
    height
  };
}

module.exports = { getWidgetBounds };

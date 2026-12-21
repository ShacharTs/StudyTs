'use strict';

const WORKSPACE_MARGIN = 48;
const MIN_WIDTH = 900;
const MIN_HEIGHT = 600;
const SMALL_DISPLAY_MIN_RATIO = 0.75;

function workspaceBounds(area, expanded = true) {
  const minWidth = Math.min(MIN_WIDTH, Math.floor(area.width * SMALL_DISPLAY_MIN_RATIO));
  const minHeight = Math.min(MIN_HEIGHT, Math.floor(area.height * SMALL_DISPLAY_MIN_RATIO));
  const width = Math.floor(Math.max(minWidth, Math.min(area.width - 2 * WORKSPACE_MARGIN, expanded ? area.width : Math.min(1280, area.width * 0.8))));
  const height = Math.floor(Math.max(minHeight, Math.min(area.height - 2 * WORKSPACE_MARGIN, expanded ? area.height : Math.min(800, area.height * 0.8))));
  return {
    x: area.x + Math.floor((area.width - width) / 2),
    y: area.y + Math.floor((area.height - height) / 2),
    width,
    height,
    minWidth,
    minHeight,
  };
}

function toggleWorkspaceSize(window, area) {
  if (window.isMaximized()) window.unmaximize();
  const expanded = workspaceBounds(area);
  const current = window.getBounds();
  // Some window managers adjust the position to keep the title bar reachable.
  const isExpanded = ['width', 'height'].every((key) => Math.abs(current[key] - expanded[key]) <= 2);
  const { minWidth, minHeight, ...bounds } = isExpanded ? workspaceBounds(area, false) : expanded;
  window.setMinimumSize(minWidth, minHeight);
  window.setBounds(bounds);
}

module.exports = { workspaceBounds, toggleWorkspaceSize };

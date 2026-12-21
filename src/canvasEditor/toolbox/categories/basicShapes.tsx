import type { ToolboxCategory } from '../toolboxTypes';
import { spawnItem } from '../spawnItem';

export const BasicShapesCategory: ToolboxCategory = {
  id: 'basic-shapes',
  titleKey: 'toolbox.categories.basicShapes',
  items: [
    {
      id: 'shape-text',
      labelKey: 'toolbox.items.shape-text',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><path d="M4 5 h16 M12 5 v14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'text', {}, { w: 50, h: 20 }),
    },
    {
      id: 'shape-rect',
      labelKey: 'toolbox.items.shape-rect',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'rect' }),
    },
    {
      id: 'shape-rounded',
      labelKey: 'toolbox.items.shape-rounded',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="4" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'rounded' }),
    },
    {
      id: 'shape-ellipse',
      labelKey: 'toolbox.items.shape-ellipse',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="7" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'ellipse' }),
    },
    {
      id: 'shape-diamond',
      labelKey: 'toolbox.items.shape-diamond',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 2 L22 12 L12 22 L2 12 Z" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'diamond' }),
    },
    {
      id: 'shape-triangle',
      labelKey: 'toolbox.items.shape-triangle',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 3 L22 21 L2 21 Z" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'triangle' }),
    },
    {
      id: 'shape-pentagon',
      labelKey: 'toolbox.items.shape-pentagon',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 2 L22 9 L18 21 L6 21 L2 9 Z" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'pentagon' }),
    },
    {
      id: 'shape-hexagon',
      labelKey: 'toolbox.items.shape-hexagon',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><path d="M6 3 L18 3 L22 12 L18 21 L6 21 L2 12 Z" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'hexagon' }),
    },
    {
      id: 'shape-star',
      labelKey: 'toolbox.items.shape-star',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 2 L15.09 8.26 L22 9.27 L17 14.14 L18.18 21.02 L12 17.77 L5.82 21.02 L7 14.14 L2 9.27 L8.91 8.26 Z" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'star' }),
    },
    {
      id: 'shape-callout',
      labelKey: 'toolbox.items.shape-callout',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><path d="M3 4 h18 v12 h-6 l-3 4 l-3 -4 h-6 Z" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'callout' }),
    },
    {
      id: 'shape-terminator',
      labelKey: 'toolbox.items.shape-terminator',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="10" rx="5" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'terminator' }),
    },
    {
      id: 'shape-parallelogram',
      labelKey: 'toolbox.items.shape-parallelogram',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><path d="M7 4 h14 l-4 16 h-14 Z" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'parallelogram' }),
    },
    {
      id: 'shape-arrow',
      labelKey: 'toolbox.items.shape-arrow',
      icon: <svg width="24" height="24" viewBox="0 0 24 24"><path d="M3 12 h14 m-4 -4 l4 4 l-4 4" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
      onSelect: (pageId) => spawnItem(pageId, 'line'),
    },
  ],
};

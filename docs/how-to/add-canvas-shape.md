# How to add a canvas shape

A "shape" is a box-like figure you can draw on a lecture canvas, such as a rounded rectangle or a cylinder for a database. Shapes are declared, not coded: you give one an outline and the engine works out hit-testing, connector anchors and edge snapping. You do not write any drawing code.

## Files to touch

| File | What to change |
| --- | --- |
| `src/canvasEditor/shapeEngine/shapeDefinitions.ts` | Add one row to `BUILT_IN`: id, name, category, default width and height, and a geometry |
| `src/canvasEditor/toolbox/categories/basicShapes.tsx` | Add a palette item, so the shape shows up in the toolbox (optional) |
| `src/i18n/canvasBlocks/en.json` and `he.json` | Add the palette label under `toolbox.items` with the same key as the item's `labelKey` (only if you added a palette item) |

The `category` is one of `uml`, `system-design`, `network`, `database`, `student-academic` or `custom`. Geometry is one of the outline types in `src/core/geometry/outline/geometryTypes.ts`, such as `RECT_GEOMETRY`, an ellipse, or a polygon built with `poly(...)`.

## Minimal example

A right-pointing arrow-like hexagon with a new id `chevron`:

```ts
// src/canvasEditor/shapeEngine/shapeDefinitions.ts, in BUILT_IN
['chevron', 'Chevron', 'student-academic', 40, 30, poly([0, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0, 1], [0.25, 0.5])],
```

The palette item, if you want one, goes in `basicShapes.tsx`:

```tsx
{
  id: 'shape-chevron',
  labelKey: 'toolbox.items.shape-chevron',
  icon: <svg width="24" height="24" viewBox="0 0 24 24"><path d="M3 5 H15 L21 12 L15 19 H3 L9 12 Z" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
  onSelect: (pageId) => spawnItem(pageId, 'shape', { shape: 'chevron' }),
},
```

Then add `"shape-chevron": "Chevron"` to `src/i18n/canvasBlocks/en.json` and a Hebrew label to `he.json`, both under `toolbox.items`.

Shapes with no palette item still work: any code that opens the shape list reads `SHAPE_DEFINITIONS`, so the id is accepted once it is in `BUILT_IN`.

## How to check it

1. `npm run typecheck`.
2. `npm run dev`, open a lecture, and find the shape in the toolbox (if you added an item). Draw it, resize it, rotate it, and connect an arrow to its edge. The arrow should snap to the outline.
3. Check the dark theme and Hebrew. The label must be translated in both files.
4. Save, reload the lecture, and check the shape is still there.

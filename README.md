# Markups mobile prototype

Mobile prototype with a 2D/3D switcher, an LG/DB/DG theme strip, issue pins, a pin contextual menu, a long-press sheet menu, a collapsed bottom toolbar and a right-aligned markups toolbar.

## Weave

- **Tokens:** `weave-tokens.css` is the unmodified build output of `@autodesk/weave-tokens` 0.5.0 (`weave/weave-design-system`, commit 6b21254, `packages/tokens`, `css-vars`). The app styles use its variables (`--color-background-surface-level-100`, `--color-background-selection-default`, `--border-radius-variable-medium` and so on).
- **Themes:** LG is Weave gray light (the `:root` defaults), DG is gray dark (`data-color-mode="dark"`), DB is blue dark (`data-theme="weave-blue" data-color-mode="dark"`). The theme strip sets those attributes on the contextual menus and the markups toolbar. The page uses `data-density="low"` for touch targets.
- **Icons:** most come from `packages/icons/src` in the same repo. Markup, duplicate, isolate, pencil, shape callout, shapes multiple and section analysis come from the Weave extended icons viewer (`priyam/weave-extended-icons-viewer`, commit 6bf2107). All are recoloured with `--color-icon-default`. Only the freehand icon and the small star still use the Weave 3.0 icons exported from the Figma file.
- **Light menus:** LG contextual menus use the Figma "outline style - light" (`#828282`) and "Shadow style - light" (`0 0 12px rgba(0,0,0,0.2)`).

## Other assets

- 2D sheet: the supplied 2D drawing PDF, rendered at its native 4966 px width.
- 3D: the Sample Office Building from the BIM viewer `index.html`, exported to `assets/building.json` and `assets/building.bin`.
- Try `?theme=lg`, `?theme=db` or `?theme=dg`.

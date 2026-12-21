# How to add a Settings option

A Settings option is one row in a Settings tab with a control (a switch, a choice, a dropdown) and a value that is saved on this computer. Preferences are small strings kept in local storage, so no server change is needed.

## Files to touch

| File | What to change |
| --- | --- |
| `src/core/shared/storageKeys.ts` | Add the key name to `STORAGE_KEYS`, for example `compactLists: 'compactLists'` |
| `src/components/settings/AppearanceSettingsTab.tsx` (or another tab in `src/components/settings/`) | Add a `SettingsRow` with the control. Read the value with `readPref` and save it with `writePref` |
| `src/i18n/appShell/en.json` and `he.json` | Add the title and hint under the `settings` section |

`readPref(key)` returns a string or `null`. `writePref(key, value)` saves a string. Store booleans as `'1'` and `'0'`. Use `STORAGE_KEYS` for every key, never a string typed inline.

Controls come from the shared kit in `src/components/designNext/ui/`: `Toggle`, `SegmentedControl` and `Select`. Do not write a raw `<input>` or `<button>` for a setting.

## Minimal example

A switch that remembers its state. In `AppearanceSettingsTab.tsx`, inside the `SettingsGroup`:

```tsx
const [compact, setCompact] = useState(() => readPref(STORAGE_KEYS.compactLists) === '1');

// ...in the JSX, next to the other rows:
<SettingsRow title={val(SETTINGS_TEXT.compactListsTitle)} hint={val(SETTINGS_TEXT.compactListsHint)}>
  <Toggle
    on={compact}
    label={val(SETTINGS_TEXT.compactListsTitle)}
    onChange={(next) => {
      setCompact(next);
      writePref(STORAGE_KEYS.compactLists, next ? '1' : '0');
    }}
  />
</SettingsRow>
```

The strings go in `src/i18n/appShell/en.json` under `settings`, with the same keys in `he.json`:

```json
"compactListsTitle": "Compact lists",
"compactListsHint": "Show more items on each screen with less space between them."
```

Then use the setting where it applies. Read it with `readPref(STORAGE_KEYS.compactLists)` in that component.

## How to check it

1. `npm run typecheck`.
2. `npm run dev`, open Settings, and find the row in its tab. Switch it, close Settings, and check the screen it changes.
3. Reload the page. The switch must show the saved state.
4. Check Hebrew: the title and hint must be Hebrew, and the row must lay out right to left.

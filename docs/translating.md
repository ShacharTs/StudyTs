# Translating StudyTS (Drop-In Language Packs)

StudyTS supports drop-in language packs. You can add a new language without compiling TypeScript or touching the core engine.

---

## 1. Quick Start

1. Create a template for your language code (e.g. `es` for Spanish):
   ```bash
   npm run i18n:new es --name "Español" --english "Spanish"
   ```
   This creates `locales/es.json` with all translatable keys pre-populated with English source strings.

2. Open `locales/es.json` in any text editor and translate the values in the `"strings"` section.

3. Verify your translation for missing keys or placeholder issues:
   ```bash
   npm run i18n:check
   ```

4. Refresh your browser: the new language appears automatically in the language picker in the top bar and in Settings.

---

## 2. File Format

A locale pack is a JSON file saved as `locales/<code>.json`:

```json
{
  "$schema": "./_schema.json",
  "meta": {
    "code": "es",
    "nativeName": "Español",
    "englishName": "Spanish",
    "dir": "ltr",
    "flag": "🇪🇸"
  },
  "strings": {
    "COMMON_TEXT.tryAgain": "Intentar de nuevo",
    "HUB_TEXT.exportCourse": "Exportar curso (ZIP)"
  }
}
```

### Meta Fields
- `code`: BCP-47 lowercase language code (e.g. `es`, `fr`, `de`, `ar`, `zh-CN`). Must match the filename (e.g. `locales/es.json`).
- `nativeName`: Name of the language in that language (e.g. `Français`, `العربية`).
- `englishName`: English name of the language (e.g. `French`, `Arabic`).
- `dir`: `"ltr"` (left-to-right) or `"rtl"` (right-to-left). Defaults to `"rtl"` for Arabic (`ar`), Persian (`fa`), Urdu (`ur`), Hebrew (`he`), Yiddish (`yi`), Pashto (`ps`), Dhivehi (`dv`).
- `flag`: Emoji flag or short abbreviation (e.g. `"🇪🇸"`, `"FR"`).

---

## 3. Placeholders & Rules

- **Preserve Placeholders**: Strings containing `{name}`, `{count}`, `{done}`, etc., must include the exact same placeholder tokens in the translated text:
  - English: `"{count} items left"`
  - Spanish: `"{count} elementos restantes"`
- **Missing Keys**: Any keys you omit or leave untranslated will automatically fall back to English without crashing or showing blank text.
- **Course Content**: Course materials (lectures, problem sets, formulas in `data/`) are authored bilingual content and are not part of UI locale packs. Missing course translations fall back to English.

---

## 4. Contributing

When your language pack is ready, submit a Pull Request adding your `locales/<code>.json` file.

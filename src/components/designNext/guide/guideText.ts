import { mergeLocales } from '../../../i18n/mergeLocales';
import guideEn from '../../../i18n/appShell/en.json';
import guideHe from '../../../i18n/appShell/he.json';

// Same shape as the other text tables: each key pairs its English and Hebrew strings from appShell/<locale>.json "guide".
export const GUIDE_TEXT = mergeLocales(guideEn.guide, guideHe.guide);

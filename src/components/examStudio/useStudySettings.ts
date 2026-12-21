/** The course's study settings: loaded once per course, saved optimistically, rolled back when the save fails. */
import { useCallback, useEffect, useState } from 'react';
import { getStudySettings, saveStudySettings, type StudySettings, type StudySettingsPatch } from './shared/examStudioApi';

// The server's defaults, shown until the stored settings arrive.
export const DEFAULT_STUDY_SETTINGS: StudySettings = {
  fillMissingAnswers: 'auto', answerSource: 'app', tracking: 'marks',
  showDueDates: false, showExamCountdown: false, showStreak: false, hiddenSources: [],
};

// The change as the server will store it, shown at once: null removes an optional value.
function merged(current: StudySettings, patch: StudySettingsPatch): StudySettings {
  const entries = Object.entries({ ...current, ...patch }).filter(([, value]) => value !== null);
  return Object.fromEntries(entries) as unknown as StudySettings;
}

// A server started before a field existed leaves it out of its reply, so every reply is laid over the defaults.
const complete = (stored: StudySettings): StudySettings => ({ ...DEFAULT_STUDY_SETTINGS, ...stored });

export interface UseStudySettings {
  settings: StudySettings;
  // False until the stored settings arrive; the defaults must not start answer filling on their own.
  loaded: boolean;
  // Set when the stored settings could not be read; the defaults stay in use and the tab says so.
  loadFailed: boolean;
  // Resolves with what the server stored.
  save: (next: StudySettingsPatch) => Promise<StudySettings>;
}

export function useStudySettings(courseId: string): UseStudySettings {
  const [settings, setSettings] = useState<StudySettings>(DEFAULT_STUDY_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getStudySettings(courseId).then(
      (stored) => {
        if (!cancelled) {
          setSettings(complete(stored));
          setLoaded(true);
        }
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  const save = useCallback(async (next: StudySettingsPatch): Promise<StudySettings> => {
    const previous = settings;
    setSettings(merged(previous, next));
    try {
      const stored = complete(await saveStudySettings(courseId, next));
      setSettings(stored);
      return stored;
    } catch (error) {
      setSettings(previous);
      throw error;
    }
  }, [courseId, settings]);

  return { settings, loaded, loadFailed, save };
}

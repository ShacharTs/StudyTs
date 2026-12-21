import { COMMON_TEXT, SETTINGS_TEXT } from '../../i18n/dictionary';
import type { ShutdownText } from './ShutdownControl';

/** The shutdown wording, shared by the Settings button and the rail's confirm dialog. */
export function shutdownText(val: (input?: unknown) => string): ShutdownText {
  return {
    button: val(SETTINGS_TEXT.shutdownButton), ask: val(SETTINGS_TEXT.shutdownAsk), confirm: val(SETTINGS_TEXT.shutdownConfirm),
    cancel: val(COMMON_TEXT.cancel), progress: {
      title: val(SETTINGS_TEXT.shutdownProgress), stopped: val(SETTINGS_TEXT.shutdownStopped), stoppedHint: val(SETTINGS_TEXT.shutdownStoppedHint),
      steps: {
        saving: val(SETTINGS_TEXT.shutdownStepSaving), assistant: val(SETTINGS_TEXT.shutdownStepAssistant),
        database: val(SETTINGS_TEXT.shutdownStepDatabase), server: val(SETTINGS_TEXT.shutdownStepServer),
      },
    },
    failed: val(SETTINGS_TEXT.shutdownFailed),
  };
}

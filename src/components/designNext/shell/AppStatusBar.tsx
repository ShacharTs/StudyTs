import { useCourseRegistry } from '../../../core/courseRegistry/CourseRegistryContext';
import { useLanguage } from '../../../i18n/languageContext';
import { COMMON_TEXT } from '../../../i18n/dictionary';
import { useAppStatus } from './useAppStatus';
import styles from './AppStatusBar.module.css';

const Dot = ({ on }: { on: boolean }) => <span className={`${styles.dot} ${on ? styles.on : ''}`} aria-hidden="true" />;

// Separators are their own nodes so right-to-left text never moves a dot next to the wrong item.
const Sep = () => <span aria-hidden="true">·</span>;

/** The bar along the bottom of every page except the canvas (which has its own): data folder, courses, MCP, AI, version. */
export function AppStatusBar({ refreshKey }: { refreshKey: unknown }) {
  const { val } = useLanguage();
  const { registry } = useCourseRegistry();
  const status = useAppStatus(refreshKey);
  const courses = val(COMMON_TEXT.statusCourses).replace('{count}', String(Object.keys(registry).length));
  const apps = status.mcpApps ?? [];
  const mcpOn = apps.length > 0;
  const mcp = mcpOn ? val(COMMON_TEXT.statusMcpApps).replace('{names}', apps.join(', ')) : val(COMMON_TEXT.statusMcpNone);
  const ai = status.aiProvider ? val(COMMON_TEXT.statusAiProvider).replace('{provider}', status.aiProvider) : val(COMMON_TEXT.statusAiNone);

  return (
    <footer className={styles.bar} role="contentinfo" aria-label={val(COMMON_TEXT.statusBarLabel)} data-testid="app-status-bar">
      <div className={styles.cluster}>
        <span className={styles.item}>
          <Dot on />
          {val(COMMON_TEXT.statusLocalData)}
        </span>
        {status.dataFolder && <><Sep /><span className={styles.path} dir="ltr" title={status.dataFolder}>{status.dataFolder}</span></>}
        <Sep />
        <span>{courses}</span>
      </div>
      <div className={styles.cluster}>
        {status.mcpApps !== null && <span className={styles.item}><Dot on={mcpOn} />{mcp}</span>}
        {status.mcpApps !== null && status.aiProvider !== null && <Sep />}
        {status.aiProvider !== null && <span className={styles.item}><Dot on={Boolean(status.aiProvider)} />{ai}</span>}
        {status.version && <><Sep /><span dir="ltr">{`v${status.version}`}</span></>}
      </div>
    </footer>
  );
}

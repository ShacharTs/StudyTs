import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { RefreshCw, ExternalLink, Copy, Check, ArrowDown, Search, Stethoscope } from 'lucide-react';
import { SETTINGS_TEXT } from '../../i18n/dictionary';
import { useTranslation, type TranslateFn } from '../../i18n';
import { parseLogEntries, filterLogEntries, countErrors, areasOf, type LevelFilter, type LogEntry } from '../../core/parseLogEntries';
import { copyText } from '../../core/shared/copyText';
import { API_PATHS } from '../../core/shared/apiPaths';
import { Button, Select, TextField } from '../designNext/ui';
import styles from './LogViewer.module.css';

interface LogData {
  runId: string;
  activeFile: string;
  runLog: string;
  runtimeErrors: string;
  desktopLog?: string;
  mcpLog?: string;
  runs: string[];
}

interface LogViewerProps {
  val: TranslateFn;
  isPopout?: boolean;
}

// This run's server log, the error digest, the desktop shell's log, and the log of MCP runs started by other AI apps.
type CopyStatus = 'idle' | 'copied' | 'error';

type ViewMode = 'current' | 'errors' | 'desktop' | 'mcp';

function LogTabs({ val, viewMode, setViewMode, errorCount }: { val: TranslateFn; viewMode: ViewMode; setViewMode: (m: ViewMode) => void; errorCount: number }) {
  const tab = (mode: ViewMode, label: string, badge?: number) => (
    <button type="button" role="tab" aria-selected={viewMode === mode} className={styles.tab} onClick={() => setViewMode(mode)}>
      {label}
      {badge ? <span className={styles.badge}>{badge}</span> : null}
    </button>
  );
  return (
    <div className={styles.tabs} role="tablist">
      {tab('current', val(SETTINGS_TEXT.runLogsTab))}
      {tab('errors', val(SETTINGS_TEXT.runtimeErrorsTab), errorCount)}
      {tab('desktop', val(SETTINGS_TEXT.desktopLogTab))}
      {tab('mcp', val(SETTINGS_TEXT.mcpLogTab))}
    </div>
  );
}

interface ToolbarProps {
  val: TranslateFn;
  runs: string[];
  selectedRun: string;
  setSelectedRun: (run: string) => void;
  search: string;
  setSearch: (search: string) => void;
  autoRefresh: boolean;
  setAutoRefresh: (auto: boolean) => void;
  autoScroll: boolean;
  onToggleAutoScroll: () => void;
  loading: boolean;
  copyStatus: CopyStatus;
  canCopy: boolean;
  wrap: boolean;
  onToggleWrap: () => void;
  onCopy: () => void;
  isPopout: boolean;
  onPopout: () => void;
  showRuns: boolean;
  level: LevelFilter;
  setLevel: (level: LevelFilter) => void;
  areas: string[];
  area: string;
  setArea: (area: string) => void;
  diagnosticsCopied: boolean;
  onCopyDiagnostics: () => void;
}

// Level and area pickers: the area list is the areas found in the shown log.
function Filters(p: ToolbarProps) {
  const { val } = p;
  return (
    <>
      <span className={styles.filter}>
        <Select aria-label={val(SETTINGS_TEXT.logLevelLabel)} value={p.level} onChange={(e) => p.setLevel(e.target.value as LevelFilter)}>
          <option value="all">{val(SETTINGS_TEXT.allLevels)}</option>
          <option value="warn">{val(SETTINGS_TEXT.warnAndErrors)}</option>
          <option value="error">{val(SETTINGS_TEXT.errorsOnly)}</option>
        </Select>
      </span>
      <span className={styles.filter}>
        <Select aria-label={val(SETTINGS_TEXT.logAreaLabel)} value={p.area} onChange={(e) => p.setArea(e.target.value)}>
          <option value="">{val(SETTINGS_TEXT.allAreas)}</option>
          {p.areas.map((a) => <option key={a} value={a}>{a}</option>)}
        </Select>
      </span>
    </>
  );
}

const onClass = (on: boolean) => (on ? styles.on : '');

// Figma toolbar: run picker, search, Auto-scroll and Auto refresh (pressed = on), Copy, Pop out to window.
function Toolbar(p: ToolbarProps) {
  const { val } = p;
  return (
    <div className={styles.toolbar}>
      {p.showRuns && (
        <span className={styles.run}>
          <Select aria-label={val(SETTINGS_TEXT.logRunLabel)} value={p.selectedRun} onChange={(e) => p.setSelectedRun(e.target.value)}>
            <option value="">{val(SETTINGS_TEXT.thisRun)}</option>
            {p.runs.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </Select>
        </span>
      )}
      <Filters {...p} />
      <label className={styles.search}>
        <Search className={styles.searchIcon} aria-hidden="true" />
        <TextField type="search" placeholder={val(SETTINGS_TEXT.searchLogs)} aria-label={val(SETTINGS_TEXT.searchLogs)} value={p.search} onChange={(e) => p.setSearch(e.target.value)} />
      </label>
      <Button size="sm" variant="ghost" icon={ArrowDown} className={onClass(p.autoScroll)} aria-pressed={p.autoScroll} onClick={p.onToggleAutoScroll}>
        {val(SETTINGS_TEXT.autoScrollLogs)}
      </Button>
      <Button size="sm" variant="ghost" icon={RefreshCw} className={`${onClass(p.autoRefresh)} ${p.loading ? styles.spinning : ''}`} aria-pressed={p.autoRefresh} onClick={() => p.setAutoRefresh(!p.autoRefresh)}>
        {val(SETTINGS_TEXT.autoRefreshLogs)}
      </Button>
      <Button size="sm" variant="ghost" className={onClass(p.wrap)} aria-pressed={p.wrap} onClick={p.onToggleWrap}>
        {val(SETTINGS_TEXT.wrapLogs)}
      </Button>
      <Button size="sm" icon={p.copyStatus === 'copied' ? Check : Copy} disabled={!p.canCopy} onClick={p.onCopy}>
        {val(SETTINGS_TEXT.copyLogs)}
      </Button>
      {p.copyStatus === 'copied' && <span role="status">{val(SETTINGS_TEXT.copiedLogs)}</span>}
      {p.copyStatus === 'error' && <span role="alert">{val(SETTINGS_TEXT.copyLogsError)}</span>}
      <Button size="sm" icon={p.diagnosticsCopied ? Check : Stethoscope} onClick={p.onCopyDiagnostics} title={val(SETTINGS_TEXT.copyDiagnosticsHint)}>
        {p.diagnosticsCopied ? val(SETTINGS_TEXT.copiedDiagnostics) : val(SETTINGS_TEXT.copyDiagnostics)}
      </Button>
      {!p.isPopout && (
        <Button size="sm" icon={ExternalLink} onClick={p.onPopout} title={val(SETTINGS_TEXT.popoutLogs)}>
          {val(SETTINGS_TEXT.popoutLogs)}
        </Button>
      )}
    </div>
  );
}

const LEVEL_CLASS: Record<string, string> = { info: styles.info, debug: styles.info, warn: styles.warn, error: styles.error };

// One log line: time, level pill, message; fields and stack open under it.
function LevelPill({ entry }: { entry: LogEntry }) {
  if (!entry.label) return null;
  return <span className={`${styles.level} ${LEVEL_CLASS[entry.level ?? 'info']}`}>{entry.label}</span>;
}

// The message; with fields or a stack it is a button that opens them (one-line summary while closed).
function Message({ entry, val }: { entry: LogEntry; val: TranslateFn }) {
  const [open, setOpen] = useState(false);
  if (entry.details.length === 0) return <span className={styles.message}>{entry.message}</span>;
  return (
    <>
      <button type="button" className={styles.message} aria-expanded={open} title={val(SETTINGS_TEXT.showDetails)} onClick={() => setOpen(!open)}>
        <span className={styles.text}>{entry.message}</span>
        {!open && <span className={styles.summary}>{entry.details.join(' · ')}</span>}
      </button>
      {open && <pre className={styles.details}>{entry.details.join('\n')}</pre>}
    </>
  );
}

// Area tag, and the request id as a button that filters the log to that request.
function Tags({ entry, val, onRequest }: { entry: LogEntry; val: TranslateFn; onRequest: (id: string) => void }) {
  return (
    <>
      {entry.area && <span className={styles.area}>{entry.area}</span>}
      {entry.reqId && (
        <button type="button" className={styles.req} title={val(SETTINGS_TEXT.showRequest)} onClick={() => onRequest(entry.reqId ?? '')}>
          {entry.reqId.slice(0, 8)}
        </button>
      )}
    </>
  );
}

function LogRow({ entry, val, onRequest }: { entry: LogEntry; val: TranslateFn; onRequest: (id: string) => void }) {
  return (
    <li className={`${styles.row} ${entry.level === 'error' ? styles.rowError : ''}`}>
      <span className={styles.time} title={entry.stamp}>{entry.time}</span>
      <span className={styles.levelCell}><LevelPill entry={entry} /></span>
      <div className={styles.body}>
        <Tags entry={entry} val={val} onRequest={onRequest} />
        <Message entry={entry} val={val} />
      </div>
    </li>
  );
}

const CONTENT_OF: Record<ViewMode, (d: LogData) => string | undefined> = {
  current: (d) => d.runLog,
  errors: (d) => d.runtimeErrors,
  desktop: (d) => d.desktopLog,
  mcp: (d) => d.mcpLog,
};

// Figma 04 Settings · Logs & diagnostics (also the popped-out Logs window). Polls /api/logs every 2 s while Auto refresh is on (off by default; paused while the window is hidden).
export const LogViewer: React.FC<LogViewerProps> = ({ val, isPopout = false }) => {
  const [data, setData] = useState<LogData | null>(null);
  const [selectedRun, setSelectedRun] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('current');
  const [search, setSearch] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [wrap, setWrap] = useState(false);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const [diagnosticsCopied, setDiagnosticsCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [level, setLevel] = useState<LevelFilter>('all');
  const [area, setArea] = useState('');

  const logBoxRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef(false);

  const scrollToBottom = useCallback(() => {
    if (!logBoxRef.current) return;
    logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
  }, []);

  const handleScroll = () => {
    if (!logBoxRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = logBoxRef.current;
    userScrolledUpRef.current = scrollHeight - scrollTop - clientHeight >= 30;
  };

  const handleToggleAutoScroll = () => {
    const next = !autoScroll;
    setAutoScroll(next);
    if (next) {
      userScrolledUpRef.current = false;
      scrollToBottom();
    }
  };

  const fetchLogs = useCallback(async (runFile?: string) => {
    try {
      setLoading(true);
      const query = runFile ? `?run=${encodeURIComponent(runFile)}` : '';
      const res = await fetch(`/api/logs${query}`);
      if (!res.ok) return;
      setData((await res.json()) as LogData);
    } catch {
      // Backend offline or unreachable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLogs(selectedRun || undefined);
  }, [fetchLogs, selectedRun]);

  useEffect(() => {
    if (!autoRefresh) return;
    // A hidden window skips the tick, so a log window in the background costs nothing.
    const timer = setInterval(() => {
      if (!document.hidden) void fetchLogs(selectedRun || undefined);
    }, 2000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchLogs, selectedRun]);

  const content = (data ? CONTENT_OF[viewMode](data) : '') ?? '';
  const parsed = useMemo(() => parseLogEntries(content), [content]);
  const areas = useMemo(() => areasOf(parsed), [parsed]);
  const entries = useMemo(() => filterLogEntries(parsed, { search, level, area }), [parsed, search, level, area]);
  const errorCount = useMemo(() => countErrors(parseLogEntries(data?.runtimeErrors ?? '')), [data?.runtimeErrors]);

  useEffect(() => {
    if (autoScroll && !userScrolledUpRef.current) scrollToBottom();
  }, [content, search, autoScroll, scrollToBottom]);

  const handlePopout = () => {
    window.open('/logs', 'StudyTsLogs', 'width=960,height=680,resizable=yes,scrollbars=yes');
  };

  useEffect(() => {
    if (copyStatus !== 'copied') return;
    const timeout = setTimeout(() => setCopyStatus('idle'), 1500);
    return () => clearTimeout(timeout);
  }, [copyStatus]);

  const handleCopy = async () => {
    setCopyStatus('idle');
    try {
      await copyText(content);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('error');
    }
  };

  const handleCopyDiagnostics = async () => {
    try {
      const res = await fetch(API_PATHS.logsDiagnostics);
      if (!res.ok) return;
      await copyText(await res.text());
      setDiagnosticsCopied(true);
      setTimeout(() => setDiagnosticsCopied(false), 2000);
    } catch {
      // Server unreachable: the button simply does not confirm.
    }
  };

  return (
    <div className={styles.container}>
      <LogTabs val={val} viewMode={viewMode} setViewMode={setViewMode} errorCount={errorCount} />
      <Toolbar
        val={val}
        runs={data?.runs ?? []}
        selectedRun={selectedRun}
        setSelectedRun={setSelectedRun}
        search={search}
        setSearch={setSearch}
        autoRefresh={autoRefresh}
        setAutoRefresh={setAutoRefresh}
        autoScroll={autoScroll}
        onToggleAutoScroll={handleToggleAutoScroll}
        loading={loading}
        copyStatus={copyStatus}
        canCopy={Boolean(content) && (viewMode !== 'current' || !selectedRun || data?.activeFile === selectedRun)}
        wrap={wrap}
        onToggleWrap={() => setWrap((value) => !value)}
        onCopy={() => void handleCopy()}
        isPopout={isPopout}
        onPopout={handlePopout}
        showRuns={viewMode === 'current'}
        level={level}
        setLevel={setLevel}
        areas={areas}
        area={area}
        setArea={setArea}
        diagnosticsCopied={diagnosticsCopied}
        onCopyDiagnostics={() => void handleCopyDiagnostics()}
      />
      <div className={`${styles.logBox} ${wrap ? styles.wrap : ''}`} dir="ltr" tabIndex={0} ref={logBoxRef} onScroll={handleScroll}>
        {entries.length > 0 ? (
          <ol className={styles.list}>
            {entries.map((entry, idx) => <LogRow key={idx} entry={entry} val={val} onRequest={setSearch} />)}
          </ol>
        ) : (
          <div className={styles.emptyNotice}>{val(SETTINGS_TEXT.noLogs)}</div>
        )}
      </div>
    </div>
  );
};

/** The log viewer alone in its own window (opened from Settings → Logs). */
export const LogsPopoutPage: React.FC = () => {
  const { val } = useTranslation();
  return (
    <div className={styles.popoutContainer}>
      <LogViewer val={val} isPopout={true} />
    </div>
  );
};

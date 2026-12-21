import React from 'react';
import { Play, Square, RefreshCw, HelpCircle, Loader2, Trash2 } from 'lucide-react';
import { MCP_TEXT } from '../../i18n/dictionary';
import { useLanguage } from '../../i18n/languageContext';
import { translateAppShell } from '../../i18n/appShell/translateAppShell';
import { Banner, Button, IconButton, Pill, type PillTone } from '../designNext/ui';
import { SettingsGroup, SettingsRow } from '../settings/SettingsRow';
import rowStyles from '../settings/SettingsRow.module.css';
import { useMcpManagement } from './useMcpManagement';
import { ConnectAiPanel } from './ConnectAiPanel';
import styles from './McpSettingsPanel.module.css';

type Val = (input?: unknown) => string;
type Mcp = ReturnType<typeof useMcpManagement>;
type Server = Mcp['servers'][number];

interface ToolInfo {
  name: string;
  description?: string;
}

const STATUS_TONE: Record<string, PillTone> = { connected: 'success', connecting: 'warning', stopped: 'neutral', error: 'danger' };

function StatusPill({ status, val }: { status: string; val: Val }) {
  const key = `status${status.charAt(0).toUpperCase() + status.slice(1)}` as keyof typeof MCP_TEXT;
  return <Pill tone={STATUS_TONE[status] ?? 'neutral'} showDot>{val(MCP_TEXT[key] || status)}</Pill>;
}

const NOTEBOOK_TOOLS = new Set(['upsert_note']);
const SQLITE_TOOLS = new Set(['studyts_read']);
const AUTHOR_TOOLS = new Set([
  'upsert_course',
  'upsert_lecture',
  'upsert_animated_lecture',
]);

// Figma "Active tools" card: one row per domain with its tool count; the tool names (description on hover) under the title.
function ServerTools({ tools, val }: { tools: ToolInfo[]; val: Val }) {
  if (tools.length === 0) return null;
  const known = [NOTEBOOK_TOOLS, SQLITE_TOOLS, AUTHOR_TOOLS];
  const groups = [
    { key: 'authoring', title: val(MCP_TEXT.domainAuthoring), tools: tools.filter((t) => AUTHOR_TOOLS.has(t.name)) },
    { key: 'database', title: val(MCP_TEXT.domainDatabase), tools: tools.filter((t) => SQLITE_TOOLS.has(t.name)) },
    { key: 'notebooks', title: val(MCP_TEXT.domainNotebooks), tools: tools.filter((t) => NOTEBOOK_TOOLS.has(t.name)) },
    { key: 'other', title: val(MCP_TEXT.domainOther), tools: tools.filter((t) => !known.some((set) => set.has(t.name))) },
  ];
  return (
    <SettingsGroup title={val(MCP_TEXT.activeTools)} count={tools.length}>
      {groups.filter((group) => group.tools.length > 0).map((group) => (
        <SettingsRow
          key={group.key}
          title={group.title}
          hint={
            <span className={styles.tools}>
              {group.tools.map((t) => (
                <span key={t.name} className={styles.tool} title={t.description}>{t.name}</span>
              ))}
            </span>
          }
        >
          <span className={rowStyles.value}>{val(MCP_TEXT.toolsCount).replace('{n}', String(group.tools.length))}</span>
        </SettingsRow>
      ))}
    </SettingsGroup>
  );
}

function ServerActions({ server, mcp, val }: { server: Server; mcp: Mcp; val: Val }) {
  const id = server.config.id;
  const isActing = mcp.actionLoading === id || mcp.actionLoading === `ping-${id}`;
  return (
    <>
      {server.status === 'connected' ? (
        <>
          <IconButton icon={RefreshCw} label={val(MCP_TEXT.ping)} disabled={isActing} onClick={() => mcp.pingServer(id)} />
          <Button size="sm" variant="primary" icon={Square} disabled={isActing} onClick={() => mcp.stopServer(id)}>{val(MCP_TEXT.stop)}</Button>
        </>
      ) : (
        <Button size="sm" variant="primary" icon={Play} disabled={isActing} onClick={() => mcp.startServer(id)}>{val(MCP_TEXT.start)}</Button>
      )}
      {id !== 'studyts-mcp' && (
        <IconButton icon={Trash2} label={val(MCP_TEXT.deleteServer)} disabled={isActing} onClick={() => mcp.deleteServer(id)} />
      )}
    </>
  );
}

// The built-in daemon replaces the three old single-purpose servers; hide them when it is there.
function visibleServers(servers: Server[]): Server[] {
  const hasDaemon = servers.some((other) => other.config.id === 'studyts-mcp');
  return servers.filter((s) => !(hasDaemon && ['notebook-bridge', 'sqlite-course-db', 'course-author'].includes(s.config.id)));
}

// Figma 04 Settings · MCP integrations: the Daemon card (status, Ping, Stop), Connect an AI app, then Active tools.
export const McpSettingsPanel: React.FC<{ val: Val; onOpenTutorial: () => void }> = ({ val, onOpenTutorial }) => {
  const { lang } = useLanguage();
  const mcp = useMcpManagement();
  const servers = visibleServers(mcp.servers);
  const tutorial = <Button variant="ghost" size="sm" icon={HelpCircle} onClick={onOpenTutorial}>{val(MCP_TEXT.tutorialBtn)}</Button>;

  return (
    <>
      {mcp.error && <Banner tone="danger">{mcp.error}</Banner>}
      <SettingsGroup title={val(MCP_TEXT.daemonGroup)} action={tutorial}>
        {mcp.loading && servers.length === 0 && (
          <SettingsRow title={translateAppShell('mcpPanel.loading', lang)}>
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          </SettingsRow>
        )}
        {!mcp.loading && servers.length === 0 && <SettingsRow title={val(MCP_TEXT.noServers)} hint={val(MCP_TEXT.mcpSubtitle)} />}
        {servers.map((s) => (
          <SettingsRow
            key={s.config.id}
            title={s.config.name}
            hint={
              <span className={styles.cmd} dir="ltr" title={translateAppShell('mcpPanel.internalDaemonTitle', lang)}>
                {`${s.config.command} ${s.config.args.join(' ')}`}
              </span>
            }
          >
            <StatusPill status={s.status} val={val} />
            {s.lastPingMs !== undefined && <span className={rowStyles.value}>{`(${s.lastPingMs}ms)`}</span>}
            <ServerActions server={s} mcp={mcp} val={val} />
          </SettingsRow>
        ))}
      </SettingsGroup>
      <ConnectAiPanel val={val} />
      {servers.map((s) => <ServerTools key={s.config.id} tools={s.tools} val={val} />)}
    </>
  );
};

import React, { useState } from 'react';
import { Copy, Check, FolderOpen } from 'lucide-react';
import { MCP_TEXT } from '../../i18n/dictionary';
import { useConnectAi, type ClaudeCodeConnection, type ConnectInfo, type ConnectOutcome } from './useConnectAi';
import { ManualSetupGuide } from './ManualSetupGuide';
import { useCopy } from './useCopy';
import { Banner, Button, Pill, type PillTone } from '../designNext/ui';
import { SettingsGroup, SettingsRow } from '../settings/SettingsRow';
import styles from './ConnectAiPanel.module.css';

type Val = (input?: unknown) => string;

interface ConnectAiPanelProps {
  val: Val;
}

const CLAUDE_CODE_ID = 'claude-code';
const CODEX_ID = 'codex';
const CODEX_NAME = 'Codex';
const ANTIGRAVITY_ID = 'antigravity';
const ANTIGRAVITY_NAME = 'Antigravity';
const GEMINI_ID = 'gemini';
const GEMINI_NAME = 'Gemini CLI';
const CLAUDE_DESKTOP_ID = 'claude-desktop';
function chipText(status: ClaudeCodeConnection) {
  if (status.connected) return MCP_TEXT.claudeCodeConnected;
  if (status.cliMissing) return MCP_TEXT.claudeCodeMissing;
  if (status.wrongData) return MCP_TEXT.clientWrongData;
  return status.stale ? MCP_TEXT.claudeCodeStale : MCP_TEXT.claudeCodeNotRegistered;
}

const needsFix = (status: ClaudeCodeConnection | null | undefined) => status?.stale === true || status?.wrongData === true;

function chipTone(status: ClaudeCodeConnection): PillTone {
  if (status.connected) return 'success';
  return needsFix(status) ? 'warning' : 'neutral';
}

function claudeButtonText(busy: boolean, status: ClaudeCodeConnection | null) {
  if (busy) return MCP_TEXT.claudeCodeWorking;
  if (needsFix(status)) return MCP_TEXT.clientFix;
  return status?.connected ? MCP_TEXT.claudeCodeDisconnect : MCP_TEXT.claudeCodeConnect;
}

// Says why a saved entry is not this app: the other program it starts, or the other data folder it opens.
function mismatchHint(status: ClaudeCodeConnection | null | undefined, dataFolder: string | undefined, val: Val): string | undefined {
  if (!needsFix(status)) return undefined;
  if (status?.stale && status.program) return val(MCP_TEXT.clientStaleHint).replace('{program}', status.program);
  if (!dataFolder) return undefined;
  const opens = status?.dataFolder ?? val(MCP_TEXT.clientNoDataFolder);
  return val(MCP_TEXT.clientMismatchHint).replace('{opens}', opens).replace('{expected}', dataFolder);
}

interface ClientRowProps {
  title: string;
  status: ClaudeCodeConnection | null | undefined;
  dataFolder?: string;
  // Claude Code always shows its chip, "Not registered" included; file-based clients only once an entry exists.
  alwaysShowChip?: boolean;
  val: Val;
  children: React.ReactNode;
}

const showChip = (status: ClaudeCodeConnection | null | undefined, always?: boolean): status is ClaudeCodeConnection =>
  Boolean(status && (always || status.connected || needsFix(status)));

const ClientRow: React.FC<ClientRowProps> = ({ title, status, dataFolder, alwaysShowChip, val, children }) => {
  const hint = mismatchHint(status, dataFolder, val);
  return (
    <SettingsRow title={title} hint={hint && <span className={styles.path} dir="ltr">{hint}</span>}>
      {showChip(status, alwaysShowChip) && <Pill tone={chipTone(status)} showDot>{val(chipText(status))}</Pill>}
      {children}
    </SettingsRow>
  );
};

interface GenericActionsProps {
  genericJson: string;
  val: Val;
}

// For clients StudyTs cannot configure itself: inspect the server script, or paste the standard config.
const GenericActions: React.FC<GenericActionsProps> = ({ genericJson, val }) => {
  const standard = useCopy(genericJson);
  const [folderError, setFolderError] = useState<string | null>(null);
  const desktop = window.studytsDesktop;

  const openFolder = async () => {
    const result = await desktop?.mcp.openFolder();
    setFolderError(result?.success === false ? result.error ?? 'Unknown error' : null);
  };

  return (
    <SettingsRow
      title={val(MCP_TEXT.standardConfigTitle)}
      hint={
        <>
          {val(MCP_TEXT.standardConfigHint)}
          {folderError && <span className={styles.error} dir="auto">{folderError}</span>}
          {standard.state === 'failed' && <span className={styles.error}>{val(MCP_TEXT.connectCopyFailed)}</span>}
        </>
      }
    >
      {desktop && (
        <Button size="sm" variant="ghost" icon={FolderOpen} onClick={() => void openFolder()}>{val(MCP_TEXT.openMcpFolder)}</Button>
      )}
      <Button size="sm" icon={standard.state === 'copied' ? Check : Copy} onClick={standard.copy}>
        {val(standard.state === 'copied' ? MCP_TEXT.connectCopied : MCP_TEXT.copyStandardConfig)}
      </Button>
    </SettingsRow>
  );
};

function confirmText(id: string | null, claudeConnected: boolean, info: ConnectInfo, val: Val): string {
  if (id === CLAUDE_CODE_ID) return val(claudeConnected ? MCP_TEXT.claudeCodeRemoveConfirm : MCP_TEXT.connectEditsClaudeCode);
  if (id === CLAUDE_DESKTOP_ID) return val(MCP_TEXT.connectEditsClaudeDesktop).replace('{path}', info.claudeDesktopConfigPath ?? '');
  if (id === ANTIGRAVITY_ID) {
    return val(MCP_TEXT.connectEditsJsonConfig)
      .replace('{path}', info.antigravityConfigPath ?? '~/.gemini/config/mcp_config.json')
      .replace('{name}', ANTIGRAVITY_NAME);
  }
  if (id === GEMINI_ID) {
    return val(MCP_TEXT.connectEditsJsonConfig)
      .replace('{path}', info.geminiCliConfigPath ?? '~/.gemini/settings.json')
      .replace('{name}', GEMINI_NAME);
  }
  return id === CODEX_ID ? val(MCP_TEXT.connectEditsCodex) : '';
}

function outcomeText(outcome: ConnectOutcome, val: Val): string {
  if (!outcome.ok) return val(MCP_TEXT.connectFailed).replace('{reason}', outcome.reason);
  if (outcome.removed) return val(MCP_TEXT.claudeCodeRemoved);
  const named: Record<string, string> = {
    [CLAUDE_CODE_ID]: 'Claude Code',
    [CODEX_ID]: CODEX_NAME,
    [ANTIGRAVITY_ID]: ANTIGRAVITY_NAME,
    [GEMINI_ID]: GEMINI_NAME,
    [CLAUDE_DESKTOP_ID]: 'Claude Desktop',
  };
  const name = named[outcome.id];
  return name ? val(MCP_TEXT.connectDone).replace('{name}', name) : '';
}

interface ClientRowsProps {
  info: ConnectInfo;
  claudeCode: ClaudeCodeConnection | null;
  clients: Record<string, ClaudeCodeConnection>;
  busyId: string | null;
  onPick: (id: string) => void;
  val: Val;
}

const fileButtonLabel = (status: ClaudeCodeConnection | undefined, name: string, val: Val) =>
  val(needsFix(status) ? MCP_TEXT.clientFix : MCP_TEXT.connectAddTo).replace('{name}', name);

// The data folder this copy hands to AI apps, then one row per app with its status and a connect or fix button.
const ClientRows: React.FC<ClientRowsProps> = ({ info, claudeCode, clients, busyId, onPick, val }) => (
  <>
    {info.dataFolder && (
      <SettingsRow title={val(MCP_TEXT.connectDataFolder)} hint={<span className={styles.path} dir="ltr">{info.dataFolder}</span>}>{null}</SettingsRow>
    )}
    <ClientRow title={val(MCP_TEXT.claudeCodeGlobal)} status={claudeCode} dataFolder={info.dataFolder} alwaysShowChip val={val}>
      <Button size="sm" disabled={busyId !== null || claudeCode?.cliMissing === true} onClick={() => onPick(CLAUDE_CODE_ID)}>
        {val(claudeButtonText(busyId === CLAUDE_CODE_ID, claudeCode))}
      </Button>
    </ClientRow>
    <ClientRow title={CODEX_NAME} status={clients[CODEX_ID]} dataFolder={info.dataFolder} val={val}>
      <Button size="sm" disabled={busyId !== null} onClick={() => onPick(CODEX_ID)}>{fileButtonLabel(clients[CODEX_ID], CODEX_NAME, val)}</Button>
    </ClientRow>
    <ClientRow title={ANTIGRAVITY_NAME} status={clients[ANTIGRAVITY_ID]} dataFolder={info.dataFolder} val={val}>
      <Button size="sm" disabled={busyId !== null} onClick={() => onPick(ANTIGRAVITY_ID)}>{fileButtonLabel(clients[ANTIGRAVITY_ID], ANTIGRAVITY_NAME, val)}</Button>
    </ClientRow>
    <ClientRow title={GEMINI_NAME} status={clients[GEMINI_ID]} dataFolder={info.dataFolder} val={val}>
      <Button size="sm" disabled={busyId !== null} onClick={() => onPick(GEMINI_ID)}>{fileButtonLabel(clients[GEMINI_ID], GEMINI_NAME, val)}</Button>
    </ClientRow>
    {/* EXPERIMENTAL: written for Claude Desktop but never run against it; the title says so. */}
    {info.claudeDesktopConfigPath && (
      <ClientRow title={val(MCP_TEXT.claudeDesktopTitle)} status={clients[CLAUDE_DESKTOP_ID]} dataFolder={info.dataFolder} val={val}>
        <Button size="sm" disabled={busyId !== null} onClick={() => onPick(CLAUDE_DESKTOP_ID)}>{fileButtonLabel(clients[CLAUDE_DESKTOP_ID], 'Claude Desktop', val)}</Button>
      </ClientRow>
    )}
  </>
);

export const ConnectAiPanel: React.FC<ConnectAiPanelProps> = ({ val }) => {
  const { info, outcome, busyId, claudeCode, clients, connect, disconnect } = useConnectAi();
  const [confirming, setConfirming] = useState<string | null>(null);

  if (!info) return null;

  const claudeConnected = claudeCode?.connected === true;
  const prompt = confirmText(confirming, claudeConnected, info, val);

  const runConfirmed = async () => {
    if (!confirming) return;
    if (confirming === CLAUDE_CODE_ID && claudeConnected) await disconnect(confirming);
    else await connect(confirming);
    setConfirming(null);
  };

  return (
    <>
      {prompt && (
        <Banner
          tone="warning"
          actions={
            <>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>{val(MCP_TEXT.connectCancel)}</Button>
              <Button size="sm" variant="primary" disabled={busyId !== null} onClick={() => void runConfirmed()}>{val(MCP_TEXT.connectConfirm)}</Button>
            </>
          }
        >
          {prompt}
        </Banner>
      )}
      {outcome && <Banner tone={outcome.ok ? 'success' : 'danger'}>{outcomeText(outcome, val)}</Banner>}
      {info.devCopy && <Banner tone="warning">{val(MCP_TEXT.connectDevCopy)}</Banner>}
      <SettingsGroup title={val(MCP_TEXT.connectTitle)}>
        <ClientRows info={info} claudeCode={claudeCode} clients={clients} busyId={busyId} onPick={setConfirming} val={val} />
        <GenericActions genericJson={info.genericJson} val={val} />
      </SettingsGroup>
      <p className={styles.desc}>{val(MCP_TEXT.connectDesc)}</p>
      <ManualSetupGuide info={info} val={val} />
    </>
  );
};

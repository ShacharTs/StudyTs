import React, { useState } from 'react';
import { Copy, Check, Download, ExternalLink } from 'lucide-react';
import { MCP_TEXT } from '../../i18n/dictionary';
import { Button, SegmentedControl } from '../designNext/ui';
import { downloadTextFile } from '../visualAuthoring/visualSpecFileTransfer';
import type { ConnectInfo } from './useConnectAi';
import { useCopy } from './useCopy';
import {
  DEFAULT_ANTIGRAVITY_PATH,
  DEFAULT_CODEX_PATH,
  DEFAULT_GEMINI_PATH,
  antigravitySetupPrompt,
  claudeSetupPrompt,
  claudeDesktopSetupPrompt,
  codexSetupPrompt,
  geminiSetupPrompt,
} from './setupPrompts';
import styles from './ManualSetupGuide.module.css';

type Val = (input?: unknown) => string;
type GuideApp = 'claude' | 'codex' | 'antigravity' | 'gemini' | 'desktop' | 'other';

// The full guide (every system, example files) lives in the repository; the public copy is what users reach.
const FULL_GUIDE_URL = 'https://github.com/ShacharTs/StudyTs/blob/main/docs/MCP-MANUAL-SETUP.md';
const CLAUDE_FILE = '.mcp.json';
const ANTIGRAVITY_FILE = 'mcp_config.json';
const GEMINI_FILE = 'settings.json';
const DESKTOP_FILE = 'claude_desktop_config.json';
const CODEX_FILE = 'studyts-codex.toml';
const TEST_PROMPT = 'Use the studyts_read tool with what: "courses" and list my StudyTs courses.';

interface CodeBoxProps {
  label: string;
  text: string;
  val: Val;
}

const CodeBox: React.FC<CodeBoxProps> = ({ label, text, val }) => {
  const { state, copy } = useCopy(text);
  return (
    <div className={styles.codeBox}>
      <div className={styles.codeHead}>
        <span className={styles.codeLabel}>{label}</span>
        <Button size="sm" variant="ghost" icon={state === 'copied' ? Check : Copy} onClick={copy}>
          {val(state === 'copied' ? MCP_TEXT.connectCopied : MCP_TEXT.connectCopy)}
        </Button>
      </div>
      <pre className={styles.code} dir="ltr">{text}</pre>
      {state === 'failed' && <div className={styles.error}>{val(MCP_TEXT.connectCopyFailed)}</div>}
    </div>
  );
};

interface SaveFileButtonProps {
  fileName: string;
  text: string;
  val: Val;
}

// The desktop app asks where to save (a download would rename a file that starts with a dot); the browser downloads.
const SaveFileButton: React.FC<SaveFileButtonProps> = ({ fileName, text, val }) => {
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const save = async () => {
    const saveConfig = window.studytsDesktop?.mcp.saveConfig;
    if (!saveConfig) {
      downloadTextFile(fileName, `${text}\n`);
      return;
    }
    const saved = await saveConfig(fileName, text);
    if (saved.canceled) return;
    setResult(saved.success
      ? { ok: true, message: val(MCP_TEXT.guideSaved).replace('{path}', saved.path ?? fileName) }
      : { ok: false, message: saved.error ?? '' });
  };
  return (
    <div className={styles.saveRow}>
      <Button size="sm" icon={Download} onClick={() => void save()}>{val(MCP_TEXT.guideSaveFile).replace('{file}', fileName)}</Button>
      {result && <span className={result.ok ? styles.saved : styles.error} dir="ltr">{result.message}</span>}
    </div>
  );
};

interface StepProps {
  n: number;
  title: string;
  text?: string;
  children?: React.ReactNode;
}

const Step: React.FC<StepProps> = ({ n, title, text, children }) => (
  <li className={styles.step}>
    <span className={styles.stepNumber} aria-hidden="true">{n}</span>
    <div className={styles.stepBody}>
      <div className={styles.stepTitle} dir="auto">{title}</div>
      {text && <p className={styles.text} dir="auto">{text}</p>}
      {children}
    </div>
  </li>
);

interface GuideProps {
  info: ConnectInfo;
  val: Val;
}

const ClaudeGuide: React.FC<GuideProps> = ({ info, val }) => (
  <ol className={styles.steps}>
    <Step n={1} title={val(MCP_TEXT.guideClaudeFileTitle)} text={val(MCP_TEXT.guideClaudeFileText)}>
      <SaveFileButton fileName={CLAUDE_FILE} text={info.genericJson} val={val} />
      <CodeBox label={CLAUDE_FILE} text={info.genericJson} val={val} />
    </Step>
    <Step n={2} title={val(MCP_TEXT.guideClaudeCommandTitle)} text={val(MCP_TEXT.guideClaudeCommandText)}>
      <CodeBox label={val(MCP_TEXT.connectClaudeCodeCommand)} text={info.claudeCodeCommand} val={val} />
    </Step>
    <Step n={3} title={val(MCP_TEXT.guideTestTitle)} text={val(MCP_TEXT.guideClaudeTestText)}>
      <CodeBox label={val(MCP_TEXT.guideTerminalLabel)} text="claude mcp list" val={val} />
      <CodeBox label={val(MCP_TEXT.guideAskLabel)} text={TEST_PROMPT} val={val} />
    </Step>
    <Step n={4} title={val(MCP_TEXT.guideLetAiTitle)} text={val(MCP_TEXT.guideLetAiText).replace('{app}', 'Claude Code')}>
      <CodeBox label={val(MCP_TEXT.guidePromptLabel)} text={claudeSetupPrompt(info)} val={val} />
    </Step>
  </ol>
);

const CodexGuide: React.FC<GuideProps> = ({ info, val }) => {
  const file = info.codexConfigPath ?? DEFAULT_CODEX_PATH;
  return (
    <ol className={styles.steps}>
      <Step n={1} title={val(MCP_TEXT.guideCodexFileTitle)} text={val(MCP_TEXT.guideCodexFileText).replace('{path}', file)}>
        <SaveFileButton fileName={CODEX_FILE} text={info.codexToml} val={val} />
        <CodeBox label={file} text={info.codexToml} val={val} />
      </Step>
      <Step n={2} title={val(MCP_TEXT.guideCodexCommandTitle)} text={val(MCP_TEXT.guideCodexCommandText)}>
        <CodeBox label={val(MCP_TEXT.connectCodexCommand)} text={info.codexCommand} val={val} />
      </Step>
      <Step n={3} title={val(MCP_TEXT.guideTestTitle)} text={val(MCP_TEXT.guideCodexTestText)}>
        <CodeBox label={val(MCP_TEXT.guideTerminalLabel)} text="codex mcp list" val={val} />
        <CodeBox label={val(MCP_TEXT.guideAskLabel)} text={TEST_PROMPT} val={val} />
      </Step>
      <Step n={4} title={val(MCP_TEXT.guideLetAiTitle)} text={val(MCP_TEXT.guideLetAiText).replace('{app}', 'Codex')}>
        <CodeBox label={val(MCP_TEXT.guidePromptLabel)} text={codexSetupPrompt(info)} val={val} />
      </Step>
    </ol>
  );
};

interface JsonFileGuideProps extends GuideProps {
  appName: string;
  filePath: string;
  downloadName: string;
  fileTitle: string;
  fileText: string;
  testText: string;
  promptText: string;
}

const JsonFileGuide: React.FC<JsonFileGuideProps> = ({
  info, val, appName, filePath, downloadName, fileTitle, fileText, testText, promptText,
}) => (
  <ol className={styles.steps}>
    <Step n={1} title={fileTitle} text={fileText.replace('{path}', filePath)}>
      <SaveFileButton fileName={downloadName} text={info.genericJson} val={val} />
      <CodeBox label={filePath} text={info.genericJson} val={val} />
    </Step>
    <Step n={2} title={val(MCP_TEXT.guideTestTitle)} text={testText}>
      <CodeBox label={val(MCP_TEXT.guideAskLabel)} text={TEST_PROMPT} val={val} />
    </Step>
    <Step n={3} title={val(MCP_TEXT.guideLetAiTitle)} text={val(MCP_TEXT.guideLetAiText).replace('{app}', appName)}>
      <CodeBox label={val(MCP_TEXT.guidePromptLabel)} text={promptText} val={val} />
    </Step>
  </ol>
);

const AntigravityGuide: React.FC<GuideProps> = ({ info, val }) => (
  <JsonFileGuide
    info={info}
    val={val}
    appName="Antigravity"
    filePath={info.antigravityConfigPath ?? DEFAULT_ANTIGRAVITY_PATH}
    downloadName={ANTIGRAVITY_FILE}
    fileTitle={val(MCP_TEXT.guideAntigravityFileTitle)}
    fileText={val(MCP_TEXT.guideAntigravityFileText)}
    testText={val(MCP_TEXT.guideAntigravityTestText)}
    promptText={antigravitySetupPrompt(info)}
  />
);

const GeminiGuide: React.FC<GuideProps> = ({ info, val }) => (
  <JsonFileGuide
    info={info}
    val={val}
    appName="Gemini CLI"
    filePath={info.geminiCliConfigPath ?? DEFAULT_GEMINI_PATH}
    downloadName={GEMINI_FILE}
    fileTitle={val(MCP_TEXT.guideGeminiFileTitle)}
    fileText={val(MCP_TEXT.guideGeminiFileText)}
    testText={val(MCP_TEXT.guideGeminiTestText)}
    promptText={geminiSetupPrompt(info)}
  />
);

// EXPERIMENTAL: Claude Desktop is not tested yet, so the guide says so.
const ClaudeDesktopGuide: React.FC<GuideProps> = ({ info, val }) => (
  <JsonFileGuide
    info={info}
    val={val}
    appName="Claude Desktop"
    filePath={info.claudeDesktopConfigPath ?? 'claude_desktop_config.json'}
    downloadName={DESKTOP_FILE}
    fileTitle={val(MCP_TEXT.guideClaudeDesktopFileTitle)}
    fileText={val(MCP_TEXT.guideClaudeDesktopFileText)}
    testText={val(MCP_TEXT.guideClaudeDesktopTestText)}
    promptText={claudeDesktopSetupPrompt(info)}
  />
);

/** Settings > MCP: step-by-step setup by hand for supported AI apps, with this install's real paths filled in. */
export const ManualSetupGuide: React.FC<GuideProps> = ({ info, val }) => {
  const [app, setApp] = useState<GuideApp>('claude');
  return (
    <details className={styles.guide}>
      <summary className={styles.summary}>{val(MCP_TEXT.guideTitle)}</summary>
      <p className={styles.text} dir="auto">{val(MCP_TEXT.guideIntro)}</p>
      <SegmentedControl
        ariaLabel={val(MCP_TEXT.guideTitle)}
        value={app}
        onChange={setApp}
        options={[
          { value: 'claude', label: 'Claude Code' },
          { value: 'codex', label: 'Codex' },
          { value: 'antigravity', label: 'Antigravity' },
          { value: 'gemini', label: 'Gemini CLI' },
          ...(info.claudeDesktopConfigPath ? [{ value: 'desktop' as const, label: 'Claude Desktop' }] : []),
          { value: 'other', label: val(MCP_TEXT.guideOther) },
        ]}
      />
      {app === 'claude' && <ClaudeGuide info={info} val={val} />}
      {app === 'codex' && <CodexGuide info={info} val={val} />}
      {app === 'antigravity' && <AntigravityGuide info={info} val={val} />}
      {app === 'gemini' && <GeminiGuide info={info} val={val} />}
      {app === 'desktop' && <ClaudeDesktopGuide info={info} val={val} />}
      {app === 'other' && (
        <div className={styles.other}>
          <p className={styles.text} dir="auto">{val(MCP_TEXT.guideOtherText)}</p>
          <CodeBox label={val(MCP_TEXT.connectStandardJson)} text={info.genericJson} val={val} />
        </div>
      )}
      <a className={styles.link} href={FULL_GUIDE_URL} target="_blank" rel="noreferrer">
        <ExternalLink size={12} aria-hidden="true" />
        {val(MCP_TEXT.guideFullGuide)}
      </a>
    </details>
  );
};

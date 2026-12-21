import { RefreshCw } from 'lucide-react';
import type { useAiConnectionSettings, SelectedProvider } from './useAiConnectionSettings';
import { DIRECT_PROVIDERS } from '@ai/providers/directProviderCatalog';
import { OMNIROUTE_MODEL_LABELS, OMNIROUTE_BASE_URL } from '../../ai/chat/aiConnectionDefaults';
import { AI_TEXT } from '../../i18n/dictionary';
import { useChatPreferences } from './useChatPreferences';
import { Button, Pill, Select, TextField, Toggle } from '../designNext/ui';
import { SettingsGroup, SettingsRow } from '../settings/SettingsRow';
import rowStyles from '../settings/SettingsRow.module.css';

type Val = (input?: unknown) => string;
type Conn = ReturnType<typeof useAiConnectionSettings>;

// Figma "Provider" card: provider and model. OmniRoute lists its routing strategies as models.
function ProviderGroup({ val, conn }: { val: Val; conn: Conn }) {
  const models = conn.isOmniRoute
    ? conn.omniRouteModels.map((m) => ({ id: m, label: OMNIROUTE_MODEL_LABELS[m] || m }))
    : conn.activeProviderConfig.models;
  return (
    <SettingsGroup title={val(AI_TEXT.providerGroup)}>
      <SettingsRow title={val(AI_TEXT.providerGroup)} hint={val(AI_TEXT.providerHint)} htmlFor="ai-provider">
        <span className={rowStyles.select}>
          <Select id="ai-provider" value={conn.selectedProvider} onChange={(e) => conn.setSelectedProvider(e.target.value as SelectedProvider)}>
            {DIRECT_PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
            <option value="omniroute">OmniRoute</option>
          </Select>
        </span>
      </SettingsRow>
      <SettingsRow
        title={val(conn.isOmniRoute ? AI_TEXT.omniRouteModelLabel : AI_TEXT.modelLabel)}
        hint={val(AI_TEXT.modelHint)}
        htmlFor="ai-model"
      >
        <span className={rowStyles.select}>
          <Select
            id="ai-model"
            value={conn.isOmniRoute ? conn.omniRouteModel : conn.directModel}
            onChange={(e) => (conn.isOmniRoute ? conn.setOmniRouteModel : conn.setDirectModel)(e.target.value)}
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </Select>
        </span>
      </SettingsRow>
    </SettingsGroup>
  );
}

function ConnectionStatus({ val, conn, providerName }: { val: Val; conn: Conn; providerName: string }) {
  if (conn.isConnected) return <Pill tone="success" showDot>{`${val(AI_TEXT.connected)} · ${providerName}`}</Pill>;
  if (conn.testState === 'failed') return <Pill tone="danger" showDot>{val(AI_TEXT.connectionFailed)}</Pill>;
  return <Pill tone="neutral" showDot>{val(AI_TEXT.notConnected)}</Pill>;
}

// Figma "API key" card: the key, the connection state, and Save & test. A saved key shows Remove key instead.
function keyCopy(val: Val, conn: Conn) {
  if (conn.isOmniRoute) {
    return { providerName: 'OmniRoute', keyTitle: val(AI_TEXT.omniRouteKeyLabel), notice: val(AI_TEXT.omniRouteKeyStorageNotice), placeholder: val(AI_TEXT.omniRouteKeyPlaceholder) };
  }
  const providerName = conn.activeProviderConfig.name;
  return { providerName, keyTitle: `${providerName} ${val(AI_TEXT.keyLabel)}`, notice: val(AI_TEXT.keyStorageNotice), placeholder: conn.activeProviderConfig.placeholder };
}

// A saved key shows Remove key; otherwise the key field.
function KeyControl({ val, conn, placeholder }: { val: Val; conn: Conn; placeholder: string }) {
  if (conn.isConnected) return <Button size="sm" variant="ghost" onClick={conn.clearActiveKey}>{val(AI_TEXT.removeKey)}</Button>;
  return (
    <span className={rowStyles.field}>
      <TextField id="ai-key" type="password" font="mono" dir="ltr" value={conn.keyInput} placeholder={placeholder} onChange={(e) => conn.setKeyInput(e.target.value)} />
    </span>
  );
}

function KeyGroup({ val, conn }: { val: Val; conn: Conn }) {
  const { providerName, keyTitle, notice, placeholder } = keyCopy(val, conn);
  const failedHint = conn.testState === 'failed' ? conn.testError ?? undefined : undefined;
  return (
    <SettingsGroup title={val(AI_TEXT.keyGroup)}>
      <SettingsRow title={keyTitle} hint={notice} htmlFor="ai-key">
        <KeyControl val={val} conn={conn} placeholder={placeholder} />
      </SettingsRow>
      <SettingsRow title={val(AI_TEXT.connectionTitle)} hint={failedHint}>
        <ConnectionStatus val={val} conn={conn} providerName={providerName} />
      </SettingsRow>
      {!conn.isConnected && (
        <SettingsRow title={val(AI_TEXT.testTitle)} hint={val(AI_TEXT.testHint)}>
          <Button size="sm" variant="ghost" onClick={() => conn.setKeyInput('')}>{val(AI_TEXT.clear)}</Button>
          <Button size="sm" icon={RefreshCw} onClick={conn.handleSaveAndTest} disabled={conn.testState === 'testing' || !conn.keyInput.trim()}>
            {conn.testState === 'testing' ? val(AI_TEXT.testing) : val(AI_TEXT.testConnection)}
          </Button>
        </SettingsRow>
      )}
    </SettingsGroup>
  );
}

interface AiAdvancedSectionProps {
  val: Val;
  conn: Pick<Conn, 'isOmniRoute' | 'activeProviderConfig' | 'customBaseUrl' | 'setCustomBaseUrl'>;
}

// Figma "Advanced" card: the base URL for providers that take one; OmniRoute shows its fixed endpoint.
export function AiAdvancedSection({ val, conn }: AiAdvancedSectionProps) {
  if (conn.isOmniRoute) {
    return (
      <SettingsGroup title={val(AI_TEXT.advancedGroup)}>
        <SettingsRow title={val(AI_TEXT.endpointTitle)}>
          <span className={rowStyles.value} dir="ltr">{OMNIROUTE_BASE_URL}</span>
        </SettingsRow>
      </SettingsGroup>
    );
  }
  if (!conn.activeProviderConfig.supportsCustomUrl) return null;
  return (
    <SettingsGroup title={val(AI_TEXT.advancedGroup)}>
      <SettingsRow title={val(AI_TEXT.baseUrlTitle)} hint={val(AI_TEXT.baseUrlHint)} htmlFor="ai-base-url">
        <span className={rowStyles.field}>
          <TextField
            id="ai-base-url"
            font="mono"
            dir="ltr"
            value={conn.customBaseUrl}
            onChange={(e) => conn.setCustomBaseUrl(e.target.value)}
            placeholder="http://127.0.0.1:20128/v1"
          />
        </span>
      </SettingsRow>
    </SettingsGroup>
  );
}

interface AiSettingsTabProps {
  val: Val;
  conn: Conn;
  sourceEditingEnabled: boolean;
  setSourceEditingEnabled: (enabled: boolean) => void;
}

// Figma 04 Settings · AI assistant: Provider, API key, Advanced and Chat cards.
export function AiSettingsTab({ val, conn }: AiSettingsTabProps) {
  const prefs = useChatPreferences();
  return (
    <>
      <ProviderGroup val={val} conn={conn} />
      <KeyGroup val={val} conn={conn} />
      <AiAdvancedSection val={val} conn={conn} />
      <SettingsGroup title={val(AI_TEXT.chatGroup)}>
        <SettingsRow title={val(AI_TEXT.scrollToBottom)} hint={val(AI_TEXT.autoScrollHint)}>
          <Toggle on={prefs.autoScroll} onChange={prefs.setAutoScroll} label={val(AI_TEXT.scrollToBottom)} />
        </SettingsRow>
      </SettingsGroup>
    </>
  );
}

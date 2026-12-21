/**
 * AI Assistant modal: multi-provider direct & OmniRoute mode with tool-calling and chat history.
 */

import React, { useState, useEffect, useRef, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../../i18n';
import { useCourseRegistry } from '../../core/courseRegistry/CourseRegistryContext';
import { useAiTaskStatus } from '@ai/useAiTaskStatus';
import type { TopicContent } from '../../core/courseDataLoader';
import { AI_TEXT, COMMON_TEXT, SETTINGS_TEXT } from '../../i18n/dictionary';
import { IconButton } from '../designNext/ui';
import { DockActionsSlot } from '../designNext/canvas/dockActionsSlot';
import { ErrorBoundary } from '../shell/ErrorBoundary';
import { AiMessageList } from './AiMessageList';
import { AiComposer } from './AiComposer';
import { useAiAttachments } from './useAiAttachments';
import { useAiChatSend } from './useAiChatSend';
import { chatContextOf } from '../../ai/chat/quickActions';
import { viewQuickActionsFor } from '../../ai/chat/viewQuickActions';
import { useAppViewContextStore } from '../../ai/context/appViewContextStore';
import { useViewCommandsStore } from '../../ai/context/viewCommands';
import type { AiPromptRequest } from '../../ai/chat/aiPromptEvent';
import { useAiConnectionSettings } from './useAiConnectionSettings';
import { useAiChatPersistence } from './useAiChatPersistence';
import { useAiSendingStatus } from './useAiSendingStatus';
import { useAiPanelResize } from './useAiPanelResize';
import '../../styles/ai/aiSettingsShell.css';
import '../../styles/ai/aiMessageList.css';
import { Settings, Trash2, X } from 'lucide-react';

interface AiModalHeaderProps {
  val: (input?: unknown) => string;
  /** The icon actions at the end (AiHeaderActions). */
  actions?: ReactNode;
}

/** Figma: AiPanel header (PanelHeader Kind=Panel). Mono caps title, then settings, clear chat and close. */
export function AiModalHeader({ val, actions }: AiModalHeaderProps) {
  return (
    <div className="ai-settings-header">
      <h2 className="ai-settings-header-title" dir="auto">{val(AI_TEXT.assistantTitle)}</h2>
      {actions && <div className="ai-settings-header-actions">{actions}</div>}
    </div>
  );
}

interface AiHeaderActionsProps {
  val: (input?: unknown) => string;
  onOpenSettings?: () => void;
  /** Absent while the chat is empty: there is nothing to clear. */
  onClearChat?: () => void;
  onClose: () => void;
}

function AiHeaderActions({ val, onOpenSettings, onClearChat, onClose }: AiHeaderActionsProps) {
  return (
    <>
      {onOpenSettings && <IconButton icon={Settings} label={val(SETTINGS_TEXT.settingsTitle)} onClick={onOpenSettings} />}
      {onClearChat && <IconButton icon={Trash2} label={val(AI_TEXT.clearChat)} onClick={onClearChat} />}
      <IconButton icon={X} label={val(COMMON_TEXT.close)} onClick={onClose} />
    </>
  );
}

interface AiContextProps {
  val: (input?: unknown) => string;
  isLoading?: boolean;
  activeCourseId?: string;
  activeTopicId?: string;
  currentTopicTitle?: string;
}

function contextName({ val, isLoading, activeCourseId, activeTopicId, currentTopicTitle }: AiContextProps): string {
  if (isLoading) return '…';
  if (activeTopicId && !['home', 'course-home'].includes(activeTopicId)) return currentTopicTitle || activeTopicId;
  if (activeCourseId) return `${activeCourseId} (${val({ key: 'ai.ai.contextCourseHub' })})`;
  return val({ key: 'ai.ai.contextDashboard' });
}

interface AiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeCourseId?: string;
  activeTopicId?: string;
  topicContent?: TopicContent | null;
  promptRequest?: AiPromptRequest | null;
  onPromptConsumed?: (request: AiPromptRequest) => void;
  isLoading?: boolean;
  /** Called after any AI tool call successfully writes content/canvas data, so the open topic can be refetched. */
  onContentChanged?: () => void;
  sourceEditingEnabled: boolean;
  /** Render only the panel body for the right dock (no overlay, no resize). */
  panelOnly?: boolean;
  /** Opens the app Settings on the AI Assistant tab when no API key is set. */
  onOpenSettings?: () => void;
}

export const AiSettingsModal: React.FC<AiSettingsModalProps> = ({
  isOpen,
  onClose,
  activeCourseId,
  activeTopicId,
  topicContent,
  promptRequest,
  onPromptConsumed,
  isLoading,
  onContentChanged,
  sourceEditingEnabled,
  panelOnly = false,
  onOpenSettings,
}) => {
  const { val, resolveLocalized, direction, lang } = useTranslation();
  const { registry, refreshRegistry } = useCourseRegistry();
  const [, setAiStatus] = useAiTaskStatus();
  const { width, handlePointerDown, resetWidth } = useAiPanelResize(direction);

  const conn = useAiConnectionSettings();
  const persistence = useAiChatPersistence(val);
  const { chatLoaded, displayMessages, setDisplayMessages, conversationHistory, setConversationHistory, clearChat } = persistence;
  const attachmentState = useAiAttachments(activeCourseId || undefined);

  const [chatInput, setChatInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sourceEditConfirmed, setSourceEditConfirmed] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const elapsedSeconds = useAiSendingStatus(isSending, setAiStatus);

  const { handleSendMessage: sendChatMessage, handleStopGenerating, resumePendingTurn } = useAiChatSend({
    val,
    isOmniRoute: conn.isOmniRoute,
    activeKey: conn.activeKey,
    omniRouteModel: conn.omniRouteModel,
    omniRouteBaseUrl: '/api/omniroute/v1',
    directProvider: conn.directProvider,
    directModel: conn.directModel,
    activeProviderConfig: conn.activeProviderConfig,
    customBaseUrl: conn.customBaseUrl,
    isConnected: conn.isConnected,
    sourceEditingEnabled,
    sourceEditConfirmed,
    setSourceEditConfirmed,
    activeCourseId,
    activeTopicId,
    topicContent,
    registry,
    attachments: attachmentState.attachments,
    conversationHistory,
    setConversationHistory,
    setDisplayMessages,
    setChatInput,
    setChatError,
    setIsSending,
    setAiStatus,
    refreshRegistry,
    onContentChanged,
  });

  const { addSaved } = attachmentState;
  useEffect(() => {
    if (!promptRequest || !isOpen) return;
    if (promptRequest.file) addSaved(promptRequest.file);
    if (promptRequest.prompt || !promptRequest.file) setChatInput(promptRequest.prompt);
    onPromptConsumed?.(promptRequest);
  }, [addSaved, promptRequest, onPromptConsumed, isOpen]);

  // A reload mid-turn leaves its state in storage: once the chat and the connection are back, carry on.
  const resumeAttempted = useRef(false);
  useEffect(() => {
    if (!chatLoaded || !conn.isConnected || resumeAttempted.current) return;
    resumeAttempted.current = true;
    void resumePendingTurn();
  }, [chatLoaded, conn.isConnected, resumePendingTurn]);

  const handleBackdropClick = () => {
    if (isSending) return;
    onClose();
  };

  const currentTopicTitle = topicContent ? resolveLocalized(topicContent.title) : undefined;
  const dockSlot = useContext(DockActionsSlot);
  const panelStyle = { '--ai-panel-width': `${width}px` } as React.CSSProperties;

  const viewContext = useAppViewContextStore((s) => s.context);
  const viewCommands = useViewCommandsStore((s) => s.commands);
  const fallbackContext = chatContextOf(activeTopicId, Boolean(topicContent));
  const quickActions = viewQuickActionsFor(viewContext, fallbackContext, viewCommands, lang);

  const hasMessages = displayMessages.length > 0;
  const actions = (
    <AiHeaderActions
      val={val}
      onOpenSettings={onOpenSettings}
      onClearChat={hasMessages ? () => clearChat(setChatError) : undefined}
      onClose={onClose}
    />
  );

  const panelBody = (
    <ErrorBoundary fallbackTitle="AI Assistant encountered an error">
      {/* In the right dock the dock header is the panel header, so the actions go into its slot. */}
      {panelOnly ? dockSlot && createPortal(actions, dockSlot) : <AiModalHeader val={val} actions={actions} />}

      <AiMessageList
        val={val}
        messages={displayMessages}
        isSending={isSending}
        elapsedSeconds={elapsedSeconds}
      />

      <AiComposer
        val={val}
        contextLabel={contextName({ val, isLoading, activeCourseId, activeTopicId, currentTopicTitle })}
        isSending={isSending}
        isConnected={conn.isConnected}
        quickActions={quickActions}
        viewCommands={viewCommands}
        chatInput={chatInput}
        setChatInput={setChatInput}
        onSend={() => {
          if (!attachmentState.pending && !attachmentState.rejections.length) void sendChatMessage(chatInput);
        }}
        onStop={handleStopGenerating}
        attachments={attachmentState.attachments}
        attachmentsPending={attachmentState.pending > 0}
        rejections={attachmentState.rejections}
        onAddFiles={attachmentState.addFiles}
        onRemoveAttachment={attachmentState.remove}
        onDismissRejection={attachmentState.dismissRejection}
        chatError={chatError}
        setChatError={setChatError}
        fileInputRef={fileInputRef}
        onOpenSettings={onOpenSettings}
      />
    </ErrorBoundary>
  );

  // The right dock is already the frame: no overlay, no reserved width, no resize handle.
  if (panelOnly) return <div className="ai-settings-card ai-settings-card--panel">{panelBody}</div>;

  if (!isOpen) return null;
  // Fade and slide in are CSS animations in aiSettingsShell.css.
  return (
    <div className="ai-settings-backdrop" style={panelStyle} onClick={handleBackdropClick}>
      <div className="ai-settings-card" onClick={(e) => e.stopPropagation()}>
        <div
          className="ai-settings-resize-handle"
          onPointerDown={handlePointerDown}
          onDoubleClick={resetWidth}
          role="separator"
          aria-orientation="vertical"
          aria-valuenow={width}
          aria-valuemin={340}
          aria-label={val(AI_TEXT.resizePanel)}
          title="Drag to resize / Double-click to reset"
        />
        {panelBody}
      </div>
    </div>
  );
};

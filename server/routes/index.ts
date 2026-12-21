/**
 * Central API Router Barrel: mounts all domain route modules.
 */

import { Router } from 'express';
import { registryRouter } from './registry.js';
import { contentRouter } from './content.js';
import { coursesRouter } from './courses.js';
import { scenesRouter } from './scenes.js';
import { chatRouter } from './chat.js';
import { aiChatProxyRouter } from './aiChatProxy.js';
import { aiModelsRouter } from './aiModels.js';
import { aiKeysRouter } from './aiKeys.js';
import { updateStatusRouter } from './updateStatus.js';
import { createExamBankRouter } from './examBank.js';
import { createServerAiClient } from '../exams/aiTextClient.js';
import { courseFilesRouter } from './courseFiles.js';
import { aiAttachmentsRouter } from './aiAttachments.js';
import { mcpRouter } from './mcp.js';
import { canvasStoreRouter } from './canvasStore.js';
import { sceneHistoryRouter } from './sceneHistory.js';
import { visualSpecsRouter } from './visualSpecs.js';
import { clientErrorsRouter } from './clientErrors.js';
import { logsRouter } from './logs.js';
import { localeRouter } from './localeRoutes.js';
import { speechRouter } from './speech.js';
import { clipAudioRouter } from './clipAudio.js';
import { createTransferRouter } from './transferRoutes.js';
import { dataBackupRouter } from './dataBackup.js';
import { linkPreviewRouter } from './linkPreview.js';
import { contentChangeStreamHandler } from '../utils/contentChangeStream.js';

export const apiRouter = Router();

apiRouter.get('/content-changes', contentChangeStreamHandler);
apiRouter.use(linkPreviewRouter);
apiRouter.use('/locales', localeRouter);
apiRouter.use('/transfer', createTransferRouter());
apiRouter.use(dataBackupRouter);
apiRouter.use(clientErrorsRouter);
apiRouter.use(logsRouter);
apiRouter.use(registryRouter);
apiRouter.use(contentRouter);
apiRouter.use(coursesRouter);
apiRouter.use(scenesRouter);
apiRouter.use(canvasStoreRouter);
apiRouter.use(sceneHistoryRouter);
apiRouter.use(visualSpecsRouter);
apiRouter.use(speechRouter);
apiRouter.use(clipAudioRouter);
apiRouter.use(chatRouter);
apiRouter.use(aiChatProxyRouter);
apiRouter.use(aiModelsRouter);
apiRouter.use(aiKeysRouter);
apiRouter.use(updateStatusRouter);
apiRouter.use(createExamBankRouter((supplied) => createServerAiClient(supplied)));
apiRouter.use(aiAttachmentsRouter);
apiRouter.use(courseFilesRouter);
apiRouter.use(mcpRouter);

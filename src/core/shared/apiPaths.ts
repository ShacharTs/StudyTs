export const API_PATHS = {
  courses: '/api/courses',
  scenes: '/api/scenes',
  contentEditor: '/api/content-editor',
  canvasEditor: '/api/canvas-editor',
  registry: '/api/registry',
  mcp: '/api/mcp',
  mcpServers: '/api/mcp/servers',
  mcpTools: '/api/mcp/tools',
  contentChanges: '/api/content-changes',
  clientErrors: '/api/client-errors',
  aiChat: '/api/ai/chat',
  aiModels: '/api/ai/models',
  aiKeys: '/api/ai/keys',
  logs: '/api/logs',
  logsDiagnostics: '/api/logs/diagnostics',
  visualSpecs: '/api/visual-specs',
  visualLectures: '/api/visual-lectures',
  examBank: '/api/exam-bank',
  omniroute: '/api/omniroute',
} as const;

export type ApiPath = (typeof API_PATHS)[keyof typeof API_PATHS];

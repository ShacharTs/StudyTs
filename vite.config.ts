/// <reference types="vitest" />
import { defineConfig } from 'vite';
import { respondServiceDown } from './vite-plugins/proxyErrors';
import { katexWoff2Only } from './vite-plugins/katexWoff2Only';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'path';

const runtimePorts = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, './config/runtimePorts.json'), 'utf-8'),
);

const aliases = {
  '@core': path.resolve(__dirname, './src/core'),
  '@data': path.resolve(__dirname, './data'),
  '@components': path.resolve(__dirname, './src/components'),
  '@engine': path.resolve(__dirname, './src/engine'),
  '@canvasStore': path.resolve(__dirname, './src/canvasStore'),
  '@canvasEditor': path.resolve(__dirname, './src/canvasEditor'),
  '@ai': path.resolve(__dirname, './src/ai'),
  '@hooks': path.resolve(__dirname, './src/hooks'),
  '@i18n': path.resolve(__dirname, './src/i18n'),
};

// Test files share one module graph per worker (isolate: false), which skips a fresh jsdom and
// module load per file. Files that replace modules with vi.mock/vi.doMock keep their own graph,
// because a mocked module would otherwise leak into the next file that imports it; so do files
// marked `@vitest-isolate` (they need a cold module graph, for example to see a lazy fallback). A file's
// environment is its `@vitest-environment` docblock, else jsdom for .tsx and node for .ts, so
// every shared worker runs one environment only.
const MODULE_MOCK = /\bvi\.(mock|doMock)\(|@vitest-isolate\b/;
const JSDOM_DOCBLOCK = /@vitest-environment\s+jsdom/;

function groupTestFiles() {
  const groups = { dom: [] as string[], domIsolated: [] as string[], node: [] as string[], nodeIsolated: [] as string[] };
  // The public release has no test folder, and `vite build` still loads this config.
  const testDir = path.resolve(__dirname, 'test');
  if (!fs.existsSync(testDir)) return groups;
  const files = (fs.readdirSync(testDir, { recursive: true }) as string[])
    .filter((file) => /\.test\.tsx?$/.test(file))
    .map((file) => path.join('test', file).split(path.sep).join('/'))
    .sort();
  for (const file of files) {
    const source = fs.readFileSync(path.resolve(__dirname, file), 'utf-8');
    const dom = file.endsWith('.tsx') || JSDOM_DOCBLOCK.test(source);
    const isolated = MODULE_MOCK.test(source);
    groups[dom ? (isolated ? 'domIsolated' : 'dom') : (isolated ? 'nodeIsolated' : 'node')].push(file);
  }
  return groups;
}

const testFiles = groupTestFiles();

function testProject(name: string, environment: 'jsdom' | 'node', include: string[], isolate: boolean) {
  const dom = environment === 'jsdom';
  // A shared worker keeps zustand stores alive between files; the alias lets fileReset.ts reset them.
  const zustand = { find: /^zustand$/, replacement: path.resolve(__dirname, './test/setup/zustandStores.ts') };
  return {
    plugins: [react()],
    resolve: { alias: [...Object.entries(aliases).map(([find, replacement]) => ({ find, replacement })), zustand] },
    test: {
      name,
      environment,
      isolate,
      include,
      testTimeout: 25000,
      globalSetup: dom ? [] : ['./test/setup/databaseRoot.ts'],
      setupFiles: [
        './test/setup/fileReset.ts',
        ...(dom ? ['./test/setup/domCleanup.ts', './test/setup/domPolyfills.ts'] : []),
      ],
    },
  };
}

const backendTarget = process.env.VITE_API_URL || process.env.BACKEND_URL || `http://${runtimePorts.loopbackHost}:${runtimePorts.apiPort}`;

// Heavy editor libraries get stable chunks of their own. Each is reached only through a lazy import()
// (mathliveLoader, loadPageBody, loadPdfjs), so opening the app or a lecture does not parse them;
// test/architecture/startupImportGraph.test.ts keeps them out of the static graph.
// React goes first into a startup chunk of its own: Rollup moves a shared dependency into the manual chunk
// that imports it, and without this entry React would land in vendor-tiptap and drag it into startup.
const VENDOR_CHUNKS: [RegExp, string][] = [
  [/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]|^\0commonjsHelpers/, 'vendor-react'],
  [/[\\/]node_modules[\\/]mathlive[\\/]/, 'vendor-mathlive'],
  [/[\\/]node_modules[\\/](@tiptap|prosemirror-[^\\/]+|linkifyjs|orderedmap|rope-sequence|w3c-keyname)[\\/]/, 'vendor-tiptap'],
  [/[\\/]node_modules[\\/]pdfjs-dist[\\/]/, 'vendor-pdfjs'],
];

function manualChunks(id: string): string | undefined {
  return VENDOR_CHUNKS.find(([pattern]) => pattern.test(id))?.[1];
}

export default defineConfig({
  // All editor plugins moved to backend API server
  plugins: [react(), katexWoff2Only()],
  build: {
    rollupOptions: { output: { manualChunks } },
  },
  server: {
    port: runtimePorts.frontendPort,
    watch: {
      usePolling: false,
      ignored: [
        '**/_archive/**',
        '**/data/canvas/**',
        '**/data/notebooks/**',
        '**/temp/**',
        '**/tmp/**',
        '**/.claude/**',
        '**/.secrets/**',
        '**/.logs/**',
        '**/logs/**',
        '**/graphify-out/**',
        '**/dist/**',
        '**/coverage/**',
        '**/*.log',
        '**/prisma/*.db*',
      ],
    },
    proxy: {
      '/api/omniroute': {
        target: `http://${runtimePorts.loopbackHost}:${runtimePorts.omniRoutePort}`,
        changeOrigin: true,
        configure: (proxy) => proxy.on('error', respondServiceDown('OmniRoute', runtimePorts.omniRoutePort)),
        rewrite: (path) => path.replace(/^\/api\/omniroute/, ''),
      },
      // Backend API routes — proxies all /api/* to Express backend
      '/api': {
        target: backendTarget,
        changeOrigin: true,
      },
      // Canvas-uploaded media (server/index.ts's express.static('/assets', ...)) — blocks
      // reference these directly as <img src="/assets/...">, so the request hits the Vite
      // dev server first and needs forwarding to the backend that actually serves the files.
      '/assets': {
        target: backendTarget,
        changeOrigin: true,
      },
    },
  },
  resolve: {
    alias: aliases,
  },
  test: {
    testTimeout: 25000,
    coverage: {
      thresholds: { statements: 88, branches: 80, functions: 86, lines: 90 },
    },
    projects: [
      testProject('dom', 'jsdom', testFiles.dom, false),
      testProject('dom-isolated', 'jsdom', testFiles.domIsolated, true),
      testProject('node', 'node', testFiles.node, false),
      testProject('node-isolated', 'node', testFiles.nodeIsolated, true),
    ],
  },
});

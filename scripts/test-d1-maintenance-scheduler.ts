import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const runtime = createRequire(createRequire(import.meta.url).resolve('wrangler/package.json'));
const { build } = runtime('esbuild');
type MockBuild = {
  onResolve(options: { filter: RegExp }, callback: (args: { path: string }) => unknown): void;
  onLoad(
    options: { filter: RegExp; namespace: string },
    callback: (args: { path: string }) => unknown
  ): void;
};
const counts = new Map<string, number>();
const state = globalThis as typeof globalThis & { __d1Tick: (key: string) => void };
state.__d1Tick = (key) => counts.set(key, (counts.get(key) || 0) + 1);
// Replace work boundaries, exercising the production scheduled handler for a full day.
const mocks: Record<string, string> = {
  './notifications/delivery':
    'export async function processNotificationsScheduled(){tick("notifications")}',
  './app-gateway/controller': 'export const appGatewayController={}',
  './repositories/project.repository':
    'export const projectRepository={async pendingStorageDeletions(){tick("storage");return []}}',
  './services/project.service': 'export const projectService={}',
  './points/controller': 'export const pointsController=()=>{}',
  './points/service': 'export async function processPointsScheduled(){tick("points")}',
  './app-gateway/object': 'export class AppGateway {}',
  './explore-recommendation/indexer':
    'export async function scheduledRecommendation(env,cleanup){tick("catalog");if(cleanup)tick("recommendation-cleanup")}',
  './repositories/analytics.repository':
    'export const analyticsRepository={async cleanup(){tick("analytics-cleanup")}}',
  './services/metadata.service':
    'export const metadataService={async translatePendingDescriptions(){tick("translations")}}',
  './services/project-language.service':
    'export const projectLanguageService={async scanPending(){tick("languages")}}',
  './services/deployment-source.service':
    'export const deploymentSourceService={async cleanup(){tick("sources")}}',
  './services/deploy.service':
    'export const deployService={async reconcilePending(){tick("deployments")}}',
  '@gemigo/product-analytics': 'export const getSettings=()=>{}',
  './analytics': 'export const readTelemetry=()=>{},storeTelemetry=()=>{}',
  './utils/http': 'export const jsonResponse=()=>{},emptyResponse=()=>{},normalizePath=()=>{}',
  './utils/error-handler': 'export const handleError=()=>{}',
  './routes': 'export const buildApiRouter=()=>{}',
};
try {
  const bundle = await build({
    entryPoints: ['workers/api/src/index.ts'],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    plugins: [
      {
        name: 'work-boundaries',
        setup(build: MockBuild) {
          build.onResolve({ filter: /.*/ }, (args: { path: string }) =>
            mocks[args.path] ? { path: args.path, namespace: 'boundary' } : undefined
          );
          build.onLoad({ filter: /.*/, namespace: 'boundary' }, (args: { path: string }) => ({
            contents: 'const tick=globalThis.__d1Tick;' + mocks[args.path],
            loader: 'js',
          }));
        },
      },
    ],
  });
  const { default: worker } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
  );
  const start = Date.parse('2026-12-10T00:00:00Z');
  for (let minute = 0; minute < 1440; minute += 2)
    await worker.scheduled({ scheduledTime: start + minute * 60000 }, { PROJECTS_DB: {} });
  for (const name of ['points', 'deployments', 'storage', 'notifications'])
    assert.equal(counts.get(name), 720, name);
  for (const name of ['catalog', 'translations', 'languages'])
    assert.equal(counts.get(name), 48, name);
  for (const name of ['recommendation-cleanup', 'analytics-cleanup', 'sources'])
    assert.equal(counts.get(name), 1, name);
  console.log(
    'Production scheduler: 720 real-time ticks, 48 catalog ticks and one daily cleanup passed'
  );
} finally {
  delete (state as Partial<typeof state>).__d1Tick;
}

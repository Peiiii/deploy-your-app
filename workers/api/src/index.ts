import { processNotificationsScheduled } from './notifications/delivery';
import { appGatewayController } from './app-gateway/controller';
import { projectRepository } from './repositories/project.repository';
import { projectService } from './services/project.service';
import { pointsController } from './points/controller';
import { processPointsScheduled } from './points/service';
export { AppGateway } from './app-gateway/object';
import { scheduledRecommendation } from './explore-recommendation/indexer';
import { analyticsRepository } from './repositories/analytics.repository';
import { metadataService } from './services/metadata.service';
import { projectLanguageService } from './services/project-language.service';
import { deploymentSourceService } from './services/deployment-source.service';
import { deployService } from './services/deploy.service';
import { getSettings } from '@gemigo/product-analytics';
import { readTelemetry, storeTelemetry } from './analytics';
import type { ApiWorkerEnv } from './types/env';
import { jsonResponse, emptyResponse, normalizePath } from './utils/http';
import { handleError } from './utils/error-handler';
import type { HttpMethod } from './utils/routing';
import { buildApiRouter } from './routes';

async function handleRequest(
  request: Request,
  env: ApiWorkerEnv,
  ctx: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = normalizePath(url.pathname);

  if (request.method === 'OPTIONS') {
    return emptyResponse(204);
  }

  const method = request.method.toUpperCase() as HttpMethod;
  const router = buildApiRouter(env, url);

  try {
    if (pathname.startsWith('/api/v1/points') || pathname.startsWith('/api/v1/sdk/points'))
      return await pointsController(request, env, env.PROJECTS_DB, ctx);
    const match = await router.match(pathname, method);
    if (!match) {
      return jsonResponse({ error: 'Not Found' }, 404);
    }
    return await match.handler(request, match.params);
  } catch (error) {
    return handleError(error);
  }
}

const worker: ExportedHandler<ApiWorkerEnv> = {
  async scheduled(_event, env) {
    const scheduledAt = new Date(_event.scheduledTime);
    const dailyMaintenance = scheduledAt.getUTCHours() === 3 && scheduledAt.getUTCMinutes() === 0;
    const catalogMaintenance = scheduledAt.getUTCMinutes() % 30 === 0;
    await processPointsScheduled(env).catch(() => console.warn('Points maintenance failed'));
    if (env.PROJECTS_DB) await deployService.reconcilePending(env, env.PROJECTS_DB);
    if (env.PROJECTS_DB && dailyMaintenance)
      await analyticsRepository.cleanup(env.PROJECTS_DB);
    if (catalogMaintenance)
      await scheduledRecommendation(env, dailyMaintenance).catch(() =>
        console.warn('Recommendation maintenance skipped')
      );
    for (const project of await projectRepository.pendingStorageDeletions(env.PROJECTS_DB)) {
      try {
        if (env.APP_GATEWAY) {
          const response = await appGatewayController.deleteProject(
            env,
            project.id,
            project.ownerId
          );
          if (!response.ok) console.warn('Application storage deletion will retry.');
        } else
          await projectService.deleteProject(env, env.PROJECTS_DB, project.id, project.ownerId);
      } catch {
        console.warn('Application storage deletion will retry.');
      }
    }
    await processNotificationsScheduled(env).catch(() =>
      console.warn('Notification delivery will retry')
    );
    if (dailyMaintenance) await deploymentSourceService.cleanup(env);
    if (catalogMaintenance) {
      await projectLanguageService.scanPending(env, env.PROJECTS_DB);
      await metadataService.translatePendingDescriptions(env, env.PROJECTS_DB);
    }
  },
  async fetch(request, env, ctx) {
    try {
      const telemetryRequest = new URL(request.url).pathname === '/api/v1/telemetry';
      const batch = await readTelemetry(request as Request);
      let response = telemetryRequest
        ? new Response(null, { status: request.method === 'POST' && batch ? 204 : 400 })
        : await handleRequest(request, env, ctx);
      if (batch && env.ANALYTICS_DB) {
        // A telemetry/config failure never fails the underlying business request.
        const settings = await getSettings(env.ANALYTICS_DB).catch(() => null);
        if (settings) {
          if (response.status !== 101) response = new Response(response.body, response);
          response.headers.set('x-gemigo-collection', settings.enabled ? '1' : '0');
          if (settings.enabled)
            ctx.waitUntil(
              storeTelemetry(request, response, env, batch).catch(() =>
                console.warn('Telemetry write skipped')
              )
            );
        }
      }
      return response;
    } catch (err) {
      return handleError(err);
    }
  },
};

export default worker;

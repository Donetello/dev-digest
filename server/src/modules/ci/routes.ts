import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { CiExportService } from './export-service.js';
import { CiIngestService } from './ingest-service.js';
import { CiReadService } from './read-service.js';
import {
  AgentCi,
  CiExport,
  CiExportInput,
  CiPreview,
  CiPreviewInput,
  CiRefreshResult,
  CiRunList,
  toInstallationDto,
  toRunDto,
} from './schemas.js';

/**
 * ci module: export an agent to GitHub Actions and read its runs back.
 *   POST /agents/:id/ci/preview -> the files an export would write
 *   POST /agents/:id/ci/export  -> open a PR with them, or return a zip
 *   GET  /agents/:id/ci         -> installations of the agent and its last runs
 *   GET  /ci/runs               -> the newest CI runs of the workspace
 *   POST /ci/runs/refresh       -> pull new results from GitHub
 */
export default async function ciRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const exports = new CiExportService(container);
  const reads = new CiReadService(container);
  // One instance per app: it remembers the runs it need not ask GitHub about again.
  const ingest = new CiIngestService(container);

  app.post(
    '/agents/:id/ci/preview',
    { schema: { params: IdParams, body: CiPreviewInput, response: { 200: CiPreview } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return exports.preview(workspaceId, req.params.id, req.body);
    },
  );

  app.post(
    '/agents/:id/ci/export',
    { schema: { params: IdParams, body: CiExportInput, response: { 200: CiExport } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      const result = await exports.export(workspaceId, req.params.id, req.body);
      return {
        installation: toInstallationDto(result.installation, result.lastRun),
        pr_url: result.prUrl,
        zip_name: result.zipName,
        zip_base64: result.zipBase64,
      };
    },
  );

  app.get('/agents/:id/ci', { schema: { params: IdParams, response: { 200: AgentCi } } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    const view = await reads.agentCi(workspaceId, req.params.id);
    return {
      installations: view.installations.map((i) => toInstallationDto(i.installation, i.lastRun)),
      runs: view.runs.map(toRunDto),
    };
  });

  app.get('/ci/runs', { schema: { response: { 200: CiRunList } } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return { runs: (await reads.runs(workspaceId)).map(toRunDto) };
  });

  app.post('/ci/runs/refresh', { schema: { response: { 200: CiRefreshResult } } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return ingest.refresh(workspaceId);
  });
}

import { z } from 'zod';
import {
  AgentContext,
  ContextDocumentDetail,
  ContextDocumentList,
  SetContextInput,
  SkillContext,
} from '@devdigest/shared';
import type { ContextSetView, DocumentDetail, DocumentListing } from './service.js';

export { AgentContext, ContextDocumentDetail, ContextDocumentList, SetContextInput, SkillContext };

/** `GET /agents/:id/context` and `GET /skills/:id/context`. */
export const ContextQuery = z.object({ repo_id: z.string().uuid() });
export type ContextQuery = z.infer<typeof ContextQuery>;

/** `GET /repos/:id/context/document`. */
export const DocumentQuery = z.object({ path: z.string().min(1).max(1024) });
export type DocumentQuery = z.infer<typeof DocumentQuery>;

export function toListDto(l: DocumentListing): ContextDocumentList {
  return {
    status: l.status,
    commit: l.commit,
    documents: l.documents.map((d) => ({
      path: d.path,
      source: d.source,
      state: d.state,
      tokens: d.tokens,
      used_by: d.usedBy,
    })),
    tokens_total: l.tokensTotal,
  };
}

export function toDocumentDto(d: DocumentDetail): ContextDocumentDetail {
  return {
    path: d.path,
    source: d.source,
    state: d.state,
    tokens: d.tokens,
    used_by: d.usedBy,
    content: d.content,
  };
}

export function toSkillContextDto(v: ContextSetView): SkillContext {
  return { attached: v.attached, tokens_total: v.tokensTotal };
}

export function toAgentContextDto(v: ContextSetView): AgentContext {
  return { attached: v.attached, inherited: v.inherited ?? [], tokens_total: v.tokensTotal };
}

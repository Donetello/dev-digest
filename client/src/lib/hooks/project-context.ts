/* hooks/project-context.ts — React Query hooks for Project Context: the repository's document
   list, one document, and the set attached to an agent or a skill. */
"use client";

import { useRef } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  AgentContext,
  AttachedDocument,
  ContextDocumentDetail,
  ContextDocumentList,
  SetContextInput,
  SkillContext,
} from "@devdigest/shared";
import { api, type ApiError } from "../api";
import { INLINE_ERROR_META } from "../mutation-errors";
import { queryKeys } from "./query-keys";

/** A skill's set, or an agent's (which also lists what its skills add). */
export type AttachedContext = SkillContext & Partial<Pick<AgentContext, "inherited">>;

export interface ContextOwner {
  kind: "agent" | "skill";
  id: string;
}

/** While the repository is being cloned the list is asked for again this often. */
export const NOT_CLONED_POLL_MS = 5000;

/** GET /repos/:id/context — the catalogue of the HEAD commit. */
export function useContextDocuments(repoId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.contextDocuments(repoId),
    queryFn: () => api.get<ContextDocumentList>(`/repos/${repoId}/context`),
    enabled: !!repoId,
    refetchInterval: (query) => (query.state.data?.status === "not_cloned" ? NOT_CLONED_POLL_MS : false),
  });
}

/** GET /repos/:id/context/document?path= — header and text of one document. */
export function useContextDocument(repoId: string | null | undefined, path: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.contextDocument(repoId, path),
    queryFn: () =>
      api.get<ContextDocumentDetail>(`/repos/${repoId}/context/document?path=${encodeURIComponent(path ?? "")}`),
    enabled: !!repoId && !!path,
  });
}

const contextUrl = (owner: ContextOwner) => `/${owner.kind}s/${owner.id}/context`;

/** The documents attached to an agent or a skill, in prompt order. */
export function useAttachedContext(owner: ContextOwner, repoId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.attachedContext(owner.kind, owner.id, repoId),
    queryFn: () => api.get<AttachedContext>(`${contextUrl(owner)}?repo_id=${repoId}`),
    enabled: !!repoId,
  });
}

/** Refresh every list that shows how many agents use a document, and every attached set. */
export function invalidateProjectContext(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.attachedContextAll() }),
    qc.invalidateQueries({ queryKey: queryKeys.contextDocumentsAll() }),
    qc.invalidateQueries({ queryKey: queryKeys.contextDocumentAll() }),
  ]);
}

const SET_ATTACHED = ["set-attached-context"] as const;

/** The set as the screen shows it right after a change: states come from what is known. */
function attachedFor(
  paths: readonly string[],
  current: AttachedContext | undefined,
  list: ContextDocumentList | undefined,
): AttachedDocument[] {
  const known = new Map<string, AttachedDocument>();
  for (const d of list?.documents ?? []) known.set(d.path, { path: d.path, state: d.state, tokens: d.tokens });
  for (const a of current?.attached ?? []) known.set(a.path, a);
  return paths.map((path) => known.get(path) ?? { path, state: "ok", tokens: null });
}

/**
 * Replace the set of an agent or a skill (`mutate(paths)`, list position = order). The new set shows
 * at once and `tokens_total` stays until the answer (A-2). Saves run one after another; a failed
 * one puts back the last saved set unless a newer save waits (it carries the whole set). Only the
 * last save refetches. `onError` fires once per failed save; the global toast is off.
 */
export function useSetAttachedContext(
  owner: ContextOwner,
  repoId: string | null | undefined,
  options: { onError?: (error: ApiError) => void } = {},
) {
  const qc = useQueryClient();
  const lastSaved = useRef<AttachedContext | undefined>(undefined);
  const key = queryKeys.attachedContext(owner.kind, owner.id, repoId);
  const queued = () => qc.isMutating({ mutationKey: SET_ATTACHED });
  return useMutation<AttachedContext, ApiError, readonly string[]>({
    mutationKey: SET_ATTACHED,
    scope: { id: SET_ATTACHED[0] },
    meta: { ...INLINE_ERROR_META },
    mutationFn: (paths) => {
      const body: SetContextInput = { repo_id: repoId ?? "", paths: [...paths] };
      return api.put<AttachedContext>(contextUrl(owner), body);
    },
    onMutate: async (paths) => {
      await qc.cancelQueries({ queryKey: key });
      const current = qc.getQueryData<AttachedContext>(key);
      // The first save of a burst starts from what the server holds.
      if (queued() <= 1) lastSaved.current = current;
      const list = qc.getQueryData<ContextDocumentList>(queryKeys.contextDocuments(repoId));
      if (current) qc.setQueryData<AttachedContext>(key, { ...current, attached: attachedFor(paths, current, list) });
    },
    onSuccess: (data) => {
      lastSaved.current = data;
      if (queued() <= 1) qc.setQueryData(key, data);
    },
    onError: (err) => {
      if (queued() <= 1 && lastSaved.current) qc.setQueryData(key, lastSaved.current);
      options.onError?.(err);
    },
    onSettled: () => {
      if (queued() > 1) return;
      return invalidateProjectContext(qc);
    },
  });
}

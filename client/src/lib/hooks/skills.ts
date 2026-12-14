/* hooks/skills.ts — React Query hooks for the Skills Lab (list, editor, versions). */
"use client";

import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, type ApiError } from "../api";
import { INLINE_ERROR_META } from "../mutation-errors";
import { queryKeys } from "./query-keys";
import { invalidateProjectContext } from "./project-context";
import type {
  CommunitySkill,
  CreateSkillRequest,
  ImportSkillFileInput,
  ImportSkillUrlInput,
  Skill,
  SkillImportPreview,
  SkillDetail,
  SkillListItem,
  SkillVersion,
  SkillVersionDetail,
  UpdateSkillInput,
} from "@devdigest/shared";

export function useSkills() {
  return useQuery({
    queryKey: queryKeys.skills(),
    queryFn: () => api.get<SkillListItem[]>("/skills"),
  });
}

export function useSkill(id: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.skill(id),
    queryFn: () => api.get<SkillDetail>(`/skills/${id}`),
    enabled: !!id,
  });
}

export function useCreateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSkillRequest) => api.post<Skill>("/skills", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.skills() }),
  });
}

/** Download and parse the skill at a URL into a preview; nothing is stored, so no invalidation. */
export function usePreviewSkillUrlImport() {
  return useMutation<SkillImportPreview, ApiError, ImportSkillUrlInput>({
    mutationFn: (input) => api.post<SkillImportPreview>("/skills/import/url", input),
    // ImportUrlModal shows the reason under the URL field.
    meta: { ...INLINE_ERROR_META },
  });
}

/** Parse an uploaded .md/.zip into a preview; nothing is stored, so no invalidation. */
export function usePreviewSkillImport() {
  return useMutation<SkillImportPreview, ApiError, ImportSkillFileInput>({
    mutationFn: (input) => api.post<SkillImportPreview>("/skills/import/preview", input),
  });
}

export interface CommunitySkillFilter {
  q: string;
  lang: string | null;
  tag: string | null;
}

export function useCommunitySkills(filter: CommunitySkillFilter, enabled: boolean) {
  const { q, lang, tag } = filter;
  return useQuery<CommunitySkill[]>({
    queryKey: queryKeys.communitySkills(q, lang, tag),
    queryFn: () => {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (lang) params.set("lang", lang);
      if (tag) params.set("tag", tag);
      const qs = params.toString();
      return api.get<CommunitySkill[]>(`/skills/community${qs ? `?${qs}` : ""}`);
    },
    enabled,
  });
}

/** Agents show their skills (name, enabled, count), so they go stale with them. */
function invalidateAgents(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.agents() }),
    qc.invalidateQueries({ queryKey: queryKeys.agentAll() }),
    qc.invalidateQueries({ queryKey: queryKeys.agentSkillsAll() }),
    // A switched-off or deleted skill changes "From skills" and the used-by counts.
    invalidateProjectContext(qc),
  ]);
}

/** Refresh everything that shows a skill after it changed. */
function useInvalidateSkill() {
  const qc = useQueryClient();
  // Returned promise resolves after the refetch, so mutateAsync callers see fresh data.
  return (id: string) =>
    Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.skills() }),
      qc.invalidateQueries({ queryKey: queryKeys.skill(id) }),
      qc.invalidateQueries({ queryKey: queryKeys.skillVersions(id) }),
      invalidateAgents(qc),
    ]);
}

export interface UpdateSkillVars {
  id: string;
  patch: UpdateSkillInput;
}

export function useUpdateSkill() {
  const invalidate = useInvalidateSkill();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateSkillVars) => api.patch<Skill>(`/skills/${id}`, patch),
    onSuccess: (data) => invalidate(data.id),
  });
}

export function useDeleteSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/skills/${id}`),
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: queryKeys.skill(id) });
      return Promise.all([qc.invalidateQueries({ queryKey: queryKeys.skills() }), invalidateAgents(qc)]);
    },
  });
}

export function useSkillVersions(id: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.skillVersions(id),
    queryFn: () => api.get<SkillVersion[]>(`/skills/${id}/versions`),
    enabled: !!id,
  });
}

export function useSkillVersion(id: string | null | undefined, version: number | null | undefined) {
  return useQuery({
    queryKey: queryKeys.skillVersion(id, version),
    queryFn: () => api.get<SkillVersionDetail>(`/skills/${id}/versions/${version}`),
    enabled: !!id && version != null,
  });
}

export function useRestoreSkillVersion() {
  const invalidate = useInvalidateSkill();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      api.post<Skill>(`/skills/${id}/versions/${version}/restore`),
    onSuccess: (data) => invalidate(data.id),
  });
}

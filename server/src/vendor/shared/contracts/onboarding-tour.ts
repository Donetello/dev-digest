import { z } from 'zod';

/**
 * Onboarding Tour (SPEC-02): the five-part tour of a repository, its state
 * endpoint (GET) and the answer of the start endpoint (POST, 202).
 * Times are ISO strings.
 */

export const OnboardingReason = z.enum(['no_index', 'no_key', 'model_error', 'timeout', 'invalid_output']);
export type OnboardingReason = z.infer<typeof OnboardingReason>;

export const OnboardingPathItem = z.object({
  path: z.string(),
  why: z.string(),
});
export type OnboardingPathItem = z.infer<typeof OnboardingPathItem>;

export const OnboardingNode = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['area', 'service']),
});
export type OnboardingNode = z.infer<typeof OnboardingNode>;

export const OnboardingEdge = z.object({
  from: z.string(),
  to: z.string(),
});
export type OnboardingEdge = z.infer<typeof OnboardingEdge>;

export const OnboardingArchitecture = z.object({
  overview: z.string().nullable(),
  stack: z.array(z.string()),
  nodes: z.array(OnboardingNode),
  edges: z.array(OnboardingEdge),
  linked_paths: z.array(z.string()),
});
export type OnboardingArchitecture = z.infer<typeof OnboardingArchitecture>;

export const OnboardingRunStep = z.object({
  command: z.string(),
  comment: z.string().nullable(),
});
export type OnboardingRunStep = z.infer<typeof OnboardingRunStep>;

export const OnboardingFirstTask = z.object({
  title: z.string(),
  path: z.string(),
  line: z.number().nullable(),
  complexity: z.enum(['low', 'medium']).nullable(),
});
export type OnboardingFirstTask = z.infer<typeof OnboardingFirstTask>;

export const OnboardingTour = z.object({
  kind: z.enum(['full', 'skeleton']),
  skeleton_reason: OnboardingReason.nullable(),
  basis: z.enum(['import_graph', 'file_names', 'none']),
  main_language: z.string().nullable(),
  commit: z.string(),
  generated_at: z.string(),
  files_indexed: z.number(),
  files_total: z.number(),
  tree_files: z.number(),
  architecture: OnboardingArchitecture,
  critical_paths: z.array(OnboardingPathItem),
  reading_path: z.array(OnboardingPathItem),
  run_steps: z.array(OnboardingRunStep),
  readme_path: z.string().nullable(),
  first_tasks: z.array(OnboardingFirstTask),
});
export type OnboardingTour = z.infer<typeof OnboardingTour>;

export const OnboardingGeneration = z.object({
  at: z.string(),
  model_requests: z.number(),
  tokens_in: z.number().nullable(),
  tokens_out: z.number().nullable(),
  cost_usd: z.number().nullable(),
});
export type OnboardingGeneration = z.infer<typeof OnboardingGeneration>;

export const OnboardingFailure = z.object({
  reason: z.union([OnboardingReason, z.literal('internal')]),
  at: z.string(),
});
export type OnboardingFailure = z.infer<typeof OnboardingFailure>;

export const OnboardingTourState = z.object({
  repo_state: z.enum(['cloning', 'clone_failed', 'ready']),
  generating: z.boolean(),
  outdated: z.boolean(),
  last_failure: OnboardingFailure.nullable(),
  last_generation: OnboardingGeneration.nullable(),
  tour: OnboardingTour.nullable(),
});
export type OnboardingTourState = z.infer<typeof OnboardingTourState>;

export const OnboardingTourStarted = z.object({
  status: z.literal('generating'),
});
export type OnboardingTourStarted = z.infer<typeof OnboardingTourStarted>;

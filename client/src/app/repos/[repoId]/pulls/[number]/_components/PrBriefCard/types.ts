/** What a press on a file of the brief hands to the page: the file, the line (or null) and the key of the control. */
export interface BriefFileTarget {
  path: string;
  line: number | null;
  key: string;
}

export type OpenBriefFile = (target: BriefFileTarget) => void;

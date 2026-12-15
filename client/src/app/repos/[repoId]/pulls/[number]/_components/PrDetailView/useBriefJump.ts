/* useBriefJump — a press on a file of the PR brief: push the address of Files changed (`?tab=diff&file=&line=`)
   and keep what Back needs to bring the reader to the same place on the Overview tab: the open risk, the scroll
   position and the control that was pressed (AC-53, AC-54). A file that is not in the diff stays where it is
   and says so (AC-45). The open risk lives here too, so that Back can put it back before the brief is drawn. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { notify } from "@/lib/toast";
import { TAB_DEFAULT } from "../../constants";
import { briefFileHref } from "../../helpers";
import type { BriefFileTarget } from "../PrBriefCard";

export interface BriefReturnState {
  openRisk: number | null;
  scrollY: number;
  /** `data-brief-key` of the pressed control. */
  key: string;
}

/** How long Back waits for the brief to be on the screen again before it gives up the focus. */
const RESTORE_FRAMES = 120;

/** The nearest ancestor that scrolls by itself (the app shell scrolls an inner element, not the window). */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const overflowY = window.getComputedStyle(p).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") return p;
  }
  return null;
}

interface BriefJumpInput {
  files: { path: string }[];
  repoId: string;
  number: string;
  /** The tab on the screen now; Back is the return to the Overview after the tab was left by a jump. */
  tab: string;
}

export function useBriefJump({ files, repoId, number, tab }: BriefJumpInput) {
  const t = useTranslations("prReview");
  const router = useRouter();
  const [openRisk, setOpenRisk] = React.useState<number | null>(null);
  const [returnState, setReturnState] = React.useState<BriefReturnState | null>(null);
  const away = React.useRef(false);
  const frame = React.useRef<number | null>(null);

  const cancel = React.useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);
  React.useEffect(() => cancel, [cancel]);

  /** A press on a file: remember the place, then go to Files changed. */
  const open = (target: BriefFileTarget) => {
    if (!files.some((f) => f.path === target.path)) {
      notify.warning(t("diff.fileNotInDiff"));
      return;
    }
    away.current = false;
    const pressed = document.querySelector<HTMLElement>(`[data-brief-key="${target.key}"]`);
    const scroller = pressed ? scrollParent(pressed) : null;
    setReturnState({ openRisk, scrollY: scroller ? scroller.scrollTop : window.scrollY, key: target.key });
    router.push(briefFileHref(repoId, number, target.path, target.line), { scroll: false });
  };

  /** Back on the Overview tab: scroll to the saved place and focus the pressed control once it is rendered, then forget. */
  const restore = React.useCallback(
    (saved: BriefReturnState) => {
      cancel();
      setOpenRisk(saved.openRisk);
      let left = RESTORE_FRAMES;
      const attempt = () => {
        const control = document.querySelector<HTMLElement>(`[data-brief-key="${saved.key}"]`);
        if (control) {
          const scroller = scrollParent(control);
          if (scroller) scroller.scrollTop = saved.scrollY;
          else window.scrollTo({ top: saved.scrollY });
          control.focus({ preventScroll: true });
          control.scrollIntoView?.({ block: "nearest" });
        } else if (--left > 0) {
          frame.current = requestAnimationFrame(attempt);
          return;
        }
        frame.current = null;
        setReturnState(null);
      };
      frame.current = requestAnimationFrame(attempt);
    },
    [cancel],
  );

  React.useEffect(() => {
    if (!returnState) return;
    if (tab !== TAB_DEFAULT) away.current = true;
    else if (away.current) {
      away.current = false;
      restore(returnState);
    }
  }, [tab, returnState, restore]);

  /** A tab change by the user: no way back to remember. */
  const discard = () => {
    cancel();
    away.current = false;
    setReturnState(null);
  };

  return { open, openRisk, setOpenRisk, returnState, discard };
}

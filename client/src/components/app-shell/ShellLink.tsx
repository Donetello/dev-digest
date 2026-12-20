"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type LinkLike } from "@devdigest/ui";
import { useActiveRepo } from "../../lib/repo-context";
import { isActiveNavHref } from "./helpers";

/** Link handed to the shell: exposes the highlighted sidebar item to assistive tech via aria-current. */
export const ShellLink: LinkLike = function ShellLink(props) {
  const pathname = usePathname() ?? "/";
  const { repoId } = useActiveRepo();
  const current = isActiveNavHref(props.href, pathname, repoId);
  return <Link {...props} aria-current={current ? "page" : undefined} />;
};

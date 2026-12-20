import { EvalLayout } from "./_components/EvalLayout";

/* Layout for /eval/*: the app shell (sidebar, top bar with the breadcrumb) around the dashboards. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <EvalLayout>{children}</EvalLayout>;
}

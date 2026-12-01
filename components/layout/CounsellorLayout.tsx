import AppShell from "./AppShell";

/** Counsellor pages use the shared app frame (sidebar + top bar) with the counsellor menu. */
export default function CounsellorLayout({
  children,
  user,
}: {
  children: React.ReactNode;
  user: { name: string; email: string };
}) {
  return <AppShell role="COUNSELLOR" user={user}>{children}</AppShell>;
}

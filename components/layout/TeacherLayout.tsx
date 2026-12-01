import AppShell from "./AppShell";

/** Teacher pages use the shared app frame (sidebar + top bar) with the teacher menu. */
export default function TeacherLayout({
  children,
  user,
}: {
  children: React.ReactNode;
  user: { name: string; email: string };
}) {
  return <AppShell role="TEACHER" user={user}>{children}</AppShell>;
}

import AppShell from "./AppShell";

/** Admin pages use the shared app frame (sidebar + top bar) with the admin menu. */
export default function AdminLayout({
  children,
  user,
}: {
  children: React.ReactNode;
  user: { name: string; email: string };
}) {
  return <AppShell role="ADMIN" user={user}>{children}</AppShell>;
}

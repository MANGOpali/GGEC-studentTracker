import AppShell from "./AppShell";

/** Reception pages use the shared app frame (sidebar + top bar) with the reception menu. */
export default function ReceptionLayout({
  children,
  user,
}: {
  children: React.ReactNode;
  user: { name: string; email: string };
}) {
  return <AppShell role="RECEPTIONIST" user={user}>{children}</AppShell>;
}

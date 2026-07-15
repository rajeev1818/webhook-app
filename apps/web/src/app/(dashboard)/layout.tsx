// Auth guard lives in each sub-layout (projects list and project detail).
// This layout is just a pass-through so nested layouts can own their sidebars.
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

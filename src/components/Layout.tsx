import Sidebar from "./Sidebar";

interface LayoutProps {
  children: React.ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  return (
    <div className="flex h-screen w-screen min-h-0 bg-gray-50">
      <Sidebar />
      <main className="flex-1 min-h-0 min-w-0 overflow-hidden">{children}</main>
    </div>
  );
}

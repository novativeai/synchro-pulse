import { RealtimeWatcher } from './realtime-watcher';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app">
      <Topbar />
      <Sidebar />
      <main className="main">{children}</main>
      <RealtimeWatcher />
    </div>
  );
}

import AuthGuard from "@/components/AuthGuard";
import ChatPanel from "./components/ChatPanel";
import { ToastProvider } from "@/components/ErrorToast";
import EnterpriseLayout from "@/components/EnterpriseLayout";
import ReadOnlyRouteGuard from "@/components/ReadOnlyRouteGuard";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <ToastProvider>
        <EnterpriseLayout>
          <ReadOnlyRouteGuard>{children}</ReadOnlyRouteGuard>
        </EnterpriseLayout>
        <ChatPanel />
      </ToastProvider>
    </AuthGuard>
  );
}

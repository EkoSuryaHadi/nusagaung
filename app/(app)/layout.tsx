import AuthGuard from "@/components/AuthGuard";
import ChatPanel from "./components/ChatPanel";
import { ToastProvider } from "@/components/ErrorToast";
import EnterpriseLayout from "@/components/EnterpriseLayout";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <ToastProvider>
        <EnterpriseLayout>
          {children}
        </EnterpriseLayout>
        <ChatPanel />
      </ToastProvider>
    </AuthGuard>
  );
}

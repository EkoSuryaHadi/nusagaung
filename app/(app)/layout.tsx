import AuthGuard from "@/components/AuthGuard";
import ChatPanel from "./components/ChatPanel";
import { ToastProvider } from "@/components/ErrorToast";
import AntdRegistry from "@/components/AntdRegistry";
import EnterpriseLayout from "@/components/EnterpriseLayout";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <ToastProvider>
        <AntdRegistry>
          <EnterpriseLayout>
            {children}
          </EnterpriseLayout>
        </AntdRegistry>
        <ChatPanel />
      </ToastProvider>
    </AuthGuard>
  );
}

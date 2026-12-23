"use client";

import { useState, useEffect, createContext, useContext, ReactNode } from "react";
import { X, AlertCircle, AlertTriangle, Info, CheckCircle2 } from "lucide-react";

type ToastType = "error" | "warning" | "info" | "success";

interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  action?: { label: string; onClick: () => void };
  duration?: number;
}

interface ToastContextType {
  toasts: Toast[];
  addToast: (toast: Omit<Toast, "id">) => void;
  removeToast: (id: string) => void;
  clearToasts: () => void;
}

const ToastContext = createContext<ToastContextType | null>(null);

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");
  return context;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const addToast = (toast: Omit<Toast, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const clearToasts = () => setToasts([]);

  return (
    <ToastContext.Provider value={{ toasts, addToast, removeToast, clearToasts }}>
      {children}
      <ToastContainer toasts={toasts} removeToast={removeToast} />
    </ToastContext.Provider>
  );
}

function ToastContainer({ toasts, removeToast }: { toasts: Toast[]; removeToast: (id: string) => void }) {
  return (
    <div
      style={{
        position: "fixed",
        bottom: 24,
        right: 24,
        zIndex: 9999,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: 380,
        width: "100%",
        pointerEvents: "none",
      }}
    >
      {toasts.map((toast) => (
        <div key={toast.id} style={{ pointerEvents: "auto" }}>
          <ToastItem toast={toast} onClose={() => removeToast(toast.id)} />
        </div>
      ))}
    </div>
  );
}

function ToastItem({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  useEffect(() => {
    const duration = toast.duration || 4500;
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [toast.duration, onClose]);

  const icons = {
    error: <AlertCircle size={18} style={{ color: "var(--danger-700)", flexShrink: 0, marginTop: 1 }} />,
    warning: <AlertTriangle size={18} style={{ color: "#B45309", flexShrink: 0, marginTop: 1 }} />,
    info: <Info size={18} style={{ color: "var(--silver-700)", flexShrink: 0, marginTop: 1 }} />,
    success: <CheckCircle2 size={18} style={{ color: "var(--emerald-700)", flexShrink: 0, marginTop: 1 }} />,
  };

  const styles = {
    error: {
      background: "#FFFFFF",
      border: "1px solid var(--border-subtle)",
      borderLeft: "4px solid var(--danger-700)",
    },
    warning: {
      background: "#FFFFFF",
      border: "1px solid var(--border-subtle)",
      borderLeft: "4px solid #B45309",
    },
    info: {
      background: "#FFFFFF",
      border: "1px solid var(--border-subtle)",
      borderLeft: "4px solid var(--silver-700)",
    },
    success: {
      background: "#FFFFFF",
      border: "1px solid var(--border-subtle)",
      borderLeft: "4px solid var(--emerald-700)",
    },
  };

  return (
    <div
      className="page-enter"
      style={{
        padding: "14px 18px",
        borderRadius: 10,
        boxShadow: "0 10px 25px -5px rgba(28, 27, 24, 0.1), 0 4px 10px -4px rgba(28, 27, 24, 0.06)",
        ...styles[toast.type],
      }}
      role="alert"
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
        {icons[toast.type]}
        <div style={{ flex: 1 }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--text-primary)" }}>
            {toast.title}
          </p>
          {toast.message && (
            <p style={{ margin: "4px 0 0 0", fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.45 }}>
              {toast.message}
            </p>
          )}
          {toast.action && (
            <button
              onClick={toast.action.onClick}
              style={{
                marginTop: 8,
                background: "transparent",
                border: "none",
                color: "var(--emerald-700)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                padding: 0,
                textDecoration: "underline",
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
        <button
          onClick={onClose}
          style={{
            background: "transparent",
            border: "none",
            color: "var(--text-muted)",
            cursor: "pointer",
            padding: 2,
            marginLeft: 4,
          }}
          aria-label="Tutup notifikasi"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

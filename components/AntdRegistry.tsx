"use client";

import React from "react";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { ConfigProvider } from "antd";
import { enterpriseLightTheme } from "@/lib/antd-theme";

export default function StyledComponentsRegistry({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AntdRegistry>
      <ConfigProvider theme={enterpriseLightTheme}>{children}</ConfigProvider>
    </AntdRegistry>
  );
}

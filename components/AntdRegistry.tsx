"use client";

// antd v5 merender message/Modal.confirm dengan API React 18; tanpa patch ini toast tidak tampil di React 19.
import "@ant-design/v5-patch-for-react-19";
import React from "react";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { ConfigProvider } from "antd";
import idID from "antd/locale/id_ID";
import { enterpriseLightTheme } from "@/lib/antd-theme";

export default function StyledComponentsRegistry({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AntdRegistry>
      <ConfigProvider theme={enterpriseLightTheme} locale={idID}>{children}</ConfigProvider>
    </AntdRegistry>
  );
}

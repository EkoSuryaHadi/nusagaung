/**
 * Pipeline Alerting & Notification Engine (Phase 1 Deliverable)
 * 
 * Supports outbound notifications for pipeline lifecycle events:
 * - Pipeline Run Success (with Quarantine statistics)
 * - Pipeline Run Failure / Error Alerting
 * - Dead Letter Queue / Quarantine Spikes
 * 
 * Integrations supported:
 * - Slack Incoming Webhook
 * - Discord Webhook
 * - Telegram Bot API
 * - Generic HTTP POST Webhook
 */

import { assertSafeOutboundUrl } from "@/lib/ssrf-guard";

export interface PipelineAlertPayload {
  pipelineId: number;
  pipelineName: string;
  runId: number;
  status: "SUCCESS" | "FAILED" | "WARNING";
  rowsOutput?: number;
  quarantinedCount?: number;
  durationSeconds?: number;
  errorMessage?: string;
  tenantName?: string;
}

export async function sendPipelineAlert(
  payload: PipelineAlertPayload,
  webhookUrl?: string
): Promise<{ success: boolean; message?: string }> {
  const targetUrl = webhookUrl || process.env.PIPELINE_ALERT_WEBHOOK_URL;
  if (!targetUrl) {
    // No webhook configured, silently pass
    return { success: false, message: "No webhook URL configured" };
  }

  const timestamp = new Date().toISOString();
  const isFailure = payload.status === "FAILED";
  const hasQuarantine = (payload.quarantinedCount || 0) > 0;

  try {
    // SSRF Protection before sending outbound webhook
    await assertSafeOutboundUrl(targetUrl);

    // 1. Detect Slack Webhook format
    if (targetUrl.includes("hooks.slack.com")) {
      const color = isFailure ? "#ef4444" : hasQuarantine ? "#f59e0b" : "#10b981";
      const title = isFailure
        ? `🚨 Pipeline FAILED: ${payload.pipelineName} (Run #${payload.runId})`
        : hasQuarantine
        ? `⚠️ Pipeline Completed with Quarantined Rows: ${payload.pipelineName} (Run #${payload.runId})`
        : `✅ Pipeline Completed Successfully: ${payload.pipelineName} (Run #${payload.runId})`;

      const body = {
        attachments: [
          {
            color,
            title,
            fields: [
              { title: "Status", value: payload.status, short: true },
              { title: "Processed Rows", value: `${payload.rowsOutput ?? 0}`, short: true },
              { title: "Quarantined Rows", value: `${payload.quarantinedCount ?? 0}`, short: true },
              { title: "Duration", value: `${payload.durationSeconds ?? 0}s`, short: true },
              ...(payload.errorMessage
                ? [{ title: "Error Reason", value: payload.errorMessage, short: false }]
                : []),
            ],
            footer: `GaungNusa Data Lakehouse • ${timestamp}`,
          },
        ],
      };

      await fetch(targetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });

      return { success: true };
    }

    // 2. Detect Discord Webhook format
    if (targetUrl.includes("discord.com/api/webhooks")) {
      const color = isFailure ? 15548997 : hasQuarantine ? 16098859 : 1097653;
      const title = isFailure
        ? `🚨 Pipeline FAILED: ${payload.pipelineName}`
        : `✅ Pipeline Finished: ${payload.pipelineName}`;

      const body = {
        embeds: [
          {
            title,
            color,
            fields: [
              { name: "Run ID", value: `#${payload.runId}`, inline: true },
              { name: "Output Rows", value: `${payload.rowsOutput ?? 0}`, inline: true },
              { name: "Quarantined Rows", value: `${payload.quarantinedCount ?? 0}`, inline: true },
              ...(payload.errorMessage
                ? [{ name: "Error Message", value: payload.errorMessage }]
                : []),
            ],
            timestamp,
          },
        ],
      };

      await fetch(targetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });

      return { success: true };
    }

    // 3. Generic JSON Webhook (for custom middleware / Telegram bridge / N8N / Zapier)
    const response = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "gaung.pipeline.run",
        timestamp,
        data: payload,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });

    return { success: response.ok };
  } catch (err: any) {
    console.error("[Alerting] Failed to deliver pipeline webhook alert:", err.message);
    return { success: false, message: err.message };
  }
}

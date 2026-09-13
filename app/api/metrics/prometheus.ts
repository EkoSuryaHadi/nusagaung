import { NextRequest, NextResponse } from "next/server";
import { calculateMetric, METRIC_REGISTRY } from "@/lib/metrics";

/**
 * Prometheus-compatible metrics endpoint
 * Format: https://prometheus.io/docs/instrumenting/exposition_formats/
 */
export async function GET(request: NextRequest) {
  try {
    const lines: string[] = [];
    const metricIds = Object.keys(METRIC_REGISTRY);

    for (const id of metricIds) {
      const definition = METRIC_REGISTRY[id];
      const result = await calculateMetric(id);
      
      const metricName = `gaungnusa_${id.replace(/([A-Z])/g, '_$1').toLowerCase()}`;
      
      // Add HELP and TYPE comments
      lines.push(`# HELP ${metricName} ${definition.name}`);
      lines.push(`# TYPE ${metricName} gauge`);
      
      // Add metric value
      if (typeof result === 'number') {
        lines.push(`${metricName} ${result}`);
      } else if (typeof result === 'object' && result !== null) {
        // Handle object results with labels
        for (const [key, value] of Object.entries(result)) {
          if (typeof value === 'number') {
            const label = key.replace(/[^a-zA-Z0-9_]/g, '_');
            lines.push(`${metricName}{category="${label}"} ${value}`);
          }
        }
      }
      lines.push('');
    }

    return new NextResponse(lines.join('\n'), {
      headers: {
        'Content-Type': 'text/plain; version=0.0.4',
      },
    });
  } catch (error: any) {
    console.error('[Prometheus Metrics] Error:', error);
    return new NextResponse(`# Error: ${error.message}\n`, { status: 500 });
  }
}

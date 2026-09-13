# Monitoring Stack

GaungNusa comes with built-in monitoring using Prometheus and Grafana.

## Services

| Service | Port | Purpose |
|---------|------|---------|
| Prometheus | 9090 | Metrics collection and alerting |
| Grafana | 3001 | Metrics visualization dashboards |

## Access

- **Prometheus UI**: http://localhost:9090
- **Grafana Dashboard**: http://localhost:3001 (default: admin/admin)

## Available Metrics

| Metric | Description |
|--------|-------------|
| `gaungnusa_data_source_count` | Total number of data sources |
| `gaungnusa_pipeline_count` | Total number of pipelines |
| `gaungnusa_lakehouse_table_count` | Number of lakehouse tables per layer |
| `gaungnusa_dashboard_count` | Total number of dashboards |
| `gaungnusa_user_count` | Total number of users |

## Custom Dashboards

Import pre-built dashboards in Grafana:

1. Navigate to Dashboards → Import
2. Upload JSON from `docs/grafana-dashboards/`

## Alerts (Optional)

Configure alerts in `prometheus.yml`:

```yaml
rule_files:
  - /etc/prometheus/alerts.yml

alerting:
  alertmanagers:
    - static_configs:
        - targets: ['alertmanager:9093']
```

## Environment Variables

```bash
PROMETHEUS_PORT=9090
GRAFANA_PORT=3001
GRAFANA_ADMIN_USER=admin
GRAFANA_ADMIN_PASSWORD=your_secure_password
```

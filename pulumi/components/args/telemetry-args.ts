import * as pulumi from "@pulumi/pulumi";

/**
 * Telemetry of Wombat itself: its own metrics and logs, see the app's doc/telemetry.md. `/q/metrics` is always served;
 * this only adds a push.
 */
export interface TelemetryConfig {
    /** Pushes the instance's metrics and logs to an OpenTelemetry (OTLP) endpoint. Requires an image supporting it. */
    otlp?: OtlpExportConfig;
}

export interface OtlpExportConfig {
    /** true by default once `otlp` is set */
    enabled?: boolean;
    /**
     * One endpoint for both signals, e.g. an OpenTelemetry Collector or Grafana Alloy. The exporter appends `/v1/metrics`
     * and `/v1/logs` to it. Either this, or both `metrics.endpoint` and `logs.endpoint`.
     */
    endpoint?: pulumi.Input<string>;
    /** e.g. a Prometheus OTLP receiver: `https://<host>/api/v1/otlp` (received on /api/v1/otlp/v1/metrics) */
    metrics?: {
        endpoint?: pulumi.Input<string>;
        /** How often metrics are pushed, 60s by default */
        exportInterval?: pulumi.Input<string>;
    };
    /** e.g. a Loki OTLP receiver: `https://<host>/otlp` (received on /otlp/v1/logs) */
    logs?: {
        endpoint?: pulumi.Input<string>;
    };
    /** `http/protobuf` by default (the one Prometheus and Loki accept), or `grpc` */
    protocol?: "http/protobuf" | "grpc";
    /** Sent with every export, e.g. `{authorization: "Bearer …"}`. Kept in the config Secret. */
    headers?: { [name: string]: pulumi.Input<string> };
    /** Shorthand for an `authorization: Basic …` header */
    basicAuth?: {
        username: pulumi.Input<string>;
        password: pulumi.Input<string>;
    };
    /**
     * Added to the resource of everything exported, e.g. `{cluster: "paris"}`. The app already adds `service.name`,
     * `service.instance.id`, `wombat.mode` and, on workers, `wombat.worker.id`.
     */
    resourceAttributes?: { [name: string]: pulumi.Input<string> };
}

import * as pulumi from "@pulumi/pulumi";
import {AppConfig, AppConfigCompiler, AppPackage, WombatArgs} from "./wombat-args";
import {OtlpExportConfig} from "./telemetry-args";

/**
 * Writes the OTLP export of the app's own metrics and logs to `quarkus.otel` (see the app's doc/telemetry.md). Nothing is
 * written when it is off, so images predating the export are unaffected.
 */
export class TelemetryConfigCompiler implements AppConfigCompiler {
    compile(config: AppConfig, args: WombatArgs): AppPackage {
        const otlp = args.telemetry?.otlp;
        if (!otlp || otlp.enabled === false)
            return { config };

        if (!otlp.endpoint && !(otlp.metrics?.endpoint && otlp.logs?.endpoint)) {
            throw new Error("telemetry.otlp requires endpoint, or both metrics.endpoint and logs.endpoint");
        }

        const exporter: { [key: string]: any } = {};
        if (otlp.endpoint) exporter.endpoint = otlp.endpoint;
        if (otlp.protocol) exporter.protocol = otlp.protocol;
        // The app sets each signal's protocol to http/protobuf, which a single protocol does not override
        const metrics: { [key: string]: any } = otlp.protocol ? { protocol: otlp.protocol } : {};
        const logs: { [key: string]: any } = otlp.protocol ? { protocol: otlp.protocol } : {};
        if (otlp.metrics?.endpoint) metrics.endpoint = otlp.metrics.endpoint;
        if (otlp.logs?.endpoint) logs.endpoint = otlp.logs.endpoint;
        if (Object.keys(metrics).length) exporter.metrics = metrics;
        if (Object.keys(logs).length) exporter.logs = logs;
        const headers = compileHeaders(otlp);
        if (headers) exporter.headers = headers;

        const otel: { [key: string]: any } = {
            sdk: { disabled: false },
            exporter: { otlp: exporter },
        };
        if (otlp.metrics?.exportInterval) otel.metric = { export: { interval: otlp.metrics.exportInterval } };
        const attributes = joinPairs(otlp.resourceAttributes);
        if (attributes) otel.resource = { attributes };

        config.quarkus = config.quarkus || {};
        config.quarkus.otel = otel;
        return { config };
    }
}

/** Quarkus' `name=value,name=value` form, with the basic auth as an `authorization` header */
function compileHeaders(otlp: OtlpExportConfig): pulumi.Output<string> | undefined {
    const headers: { [name: string]: pulumi.Input<string> } = { ...(otlp.headers || {}) };
    if (otlp.basicAuth) {
        if (Object.keys(headers).some(name => name.toLowerCase() === "authorization")) {
            throw new Error("telemetry.otlp.basicAuth and an authorization header cannot both be set");
        }
        const {username, password} = otlp.basicAuth;
        headers.authorization = pulumi.all([username, password])
            .apply(([u, p]) => `Basic ${Buffer.from(`${u}:${p}`).toString("base64")}`);
    }
    return joinPairs(headers);
}

function joinPairs(pairs?: { [name: string]: pulumi.Input<string> }): pulumi.Output<string> | undefined {
    const names = Object.keys(pairs || {});
    if (!pairs || !names.length)
        return undefined;
    return pulumi.all(names.map(name => pulumi.output(pairs[name]).apply(value => {
        if (value.includes(",")) {
            throw new Error(`telemetry.otlp: the value of ${name} cannot contain a comma`);
        }
        return `${name}=${value}`;
    }))).apply(entries => entries.join(","));
}

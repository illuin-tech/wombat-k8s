import * as pulumi from "@pulumi/pulumi";
import * as k8s from "@pulumi/kubernetes";
import {JVMOptions} from "../utils/tools";
import {PullSecretConfig} from "../utils/image-pull-secrets";
import {Duration} from "./commons-args";
import {MonitoredEnvironment} from "./monitored-environments-args";
import {SecretsConfig} from "./secrets-args";
import {IngressArgs} from "./k8s-args";
import {CompactionConfig, PersistenceProfile} from "./persistence-args";
import {WombatDependencyConfig} from "./dependencies-args";
import {ExtensionsConfig} from "./extensions-args";
import {SecurityConfig} from "./security-args";
import {NodeModeProfile} from "./node-mode-args";
import {TelemetryConfig} from "./telemetry-args";
import * as inputs from "@pulumi/kubernetes/types/input";

export interface UiConfig {
    maxDateRange?: Duration;
}

export interface WombatConfig {
    [key: string]: any;
}

export interface AppConfig {
    wombat: WombatConfig;
    persistence?: { [key: string]: any; }
    ui?: { [key: string]: any; }
    auth?: { [key: string]: any; }
    quarkus?: { [key: string]: any; }
}

export interface AppConfigCompiler {
    compile(config: AppConfig, args: WombatArgs): AppPackage;
}

export interface AppPackage {
    config: AppConfig,
    envVariables?: inputs.core.v1.EnvVar[];
}

export interface WombatArgs {
    namespace: pulumi.Input<string>;
    environment: pulumi.Input<string>;
    /* Deployment mode of this instance, standalone by default */
    mode?: NodeModeProfile;
    config: WombatConfig;
    /** Optional: without it, the app runs without authentication. */
    security?: SecurityConfig;
    secrets?: SecretsConfig;
    /** Optional: environments can be created from the app instead. Without it, nothing is provisioned. */
    monitoredEnvironments?: {
        environments?: {
            [envId: string]: MonitoredEnvironment;
        };
    };
    persistence: PersistenceProfile;
    compaction?: CompactionConfig;
    ui?: UiConfig;
    dependencies: WombatDependencyConfig;
    extensions?: ExtensionsConfig;
    /** Optional: pushes Wombat's own metrics and logs over OTLP. `/q/metrics` is served either way. */
    telemetry?: TelemetryConfig;
    container: {
        imageVersion: pulumi.Input<string>;
        pullSecret?: PullSecretConfig;
    };
    ingress?: IngressArgs;
    /** An existing ServiceAccount for the pod, e.g. the one a Vault `kubernetes` role is bound to. `default` otherwise. */
    serviceAccountName?: pulumi.Input<string>;
    /**
     * Additional containers of the pod, next to Wombat and its dependencies, e.g. one managing the environments of a
     * worker through `http://localhost:8080/api/environments` and `/api/assets`. They share the pod's ServiceAccount.
     */
    sidecars?: k8s.types.input.core.v1.Container[];
    resources?: k8s.types.input.core.v1.ResourceRequirements;
    jvmOptions?: JVMOptions;
}

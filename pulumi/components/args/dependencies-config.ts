import * as pulumi from "@pulumi/pulumi";
import * as k8s from "@pulumi/kubernetes";
import {AppConfig, AppConfigCompiler, AppPackage, WombatArgs} from "./wombat-args";
import {DependencyMode, ImageDependency, WombatDependency, WombatDependencyConfig} from "./dependencies-args";

type DependencyName = keyof WombatDependencyConfig;

/** How Wombat runs a dependency and reaches it */
interface DependencySpec {
    module: string;
    port: number;
    /** The API's base path, the end of the module's uri */
    path: string;
    image: string;
    tag: string;
    args: string[];
    env?: k8s.types.input.core.v1.EnvVar[];
}

const DEPENDENCIES: Record<DependencyName, DependencySpec> = {
    boaviztapi: {
        module: "tech.illuin.wombat-module.boavizta",
        port: 5001,
        path: "/v1/",
        image: "ghcr.io/boavizta/boaviztapi",
        tag: "2.6.0",
        args: ["uvicorn", "boaviztapi.main:app", "--host", "0.0.0.0", "--port", "5001"],
        /* Rounds to 1% of its min-max spread instead of 10%: Wombat prorates the lifespan's rounded impacts to every slot */
        env: [
            { name: "BOAVIZTA_UNCERTAINTY", value: "1" },
            { name: "BOAVIZTA_MAX_SIG_FIG", value: "6" }
        ],
    },
    ecologits: {
        module: "tech.illuin.wombat-module.ecologits",
        port: 5002,
        path: "/",
        image: "ghcr.io/mlco2/ecologits-api",
        tag: "0.0.3",
        args: ["/app/.venv/bin/fastapi", "run", "app/main.py", "--port", "5002", "--host", "0.0.0.0"],
    },
};

const DEPENDENCY_NAMES = Object.keys(DEPENDENCIES) as DependencyName[];

/**
 * Tweaks the Quarkus application configuration based on the WombatDependencyConfig.
 */
export class DependenciesConfigCompiler implements AppConfigCompiler {
    compile(config: AppConfig, args: WombatArgs): AppPackage {
        config.wombat.module = config.wombat.module || {};
        config.wombat.module.settings = config.wombat.module.settings || {};
        const settings = config.wombat.module.settings;

        for (const name of DEPENDENCY_NAMES) {
            const module: string = DEPENDENCIES[name].module;
            settings[module] = settings[module] || {};
            settings[module].uri = dependencyUri(name, args.dependencies[name], args.environment);
            if (args.dependencies[name].defaultLocation)
                settings[module]["default-location"] = args.dependencies[name].defaultLocation;
        }

        return { config: config };
    }
}

export function createDependencyContainers(depConfig: WombatDependencyConfig): k8s.types.input.core.v1.Container[] {
    const containers: k8s.types.input.core.v1.Container[] = [];
    for (const name of DEPENDENCY_NAMES) {
        const dependency: WombatDependency = depConfig[name];
        if (dependency.type == DependencyMode.CONTAINER)
            containers.push(dependencyContainer(name, dependency));
    }
    return containers;
}

/**
 * A Deployment and a Service for each dependency of type DEPLOYMENT, at the address the DependenciesConfigCompiler
 * gives the app. Its pods are named after the dependency, so Wombat's selectors leave them out.
 */
export function createDependencyDeployments(args: WombatArgs, labels: {[key: string]: string}): void {
    for (const name of DEPENDENCY_NAMES) {
        const dependency: WombatDependency = args.dependencies[name];
        if (dependency.type != DependencyMode.DEPLOYMENT)
            continue;

        const dependencyLabels: {[key: string]: string} = { ...labels, "app.kubernetes.io/name": name };
        new k8s.apps.v1.Deployment(`wombat-service-${name}-${args.environment}`, {
            metadata: { namespace: args.namespace, labels: dependencyLabels },
            spec: {
                selector: { matchLabels: dependencyLabels },
                replicas: dependency.replicas ?? 1,
                template: {
                    metadata: { labels: dependencyLabels },
                    spec: { containers: [dependencyContainer(name, dependency)] },
                },
            },
        });
        new k8s.core.v1.Service(`wombat-service-${name}-${args.environment}`, {
            /* Named, not auto-named, for the app's config to know its address */
            metadata: { name: dependencyServiceName(name, args.environment), namespace: args.namespace, labels: dependencyLabels },
            spec: {
                type: "ClusterIP",
                ports: [{ port: DEPENDENCIES[name].port, targetPort: name }],
                selector: dependencyLabels,
            },
        });
    }
}

function dependencyUri(name: DependencyName, dependency: WombatDependency, environment: pulumi.Input<string>): pulumi.Input<string> {
    const spec: DependencySpec = DEPENDENCIES[name];
    switch (dependency.type) {
        case DependencyMode.EXTERNAL:
            return dependency.endpoint;
        case DependencyMode.CONTAINER:
            return `http://localhost:${spec.port}${spec.path}`;
        case DependencyMode.DEPLOYMENT:
            return pulumi.interpolate`http://${dependencyServiceName(name, environment)}:${spec.port}${spec.path}`;
    }
}

function dependencyServiceName(name: DependencyName, environment: pulumi.Input<string>): pulumi.Output<string> {
    return pulumi.interpolate`wombat-service-${name}-${environment}`;
}

function dependencyContainer(name: DependencyName, dependency: ImageDependency): k8s.types.input.core.v1.Container {
    const spec: DependencySpec = DEPENDENCIES[name];
    return {
        name: name,
        image: computeImageName(dependency, spec.image, spec.tag),
        ports: [{ containerPort: spec.port, name: name }],
        args: spec.args,
        env: spec.env,
        resources: dependency.resources,
    };
}

function computeImageName(config: ImageDependency, defaultName: string, defaultTag: string): string {
    const imageName: string = config.imageOverride?.toString() || defaultName;
    const imageTag: string = config.tagOverride?.toString() || defaultTag;
    return `${imageName}:${imageTag}`;
}

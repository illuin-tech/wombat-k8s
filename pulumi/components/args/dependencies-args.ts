import * as pulumi from "@pulumi/pulumi";
import * as k8s from "@pulumi/kubernetes";

export enum DependencyMode {
    EXTERNAL = "EXTERNAL",
    CONTAINER = "CONTAINER",
    DEPLOYMENT = "DEPLOYMENT",
}

interface DependencyBase {
    type: DependencyMode
    defaultLocation?: pulumi.Input<string>;
}

export interface ExternalDependency extends DependencyBase {
    type: DependencyMode.EXTERNAL;
    endpoint: pulumi.Input<string>;
}

/** A dependency Wombat runs from its image */
export interface ImageDependency extends DependencyBase {
    imageOverride?: pulumi.Input<string>;
    tagOverride?: pulumi.Input<string>;
    resources?: k8s.types.input.core.v1.ResourceRequirements;
}

export interface ContainerDependency extends ImageDependency {
    type: DependencyMode.CONTAINER;
}

export interface DeploymentDependency extends ImageDependency {
    type: DependencyMode.DEPLOYMENT;
    /** 1 by default */
    replicas?: pulumi.Input<number>;
}

export type WombatDependency = ExternalDependency | ContainerDependency | DeploymentDependency;

export interface WombatDependencyConfig {
    boaviztapi: WombatDependency;
    ecologits: WombatDependency;
}

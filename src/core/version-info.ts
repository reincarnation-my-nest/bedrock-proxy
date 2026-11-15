import { ProtocolVersions } from "../protocol/versions.js";

export const ProxyVersionInfo = {
    version: "0.0.1",
    branch: "dev",
    codeName: "0.0.1-dev",
    latestProtocol: ProtocolVersions.Latest,
    supportedProtocols: [
        ProtocolVersions.Protocol1_26_0,
        ProtocolVersions.Protocol1_26_10,
        ProtocolVersions.Latest,
    ],
} as const;

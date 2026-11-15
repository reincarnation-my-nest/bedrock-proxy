import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface ProxyConfig {
    language: "en" | "ru";
    listenPort: number;
    targetHost: string;
    targetPort: number;
    debugMode: boolean;
}

const DEFAULT_CONFIG: ProxyConfig = {
    language: "en",
    listenPort: 19133,
    targetHost: "127.0.0.1",
    targetPort: 19132,
    debugMode: false,
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.resolve(__dirname, "../../config.json");

export function loadConfig(): ProxyConfig {
    if (!fs.existsSync(CONFIG_PATH)) {
        fs.writeFileSync(
            CONFIG_PATH,
            JSON.stringify(DEFAULT_CONFIG, null, 2),
            "utf8",
        );
        throw new Error(
            `Config file not found. Created default config at: ${CONFIG_PATH}\n` +
                `Please edit it and restart the proxy.`,
        );
    }

    const raw = fs.readFileSync(CONFIG_PATH, "utf8");
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch (e) {
        throw new Error(`Failed to parse config.json: ${(e as Error).message}`);
    }

    const cfg = parsed as Partial<ProxyConfig>;
    return {
        language: cfg.language === "ru" ? "ru" : "en",
        listenPort:
            typeof cfg.listenPort === "number"
                ? cfg.listenPort
                : DEFAULT_CONFIG.listenPort,
        targetHost:
            typeof cfg.targetHost === "string"
                ? cfg.targetHost
                : DEFAULT_CONFIG.targetHost,
        targetPort:
            typeof cfg.targetPort === "number"
                ? cfg.targetPort
                : DEFAULT_CONFIG.targetPort,
        debugMode: cfg.debugMode === true,
    };
}

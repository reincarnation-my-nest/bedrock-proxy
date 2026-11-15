import { t } from "./i18n.js";

const RESET = "\x1b[0m";
const PURPLE = "\x1b[95m";
const GREEN = "\x1b[92m";
const RED = "\x1b[91m";
const YELLOW = "\x1b[93m";
const GRAY = "\x1b[90m";
const WHITE = "\x1b[37m"

let debugEnabled = false;

export function setDebugMode(enabled: boolean): void {
    debugEnabled = enabled;
}

function timestamp(): string {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
}

function prefix(level: string, levelColor: string, textColor: string): string {
    return `${PURPLE}[Astro]${RESET} ${GRAY}[${timestamp()}]${RESET} ${levelColor}[${level}]${RESET} ${textColor}`;
}

export const logger = {
    info(key: string, params: Record<string, unknown> = {}): void {
        const msg = t(key, params);
        process.stdout.write(`${prefix("INFO", GREEN, WHITE)}${msg}${RESET}\n`);
    },

    warn(key: string, params: Record<string, unknown> = {}): void {
        const msg = t(key, params);
        process.stdout.write(
            `${prefix("WARN", YELLOW, WHITE)}${msg}${RESET}\n`,
        );
    },

    error(key: string, params: Record<string, unknown> = {}): void {
        const msg = t(key, params);
        process.stdout.write(`${prefix("ERROR", RED, GRAY)}${msg}${RESET}\n`);
    },

    debug(key: string, params: Record<string, unknown> = {}): void {
        if (!debugEnabled) return;
        const msg = t(key, params);
        process.stdout.write(`${prefix("DEBUG", GRAY, GRAY)}${msg}${RESET}\n`);
    },

    playerConnected(name: string, protocol: number): void {
        const line =
            t("player.connected", { name }) +
            t("player.connected.protocol", { version: protocol });
        process.stdout.write(
            `${prefix("INFO", GREEN, WHITE)}${line}${RESET}\n`,
        );
    },

    playerDisconnected(name: string, side: "client" | "server"): void {
        const sideText = t(
            side === "client" ? "player.side.client" : "player.side.server",
        );
        const line =
            t("player.disconnected", { name }) +
            t("player.disconnected.side", { side: sideText });
        process.stdout.write(
            `${prefix("INFO", GREEN, WHITE)}${line}${RESET}\n`,
        );
    },
};

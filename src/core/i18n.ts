import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const COLORS: Record<string, string> = {
    reset: "\x1b[0m",
    bold: "\x1b[1m",
    red: "\x1b[31m",
    green: "\x1b[32m",
    yellow: "\x1b[33m",
    blue: "\x1b[34m",
    purple: "\x1b[35m",
    magenta: "\x1b[35m",
    cyan: "\x1b[36m",
    white: "\x1b[37m",
    gray: "\x1b[90m",
};

let messages: Record<string, string> = {};

export function initI18n(language: "en" | "ru"): void {
    const file = path.resolve(__dirname, `i18n/${language}.json`);
    if (!fs.existsSync(file)) {
        throw new Error(`Language file not found: ${file}`);
    }
    const raw = fs.readFileSync(file, "utf8");
    messages = JSON.parse(raw) as Record<string, string>;
}

function applyColorTags(input: string): string {
    return input.replace(/\{\/?([a-z]+)\}/g, (match, tag) => {
        if (tag.startsWith("/")) {
            return COLORS.reset;
        }
        return COLORS[tag] ?? "";
    });
}

function interpolate(
    template: string,
    params: Record<string, unknown>,
): string {
    return template.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (match, key) => {
        if (key in COLORS || key.startsWith("/")) return match; // не трогаем цветные теги
        const value = params[key];
        return value === undefined ? match : String(value);
    });
}

export function t(key: string, params: Record<string, unknown> = {}): string {
    const template = messages[key];
    if (template === undefined) {
        return `[missing: ${key}]`;
    }
    const withParams = interpolate(template, params);
    return applyColorTags(withParams);
}

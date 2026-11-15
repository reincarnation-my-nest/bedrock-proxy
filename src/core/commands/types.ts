import type { SessionManager } from '../session.js';

export interface CommandContext {
    sessions: SessionManager;
}

export interface Command {
    name: string;
    descriptionKey: string;
    execute(args: string[], ctx: CommandContext): void;
}

import type { Command, CommandContext } from './types.js';
import { logger } from '../logger.js';

export class CommandRegistry {
    private commands: Command[] = [];

    register(cmd: Command): void {
        this.commands.push(cmd);
    }

    all(): Command[] {
        return this.commands;
    }

    handle(input: string, ctx: CommandContext): void {
        const parts = input.trim().split(/\s+/);
        if (parts.length === 0 || parts[0] === '') return;

        const cmdName = parts[0].toLowerCase().replace(/^\//, '');
        const args = parts.slice(1);

        const cmd = this.commands.find((c) => c.name === cmdName);
        if (cmd) {
            try {
                cmd.execute(args, ctx);
            } catch (e) {
                logger.error('cmd.error', {
                    cmd: cmdName,
                    message: e instanceof Error ? e.message : String(e),
                });
            }
        } else {
            logger.warn('cmd.unknown', { cmd: cmdName });
        }
    }
}

export const registry = new CommandRegistry();

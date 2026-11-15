import type { Command, CommandContext } from './types.js';
import { logger } from '../logger.js';
import { registry } from './registry.js';
import { t } from '../i18n.js';

export class HelpCommand implements Command {
    name = 'help';
    descriptionKey = 'cmd.help.description';

    execute(_args: string[], _ctx: CommandContext): void {
        logger.info('cmd.help.title');
        for (const cmd of registry.all()) {
            logger.info('cmd.help.entry', {
                name: cmd.name,
                desc: t(cmd.descriptionKey),
            });
        }
    }
}

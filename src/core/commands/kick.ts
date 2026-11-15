import type { Command, CommandContext } from './types.js';
import { logger } from '../logger.js';
import { t } from '../i18n.js';

export class KickCommand implements Command {
    name = 'kick';
    descriptionKey = 'cmd.kick.description';

    execute(args: string[], ctx: CommandContext): void {
        if (args.length === 0) {
            logger.warn('cmd.kick.usage');
            return;
        }

        const nick = args[0];
        const reason = args.slice(1).join(' ') || t('cmd.kick.default_reason');

        const session = ctx.sessions.findByNick(nick);
        if (!session) {
            logger.warn('cmd.kick.not_found', { nick });
            return;
        }

        if (!session.clientConn) {
            logger.warn('cmd.kick.no_connection', { nick });
            return;
        }

        session.clientConn.close(`kicked: ${reason}`);
        logger.info('cmd.kick.success', { nick, reason });
    }
}

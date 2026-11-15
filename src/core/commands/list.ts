import type { Command, CommandContext } from './types.js';
import { logger } from '../logger.js';
import { t } from '../i18n.js';

function formatDuration(ms: number): string {
    const sec = Math.floor(ms / 1000);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    if (m === 0) return `${s}s`;
    return `${m}m ${s}s`;
}

export class ListCommand implements Command {
    name = 'list';
    descriptionKey = 'cmd.list.description';

    execute(_args: string[], ctx: CommandContext): void {
        const sessions = ctx.sessions.getAll();

        if (sessions.length === 0) {
            logger.info('list.empty');
            return;
        }

        logger.info('list.title', { count: sessions.length });

        for (const s of sessions) {
            const nick = s.displayName ?? s.remote;
            const duration = formatDuration(Date.now() - s.connectedAt);
            const enc = s.encryptionEnabled ? t('list.flag.enc') : '';
            const comp = s.compressionEnabled ? t('list.flag.comp') : '';
            const flags = (enc + comp).trim();

            logger.info('list.entry', {
                nick,
                protocol: s.protocol,
                duration,
                flags,
            });
        }
    }
}

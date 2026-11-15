import process from 'node:process';
import type { Command, CommandContext } from './types.js';
import { logger } from '../logger.js';

function formatUptime(sec: number): string {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${h}h ${m}m ${s}s`;
}

export class StatusCommand implements Command {
    name = 'status';
    descriptionKey = 'cmd.status.description';

    execute(_args: string[], ctx: CommandContext): void {
        const mem = process.memoryUsage();
        const rssMb = (mem.rss / 1024 / 1024).toFixed(2);
        const heapUsedMb = (mem.heapUsed / 1024 / 1024).toFixed(2);
        const heapTotalMb = (mem.heapTotal / 1024 / 1024).toFixed(2);
        const uptimeStr = formatUptime(Math.floor(process.uptime()));

        logger.info('status.title');
        logger.info('status.uptime', { uptime: uptimeStr });
        logger.info('status.memory_rss', { value: rssMb });
        logger.info('status.memory_heap', { used: heapUsedMb, total: heapTotalMb });
        logger.info('status.clients', { count: ctx.sessions.count });
    }
}

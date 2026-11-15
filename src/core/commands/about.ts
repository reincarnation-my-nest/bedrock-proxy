import type { Command, CommandContext } from './types.js';
import { logger } from '../logger.js';
import { ProxyVersionInfo } from '../version-info.js';

export class AboutCommand implements Command {
    name = 'about';
    descriptionKey = 'cmd.about.description';

    execute(_args: string[], _ctx: CommandContext): void {
        const supported = ProxyVersionInfo.supportedProtocols.join(', ');
        logger.info('about.title');
        logger.info('about.version', { value: ProxyVersionInfo.version });
        logger.info('about.branch', { value: ProxyVersionInfo.branch });
        logger.info('about.code_name', { value: ProxyVersionInfo.codeName });
        logger.info('about.latest_proto', { value: ProxyVersionInfo.latestProtocol });
        logger.info('about.supported', { list: supported });
    }
}

export * from './types.js';
export * from './registry.js';
export * from './help.js';
export * from './status.js';
export * from './about.js';
export * from './list.js';
export * from './kick.js';

import { registry } from './registry.js';
import { HelpCommand } from './help.js';
import { StatusCommand } from './status.js';
import { AboutCommand } from './about.js';
import { ListCommand } from './list.js';
import { KickCommand } from './kick.js';

export function registerAllCommands(): void {
    registry.register(new HelpCommand());
    registry.register(new StatusCommand());
    registry.register(new AboutCommand());
    registry.register(new ListCommand());
    registry.register(new KickCommand());
}

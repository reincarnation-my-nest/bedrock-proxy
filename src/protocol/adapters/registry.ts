import type { ProtocolAdapter } from './adapter.js';
import { LatestAdapter } from './latest-adapter.js';
import { V975Adapter } from './v975-adapter.js';
import { V944Adapter } from './v944-adapter.js';
import { V924Adapter } from './v924-adapter.js';
import { V1001Adapter } from './v1001-adapter.js';
import { V2168Adapter } from './v2168-adapter.js';
import { V2193Adapter } from './v2193-adapter.js';

export class AdapterRegistry {
    private adapters: ProtocolAdapter[] = [];
    private fallback: ProtocolAdapter;

    constructor() {
        this.fallback = new LatestAdapter();
        this.register(new LatestAdapter());
        this.register(new V2193Adapter());
        this.register(new V2168Adapter());
        this.register(new V1001Adapter());
        this.register(new V975Adapter());
        this.register(new V944Adapter());
        this.register(new V924Adapter());
    }

    register(adapter: ProtocolAdapter): void {
        this.adapters.push(adapter);
    }

    get(protocol: number): ProtocolAdapter {
        for (const adapter of this.adapters) {
            if (adapter.supportedProtocols.includes(protocol)) {
                return adapter;
            }
        }
        return this.fallback;
    }
}

export const adapterRegistry = new AdapterRegistry();

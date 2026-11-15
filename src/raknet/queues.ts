import { unwrap24 } from "./binary.js";

export class ReceiveWindow {
    static readonly MAX_SPAN = 8192;

    private base = 0;
    private highest = -1;
    private accounted = new Set<number>();
    private missing = new Map<number, number>();

    observe(seq24: number, now: number): void {
        const ref = this.highest >= 0 ? this.highest : this.base;
        const ext = unwrap24(seq24, ref);
        if (ext < this.base) return;

        if (ext - this.base > ReceiveWindow.MAX_SPAN)
            this.advanceTo(ext - ReceiveWindow.MAX_SPAN);

        this.missing.delete(ext);
        this.accounted.add(ext);
        if (ext > this.highest) {
            for (let s = Math.max(this.highest + 1, this.base); s < ext; s++) {
                if (!this.accounted.has(s)) this.missing.set(s, now);
            }
            this.highest = ext;
        }
        this.slide();
    }

    collectNacks(now: number, graceMs: number): number[] {
        if (this.missing.size === 0) return [];
        const out: number[] = [];
        for (const [s, t] of this.missing) if (now - t >= graceMs) out.push(s);
        if (out.length === 0) return out;
        out.sort((a, b) => a - b);
        for (const s of out) {
            this.missing.delete(s);
            this.accounted.add(s);
        }
        this.slide();
        return out.map((s) => s & 0xffffff);
    }

    private slide(): void {
        while (this.accounted.has(this.base)) {
            this.accounted.delete(this.base);
            this.base++;
        }
    }

    private advanceTo(newBase: number): void {
        if (newBase - this.base > 2 * ReceiveWindow.MAX_SPAN) {
            this.accounted.clear();
            this.missing.clear();
        } else {
            for (let s = this.base; s < newBase; s++) {
                this.accounted.delete(s);
                this.missing.delete(s);
            }
        }
        this.base = newBase;
        if (this.highest < newBase - 1) this.highest = newBase - 1;
    }
}

export class IndexWindow {
    static readonly MAX_GAP = 1 << 14;
    private base = 0;
    private seen = new Set<number>();

    add(idx24: number): boolean {
        const ext = unwrap24(idx24, this.base);
        if (ext < this.base || this.seen.has(ext)) return false;
        if (ext - this.base > IndexWindow.MAX_GAP) return false;
        this.seen.add(ext);
        while (this.seen.has(this.base)) {
            this.seen.delete(this.base);
            this.base++;
        }
        return true;
    }
}

export class OrderedChannel {
    static readonly MAX_GAP = 1 << 14;
    private next = 0;
    private pending = new Map<number, Buffer>();

    add(order24: number, content: Buffer): Buffer[] {
        const ext = unwrap24(order24, this.next);
        if (ext < this.next || this.pending.has(ext)) return [];
        if (ext - this.next > OrderedChannel.MAX_GAP) return [];
        if (ext !== this.next) {
            this.pending.set(ext, content);
            return [];
        }

        const out = [content];
        this.next++;
        for (
            let p = this.pending.get(this.next);
            p !== undefined;
            p = this.pending.get(this.next)
        ) {
            this.pending.delete(this.next);
            out.push(p);
            this.next++;
        }
        return out;
    }
}

export class SequencedChannel {
    private last = -1;

    accept(seq24: number): boolean {
        const ext = unwrap24(seq24, this.last < 0 ? 0 : this.last);
        if (ext <= this.last) return false;
        this.last = ext;
        return true;
    }
}

export class RttEstimator {
    srtt = 0;
    rttvar = 0;
    has = false;

    sample(ms: number): void {
        if (!this.has) {
            this.srtt = ms;
            this.rttvar = ms / 2;
            this.has = true;
            return;
        }
        this.rttvar = 0.75 * this.rttvar + 0.25 * Math.abs(this.srtt - ms);
        this.srtt = 0.875 * this.srtt + 0.125 * ms;
    }

    get rto(): number {
        if (!this.has) return 500;
        return Math.min(3000, Math.max(100, this.srtt + 4 * this.rttvar));
    }
}

export class Congestion {
    static readonly MIN = 8;
    static readonly MAX = 4096;
    cwnd = 64;
    private ssthresh = 4096;
    private lastCut = 0;

    onAck(): void {
        this.cwnd = Math.min(
            Congestion.MAX,
            this.cwnd < this.ssthresh
                ? this.cwnd + 1
                : this.cwnd + 1 / this.cwnd,
        );
    }

    onLoss(now: number, rttMs: number): void {
        if (now - this.lastCut < Math.max(rttMs, 50)) return;
        this.lastCut = now;
        this.ssthresh = Math.max(Congestion.MIN, this.cwnd * 0.7);
        this.cwnd = this.ssthresh;
    }

    onTimeout(now: number): void {
        if (now - this.lastCut < 200) return;
        this.lastCut = now;
        this.ssthresh = Math.max(Congestion.MIN, this.cwnd / 2);
        this.cwnd = Math.max(Congestion.MIN, this.ssthresh / 2);
    }
}

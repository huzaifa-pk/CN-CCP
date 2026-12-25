export interface QueuedEvent<T> {
  timeMs: number;
  order: number;
  payload: T;
}

/**
 * Deterministic priority queue ordered by (timeMs, insertionOrder).
 */
export class EventQueue<T> {
  private items: QueuedEvent<T>[] = [];
  private seq = 0;

  push(timeMs: number, payload: T): void {
    const entry: QueuedEvent<T> = {
      timeMs: Number(timeMs.toFixed(4)),
      order: this.seq++,
      payload,
    };
    this.items.push(entry);
    let idx = this.items.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.compare(this.items[idx], this.items[parent]) < 0) {
        const tmp = this.items[idx];
        this.items[idx] = this.items[parent];
        this.items[parent] = tmp;
        idx = parent;
      } else {
        break;
      }
    }
  }

  pop(): QueuedEvent<T> | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let idx = 0;
      const len = this.items.length;
      while (true) {
        const left = idx * 2 + 1;
        const right = idx * 2 + 2;
        let smallest = idx;
        if (left < len && this.compare(this.items[left], this.items[smallest]) < 0) {
          smallest = left;
        }
        if (right < len && this.compare(this.items[right], this.items[smallest]) < 0) {
          smallest = right;
        }
        if (smallest !== idx) {
          const tmp = this.items[idx];
          this.items[idx] = this.items[smallest];
          this.items[smallest] = tmp;
          idx = smallest;
        } else {
          break;
        }
      }
    }
    return top;
  }

  get size(): number {
    return this.items.length;
  }

  private compare(a: QueuedEvent<T>, b: QueuedEvent<T>): number {
    if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
    return a.order - b.order;
  }
}

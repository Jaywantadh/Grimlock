import { EventEmitter } from 'node:events';
import type { ActivityEvent } from './types.js';

/**
 * A small typed wrapper around Node's EventEmitter.
 *
 * All capture modules (clicks, navigation, redirects, tabs) publish onto
 * this bus. Consumers (the disk writer, the worker pool dispatcher, live
 * terminal printer) subscribe independently. This is what lets capture
 * stay non-blocking: a slow consumer never stalls the browser event
 * handlers that produced the event.
 */
export class EventBus extends EventEmitter {
  publish(event: ActivityEvent): void {
    this.emit('activity', event);
  }

  onActivity(handler: (event: ActivityEvent) => void): void {
    this.on('activity', handler);
  }
}

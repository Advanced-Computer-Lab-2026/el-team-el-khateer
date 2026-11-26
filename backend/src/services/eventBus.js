// Tiny event bus. Owner: M2 (adds listeners in notificationListeners.js).
// Anyone who builds an action adds ONE line after it succeeds:
//   const eventBus = require('../services/eventBus');
//   eventBus.emit('swap.completed', { swapId, requesterId, completerId });
// Event names and payloads are listed in docs/EVENTS.md. Emitting never throws and never blocks.
const { EventEmitter } = require('events');

const bus = new EventEmitter();
const originalEmit = bus.emit.bind(bus);
bus.emit = (event, payload) => {
  try {
    return originalEmit(event, payload);
  } catch (err) {
    console.error(`[eventBus] listener for "${event}" failed:`, err.message);
    return false;
  }
};

module.exports = bus;

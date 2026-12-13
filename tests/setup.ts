import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// jsdom has no canvas; drawing is checked in a real browser.
HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
afterEach(cleanup);

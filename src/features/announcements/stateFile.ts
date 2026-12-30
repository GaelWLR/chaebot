import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import isPlainObject from 'lodash/isPlainObject.js';

import type { State } from './types.js';

export class StateFile {
  constructor(private readonly path: string) {}

  load(): State {
    try {
      const state: unknown = JSON.parse(readFileSync(this.path, 'utf8'));

      if (!isPlainObject(state)) {
        throw new Error('it does not contain an object');
      }

      return state as State;
    } catch (error) {
      if ((error as { code?: string }).code !== 'ENOENT') {
        console.error(`Announcements state not read from ${this.path}:`, error);
      }

      return {};
    }
  }

  save(state: State): void {
    const temporaryPath = `${this.path}.tmp`;

    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(temporaryPath, JSON.stringify(state));
    renameSync(temporaryPath, this.path);
  }
}

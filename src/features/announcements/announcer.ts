import { chooseAnnouncements, markAnnounced, observe } from './lives.js';
import type { StateFile } from './stateFile.js';
import type { Announcement, State, Stream } from './types.js';

type Options = {
  getStreams: () => Promise<Stream[]>;
  now?: () => Date;
  send: (announcement: Announcement) => Promise<void>;
  stateFile: Pick<StateFile, 'load' | 'save'>;
};

/**
 * Create the check which reads the live channels and sends the announcements not sent yet
 */
export function createAnnouncer({ getStreams, now = () => new Date(), send, stateFile }: Options) {
  let state: State = stateFile.load();

  async function check(): Promise<void> {
    try {
      const streams = await getStreams();
      const date = now();

      state = observe(state, streams, date);

      for (const announcement of chooseAnnouncements(state, streams, date)) {
        try {
          await send(announcement);
          state = markAnnounced(state, announcement);
          save();
        } catch (error) {
          console.error(`Announcement of ${announcement.stream.channel} not sent:`, error);
        }
      }

      save();
    } catch (error) {
      console.error('Announcements check failed:', error);
    }
  }

  function save(): void {
    try {
      stateFile.save(state);
    } catch (error) {
      console.error('Announcements state not saved:', error);
    }
  }

  return { check };
}

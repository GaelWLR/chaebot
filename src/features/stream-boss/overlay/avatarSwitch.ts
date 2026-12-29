import type { SettingRepository } from '../database/repositories.js';

const SETTING = 'avatars';

export class AvatarSwitch {
  private readonly listeners = new Set<(enabled: boolean) => void>();

  constructor(private readonly settings: SettingRepository) {}

  public isEnabled(): boolean {
    return this.settings.find(SETTING) !== 'off';
  }

  public off(listener: (enabled: boolean) => void): void {
    this.listeners.delete(listener);
  }

  public on(listener: (enabled: boolean) => void): void {
    this.listeners.add(listener);
  }

  /**
   * Show or hide the avatars, and remember the choice after a restart
   */
  public set(enabled: boolean): void {
    this.settings.save(SETTING, enabled ? 'on' : 'off');
    this.listeners.forEach((listener) => listener(enabled));
  }
}

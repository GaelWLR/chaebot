import { Localized } from './boss/types.js';
import { i18n } from '../../core/plugins/index.js';

/**
 * Pick the text of a boss file for a language
 */
export function localize(language: string, text: Localized): string {
  return language === 'fr' ? text.fr : text.en;
}

/**
 * Translate a plain text without changing the global language
 */
export function translate(language: string, key: string, options: Record<string, unknown> = {}): string {
  return i18n.getFixedT(language)(key, { ...options, interpolation: { escapeValue: false } }) as string;
}

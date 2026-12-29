import { Events } from 'discord.js';

import Client from './core/Client.js';
import * as coreCommands from './core/commands/index.js';
import { i18n } from './core/plugins/index.js';
import { loadLanguage } from './core/services/languageStorage.js';
import { Command, RunningFeature } from './core/types/index.js';
import { executeCommand, loadConfig } from './core/utils/index.js';
import { features } from './features/index.js';

// Load config
const { prefix, token } = loadConfig();

// Create client
const client = new Client([...Object.values(coreCommands), ...features.flatMap((feature) => feature.commands)]);

// Find a feature that accepts this text as a command, such as dice notation
const matchCommand = (name: string): Command | null => {
  for (const feature of features) {
    const command = feature.matchCommand?.(name);

    if (command) {
      return command;
    }
  }

  return null;
};

// Add listener to get command from server message
client.on(Events.MessageCreate, async (message) => {
  if (message.content.startsWith(prefix)) {
    if (message.guildId) {
      const guildLang = loadLanguage(message.guildId);

      await i18n.changeLanguage(guildLang);
    }

    const [commandName, ...args] = message.content.slice(prefix.length).toLowerCase().split(/ +/);
    const command = client.commands.get(commandName);
    const matchedCommand = command ? null : matchCommand(commandName);

    if (command) {
      await executeCommand(command, args, message);
    } else if (matchedCommand) {
      await executeCommand(matchedCommand, [commandName], message);
    } else {
      await message.channel.send(`${i18n.t('command_not_supported')}`);
    }
  }
});

// Mount client
client.login(token);

// Start the features that need it
const running: RunningFeature[] = [];

for (const feature of features) {
  try {
    const runningFeature = await feature.start?.(client);

    if (runningFeature) {
      running.push(runningFeature);
    }
  } catch (error) {
    console.error(`Feature ${feature.name} not started:`, error);
  }
}

// Stop cleanly
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    for (const feature of running) {
      await feature.stop();
    }

    await client.destroy();
    process.exit();
  });
}

const { REST, Routes } = require('discord.js');
const config = require('./config');
const commands = require('./commands/definitions');

const rest = new REST({ version: '10' }).setToken(config.token);
(async () => {
  await rest.put(
    Routes.applicationGuildCommands(config.clientId, config.guildId),
    { body: commands.map(command => command.toJSON()) }
  );
  console.log(`Registered ${commands.length} guild commands.`);
})().catch(error => {
  console.error('Command registration failed:', error);
  process.exitCode = 1;
});

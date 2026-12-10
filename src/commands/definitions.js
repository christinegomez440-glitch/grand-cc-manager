const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

// Default permissions are set to 0: server command permissions must be granted
// to the approved people in Discord's Server Settings > Integrations.
// Runtime OWNER_IDS checks remain the actual security boundary.
const privateCommand = builder => builder.setDefaultMemberPermissions(0);

const commands = [
  privateCommand(new SlashCommandBuilder().setName('ping').setDescription('Check whether the bot is online.')),
  privateCommand(new SlashCommandBuilder().setName('kick').setDescription('Kick a member.').addUserOption(o => o.setName('member').setDescription('Member to kick').setRequired(true)).addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(true))),
  privateCommand(new SlashCommandBuilder().setName('ban').setDescription('Ban a member.').addUserOption(o => o.setName('member').setDescription('Member to ban').setRequired(true)).addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(true))),
  privateCommand(new SlashCommandBuilder().setName('mute').setDescription('Timeout a member.').addUserOption(o => o.setName('member').setDescription('Member to timeout').setRequired(true)).addIntegerOption(o => o.setName('minutes').setDescription('Timeout length in minutes').setMinValue(1).setMaxValue(40320).setRequired(true)).addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(true))),
  privateCommand(new SlashCommandBuilder().setName('warn').setDescription('Issue a warning.').addUserOption(o => o.setName('member').setDescription('Member to warn').setRequired(true)).addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(true))),
  privateCommand(new SlashCommandBuilder().setName('warnings').setDescription('View a member’s warnings.').addUserOption(o => o.setName('member').setDescription('Member').setRequired(true))),
  privateCommand(new SlashCommandBuilder().setName('broadcast').setDescription('Send an announcement to a channel.').addChannelOption(o => o.setName('channel').setDescription('Destination channel').setRequired(true)).addStringOption(o => o.setName('message').setDescription('Announcement text').setMaxLength(1900).setRequired(true)))
];

module.exports = commands;

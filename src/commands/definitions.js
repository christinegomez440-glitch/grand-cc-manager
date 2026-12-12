const {
  SlashCommandBuilder,
  InteractionContextType,
  ApplicationIntegrationType
} = require('discord.js');

const guildOnly = builder =>
  builder
    .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
    .setContexts(InteractionContextType.Guild);

const guildAndDM = builder =>
  builder
    .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
    .setContexts(
      InteractionContextType.Guild,
      InteractionContextType.BotDM
    );

const commands = [
  guildOnly(
    new SlashCommandBuilder()
      .setName('ping')
      .setDescription('Check whether the bot is online.')
  ),

  guildOnly(
    new SlashCommandBuilder()
      .setName('kick')
      .setDescription('Kick a member.')
      .addUserOption(o =>
        o.setName('member').setDescription('Member to kick').setRequired(true)
      )
      .addStringOption(o =>
        o.setName('reason').setDescription('Reason').setRequired(true)
      )
  ),

  guildOnly(
    new SlashCommandBuilder()
      .setName('ban')
      .setDescription('Ban a member.')
      .addUserOption(o =>
        o.setName('member').setDescription('Member to ban').setRequired(true)
      )
      .addStringOption(o =>
        o.setName('reason').setDescription('Reason').setRequired(true)
      )
  ),

  guildOnly(
    new SlashCommandBuilder()
      .setName('mute')
      .setDescription('Timeout a member.')
      .addUserOption(o =>
        o.setName('member').setDescription('Member to timeout').setRequired(true)
      )
      .addIntegerOption(o =>
        o.setName('minutes')
          .setDescription('Timeout length in minutes')
          .setMinValue(1)
          .setMaxValue(40320)
          .setRequired(true)
      )
      .addStringOption(o =>
        o.setName('reason').setDescription('Reason').setRequired(true)
      )
  ),

  guildOnly(
    new SlashCommandBuilder()
      .setName('warn')
      .setDescription('Issue a warning.')
      .addUserOption(o =>
        o.setName('member').setDescription('Member to warn').setRequired(true)
      )
      .addStringOption(o =>
        o.setName('reason').setDescription('Reason').setRequired(true)
      )
  ),

  guildOnly(
    new SlashCommandBuilder()
      .setName('warnings')
      .setDescription('View a member’s warnings.')
      .addUserOption(o =>
        o.setName('member').setDescription('Member').setRequired(true)
      )
  ),

  guildOnly(
  new SlashCommandBuilder()
    .setName('clearwarns')
    .setDescription('Clear all warnings for a member.')
    .addUserOption(o =>
      o.setName('member')
        .setDescription('Member whose warnings should be cleared')
        .setRequired(true)
    )
),
  
  guildAndDM(
    new SlashCommandBuilder()
      .setName('broadcast')
      .setDescription('Send an announcement to a server channel.')
      .addStringOption(o =>
        o.setName('message')
          .setDescription('Announcement text')
          .setMaxLength(1900)
          .setRequired(true)
      )
      .addChannelOption(o =>
        o.setName('channel')
          .setDescription('Destination channel (when used in a server)')
          .setRequired(false)
      )
      .addStringOption(o =>
        o.setName('server_id')
          .setDescription('Destination server ID (when used in DM)')
          .setRequired(false)
      )
      .addStringOption(o =>
        o.setName('channel_id')
          .setDescription('Destination channel ID (when used in DM)')
          .setRequired(false)
      )
  )
];

module.exports = commands;


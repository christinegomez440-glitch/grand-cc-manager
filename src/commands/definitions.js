
const {
  SlashCommandBuilder,
  InteractionContextType,
  ApplicationIntegrationType
} = require('discord.js');

const APPROVED_SERVERS = [
  { name: 'Server 1', value: '1483485130981900389' },
  { name: 'Server 2', value: '1530131306678059111' },
  { name: 'Server 3', value: '1433841515997692068' },
  { name: 'Server 4', value: '1280539095432691722' },
  { name: 'Server 5', value: '1336374528934285504' }
];

const addServerOption = option =>
  option
    .setName('server_id')
    .setDescription('Select the approved server.')
    .setRequired(true)
    .addChoices(...APPROVED_SERVERS);

const guildOnly = builder =>
  builder
    .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
    .setContexts(InteractionContextType.Guild);

const ownerDM = builder =>
  builder
    .setIntegrationTypes(ApplicationIntegrationType.UserInstall)
    .setContexts(InteractionContextType.BotDM);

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

  ownerDM(
    new SlashCommandBuilder()
      .setName('help')
      .setDescription('View owner control commands.')
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('status')
      .setDescription('View bot status and system information.')
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('backup')
      .setDescription('Create a backup of bot data.')
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('say')
      .setDescription('Send a message to a selected server channel.')
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('dm')
      .setDescription('Send a direct message to a server member.')
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('announceall')
      .setDescription('Send an announcement to selected approved servers.')
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('servers')
      .setDescription('View all servers where the bot is installed.')
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('serverinfo')
      .setDescription('View information about a selected server.')
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('activate')
      .setDescription('Activate automatic moderation for one server.')
      .addStringOption(addServerOption)
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('deactivate')
      .setDescription('Deactivate automatic moderation for one server.')
      .addStringOption(addServerOption)
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('modsettings')
      .setDescription('Enable or disable an individual moderation feature.')
      .addStringOption(addServerOption)
      .addStringOption(o =>
        o.setName('feature')
          .setDescription('Select the moderation feature.')
          .setRequired(true)
          .addChoices(
            { name: 'Master moderation', value: 'master' },
            { name: 'Mass tagging', value: 'mass_tagging' },
            { name: 'Link filtering', value: 'link_filtering' },
            { name: 'Server advertising', value: 'server_advertising' },
            { name: 'Abusive language', value: 'abusive_language' },
            { name: 'Automatic warnings', value: 'automatic_warnings' },
            { name: 'Automatic ban (3 warnings)', value: 'auto_ban' }
          )
      )
      .addBooleanOption(o =>
        o.setName('enabled')
          .setDescription('Turn this feature on or off.')
          .setRequired(true)
      )
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('aichannels')
      .setDescription('Manage the channels where the AI assistant can respond.')
      .addStringOption(addServerOption)
      .addStringOption(o =>
        o.setName('action')
          .setDescription('Choose what to do.')
          .setRequired(true)
          .addChoices(
            { name: 'Add channel', value: 'add' },
            { name: 'Remove channel', value: 'remove' },
            { name: 'List channels', value: 'list' }
          )
      )
      .addStringOption(o =>
        o.setName('channel_id')
          .setDescription('Discord channel ID (required for add/remove).')
          .setRequired(false)
      )
  ),

  ownerDM(
    new SlashCommandBuilder()
      .setName('settings')
      .setDescription('View moderation and AI settings for a server.')
      .addStringOption(addServerOption)
  )
];

module.exports = commands;

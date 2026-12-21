const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const {
  SlashCommandBuilder,
  InteractionContextType,
  ApplicationIntegrationType
} = require('discord.js');

const APPROVED_SERVERS = [
  { name: 'Server 1', value: '1280539095432691722' },
  { name: 'Server 3', value: '1337687788853788733' },
  { name: 'Server 4', value: '1387829770410004640' },
  { name: 'Server 6', value: '1388642614634352750' },
  { name: 'Server Test', value: '1483485130981900389' },
  { name: 'Server Seniors', value: '1530131306678059111' }
];

const guildOnly = builder =>
  builder
    .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
    .setContexts(InteractionContextType.Guild);

const guildAndDM = builder =>
  builder
    .setIntegrationTypes(
      ApplicationIntegrationType.GuildInstall,
      ApplicationIntegrationType.UserInstall
    )
    .setContexts(
      InteractionContextType.Guild,
      InteractionContextType.BotDM
    );

const ownerDM = builder =>
  builder
    .setIntegrationTypes(ApplicationIntegrationType.UserInstall)
    .setContexts(InteractionContextType.BotDM);

const addServerOption = builder =>
  builder.addStringOption(option =>
    option
      .setName('server_id')
      .setDescription('Select the approved server.')
      .setRequired(true)
      .addChoices(...APPROVED_SERVERS)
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
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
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
    addServerOption(
      new SlashCommandBuilder()
        .setName('activate')
        .setDescription('Activate automatic moderation for one server.')
    )
  ),

  ownerDM(
    addServerOption(
      new SlashCommandBuilder()
        .setName('deactivate')
        .setDescription('Deactivate automatic moderation for one server.')
    )
  ),

  ownerDM(
    addServerOption(
      new SlashCommandBuilder()
        .setName('modsettings')
        .setDescription('Configure moderation features for a server.')
    )
  ),

  ownerDM(
    addServerOption(
      new SlashCommandBuilder()
        .setName('aichannels')
        .setDescription('Choose which channels can use the AI assistant.')
    )
  ),

  ownerDM(
    addServerOption(
      new SlashCommandBuilder()
        .setName('settings')
        .setDescription('View the configuration of a selected server.')
    )
  )
];

module.exports = commands;

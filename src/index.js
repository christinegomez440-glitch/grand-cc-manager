
const {
  handleAiMessage,
  getAiChannels,
  setAiChannels
} = require('./services/aiChat');
const { startBridge } = require('./services/bridgeServer');
const {
  Client,
  GatewayIntentBits,
  Events,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType
} = require('discord.js');

const config = require('./config');
const { getWarnings, clearWarnings } = require('./services/storage');
const { issueWarning } = require('./services/warningManager');
const { handleMessage } = require('./services/moderation');
const { log } = require('./services/logging');
const { logModerationAction } = require('./services/evidenceLogger');
const {
  setModerationActive,
  isModerationActive,
  getModerationSettings,
  setFeatureEnabled
} = require('./services/moderationSwitch');

// ==========================================
// OWNER AUTHORISATION
// ==========================================

// Normalize configured owner IDs and compare them consistently.
const OWNER_IDS = new Set(
  config.ownerIds.map(id => String(id).trim())
);

function isOwner(userId) {
  return OWNER_IDS.has(String(userId).trim());
}

if (
  OWNER_IDS.size < 1 ||
  [...OWNER_IDS].some(id => !/^\d{17,20}$/.test(id))
) {
  throw new Error(
    'Set OWNER_IDS to one or more valid Discord user IDs in FadeHost environment variables.'
  );
}

function logOwnerCheck(userId, commandName) {
  console.log('[OWNER AUTH]', {
    command: commandName,
    userIdLast4: String(userId).slice(-4),
    authorised: isOwner(userId),
    configuredOwnerCount: OWNER_IDS.size
  });
}

const pendingAnnouncements = new Map();

const APPROVED_SERVER_IDS = [
  '1280539095432691722', // Server 1
  '1337687788853788733', // Server 3
  '1387829770410004640', // Server 4
  '1388642614634352750', // Server 6
  '1483485130981900389', // Server Test
  '1530131306678059111'  // Server Seniors
];

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

client.once(Events.ClientReady, async readyClient => {
  console.log(`Logged in as ${readyClient.user.tag}`);
  console.log(
    `Management command allowlist contains ${OWNER_IDS.size} user(s).`
  );

  console.log('[CLEANUP] Checking approved servers...');

  for (const guild of [...readyClient.guilds.cache.values()]) {
    if (APPROVED_SERVER_IDS.includes(guild.id)) {
      console.log(`[KEEP] ${guild.name}`);
      continue;
    }

    try {
      console.log(`[REMOVING] ${guild.name} (${guild.id})`);
      await guild.leave();
      console.log(`[REMOVED] ${guild.name}`);
    } catch (error) {
      console.error(`[CLEANUP FAILED] ${guild.name}:`, error);
    }
  }

  console.log('[CLEANUP] Finished checking servers.');

  try {
    startBridge(client);
  } catch (error) {
    console.error('[BRIDGE] Failed to start:', error);
  }
});

client.on(Events.MessageCreate, message => {
  handleMessage(message).catch(error =>
    console.error('Moderation error:', error)
  );
});

client.on(Events.MessageCreate, message => {
  handleAiMessage(message).catch(error =>
    console.error('AI assistant error:', error)
  );
});

client.on(Events.InteractionCreate, async interaction => {

  // ==========================================
  // /SAY MODAL
  // ==========================================

  if (
    interaction.isModalSubmit() &&
    interaction.customId.startsWith('say_message_')
  ) {
    logOwnerCheck(interaction.user.id, 'say modal');

    if (!isOwner(interaction.user.id)) {
      return interaction.reply({
        content: 'You are not authorised.'
      });
    }

    const parts = interaction.customId.split('_');
    const guildId = parts[2];
    const channelId = parts[3];
    const message = interaction.fields.getTextInputValue('message');

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`say_confirm_${interaction.user.id}`)
        .setLabel('Confirm')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`say_cancel_${interaction.user.id}`)
        .setLabel('Cancel')
        .setStyle(ButtonStyle.Danger)
    );

    const preview = await interaction.reply({
      content:
        `**Announcement Preview**\n\n${message}\n\n` +
        'Do you want to send this announcement?',
      components: [row],
      fetchReply: true
    });

    try {
      const button = await preview.awaitMessageComponent({
        filter: i =>
          i.user.id === interaction.user.id &&
          (
            i.customId === `say_confirm_${interaction.user.id}` ||
            i.customId === `say_cancel_${interaction.user.id}`
          ),
        time: 60000
      });

      if (button.customId.startsWith('say_cancel_')) {
        return button.update({
          content: 'Announcement cancelled.',
          components: []
        });
      }

      const guild = await client.guilds.fetch(guildId);
      const channel = await guild.channels.fetch(channelId);

      if (
        !channel ||
        !channel.isTextBased() ||
        !channel.isSendable()
      ) {
        return button.update({
          content: 'I cannot send messages to that channel.',
          components: []
        });
      }

      await channel.send({
        content: message,
        allowedMentions: { parse: [] }
      });

      await log(
        client,
        `SAY: Announcement sent to ${guild.name} / #${channel.name} by ${interaction.user.tag}.`
      );

      return button.update({
        content:
          `Announcement successfully sent to **${guild.name}** — #${channel.name}.`,
        components: []
      });

    } catch (error) {
      console.error('Say confirmation error:', error);

      return interaction.editReply({
        content: 'Confirmation expired or sending failed.',
        components: []
      }).catch(() => {});
    }
  }

  // ==========================================
  // /DM MODAL
  // ==========================================

  if (
    interaction.isModalSubmit() &&
    interaction.customId.startsWith('dm_message_')
  ) {
    logOwnerCheck(interaction.user.id, 'dm modal');

    if (!isOwner(interaction.user.id)) {
      return interaction.reply({
        content: 'You are not authorised.'
      });
    }

    const parts = interaction.customId.split('_');
    const guildId = parts[2];
    const userId = parts[3];
    const message = interaction.fields.getTextInputValue('message');

    try {
      const guild = await client.guilds.fetch(guildId);
      const member = await guild.members.fetch(userId);
      const targetUser = member.user;

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`dm_confirm_${interaction.user.id}`)
          .setLabel('Confirm')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`dm_cancel_${interaction.user.id}`)
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Danger)
      );

      const preview = await interaction.reply({
        content:
          `**Direct Message Preview**\n\n` +
          `**Server:** ${guild.name}\n` +
          `**Recipient:** ${targetUser.tag}\n\n` +
          `${message}\n\n` +
          'Do you want to send this message?',
        components: [row],
        fetchReply: true
      });

      const button = await preview.awaitMessageComponent({
        filter: i =>
          i.user.id === interaction.user.id &&
          (
            i.customId === `dm_confirm_${interaction.user.id}` ||
            i.customId === `dm_cancel_${interaction.user.id}`
          ),
        time: 60000
      });

      if (button.customId.startsWith('dm_cancel_')) {
        return button.update({
          content: 'Direct message cancelled.',
          components: []
        });
      }

      await targetUser.send({
        content: message,
        allowedMentions: { parse: [] }
      });

      await log(
        client,
        `DIRECT MESSAGE: Sent to ${targetUser.tag} (${targetUser.id}) by ${interaction.user.tag}. Server: ${guild.name}`
      );

      return button.update({
        content: `Message successfully sent to **${targetUser.tag}**.`,
        components: []
      });

    } catch (error) {
      console.error('DM confirmation error:', error);

      if (interaction.replied) {
        return interaction.editReply({
          content:
            'Confirmation expired or the message could not be delivered. The recipient may have DMs disabled.',
          components: []
        }).catch(() => {});
      }

      return interaction.reply({
        content: 'Could not prepare or send that direct message.'
      }).catch(() => {});
    }
  }

  // ==========================================
  // /ANNOUNCEALL MODAL
  // ==========================================

  if (
    interaction.isModalSubmit() &&
    interaction.customId.startsWith('announceall_message_')
  ) {
    logOwnerCheck(interaction.user.id, 'announceall modal');

    if (!isOwner(interaction.user.id)) {
      return interaction.reply({
        content: 'You are not authorised.'
      });
    }

    const sessionId = interaction.customId.slice(
      'announceall_message_'.length
    );

    const session = pendingAnnouncements.get(sessionId);

    if (!session || session.ownerId !== interaction.user.id) {
      return interaction.reply({
        content: 'This announcement session has expired. Start `/announceall` again.'
      });
    }

    const message = interaction.fields.getTextInputValue('message');

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`announceall_confirm_${sessionId}`)
        .setLabel('Confirm and Send')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`announceall_cancel_${sessionId}`)
        .setLabel('Cancel')
        .setStyle(ButtonStyle.Danger)
    );

    const destinations = session.channels.map(destination => {
      const guild = client.guilds.cache.get(destination.guildId);
      const channel = guild?.channels.cache.get(destination.channelId);

      return guild && channel
        ? `• **${guild.name}** — #${channel.name}`
        : `• Server ${destination.guildId} — channel ${destination.channelId}`;
    }).join('\n');

    const preview = await interaction.reply({
      content:
        `**ANNOUNCEMENT PREVIEW**\n\n` +
        `**Destinations:**\n${destinations}\n\n` +
        `**Message:**\n${message}\n\n` +
        'Confirm to send this announcement to all selected destinations.',
      components: [row],
      fetchReply: true
    });

    try {
      const button = await preview.awaitMessageComponent({
        filter: i =>
          i.user.id === interaction.user.id &&
          (
            i.customId === `announceall_confirm_${sessionId}` ||
            i.customId === `announceall_cancel_${sessionId}`
          ),
        time: 60000
      });

      if (button.customId.startsWith('announceall_cancel_')) {
        pendingAnnouncements.delete(sessionId);

        return button.update({
          content: 'Announcement cancelled. Nothing was sent.',
          components: []
        });
      }

      const results = [];

      for (const destination of session.channels) {
        const guild = await client.guilds.fetch(destination.guildId)
          .catch(() => null);

        const channel = guild
          ? await guild.channels.fetch(destination.channelId).catch(() => null)
          : null;

        if (
          !guild ||
          !channel ||
          !channel.isTextBased() ||
          !channel.isSendable()
        ) {
          results.push(
            `❌ Could not send to server ${destination.guildId}.`
          );
          continue;
        }

        try {
          await channel.send({
            content: message,
            allowedMentions: { parse: [] }
          });

          results.push(
            `✅ **${guild.name}** — #${channel.name}`
          );

          await log(
            client,
            `ANNOUNCEALL: Sent by ${interaction.user.tag} to ${guild.name} / #${channel.name}.`
          );

        } catch (error) {
          console.error(
            `Announceall send failed in ${guild.name}:`,
            error
          );

          results.push(
            `❌ **${guild.name}** — #${channel.name}: Sending failed.`
          );
        }
      }

      pendingAnnouncements.delete(sessionId);

      return button.update({
        content:
          `**Announcement sending finished.**\n\n${results.join('\n')}`,
        components: []
      });

    } catch (error) {
      console.error('Announceall confirmation error:', error);
      pendingAnnouncements.delete(sessionId);

      return interaction.editReply({
        content: 'Confirmation expired or announcement processing failed.',
        components: []
      }).catch(() => {});
    }
  }

  // ==========================================
  // SLASH COMMANDS
  // ==========================================

  if (!interaction.isChatInputCommand()) return;

  logOwnerCheck(interaction.user.id, interaction.commandName);

  if (
    interaction.commandName !== 'clearwarns' &&
    !isOwner(interaction.user.id)
  ) {
    return interaction.reply({
      content: 'You are not authorised to use this bot command.',
      ephemeral: interaction.inGuild()
    }).catch(() => {});
  }

  try {
    const { commandName } = interaction;

    // ==========================================
    // /ACTIVATE
    // ==========================================

    if (commandName === 'activate') {
      const serverId = interaction.options.getString('server_id', true);

      if (!APPROVED_SERVER_IDS.includes(serverId)) {
        return interaction.reply({
          content: 'That server is not on the approved server list.',
          ephemeral: true
        });
      }

      const guild = await client.guilds.fetch(serverId).catch(() => null);

      if (!guild) {
        return interaction.reply({
          content: 'The bot is not connected to that server.',
          ephemeral: true
        });
      }

      setModerationActive(serverId, true);

      return interaction.reply({
        content: `✅ Automatic moderation is now **ON** for **${guild.name}**.`,
        ephemeral: true
      });
    }

    // ==========================================
    // /DEACTIVATE
    // ==========================================

    if (commandName === 'deactivate') {
      const serverId = interaction.options.getString('server_id', true);

      if (!APPROVED_SERVER_IDS.includes(serverId)) {
        return interaction.reply({
          content: 'That server is not on the approved server list.',
          ephemeral: true
        });
      }

      const guild = await client.guilds.fetch(serverId).catch(() => null);

      if (!guild) {
        return interaction.reply({
          content: 'The bot is not connected to that server.',
          ephemeral: true
        });
      }

      setModerationActive(serverId, false);

      return interaction.reply({
        content: `⏸️ Automatic moderation is now **OFF** for **${guild.name}**.`,
        ephemeral: true
      });
    }

    // ==========================================
    // /MODSETTINGS
    // ==========================================

    if (commandName === 'modsettings') {
      const serverId = interaction.options.getString('server_id', true);

      if (!APPROVED_SERVER_IDS.includes(serverId)) {
        return interaction.reply({
          content: 'That server is not on the approved server list.',
          ephemeral: true
        });
      }

      const guild = await client.guilds.fetch(serverId).catch(() => null);

      if (!guild) {
        return interaction.reply({
          content: 'The bot is not connected to that server.',
          ephemeral: true
        });
      }

      const featureNames = {
        massTagging: 'Mass tagging',
        linkFiltering: 'Link filtering',
        serverAdvertising: 'Server advertising',
        abusiveLanguage: 'Abusive language',
        autoWarnings: 'Automatic warnings',
        autoBan: 'Automatic ban after 3 warnings',
        autoMute: 'Severity-based automatic mute'
      };

      const settings = getModerationSettings(serverId);

      const menu = new StringSelectMenuBuilder()
        .setCustomId(`modsettings_feature_${interaction.id}`)
        .setPlaceholder('Select a moderation feature')
        .addOptions(
          Object.entries(featureNames).map(([key, name]) => ({
            label: name,
            value: key,
            description: `${settings.features[key] ? 'Currently ON' : 'Currently OFF'}`
          }))
        );

      const response = await interaction.reply({
        content:
          `**Moderation Settings — ${guild.name}**\n\n` +
          `Master moderation: **${settings.active ? 'ON' : 'OFF'}**\n\n` +
          'Select a feature to change its setting:',
        components: [
          new ActionRowBuilder().addComponents(menu)
        ],
        ephemeral: interaction.inGuild(),
        fetchReply: true
      });

      try {
        const selected = await response.awaitMessageComponent({
          filter: i =>
            i.user.id === interaction.user.id &&
            i.customId === `modsettings_feature_${interaction.id}`,
          time: 60000
        });

        const feature = selected.values[0];
        const current = getModerationSettings(serverId).features[feature];

        const buttons = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`modsettings_on_${interaction.id}`)
            .setLabel('Turn ON')
            .setStyle(ButtonStyle.Success)
            .setDisabled(current),
          new ButtonBuilder()
            .setCustomId(`modsettings_off_${interaction.id}`)
            .setLabel('Turn OFF')
            .setStyle(ButtonStyle.Danger)
            .setDisabled(!current)
        );

        await selected.update({
          content:
            `**${featureNames[feature]} — ${guild.name}**\n\n` +
            `Current setting: **${current ? 'ON' : 'OFF'}**\n\n` +
            'Choose the new setting:',
          components: [buttons]
        });

        const button = await response.awaitMessageComponent({
          filter: i =>
            i.user.id === interaction.user.id &&
            (
              i.customId === `modsettings_on_${interaction.id}` ||
              i.customId === `modsettings_off_${interaction.id}`
            ),
          time: 60000
        });

        const enabled = button.customId.includes('_on_');

        setFeatureEnabled(serverId, feature, enabled);

        return button.update({
          content:
            `✅ **${featureNames[feature]}** is now **${enabled ? 'ON' : 'OFF'}** for **${guild.name}**.`,
          components: []
        });

      } catch (error) {
        console.error('Modsettings selection error:', error);

        return interaction.editReply({
          content: 'Selection expired. Please run `/modsettings` again.',
          components: []
        }).catch(() => {});
      }
    }

    // ==========================================
    // /AICHANNELS
    // ==========================================

    if (commandName === 'aichannels') {
      const serverId = interaction.options.getString('server_id', true);

      if (!APPROVED_SERVER_IDS.includes(serverId)) {
        return interaction.reply({
          content: 'That server is not on the approved server list.',
          ephemeral: true
        });
      }

      const guild = await client.guilds.fetch(serverId).catch(() => null);

      if (!guild) {
        return interaction.reply({
          content: 'The bot is not connected to that server.',
          ephemeral: true
        });
      }

      const channels = await guild.channels.fetch();

      const textChannels = [...channels.values()]
        .filter(channel =>
          channel &&
          (
            channel.type === ChannelType.GuildText ||
            channel.type === ChannelType.GuildAnnouncement
          )
        )
        .sort((a, b) => a.name.localeCompare(b.name));

      if (!textChannels.length) {
        return interaction.reply({
          content: 'No text channels were found in that server.',
          ephemeral: true
        });
      }

      const PAGE_SIZE = 25;
      const totalPages = Math.ceil(textChannels.length / PAGE_SIZE);
      const currentChannels = getAiChannels(serverId);

      const selectedChannels = new Set(
        currentChannels.filter(id =>
          textChannels.some(channel => channel.id === id)
        )
      );

      let currentPage = 0;

      const allowedCustomIds = new Set([
        `aichannels_select_${interaction.id}`,
        `aichannels_prev_${interaction.id}`,
        `aichannels_next_${interaction.id}`,
        `aichannels_save_${interaction.id}`,
        `aichannels_disable_${interaction.id}`
      ]);

      const getPageChannels = () => {
        const start = currentPage * PAGE_SIZE;
        return textChannels.slice(start, start + PAGE_SIZE);
      };

      const buildContent = () => (
        `**AI Channel Settings — ${guild.name}**\n\n` +
        `Currently selected: **${selectedChannels.size} channel(s)**\n` +
        `Page: **${currentPage + 1}/${totalPages}**\n\n` +
        'Select the channels where the AI assistant is allowed to respond.\n' +
        'Your selections will be preserved when changing pages.'
      );

      const buildComponents = () => {
        const pageChannels = getPageChannels();

        const menu = new StringSelectMenuBuilder()
          .setCustomId(`aichannels_select_${interaction.id}`)
          .setPlaceholder('Select channels where AI can respond')
          .setMinValues(0)
          .setMaxValues(pageChannels.length)
          .addOptions(
            pageChannels.map(channel => ({
              label: `#${channel.name}`.slice(0, 100),
              value: channel.id,
              default: selectedChannels.has(channel.id)
            }))
          );

        const previousButton = new ButtonBuilder()
          .setCustomId(`aichannels_prev_${interaction.id}`)
          .setLabel('Previous Page')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(currentPage === 0);

        const nextButton = new ButtonBuilder()
          .setCustomId(`aichannels_next_${interaction.id}`)
          .setLabel('Next Page')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(currentPage >= totalPages - 1);

        const saveButton = new ButtonBuilder()
          .setCustomId(`aichannels_save_${interaction.id}`)
          .setLabel('Save Selection')
          .setStyle(ButtonStyle.Success);

        const disableButton = new ButtonBuilder()
          .setCustomId(`aichannels_disable_${interaction.id}`)
          .setLabel('Disable AI')
          .setStyle(ButtonStyle.Danger);

        return [
          new ActionRowBuilder().addComponents(menu),
          new ActionRowBuilder().addComponents(
            previousButton,
            nextButton,
            saveButton,
            disableButton
          )
        ];
      };

      const response = await interaction.reply({
        content: buildContent(),
        components: buildComponents(),
        ephemeral: interaction.inGuild(),
        fetchReply: true
      });

      try {
        while (true) {
          const selected = await response.awaitMessageComponent({
            filter: i =>
              i.user.id === interaction.user.id &&
              allowedCustomIds.has(i.customId),
            time: 120000
          });

          if (selected.customId === `aichannels_select_${interaction.id}`) {
            const pageChannelIds = getPageChannels().map(channel => channel.id);

            for (const id of pageChannelIds) {
              selectedChannels.delete(id);
            }

            for (const id of selected.values) {
              selectedChannels.add(id);
            }

            await selected.update({
              content: buildContent(),
              components: buildComponents()
            });

            continue;
          }

          if (selected.customId === `aichannels_prev_${interaction.id}`) {
            currentPage = Math.max(0, currentPage - 1);

            await selected.update({
              content: buildContent(),
              components: buildComponents()
            });

            continue;
          }

          if (selected.customId === `aichannels_next_${interaction.id}`) {
            currentPage = Math.min(totalPages - 1, currentPage + 1);

            await selected.update({
              content: buildContent(),
              components: buildComponents()
            });

            continue;
          }

          if (selected.customId === `aichannels_save_${interaction.id}`) {
            const savedChannels = textChannels
              .filter(channel => selectedChannels.has(channel.id))
              .map(channel => channel.id);

            setAiChannels(serverId, savedChannels);

            const selectedNames = textChannels
              .filter(channel => selectedChannels.has(channel.id))
              .map(channel => `• #${channel.name}`);

            let channelNames = selectedNames.join('\n');

            if (channelNames.length > 1400) {
              channelNames =
                selectedNames.slice(0, 40).join('\n') +
                `\n...and ${selectedNames.length - 40} more channel(s).`;
            }

            return selected.update({
              content:
                `✅ AI assistant channels updated for **${guild.name}**.\n\n` +
                `**Selected channels: ${savedChannels.length}**\n` +
                (channelNames || 'No channels selected.') +
                '\n\nAI will only respond in these selected channels.',
              components: []
            });
          }

          if (selected.customId === `aichannels_disable_${interaction.id}`) {
            setAiChannels(serverId, []);

            return selected.update({
              content: `⏸️ AI assistant is now **disabled** in **${guild.name}**.`,
              components: []
            });
          }
        }
      } catch (error) {
        console.error('AI channel selection error:', error);

        return interaction.editReply({
          content: 'Selection expired. Please run `/aichannels` again.',
          components: []
        }).catch(() => {});
      }
    }

    // ==========================================
    // /SETTINGS
    // ==========================================

    if (commandName === 'settings') {
      const serverId = interaction.options.getString('server_id', true);

      if (!APPROVED_SERVER_IDS.includes(serverId)) {
        return interaction.reply({
          content: 'This server is not approved.',
          ephemeral: true
        });
      }

      const guild = await client.guilds.fetch(serverId);
      const settings = getModerationSettings(serverId);
      const aiChannels = getAiChannels(serverId);

      const featureNames = {
        massTagging: 'Mass Tagging',
        linkFiltering: 'Link Filtering',
        serverAdvertising: 'Server Advertising',
        abusiveLanguage: 'Abusive Language',
        autoWarnings: 'Automatic Warnings',
        autoBan: 'Automatic Ban after 3 Warnings',
        autoMute: 'Severity-Based Automatic Mute'
      };

      const featureStatus = Object.entries(featureNames)
        .map(([key, name]) =>
          `${settings.features[key] ? '🟢' : '🔴'} ${name}`
        )
        .join('\n');

      const aiChannelNames = aiChannels.length
        ? aiChannels.map(id => {
            const channel = guild.channels.cache.get(id);
            return channel ? `#${channel.name}` : `Unknown channel (${id})`;
          }).join('\n')
        : 'Disabled — no AI channels selected';

      const message =
        `⚙️ **SERVER SETTINGS: ${guild.name}**\n\n` +
        `**Moderation:** ${settings.active ? '🟢 ON' : '🔴 OFF'}\n\n` +
        `**Moderation Features**\n${featureStatus}\n\n` +
        `**AI Channels**\n${aiChannelNames}`;

      return interaction.reply({
        content: message,
        ephemeral: true
      });
    }

    // ==========================================
    // /HELP
    // ==========================================

    if (commandName === 'help') {
      const helpMessage = `
🤖 **GRAND CC MANAGER — COMMANDS**

**General**
/help — Show this help message
/ping — Check bot response
/status — View moderation status across approved servers
/servers — List approved servers
/serverinfo — View server information

**Moderation Controls**
/activate — Enable moderation for a server
/deactivate — Disable moderation for a server
/modsettings — Configure moderation features
/settings — View a server's settings
/aichannels — Select channels where AI can respond

**Moderation Actions**
/kick — Kick a member
/ban — Ban a member
/mute — Timeout a member
/warn — Warn a member
/warnings — View member warnings
/clearwarns — Clear member warnings

**Communication**
/say — Send a message to a selected channel
/dm — Send a direct message
/announceall — Announce across approved servers

**Other**
/backup — Create a data backup

⚠️ Commands are restricted to authorised bot owners.
      `;

      return interaction.reply({
        content: helpMessage,
        ephemeral: true
      });
    }

    // ==========================================
    // /BACKUP
    // ==========================================

    if (commandName === 'backup') {
      try {
        const fs = require('node:fs');
        const path = require('node:path');
        const { AttachmentBuilder } = require('discord.js');

        const dataPath = path.resolve(config.dataDir);

        if (!fs.existsSync(dataPath)) {
          return interaction.reply({
            content: 'No data folder found. Nothing to back up.',
            ephemeral: true
          });
        }

        const files = fs.readdirSync(dataPath)
          .filter(file => file.endsWith('.json'));

        if (files.length === 0) {
          return interaction.reply({
            content: 'No JSON data files found to back up.',
            ephemeral: true
          });
        }

        const backupData = {};

        for (const file of files) {
          const filePath = path.join(dataPath, file);
          backupData[file] = JSON.parse(
            fs.readFileSync(filePath, 'utf8')
          );
        }

        const backup = {
          application: 'Grand CC Manager',
          createdAt: new Date().toISOString(),
          files: backupData
        };

        const buffer = Buffer.from(
          JSON.stringify(backup, null, 2),
          'utf8'
        );

        if (buffer.length > 8 * 1024 * 1024) {
          return interaction.reply({
            content: 'Backup is larger than 8 MB.',
            ephemeral: true
          });
        }

        const timestamp = new Date()
          .toISOString()
          .replace(/[:.]/g, '-');

        const attachment = new AttachmentBuilder(buffer, {
          name: `grand-cc-backup-${timestamp}.json`
        });

        return interaction.reply({
          content: '✅ **Grand CC Manager backup created successfully.**',
          files: [attachment],
          ephemeral: true
        });

      } catch (error) {
        console.error('[BACKUP ERROR]', error);

        return interaction.reply({
          content: '❌ Backup failed. Check the bot logs.',
          ephemeral: true
        });
      }
    }

    // ==========================================
    // /STATUS
    // ==========================================

    if (commandName === 'status') {
      const statusLines = await Promise.all(
        APPROVED_SERVER_IDS.map(async serverId => {
          let serverName = `Server ${serverId}`;

          try {
            const guild = await client.guilds.fetch(serverId);
            serverName = guild.name;
          } catch (error) {
            // Keep the server ID if the guild cannot be fetched.
          }

          const settings = getModerationSettings(serverId);

          return `${settings.active ? '🟢' : '🔴'} **${serverName}**\nModeration: ${settings.active ? 'ON' : 'OFF'}\n`;
        })
      );

      return interaction.reply({
        content: `📊 **GRAND CC MANAGER — MODERATION STATUS**\n\n${statusLines.join('\n')}`,
        ephemeral: true
      });
    }

    // ==========================================
    // /SERVERS
    // ==========================================

    if (commandName === 'servers') {
      const guilds = [...client.guilds.cache.values()];

      const serverList = guilds.length
        ? guilds.map((guild, index) =>
            `${index + 1}. **${guild.name}** — \`${guild.id}\``
          ).join('\n')
        : 'The bot is not connected to any servers.';

      return interaction.reply({
        content:
          `**Connected Servers (${guilds.length})**\n\n${serverList}`.slice(0, 1990),
        ephemeral: interaction.inGuild()
      });
    }

    // ==========================================
    // /SERVERINFO
    // ==========================================

    if (commandName === 'serverinfo') {
      const guilds = [...client.guilds.cache.values()];

      if (!guilds.length) {
        return interaction.reply({
          content: 'The bot is not connected to any servers.'
        });
      }

      const menu = new StringSelectMenuBuilder()
        .setCustomId('serverinfo_select')
        .setPlaceholder('Select a server')
        .addOptions(
          guilds.slice(0, 25).map(guild => ({
            label: guild.name.slice(0, 100),
            description: `Members: ${guild.memberCount || 'Unknown'}`,
            value: guild.id
          }))
        );

      const response = await interaction.reply({
        content: 'Select a server to view its information:',
        components: [
          new ActionRowBuilder().addComponents(menu)
        ],
        fetchReply: true
      });

      try {
        const selected = await response.awaitMessageComponent({
          filter: i =>
            i.user.id === interaction.user.id &&
            i.customId === 'serverinfo_select',
          time: 60000
        });

        const guild = await client.guilds.fetch(selected.values[0]);
        await guild.fetch();

        return selected.update({
          content:
            `**Server Information**\n\n` +
            `**Name:** ${guild.name}\n` +
            `**Server ID:** ${guild.id}\n` +
            `**Members:** ${guild.memberCount || 'Unknown'}\n` +
            `**Owner ID:** ${guild.ownerId}\n` +
            `**Created:** <t:${Math.floor(guild.createdTimestamp / 1000)}:F>`,
          components: []
        });

      } catch (error) {
        console.error('Serverinfo selection error:', error);

        return interaction.editReply({
          content: 'Server selection expired. Use `/serverinfo` again.',
          components: []
        }).catch(() => {});
      }
    }

    // ==========================================
    // /PING
    // ==========================================

    if (commandName === 'ping') {
      return interaction.reply({
        content: 'Grand CC Manager is online.',
        ephemeral: true
      });
    }

    // ==========================================
    // /SAY
    // ==========================================

    if (commandName === 'say') {
      const guilds = [...client.guilds.cache.values()];

      if (!guilds.length) {
        return interaction.reply({
          content: 'The bot is not connected to any servers.'
        });
      }

      const menu = new StringSelectMenuBuilder()
        .setCustomId('say_server_select')
        .setPlaceholder('Choose a server')
        .addOptions(
          guilds.slice(0, 25).map(guild => ({
            label: guild.name.slice(0, 100),
            value: guild.id
          }))
        );

      const response = await interaction.reply({
        content: 'Select the server where you want to send a message:',
        components: [
          new ActionRowBuilder().addComponents(menu)
        ],
        fetchReply: true
      });

      try {
        const selected = await response.awaitMessageComponent({
          filter: i =>
            i.user.id === interaction.user.id &&
            i.customId === 'say_server_select',
          time: 60000
        });

        const guild = await client.guilds.fetch(selected.values[0]);
        const channels = await guild.channels.fetch();

        const textChannels = [...channels.values()].filter(channel =>
          channel &&
          (
            channel.type === ChannelType.GuildText ||
            channel.type === ChannelType.GuildAnnouncement
          ) &&
          channel.isSendable()
        );

        if (!textChannels.length) {
          return selected.update({
            content: 'No sendable text channels were found.',
            components: []
          });
        }

        const channelMenu = new StringSelectMenuBuilder()
          .setCustomId('say_channel_select')
          .setPlaceholder('Choose a text channel')
          .addOptions(
            textChannels.slice(0, 25).map(channel => ({
              label: `#${channel.name}`.slice(0, 100),
              value: channel.id
            }))
          );

        await selected.update({
          content: `Server selected: **${guild.name}**\nNow select a channel:`,
          components: [
            new ActionRowBuilder().addComponents(channelMenu)
          ]
        });

        const channelResponse = await interaction.fetchReply();

        const channelSelected = await channelResponse.awaitMessageComponent({
          filter: i =>
            i.user.id === interaction.user.id &&
            i.customId === 'say_channel_select',
          time: 60000
        });

        const channel = await guild.channels.fetch(
          channelSelected.values[0]
        );

        const modal = new ModalBuilder()
          .setCustomId(`say_message_${guild.id}_${channel.id}`)
          .setTitle('Compose announcement');

        const messageInput = new TextInputBuilder()
          .setCustomId('message')
          .setLabel('Your announcement')
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(1900)
          .setRequired(true);

        modal.addComponents(
          new ActionRowBuilder().addComponents(messageInput)
        );

        return channelSelected.showModal(modal);

      } catch (error) {
        console.error('Say selection error:', error);

        return interaction.editReply({
          content: 'Selection expired or something went wrong. Please try `/say` again.',
          components: []
        }).catch(() => {});
      }
    }

    // ==========================================
    // /DM
    // ==========================================

    if (commandName === 'dm') {
      const guilds = [...client.guilds.cache.values()];

      if (!guilds.length) {
        return interaction.reply({
          content: 'The bot is not connected to any servers.'
        });
      }

      const menu = new StringSelectMenuBuilder()
        .setCustomId('dm_server_select')
        .setPlaceholder('Choose a server')
        .addOptions(
          guilds.slice(0, 25).map(guild => ({
            label: guild.name.slice(0, 100),
            value: guild.id
          }))
        );

      const response = await interaction.reply({
        content: 'Select the server whose member you want to message:',
        components: [
          new ActionRowBuilder().addComponents(menu)
        ],
        fetchReply: true
      });

      try {
        const selected = await response.awaitMessageComponent({
          filter: i =>
            i.user.id === interaction.user.id &&
            i.customId === 'dm_server_select',
          time: 60000
        });

        const guild = await client.guilds.fetch(selected.values[0]);
        const members = await guild.members.fetch();

        const memberMenu = new StringSelectMenuBuilder()
          .setCustomId(`dm_member_select_${guild.id}`)
          .setPlaceholder('Select a server member')
          .setMinValues(1)
          .setMaxValues(1)
          .addOptions(
            [...members.values()].slice(0, 25).map(member => ({
              label: member.user.username.slice(0, 100),
              description: member.user.bot ? 'Bot account' : 'Server member',
              value: member.id
            }))
          );

        await selected.update({
          content:
            `Server selected: **${guild.name}**\nSelect a member to message:`,
          components: [
            new ActionRowBuilder().addComponents(memberMenu)
          ]
        });

        const memberSelected = await response.awaitMessageComponent({
          filter: i =>
            i.user.id === interaction.user.id &&
            i.customId === `dm_member_select_${guild.id}`,
          time: 60000
        });

        const member = await guild.members.fetch(memberSelected.values[0])
          .catch(() => null);

        if (!member) {
          return memberSelected.update({
            content: 'That member could not be found in the selected server.',
            components: []
          });
        }

        const modal = new ModalBuilder()
          .setCustomId(`dm_message_${guild.id}_${member.id}`)
          .setTitle('Compose direct message');

        const messageInput = new TextInputBuilder()
          .setCustomId('message')
          .setLabel('Your message')
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(1900)
          .setRequired(true);

        modal.addComponents(
          new ActionRowBuilder().addComponents(messageInput)
        );

        return memberSelected.showModal(modal);

      } catch (error) {
        console.error('DM selection error:', error);

        return interaction.editReply({
          content: 'Selection expired. Please use `/dm` again.',
          components: []
        }).catch(() => {});
      }
    }

    // ==========================================
    // /ANNOUNCEALL
    // ==========================================

    if (commandName === 'announceall') {
      const guilds = APPROVED_SERVER_IDS
        .map(id => client.guilds.cache.get(id))
        .filter(Boolean);

      if (!guilds.length) {
        return interaction.reply({
          content: 'None of the six approved servers are currently connected.'
        });
      }

      const menu = new StringSelectMenuBuilder()
        .setCustomId('announceall_servers')
        .setPlaceholder('Select servers for your announcement')
        .setMinValues(1)
        .setMaxValues(guilds.length)
        .addOptions(
          guilds.map(guild => ({
            label: guild.name.slice(0, 100),
            value: guild.id
          }))
        );

      const response = await interaction.reply({
        content: 'Select one or more approved servers:',
        components: [
          new ActionRowBuilder().addComponents(menu)
        ],
        fetchReply: true
      });

      try {
        const selected = await response.awaitMessageComponent({
          filter: i =>
            i.user.id === interaction.user.id &&
            i.customId === 'announceall_servers',
          time: 60000
        });

        const selectedGuilds = selected.values
          .map(id => client.guilds.cache.get(id))
          .filter(Boolean);

        if (!selectedGuilds.length) {
          return selected.update({
            content: 'No valid servers were selected.',
            components: []
          });
        }

        const selectedChannels = [];

        for (let index = 0; index < selectedGuilds.length; index++) {
          const guild = selectedGuilds[index];
          const channels = await guild.channels.fetch();

          const textChannels = [...channels.values()].filter(channel =>
            channel &&
            (
              channel.type === ChannelType.GuildText ||
              channel.type === ChannelType.GuildAnnouncement
            ) &&
            channel.isSendable()
          );

          if (!textChannels.length) {
            return interaction.editReply({
              content: `No sendable text channels were found in **${guild.name}**.`,
              components: []
            });
          }

          const channelMenu = new StringSelectMenuBuilder()
            .setCustomId(`announceall_channel_${guild.id}`)
            .setPlaceholder(`Choose a channel in ${guild.name}`)
            .addOptions(
              textChannels.slice(0, 25).map(channel => ({
                label: `#${channel.name}`.slice(0, 100),
                value: channel.id
              }))
            );

          const channelRow = new ActionRowBuilder().addComponents(
            channelMenu
          );

          if (index === 0) {
            await selected.update({
              content:
                `Choose the destination channel in **${guild.name}**:`,
              components: [channelRow]
            });
          } else {
            await response.edit({
              content:
                `Choose the destination channel in **${guild.name}**:`,
              components: [channelRow]
            });
          }

          const channelSelected = await response.awaitMessageComponent({
            filter: i =>
              i.user.id === interaction.user.id &&
              i.customId === `announceall_channel_${guild.id}`,
            time: 60000
          });

          selectedChannels.push({
            guildId: guild.id,
            channelId: channelSelected.values[0]
          });

          if (index === selectedGuilds.length - 1) {
            const sessionId = interaction.id;

            pendingAnnouncements.set(sessionId, {
              ownerId: interaction.user.id,
              channels: selectedChannels
            });

            const modal = new ModalBuilder()
              .setCustomId(`announceall_message_${sessionId}`)
              .setTitle('Compose announcement');

            const messageInput = new TextInputBuilder()
              .setCustomId('message')
              .setLabel('Your announcement')
              .setStyle(TextInputStyle.Paragraph)
              .setMaxLength(1900)
              .setRequired(true);

            modal.addComponents(
              new ActionRowBuilder().addComponents(messageInput)
            );

            return channelSelected.showModal(modal);
          }

          await channelSelected.update({
            content:
              `Channel selected for **${guild.name}**.\n` +
              `Please wait for the next server's channel selection.`,
            components: []
          });
        }

      } catch (error) {
        console.error('Announceall selection error:', error);

        return interaction.editReply({
          content:
            'Server or channel selection expired, or something went wrong. Please try `/announceall` again.',
          components: []
        }).catch(() => {});
      }

      return;
    }

    // ==========================================
    // KICK / BAN / MUTE
    // ==========================================

    if (
      commandName === 'kick' ||
      commandName === 'ban' ||
      commandName === 'mute'
    ) {
      if (!interaction.inGuild()) {
        return interaction.reply({
          content: 'This command can only be used inside a server.'
        });
      }

      const user = interaction.options.getUser('member', true);
      const reason = interaction.options.getString('reason', true);
      const member = await interaction.guild.members.fetch(user.id);

      if (
        user.id === interaction.user.id ||
        user.id === client.user.id
      ) {
        return interaction.reply({
          content: 'You cannot moderate yourself or the bot.',
          ephemeral: true
        });
      }

      if (!member.moderatable) {
        return interaction.reply({
          content: 'I cannot moderate this member. Check my role position and permissions.',
          ephemeral: true
        });
      }

      let extra = '';
      let actionName = '';

      if (commandName === 'kick') {
        await member.kick(reason);
        actionName = 'Manual Kick';
      }

      if (commandName === 'ban') {
        await interaction.guild.members.ban(user.id, { reason });
        actionName = 'Manual Ban';
      }

      if (commandName === 'mute') {
        const minutes = interaction.options.getInteger('minutes', true);

        await member.timeout(minutes * 60 * 1000, reason);

        actionName = 'Mute';
        extra = `Duration: ${minutes} minute(s)`;
      }

      await logModerationAction(client, interaction.guild, {
        action: actionName,
        player: `${user.tag} (${user.id})`,
        moderator: `${interaction.user.tag} (${interaction.user.id})`,
        reason,
        extra
      });

      await log(
        client,
        `${commandName.toUpperCase()}: ${user.tag} (${user.id}) by ${interaction.user.tag}. Reason: ${reason}`
      );

      const actionPast =
        commandName === 'mute'
          ? 'timed out'
          : commandName === 'kick'
            ? 'kicked'
            : 'banned';

      return interaction.reply({
        content: `${user.tag} was ${actionPast} successfully. Reason: ${reason}`,
        ephemeral: true
      });
    }

    // ==========================================
    // /WARN
    // ==========================================

    if (commandName === 'warn') {
      if (!interaction.inGuild()) {
        return interaction.reply({
          content: 'This command can only be used inside a server.'
        });
      }

      const user = interaction.options.getUser('member', true);
      const reason = interaction.options.getString('reason', true);

      if (
        user.id === interaction.user.id ||
        user.id === client.user.id
      ) {
        return interaction.reply({
          content: 'You cannot warn yourself or the bot.',
          ephemeral: true
        });
      }

      const settings = getModerationSettings(interaction.guildId);

      const result = await issueWarning(
        interaction.guild,
        user,
        interaction.user.id,
        reason,
        client,
        interaction.channel,
        {
          autoBan: settings.features.autoBan,
          warningLimit: 3
        }
      );

      const total = result.warnings.length;

      if (result.banned) {
        return interaction.reply({
          content: `${user.tag} received their third warning and has been permanently banned.`,
          ephemeral: true
        });
      }

      if (result.banError) {
        return interaction.reply({
          content:
            `Warning ${total} recorded for ${user.tag}, but the automatic ban failed. Check the moderation logs. Error: ${result.banError}`,
          ephemeral: true
        });
      }

      return interaction.reply({
        content: `Warning ${total} recorded for ${user.tag}.`,
        ephemeral: true
      });
    }

    // ==========================================
    // /WARNINGS
    // ==========================================

    if (commandName === 'warnings') {
      if (!interaction.inGuild()) {
        return interaction.reply({
          content: 'This command can only be used inside a server.'
        });
      }

      const user = interaction.options.getUser('member', true);
      const warnings = getWarnings(interaction.guildId, user.id);

      const description = warnings.length
        ? warnings.slice(-10).map((w, i) =>
            `${i + 1}. ${w.reason} — ${w.createdAt}`
          ).join('\n')
        : 'No warnings recorded.';

      return interaction.reply({
        content: `Warnings for ${user.tag}:\n${description}`,
        ephemeral: true
      });
    }

    // ==========================================
    // /CLEARWARNS
    // ==========================================

    if (commandName === 'clearwarns') {
      if (!interaction.inGuild()) {
        return interaction.reply({
          content: 'This command can only be used inside a server.'
        });
      }

      if (!interaction.memberPermissions?.has('Administrator')) {
        return interaction.reply({
          content: 'You need Administrator permission to use this command.',
          ephemeral: true
        });
      }

      const user = interaction.options.getUser('member', true);

      if (
        user.id === interaction.user.id ||
        user.id === client.user.id
      ) {
        return interaction.reply({
          content: 'You cannot clear your own warnings or the bot’s warnings.',
          ephemeral: true
        });
      }

      const clearedCount = clearWarnings(
        interaction.guildId,
        user.id
      );

      await log(
        client,
        `WARNINGS CLEARED: ${user.tag} (${user.id}) by ${interaction.user.tag}. Previous warnings: ${clearedCount}.`
      );

      return interaction.reply({
        content:
          `Successfully cleared **${clearedCount}** warning(s) for ${user.tag}. Their warning count is now **0**.`,
        ephemeral: true
      });
    }

    return interaction.reply({
      content: 'This command is not implemented yet.',
      ephemeral: interaction.inGuild()
    });

  } catch (error) {
    console.error(
      `Command error (${interaction.commandName}):`,
      error
    );

    const response = {
      content: `Command failed: ${error.message}`,
      ephemeral: interaction.inGuild()
    };

    if (interaction.replied || interaction.deferred) {
      return interaction.followUp(response).catch(() => {});
    }

    return interaction.reply(response).catch(() => {});
  }
});

client.on(Events.Error, error => {
  console.error('Discord client error:', error);
});

client.login(config.token);

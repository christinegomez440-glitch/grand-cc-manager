const { handleAiMessage } = require('./services/aiChat');
const {
  Client,
  GatewayIntentBits,
  Events,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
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

if (config.ownerIds.length < 1 || config.ownerIds.some(id => !/^\d{17,20}$/.test(id))) {
  throw new Error('Set OWNER_IDS to one or more valid Discord user IDs in FadeHost environment variables.');
}
const pendingAnnouncements = new Map();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

client.once(Events.ClientReady, readyClient => {
  console.log(`Logged in as ${readyClient.user.tag}`);
  console.log(`Management command allowlist contains ${config.ownerIds.length} user(s).`);
});

client.on(Events.MessageCreate, message => {
  handleMessage(message).catch(error => console.error('Moderation error:', error));
});

client.on(Events.MessageCreate, message => {
  handleAiMessage(message).catch(error =>
    console.error('AI assistant error:', error)
  );
});

client.on(Events.InteractionCreate, async interaction => {
  
  // Handle /say announcement preview and confirmation
  if (interaction.isModalSubmit() &&
      interaction.customId.startsWith('say_message_')) {

    if (!config.ownerIds.includes(interaction.user.id)) {
      return interaction.reply({ content: 'You are not authorised.' });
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
      content: `**Announcement Preview**\n\n${message}\n\nDo you want to send this announcement?`,
      components: [row],
      fetchReply: true
    });

    try {
      const button = await preview.awaitMessageComponent({
        filter: i =>
          i.user.id === interaction.user.id &&
          (i.customId === `say_confirm_${interaction.user.id}` ||
           i.customId === `say_cancel_${interaction.user.id}`),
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

      if (!channel || !channel.isTextBased() || !channel.isSendable()) {
        return button.update({
          content: 'I cannot send messages to that channel.',
          components: []
        });
      }

      await channel.send({ content: message });

      return button.update({
        content: `Announcement successfully sent to **${guild.name}** — #${channel.name}.`,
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

  // Handle /dm message preview and confirmation
  if (
    interaction.isModalSubmit() &&
    interaction.customId.startsWith('dm_message_')
  ) {
    if (!config.ownerIds.includes(interaction.user.id)) {
      return interaction.reply({ content: 'You are not authorised.' });
    }

    const parts = interaction.customId.split('_');
    const guildId = parts[2];
    const userId = parts[3];
    const message = interaction.fields.getTextInputValue('message');

    const targetUser = await client.users.fetch(userId);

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
        `**Server:** ${guildId}\n` +
        `**Recipient:** ${targetUser.tag}\n\n` +
        `${message}\n\n` +
        `Do you want to send this message?`,
      components: [row],
      fetchReply: true
    });

    try {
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
        `DIRECT MESSAGE: Sent to ${targetUser.tag} (${targetUser.id}) by ${interaction.user.tag}. Server: ${guildId}`
      );

      return button.update({
        content: `Message successfully sent to **${targetUser.tag}**.`,
        components: []
      });

    } catch (error) {
      console.error('DM confirmation error:', error);

      return interaction.editReply({
        content: 'The message expired or could not be delivered. The recipient may have DMs disabled.',
        components: []
      }).catch(() => {});
    }
  }

  if (!interaction.isChatInputCommand()) return;

  // Only the IDs in OWNER_IDS may execute any management command.
  if (!config.ownerIds.includes(interaction.user.id)) {
    return interaction.reply({ content: 'You are not authorised to use this bot command.', ephemeral: true }).catch(() => {});
  }

  try {
    
const { commandName } = interaction;

    if (commandName === 'help') {
      return interaction.reply({
        content:
          '**Grand CC Manager — Owner Commands**\n\n' +
          '`/help` — View this command guide.\n' +
          '`/status` — Check bot status.\n' +
          '`/backup` — Create a data backup.\n' +
          '`/say` — Send a message to a selected channel.\n' +
          '`/dm` — Message a member from a selected server.\n' +
          '`/announceall` — Announce across selected approved servers.\n' +
          '`/schedule` — Schedule an announcement.\n' +
          '`/servers` — List connected servers.\n' +
          '`/serverinfo` — View server information.',
        ephemeral: interaction.inGuild()
      });
    }

    if (commandName === 'status') {
      const memory = process.memoryUsage();
      const uptime = Math.floor((client.uptime || 0) / 1000);
      const hours = Math.floor(uptime / 3600);
      const minutes = Math.floor((uptime % 3600) / 60);

      return interaction.reply({
        content:
          '**Grand CC Manager Status**\n\n' +
          `**Status:** ${client.isReady() ? 'Online' : 'Not ready'}\n` +
          `**Ping:** ${client.ws.ping} ms\n` +
          `**Uptime:** ${hours}h ${minutes}m\n` +
          `**Connected servers:** ${client.guilds.cache.size}\n` +
          `**Memory usage:** ${(memory.rss / 1024 / 1024).toFixed(1)} MB`,
        ephemeral: interaction.inGuild()
      });
    }

    if (commandName === 'servers') {
      const guilds = [...client.guilds.cache.values()];

      const serverList = guilds.length
        ? guilds.map((guild, index) =>
            `${index + 1}. **${guild.name}** — \`${guild.id}\``
          ).join('\n')
        : 'The bot is not connected to any servers.';

      return interaction.reply({
        content: `**Connected Servers (${guilds.length})**\n\n${serverList}`.slice(0, 1990),
        ephemeral: interaction.inGuild()
      });
    }

    if (commandName === 'say') {
      
    
    if (commandName === 'announceall') {
      const approvedServerIds = [
        '1483485130981900389',
        '1530131306678059111',
        '1433841515997692068',
        '1280539095432691722',
        '1336374528934285504'
      ];

      const guilds = approvedServerIds
        .map(id => client.guilds.cache.get(id))
        .filter(Boolean);

      if (!guilds.length) {
        return interaction.reply({
          content: 'None of the five approved servers are currently connected.'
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
        components: [new ActionRowBuilder().addComponents(menu)],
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

        const selectedChannels = [];

        for (const guild of selectedGuilds) {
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
            throw new Error(`No sendable text channels in ${guild.name}`);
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

          await selected.update({
            content: `Choose the destination channel in **${guild.name}**:`,
            components: [
              new ActionRowBuilder().addComponents(channelMenu)
            ]
          });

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

          await channelSelected.deferUpdate();
        }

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

        await channelSelected.showModal(modal);

      } catch (error) {
        console.error('Announceall selection error:', error);

        await interaction.editReply({
          content: 'Server or channel selection expired, or no suitable channel was found. Please try `/announceall` again.',
          components: []
        }).catch(() => {});
      }

      return;
    }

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

      const row = new ActionRowBuilder().addComponents(menu);

      const response = await interaction.reply({
        content: 'Select the server whose member you want to message:',
        components: [row],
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

        const memberMenu = new UserSelectMenuBuilder()
          .setCustomId(`dm_member_select_${guild.id}`)
          .setPlaceholder('Select a server member')
          .setMinValues(1)
          .setMaxValues(1);

        const memberRow = new ActionRowBuilder().addComponents(memberMenu);

        await selected.update({
          content: `Server selected: **${guild.name}**\nSelect a member to message:`,
          components: [memberRow]
        });
        
        const memberSelected = await response.awaitMessageComponent({
          filter: i =>
            i.user.id === interaction.user.id &&
            i.customId === `dm_member_select_${guild.id}`,
          time: 60000
        });

        const targetUser = memberSelected.users.first();

        const member = await guild.members.fetch(targetUser.id).catch(() => null);

        if (!member) {
          return memberSelected.update({
            content: 'That user is not a member of the selected server.',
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

        await memberSelected.showModal(modal);

        await selected.update({
          content: `Selected server: **${guild.name}**. Next, we'll choose a member.`,
          components: []
        });

      } catch (error) {
        console.error('DM server selection error:', error);
        await interaction.editReply({
          content: 'Selection expired. Please use `/dm` again.',
          components: []
        }).catch(() => {});
      }

      return;
    }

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

      const row = new ActionRowBuilder().addComponents(menu);

      const response = await interaction.reply({
        content: 'Select the server where you want to send a message:',
        components: [row],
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
          channel.type === ChannelType.GuildText
        );

        if (!textChannels.length) {
          return selected.update({
            content: 'No text channels were found in that server.',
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
          components: [new ActionRowBuilder().addComponents(channelMenu)]
        });

        const channelResponse = await interaction.fetchReply();

        const channelSelected = await channelResponse.awaitMessageComponent({
          filter: i =>
            i.user.id === interaction.user.id &&
            i.customId === 'say_channel_select',
          time: 60000
        });

        const channel = await guild.channels.fetch(channelSelected.values[0]);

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

        await channelSelected.showModal(modal);

      } catch (error) {
        console.error('Say command selection error:', error);
        await interaction.editReply({
          content: 'Selection expired or something went wrong. Please try `/say` again.',
          components: []
        }).catch(() => {});
      }

      return;
    }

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

      const row = new ActionRowBuilder().addComponents(menu);

      const response = await interaction.reply({
        content: 'Select a server to view its information:',
        components: [row],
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

        await selected.update({
          content:
            `**Server Information**\n\n` +
            `**Name:** ${guild.name}\n` +
            `**Server ID:** ${guild.id}\n` +
            `**Members:** ${guild.memberCount || 'Unknown'}\n` +
            `**Owner ID:** ${guild.ownerId}\n` +
            `**Created:** <t:${Math.floor(guild.createdTimestamp / 1000)}:F>`,
          components: []
        });
      } catch {
        await interaction.editReply({
          content: 'Server selection expired. Use `/serverinfo` again.',
          components: []
        }).catch(() => {});
      }

      return;
    }

    if (commandName === 'ping') {
      return interaction.reply({ content: 'Grand CC Manager is online.', ephemeral: true });
    }

    if (commandName === 'kick' || commandName === 'ban' || commandName === 'mute') {
      const user = interaction.options.getUser('member', true);
      const reason = interaction.options.getString('reason', true);
      const member = await interaction.guild.members.fetch(user.id);

      if (user.id === interaction.user.id || user.id === client.user.id) {
        return interaction.reply({ content: 'You cannot moderate yourself or the bot.', ephemeral: true });
      }
      if (!member.moderatable && commandName !== 'kick' && commandName !== 'ban') {
        return interaction.reply({ content: 'I cannot moderate this member. Check my role position and permissions.', ephemeral: true });
      }

      if (commandName === 'kick') await member.kick(reason);
      if (commandName === 'ban') await interaction.guild.members.ban(user.id, { reason });
      if (commandName === 'mute') {
        const minutes = interaction.options.getInteger('minutes', true);
        if (!member.moderatable) return interaction.reply({ content: 'I cannot timeout this member. Check my role position and permissions.', ephemeral: true });
        await member.timeout(minutes * 60 * 1000, reason);
      }
      await log(client, `${commandName.toUpperCase()}: ${user.tag} (${user.id}) by ${interaction.user.tag}. Reason: ${reason}`);
      const actionPast = commandName === 'mute' ? 'timed out' : (commandName === 'kick' ? 'kicked' : 'banned');
      return interaction.reply({ content: `${user.tag} was ${actionPast} successfully. Reason: ${reason}`, ephemeral: true });
    }

    if (commandName === 'warn') {
      const user = interaction.options.getUser('member', true);
      const reason = interaction.options.getString('reason', true);

  if (user.id === interaction.user.id || user.id === client.user.id) {
    return interaction.reply({
      content: 'You cannot warn yourself or the bot.',
      ephemeral: true
    });
  }

  const result = await issueWarning(
    interaction.guild,
    user,
    interaction.user.id,
    reason,
    client,
    interaction.channel
  );

  const total = result.warnings.length;

  await log(
    client,
    `WARNING: ${user.tag} (${user.id}) by ${interaction.user.tag}. Reason: ${reason}. Total: ${total}`
  );

  if (result.banned) {
    return interaction.reply({
      content: `${user.tag} received their third warning and has been permanently banned.`,
      ephemeral: true
    });
  }

  if (result.banError) {
    return interaction.reply({
      content: `Warning ${total} recorded for ${user.tag}, but the automatic ban failed. Check the moderation logs. Error: ${result.banError}`,
      ephemeral: true
    });
  }

  return interaction.reply({
    content: `Warning ${total} of 3 issued to ${user.tag}.`,
    ephemeral: true
  });
}


    if (commandName === 'warnings') {
      const user = interaction.options.getUser('member', true);
      const warnings = getWarnings(interaction.guildId, user.id);
      const description = warnings.length
        ? warnings.slice(-10).map((w, i) => `${i + 1}. ${w.reason} — ${w.createdAt}`).join('\n')
        : 'No warnings recorded.';
      return interaction.reply({ content: `Warnings for ${user.tag}:\n${description}`, ephemeral: true });
    }

    if (commandName === 'clearwarns') {
  const user = interaction.options.getUser('member', true);

  if (user.id === interaction.user.id || user.id === client.user.id) {
    return interaction.reply({
      content: 'You cannot clear your own warnings or the bot’s warnings.',
      ephemeral: true
    });
  }

  const clearedCount = clearWarnings(interaction.guildId, user.id);

  await log(
    client,
    `WARNINGS CLEARED: ${user.tag} (${user.id}) by ${interaction.user.tag}. Previous warnings: ${clearedCount}.`
  );

  return interaction.reply({
    content: `Successfully cleared **${clearedCount}** warning(s) for ${user.tag}. Their warning count is now **0/3**.`,
    ephemeral: true
  });
}
    
    if (commandName === 'broadcast') {
  const message = interaction.options.getString('message', true);
  let channel;

  if (interaction.inGuild()) {
    channel = interaction.options.getChannel('channel');

    if (!channel) {
      return interaction.reply({
        content: 'Please select a destination channel.',
        ephemeral: true
      });
    }
  } else {
    const serverId = interaction.options.getString('server_id');
    const channelId = interaction.options.getString('channel_id');

    if (!serverId || !channelId) {
      return interaction.reply({
        content: 'Please provide both the destination server ID and channel ID.',
        ephemeral: true
      });
    }

    const guild = await client.guilds.fetch(serverId).catch(() => null);

    if (!guild) {
      return interaction.reply({
        content: 'I could not find that server. Check the server ID and make sure the bot is installed there.',
        ephemeral: true
      });
    }

    channel = await guild.channels.fetch(channelId).catch(() => null);

    if (!channel || channel.guildId !== guild.id) {
      return interaction.reply({
        content: 'I could not find that channel in the selected server.',
        ephemeral: true
      });
    }
  }

  if (!channel.isTextBased() || typeof channel.send !== 'function') {
    return interaction.reply({
      content: 'Choose a valid text channel.',
      ephemeral: true
    });
  }

  await channel.send({ content: message });

  return interaction.reply({
    content: `Broadcast successfully sent to #${channel.name}.`,
    ephemeral: true
  });
}

    
    return interaction.reply({
      content: 'This command is not implemented yet.',
      ephemeral: true
    });

  } catch (error) {
    console.error(`Command error (${interaction.commandName}):`, error);

    const response = {
      content: `Command failed: ${error.message}`,
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      return interaction.followUp(response).catch(() => {});
    }

    return interaction.reply(response).catch(() => {});
  }
});

client.on(Events.Error, error => console.error('Discord client error:', error));
client.login(config.token);

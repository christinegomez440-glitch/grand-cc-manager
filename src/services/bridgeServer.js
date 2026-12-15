
const http = require('http');
const crypto = require('crypto');
const { ChannelType, PermissionFlagsBits } = require('discord.js');

const APPROVED_SERVER_IDS = [
  '1280539095432691722', // Server 1
  '1337687788853788733', // Server 3
  '1387829770410004640', // Server 4
  '1388642614634352750', // Server 6
  '1483485130981900389', // Server Test
  '1530131306678059111'  // Server Seniors
];

function startBridge(client) {
  const secret = process.env.BRIDGE_SECRET;
  const port = Number(process.env.PORT || 8080);

  if (!secret || secret.length < 32) {
    throw new Error('BRIDGE_SECRET must contain at least 32 characters.');
  }

  const rateLimits = new Map();

  function authenticate(req) {
    const auth = req.headers.authorization || '';
    const supplied = auth.startsWith('Bearer ')
      ? auth.slice(7)
      : '';

    const a = Buffer.from(supplied);
    const b = Buffer.from(secret);

    return a.length === b.length &&
      crypto.timingSafeEqual(a, b);
  }

  function sendJson(res, status, data) {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify(data));
  }

  function rateLimited(req) {
    const ip = req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const entry = rateLimits.get(ip);

    if (!entry || now - entry.start > 60000) {
      rateLimits.set(ip, { start: now, count: 1 });
      return false;
    }

    entry.count++;
    return entry.count > 30;
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let body = '';

      req.on('data', chunk => {
        body += chunk;

        if (body.length > 8192) {
          reject(new Error('Request body too large.'));
          req.destroy();
        }
      });

      req.on('end', () => {
        try {
          resolve(JSON.parse(body || '{}'));
        } catch {
          reject(new Error('Invalid JSON.'));
        }
      });

      req.on('error', reject);
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (rateLimited(req)) {
        return sendJson(res, 429, {
          error: 'Too many requests.'
        });
      }

      if (!authenticate(req)) {
        return sendJson(res, 401, {
          error: 'Unauthorised.'
        });
      }

      const url = new URL(req.url, 'http://localhost');

      if (req.method === 'GET' &&
          url.pathname === '/bridge/status') {
        return sendJson(res, 200, {
          online: client.isReady(),
          bot: client.user?.tag || null
        });
      }

      if (req.method === 'GET' &&
          url.pathname === '/bridge/servers') {
        const servers = APPROVED_SERVER_IDS
          .map(id => client.guilds.cache.get(id))
          .filter(Boolean)
          .map(guild => ({
            id: guild.id,
            name: guild.name
          }));

        return sendJson(res, 200, { servers });
      }

      if (req.method === 'GET' &&
          url.pathname === '/bridge/channels') {
        const guildId = url.searchParams.get('guildId');

        if (!APPROVED_SERVER_IDS.includes(guildId)) {
          return sendJson(res, 403, {
            error: 'Server not approved.'
          });
        }

        const guild = client.guilds.cache.get(guildId);

        if (!guild) {
          return sendJson(res, 404, {
            error: 'Server not found.'
          });
        }

        const channels = guild.channels.cache
          .filter(channel =>
            [
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement
            ].includes(channel.type)
          )
          .filter(channel => {
            const permissions = channel.permissionsFor(client.user);

            return permissions?.has(
              PermissionFlagsBits.SendMessages
            );
          })
          .map(channel => ({
            id: channel.id,
            name: channel.name
          }));

        return sendJson(res, 200, { channels });
      }

      // Search members in an approved server.
      if (req.method === 'GET' &&
          url.pathname === '/bridge/members') {
        const guildId = url.searchParams.get('guildId');
        const query = (url.searchParams.get('query') || '').trim();

        if (!APPROVED_SERVER_IDS.includes(guildId)) {
          return sendJson(res, 403, {
            error: 'Server not approved.'
          });
        }

        if (query.length < 2 || query.length > 32) {
          return sendJson(res, 400, {
            error: 'Search must be between 2 and 32 characters.'
          });
        }

        const guild = client.guilds.cache.get(guildId);

        if (!guild) {
          return sendJson(res, 404, {
            error: 'Server not found.'
          });
        }

        const members = await guild.members.fetch({
          query,
          limit: 20
        });

        const results = members
          .filter(member => !member.user.bot)
          .map(member => ({
            id: member.id,
            username: member.user.username,
            displayName: member.displayName,
            tag: member.user.tag
          }));

        return sendJson(res, 200, {
          members: results
        });
      }

      // Send a DM to a member of the selected approved server.
      if (req.method === 'POST' &&
          url.pathname === '/bridge/dm') {
        const { guildId, userId, content } = await readBody(req);

        if (!APPROVED_SERVER_IDS.includes(guildId)) {
          return sendJson(res, 403, {
            error: 'Server not approved.'
          });
        }

        if (
          typeof userId !== 'string' ||
          typeof content !== 'string' ||
          !content.trim() ||
          content.length > 2000
        ) {
          return sendJson(res, 400, {
            error: 'Invalid user or message.'
          });
        }

        const guild = client.guilds.cache.get(guildId);

        if (!guild) {
          return sendJson(res, 404, {
            error: 'Server not found.'
          });
        }

        let member;

        try {
          member = await guild.members.fetch(userId);
        } catch {
          return sendJson(res, 404, {
            error: 'That user is not a member of this server.'
          });
        }

        if (!member || member.user.bot) {
          return sendJson(res, 400, {
            error: 'Cannot DM this user.'
          });
        }

        if (member.id === client.user.id) {
          return sendJson(res, 400, {
            error: 'The bot cannot DM itself.'
          });
        }

        try {
          await member.user.send({
            content: content.trim(),
            allowedMentions: { parse: [] }
          });
        } catch (error) {
          if (error.code === 50007) {
            return sendJson(res, 403, {
              error: 'This member does not allow direct messages from the bot.'
            });
          }

          throw error;
        }

        return sendJson(res, 200, {
          success: true,
          userId: member.id,
          username: member.user.tag,
          serverId: guild.id
        });
      }

      if (req.method === 'POST' &&
          url.pathname === '/bridge/send') {
        const { guildId, channelId, content } = await readBody(req);

        if (!APPROVED_SERVER_IDS.includes(guildId)) {
          return sendJson(res, 403, {
            error: 'Server not approved.'
          });
        }

        if (
          typeof channelId !== 'string' ||
          typeof content !== 'string' ||
          !content.trim() ||
          content.length > 2000
        ) {
          return sendJson(res, 400, {
            error: 'Invalid channel or message.'
          });
        }

        const guild = client.guilds.cache.get(guildId);
        const channel = guild?.channels.cache.get(channelId);

        if (
          !channel ||
          channel.guildId !== guildId ||
          ![
            ChannelType.GuildText,
            ChannelType.GuildAnnouncement
          ].includes(channel.type)
        ) {
          return sendJson(res, 404, {
            error: 'Channel not found.'
          });
        }

        const permissions = channel.permissionsFor(client.user);

        if (!permissions?.has(
          PermissionFlagsBits.SendMessages
        )) {
          return sendJson(res, 403, {
            error: 'Bot cannot send messages in this channel.'
          });
        }

        const message = await channel.send({
          content: content.trim(),
          allowedMentions: { parse: [] }
        });

        return sendJson(res, 200, {
          success: true,
          messageId: message.id,
          channelId: channel.id,
          serverId: guild.id
        });
      }

      return sendJson(res, 404, {
        error: 'Endpoint not found.'
      });

    } catch (error) {
      console.error('[BRIDGE] Request failed:', error.message);

      if (!res.headersSent) {
        sendJson(res, 500, {
          error: 'Internal server error.'
        });
      }
    }
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`[BRIDGE] Listening on port ${port}`);
  });

  return server;
}

module.exports = { startBridge };

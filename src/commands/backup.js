const { exportBackup } = require('../backup.js');
const { restoreBackup } = require('../restore.js');

async function handleInteraction(interaction) {
    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === 'backup') {
        const sub = interaction.options.getSubcommand();
        if (sub === 'export') {
            const guildId = interaction.guildId;
            if (!guildId) {
                await interaction.reply({ content: "must be in guild", ephemeral: true });
                return;
            }
            await interaction.deferReply();
            try {
                const buffer = await exportBackup(interaction.client, guildId);
                const filename = `backup-${guildId}.json`;
                
                await interaction.followUp({
                    content: 'Guild backup generated',
                    files: [{ attachment: buffer, name: filename }]
                });
            } catch (e) {
                await interaction.followUp({
                    content: `Export failed: ${e.message}`,
                    ephemeral: true
                });
            }
        } else if (sub === 'restore') {
            const guildId = interaction.guildId;
            if (!guildId) {
                await interaction.reply({ content: "must be in guild", ephemeral: true });
                return;
            }
            await interaction.deferReply();
            
            const guild = await interaction.client.guilds.fetch(guildId).catch(() => null);
            if (!guild) {
                await interaction.followUp({ content: 'fetch guild failed', ephemeral: true });
                return;
            }

            const ownerId = guild.ownerId;
            const author = interaction.user;
            const isOwner = author.id === ownerId;
            const isAdmin = interaction.member && interaction.member.permissions.has('Administrator');

            if (!isOwner && !isAdmin) {
                await interaction.followUp({
                    content: 'Only the guild owner or an administrator can restore backups.',
                    ephemeral: true
                });
                return;
            }

            const channelId = interaction.channelId;
            const channel = interaction.client.channels.cache.get(channelId) || await interaction.client.channels.fetch(channelId);
            
            let messages;
            try {
                messages = await channel.messages.fetch({ limit: 10 });
            } catch (e) {
                await interaction.followUp({ content: `Failed to fetch recent messages: ${e.message}`, ephemeral: true });
                return;
            }

            let attachment = null;
            for (const [id, msg] of messages) {
                const att = msg.attachments.find(a => a.name.endsWith('.json'));
                if (att) {
                    attachment = att;
                    break;
                }
            }

            if (!attachment) {
                await interaction.followUp({
                    content: 'No recent .json attachment found in channel. Please upload the backup file and run the command again.',
                    ephemeral: true
                });
                return;
            }

            const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));
            
            let buffer;
            try {
                const res = await fetch(attachment.url);
                buffer = await res.buffer();
            } catch (e) {
                await interaction.followUp({ content: `Failed fetching attachment: ${e.message}`, ephemeral: true });
                return;
            }

            await interaction.followUp({ content: 'Restoring backup — this will create roles and channels. Proceeding...', ephemeral: true });

            try {
                await restoreBackup(interaction.client, guildId, buffer, channel);
                await interaction.followUp({ content: 'Restore completed (best-effort).' });
            } catch (e) {
                await interaction.followUp({ content: `Restore failed: ${e.message}`, ephemeral: true });
            }
        }
    }
}

module.exports = { handleInteraction };

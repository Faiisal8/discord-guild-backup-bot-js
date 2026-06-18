require('dotenv').config();
const { Client, GatewayIntentBits, ApplicationCommandOptionType } = require('discord.js');
const { handleInteraction } = require('./commands/backup.js');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildVoiceStates
    ]
});

client.once('ready', async () => {
    try {
        await client.application.commands.create({
            name: 'backup',
            description: 'Backup operations',
            options: [
                {
                    name: 'export',
                    description: 'Export guild backup',
                    type: ApplicationCommandOptionType.Subcommand
                },
                {
                    name: 'restore',
                    description: 'Restore from backup (attach JSON)',
                    type: ApplicationCommandOptionType.Subcommand
                }
            ]
        });
        console.log(`${client.user.username} is connected!`);
    } catch (error) {
        console.error('Failed to create global application command:', error);
    }
});

client.on('interactionCreate', async (interaction) => {
    await handleInteraction(interaction);
});

const token = process.env.DISCORD_TOKEN;
if (!token) {
    console.error("DISCORD_TOKEN not found in environment variables.");
    process.exit(1);
}

client.login(token).catch(error => {
    console.error(`Client error: ${error}`);
});

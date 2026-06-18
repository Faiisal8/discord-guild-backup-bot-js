const { ChannelType } = require('discord.js');

async function exportBackup(client, guildId) {
    const guild = await client.guilds.fetch(guildId).catch(() => {
        throw new Error("fetch guild");
    });

    const fetchedRoles = await guild.roles.fetch();
    const roles = [];
    
    for (const [id, role] of fetchedRoles) {
        roles.push({
            id: role.id,
            name: role.name,
            color: role.color,
            permissions: role.permissions.bitfield.toString(),
            hoist: role.hoist,
            mentionable: role.mentionable,
            position: role.position,
            is_everyone: role.id === guild.id
        });
    }
    roles.sort((a, b) => a.position - b.position);

    const fetchedChannels = await guild.channels.fetch().catch(() => {
        throw new Error("fetch channels");
    });

    const categories = [];
    const channels = [];

    for (const [id, ch] of fetchedChannels) {
        if (!ch) continue;
        
        const overwrites = [];
        for (const [owId, ow] of ch.permissionOverwrites.cache) {
            let kindStr = "unknown";
            if (ow.type === 0) kindStr = "role";
            else if (ow.type === 1) kindStr = "member";
            
            overwrites.push({
                id: ow.id,
                allow: ow.allow.bitfield.toString(),
                deny: ow.deny.bitfield.toString(),
                kind: kindStr
            });
        }

        if (ch.type === ChannelType.GuildCategory) {
            categories.push({
                id: ch.id,
                name: ch.name,
                position: ch.position,
                permission_overwrites: overwrites
            });
        } else {
            let kindStr = "text";
            if (ch.type === ChannelType.GuildVoice) kindStr = "voice";
            else if (ch.type === ChannelType.GuildForum) kindStr = "forum";
            else if (ch.type === ChannelType.GuildAnnouncement) kindStr = "news";
            else if (ch.type === ChannelType.GuildStageVoice) kindStr = "stage";

            channels.push({
                id: ch.id,
                name: ch.name,
                kind: kindStr,
                position: ch.position,
                parent_id: ch.parentId,
                permission_overwrites: overwrites
            });
        }
    }

    categories.sort((a, b) => a.position - b.position);
    channels.sort((a, b) => a.position - b.position);

    const backup = {
        schema_version: 1,
        roles,
        categories,
        channels
    };

    let finalJsonStr = JSON.stringify(backup, null, 2);
    finalJsonStr = finalJsonStr.replace(/"(id|permissions|allow|deny|parent_id)":\s*"(\d+)"/g, '"$1": $2');

    return Buffer.from(finalJsonStr);
}

module.exports = { exportBackup };

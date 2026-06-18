const { ChannelType, PermissionFlagsBits, PermissionsBitField } = require('discord.js');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function restoreBackup(client, guildId, data, notifyChannel) {
    const jsonString = data.toString('utf-8');
    const safeJsonString = jsonString.replace(/:\s*(\d{15,})\b/g, ':"$1"');
    const backup = JSON.parse(safeJsonString);

    const roleMap = new Map();

    console.log(`restore: starting for guild ${guildId}`);
    if (notifyChannel) {
        await notifyChannel.send("Restore started: creating roles...").catch(() => {});
    }

    const guild = await client.guilds.fetch(guildId).catch(() => {
        throw new Error("fetch guild info");
    });
    
    const botMember = await guild.members.fetch(client.user.id).catch(() => {
        throw new Error("get bot member");
    });
    
    let botHighestPos = -Infinity;
    for (const [id, role] of botMember.roles.cache) {
        if (role.position > botHighestPos) {
            botHighestPos = role.position;
        }
    }
    console.log(`bot highest role position: ${botHighestPos}`);

    for (const r of backup.roles) {
        if (r.is_everyone) {
            roleMap.set(r.id.toString(), guild.id);
            continue;
        }
        let createdId = null;
        let lastErr = null;
        for (let attempt = 1; attempt <= 4; attempt++) {
            try {
                const role = await guild.roles.create({
                    name: r.name,
                    color: r.color,
                    permissions: BigInt(r.permissions),
                    hoist: r.hoist,
                    mentionable: r.mentionable
                });
                createdId = role.id;
                break;
            } catch (e) {
                lastErr = e;
                console.error(`restore: create_role '${r.name}' failed attempt ${attempt}:`, e);
                await sleep(400 * attempt);
            }
        }
        if (createdId) {
            roleMap.set(r.id.toString(), createdId);
        } else {
            throw lastErr;
        }
        await sleep(300);
    }

    if (notifyChannel) {
        await notifyChannel.send(`Created ${backup.roles.length} roles`).catch(() => {});
    }

    let botHighestPosAfterRoles = -Infinity;
    const refreshedBotMember = await guild.members.fetch(client.user.id);
    for (const [id, role] of refreshedBotMember.roles.cache) {
        if (role.position > botHighestPosAfterRoles) {
            botHighestPosAfterRoles = role.position;
        }
    }
    botHighestPos = botHighestPosAfterRoles;
    console.log(`bot highest role position: ${botHighestPos}`);

    const categoryMap = new Map();
    if (notifyChannel) {
        await notifyChannel.send("Creating categories...").catch(() => {});
    }

    for (const cat of backup.categories) {
        let createdId = null;
        let lastErr = null;
        for (let attempt = 1; attempt <= 4; attempt++) {
            try {
                const ch = await guild.channels.create({
                    name: cat.name,
                    type: ChannelType.GuildCategory
                });
                createdId = ch.id;
                break;
            } catch (e) {
                lastErr = e;
                console.error(`restore: create_category '${cat.name}' failed attempt ${attempt}:`, e);
                await sleep(400 * attempt);
            }
        }
        if (createdId) {
            categoryMap.set(cat.id.toString(), createdId);
        } else {
            throw lastErr;
        }
        await sleep(300);
    }

    if (notifyChannel) {
        await notifyChannel.send(`Created ${backup.categories.length} categories`).catch(() => {});
    }

    const channelMap = new Map();
    if (notifyChannel) {
        await notifyChannel.send("Creating channels...").catch(() => {});
    }

    for (const ch of backup.channels) {
        let type = ChannelType.GuildText;
        if (ch.kind === "voice") type = ChannelType.GuildVoice;

        const parent = ch.parent_id ? categoryMap.get(ch.parent_id.toString()) : null;

        let createdId = null;
        let lastErr = null;
        for (let attempt = 1; attempt <= 4; attempt++) {
            try {
                const chObj = await guild.channels.create({
                    name: ch.name,
                    type: type,
                    parent: parent || undefined
                });
                createdId = chObj.id;
                break;
            } catch (e) {
                lastErr = e;
                console.error(`restore: create_channel '${ch.name}' failed attempt ${attempt}:`, e);
                await sleep(450 * attempt);
            }
        }
        if (createdId) {
            channelMap.set(ch.id.toString(), createdId);
        } else {
            throw lastErr;
        }
        await sleep(300);
    }

    if (notifyChannel) {
        await notifyChannel.send(`Created ${backup.channels.length} channels`).catch(() => {});
    }

    if (notifyChannel) {
        await notifyChannel.send("Applying permission overwrites...").catch(() => {});
    }

    const failures = [];

    const guildRoles = await guild.roles.fetch();

    async function applyOverwrites(backupItems, isCategory) {
        for (const item of backupItems) {
            const newId = isCategory ? categoryMap.get(item.id.toString()) : channelMap.get(item.id.toString());
            if (newId) {
                const channel = guild.channels.cache.get(newId);
                if (!channel) continue;

                for (const ow of item.permission_overwrites) {
                    if (ow.kind === "role") {
                        const newRoleId = roleMap.get(ow.id.toString());
                        if (newRoleId) {
                            const roleInfo = guildRoles.get(newRoleId);
                            if (roleInfo && roleInfo.position >= botHighestPos) {
                                const msg = `Cannot apply overwrite for ${isCategory ? 'category' : 'channel'} '${item.name}' role ${newRoleId}: role is higher-or-equal to bot role`;
                                console.error(`restore: ${msg}`);
                                failures.push(msg);
                                continue;
                            }

                            const allowBits = new PermissionsBitField(BigInt(ow.allow));
                            const denyBits = new PermissionsBitField(BigInt(ow.deny));
                            const editObj = {};
                            for (const flag in PermissionFlagsBits) {
                                if (allowBits.has(PermissionFlagsBits[flag])) editObj[flag] = true;
                                else if (denyBits.has(PermissionFlagsBits[flag])) editObj[flag] = false;
                            }

                            let applied = false;
                            let lastErr = null;
                            const attempts = isCategory ? 3 : 3;
                            const delayMs = isCategory ? 250 : 200;
                            for (let attempt = 1; attempt <= attempts; attempt++) {
                                try {
                                    await channel.permissionOverwrites.create(newRoleId, editObj);
                                    applied = true;
                                    break;
                                } catch (e) {
                                    lastErr = e;
                                    console.error(`apply overwrite attempt ${attempt} failed for ${isCategory ? 'cat' : 'ch'} ${item.name} role ${newRoleId}: ${e}`);
                                    await sleep(delayMs * attempt);
                                }
                            }
                            if (!applied) {
                                const msg = lastErr ? `Failed to apply overwrite for ${isCategory ? 'category' : 'channel'} '${item.name}' role ${newRoleId}: ${lastErr}` : `Failed to apply overwrite for ${isCategory ? 'category' : 'channel'} '${item.name}' role ${newRoleId}`;
                                console.error(`restore: ${msg}`);
                                failures.push(msg);
                            }
                            await sleep(isCategory ? 120 : 100);
                        }
                    }
                }
            }
        }
    }

    await applyOverwrites(backup.categories, true);
    await applyOverwrites(backup.channels, false);

    if (notifyChannel) {
        let content = "Permission overwrites applied (best-effort).";
        if (failures.length > 0) {
            content += "\nSome overwrites failed:";
            for (const f of failures) {
                content += `\n- ${f}`;
            }
            content += "\nEnsure the bot has Manage Roles / Manage Channels permissions.";
        }
        await notifyChannel.send(content).catch(() => {});
    }

    if (notifyChannel) {
        await notifyChannel.send("Reordering roles and channels...").catch(() => {});
    }

    for (const r of backup.roles) {
        const newId = roleMap.get(r.id.toString());
        if (newId) {
            const role = guildRoles.get(newId);
            if (role) {
                await role.setPosition(Number(r.position)).catch(() => {});
                await sleep(200);
            }
        }
    }

    for (const ch of backup.channels) {
        const newId = channelMap.get(ch.id.toString());
        if (newId) {
            const channel = guild.channels.cache.get(newId);
            if (channel) {
                await channel.setPosition(Number(ch.position)).catch(() => {});
                await sleep(150);
            }
        }
    }

    if (notifyChannel) {
        await notifyChannel.send("Restore completed (best-effort).").catch(() => {});
    }
}

module.exports = { restoreBackup };

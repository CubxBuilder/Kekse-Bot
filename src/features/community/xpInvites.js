import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { GUILD_ID, noop, returnNull } from "../../core/constants.js";
import {
  getIData,
  getMData,
  getXpData,
  setIData,
  setMData,
  setXpData,
} from "../../core/stores.js";
import { logXp, logXpChange } from "../economy/bank.js";
import { getBoosterMultiplier } from "../economy/boosters.js";
export const ROLES_TIERS = [
  { id: config.roles.rank.neuankoemmling, needed: 50, name: "Neuankömmling" },
  { id: config.roles.rank.bronze, needed: 100, name: "Bronze" },
  { id: config.roles.rank.silber, needed: 500, name: "Silber" },
  { id: config.roles.rank.gold, needed: 1000, name: "Gold" },
  { id: config.roles.rank.platin, needed: 5000, name: "Platin" },
  { id: config.roles.rank.diamant, needed: 10000, name: "Diamant" },
  { id: config.roles.rank.smaragt, needed: 50000, name: "Smaragd" },
  { id: config.roles.rank.obsidian, needed: 100000, name: "Obsidian" },
];
const invitesTracker = new Map();
export async function addXP(userId, xpAmount, client, description, applyBooster = true) {
  if (xpAmount <= 0) return;
  if (applyBooster) {
    xpAmount *= getBoosterMultiplier("xp");
  }
  const userData = await getXpData(userId);
  const startTier = userData.rang !== undefined ? userData.rang : 0;
  let currentTier = startTier;
  let currentXp = userData.xp !== undefined ? userData.xp : 0;
  if (currentTier >= ROLES_TIERS.length - 1) {
    currentXp += xpAmount;
    await setXpData(userId, { rang: currentTier, xp: currentXp });
    await logXpChange(userId, xpAmount, "plus", description, currentTier, currentXp);
    return;
  }
  currentXp += xpAmount;
  let leveledUp = false;
  while (
    currentTier < ROLES_TIERS.length - 1 &&
    currentXp >= ROLES_TIERS[currentTier].needed
  ) {
    currentXp -= ROLES_TIERS[currentTier].needed;
    currentTier++;
    leveledUp = true;
  }
  console.log(`<@${userId}> +${xpAmount} XP | ${description}`);
  await setXpData(userId, { rang: currentTier, xp: currentXp });
  await logXpChange(userId, xpAmount, "plus", description, currentTier, currentXp);
  if (leveledUp) {
    await logXp(
      userId,
      0,
      "rank",
      `Rang: ${ROLES_TIERS[startTier].name} → ${ROLES_TIERS[currentTier].name}`,
      currentTier,
      currentXp,
    );
  }
  if (leveledUp && client) {
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      const member = await guild.members.fetch(userId).catch(returnNull);
      if (member) {
        const rolesToRemove = ROLES_TIERS.map((tier) => tier.id);
        await member.roles.remove(rolesToRemove);
        await member.roles.add(ROLES_TIERS[currentTier].id);
      }
    } catch (error) {
      console.error(error);
    }
  }
}
export async function applyTierRole(userId, tier, client) {
  const guild = await client.guilds.fetch(GUILD_ID);
  const member = await guild.members.fetch(userId).catch(returnNull);
  if (!member) return;
  await member.roles.remove(ROLES_TIERS.map((t) => t.id)).catch(noop);
  await member.roles.add(ROLES_TIERS[tier].id).catch(noop);
}
export async function removeXP(userId, amount, client, description) {
  if (amount <= 0) return;
  const d = await getXpData(userId);
  const startTier = d.rang !== undefined ? d.rang : 0;
  let tier = startTier;
  let xp = (d.xp !== undefined ? d.xp : 0) - amount;
  let changed = false;
  while (xp < 0 && tier > 0) {
    tier--;
    xp += ROLES_TIERS[tier].needed;
    changed = true;
  }
  if (xp < 0) xp = 0;
  console.log(`<@${userId}> -${amount} XP | ${description}`);
  await setXpData(userId, { rang: tier, xp });
  await logXpChange(userId, amount, "minus", description, tier, xp);
  if (changed) {
    await logXp(
      userId,
      0,
      "rank",
      `Rang: ${ROLES_TIERS[startTier].name} → ${ROLES_TIERS[tier].name}`,
      tier,
      xp,
    );
    await applyTierRole(userId, tier, client);
  }
}
const xpCooldown = new Map();
export async function handleMessageXP(message) {
  if (message.author.bot || !message.guild || message.guild.id !== GUILD_ID || message.content.startsWith("!"))
    return;
  const now = Date.now();
  if (now - (xpCooldown.get(message.author.id) || 0) < 10000) return;
  xpCooldown.set(message.author.id, now);
  await addXP(message.author.id, 1, message.client, "Message");
}
export function startVoiceXpTracker(client) {
  setInterval(async () => {
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      guild.voiceStates.cache.forEach(async (voiceState) => {
        if (
          voiceState.channelId &&
          !voiceState.member.user.bot &&
          !voiceState.deaf &&
          !voiceState.mute &&
          voiceState.channelId !== config.channels.afkVoice &&
          voiceState.channel.members.filter((m) => !m.user.bot).size > 1
        ) {
          await addXP(voiceState.id, 2, client, "Voice-Channel");
        }
      });
    } catch (err) {
      console.error(err);
    }
  }, 60000);
}
export async function initInviteTracker(client) {
  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    const guildInvites = await guild.invites.fetch().catch(() => new Map());
    invitesTracker.set(
      guild.id,
      new Map(guildInvites.map((invite) => [invite.code, invite.uses])),
    );
  } catch (error) {
    console.error(error);
  }
}
export async function handleGuildMemberAdd(member) {
  if (member.guild.id !== GUILD_ID || member.user.bot) return;
  const existingData = await getXpData(member.id);
  if (!existingData || existingData.rang === undefined) {
    await setXpData(member.id, { rang: 0, xp: 0 });
  }
  await member.roles.add(ROLES_TIERS[0].id).catch(console.error);
  try {
    const newInvites = await member.guild.invites.fetch();
    const oldInvites = invitesTracker.get(member.guild.id);
    const inviteUsed = newInvites.find(
      (i) => oldInvites && i.uses > (oldInvites.get(i.code) || 0),
    );
    if (
      inviteUsed &&
      inviteUsed.inviter &&
      inviteUsed.inviter.id !== member.id
    ) {
      const previous = await getIData(`joined_${member.id}`);
      if (!previous.awarded) {
        await addXP(inviteUsed.inviter.id, 50, member.client, "Invite");
        await setIData(`joined_${member.id}`, {
          inviterId: inviteUsed.inviter.id,
          joinedAt: Date.now(),
          xp: 50,
          awarded: true,
          penalized: false,
        });
      }
    }
    invitesTracker.set(
      member.guild.id,
      new Map(newInvites.map((invite) => [invite.code, invite.uses])),
    );
  } catch (err) {
    console.error(err);
  }
}
export function handleInviteCreate(invite) {
  if (invite.guild.id !== GUILD_ID) return;
  const currentInvites = invitesTracker.get(invite.guild.id) || new Map();
  currentInvites.set(invite.code, invite.uses);
  invitesTracker.set(invite.guild.id, currentInvites);
}
export async function syncExistingUsers(client) {
  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    if (!guild) return;
    const members = guild.members.cache;
    for (const [memberId, member] of members) {
      if (member.user.bot) continue;
      if (member.roles.cache.has(config.roles.unverified)) continue;
      const existingData = await getXpData(memberId);
      if (!existingData || existingData.rang === undefined) {
        await setXpData(memberId, { rang: 0, xp: 0 });
        const hasTierRole = member.roles.cache.some((role) =>
          ROLES_TIERS.map((t) => t.id).includes(role.id),
        );
        if (!hasTierRole) {
          await member.roles.add(ROLES_TIERS[0].id).catch(console.error);
        }
      }
    }
  } catch (error) {
    console.error(error);
  }
}
client.on("messageCreate", async (message) => {
  if (message.channelId == config.channels.counting) return;
  await handleMessageXP(message);
});
client.on("guildMemberAdd", async (member) => {
  await handleGuildMemberAdd(member);
});
client.on("inviteCreate", async (invite) => {
  handleInviteCreate(invite);
});
async function handleInviteLeave(member) {
  if (member.guild.id !== GUILD_ID || member.user.bot) return;
  const record = await getIData(`joined_${member.id}`);
  if (!record.awarded || record.penalized || !record.inviterId) return;
  if (Date.now() - record.joinedAt >= 24 * 60 * 60 * 1000) return;
  record.penalized = true;
  await setIData(`joined_${member.id}`, record);
  const before = await getXpData(record.inviterId);
  const tierBefore = before.rang !== undefined ? before.rang : 0;
  await removeXP(record.inviterId, record.xp, member.client, "Invited User Left");
  const after = await getXpData(record.inviterId);
  const tierAfter = after.rang !== undefined ? after.rang : 0;
  const xpAfter = after.xp !== undefined ? after.xp : 0;
  const reason = "Eingeladener User hat den Server verlassen";
  let text;
  if (tierAfter < tierBefore) {
    text = `Dein Rang wurde auf \`${ROLES_TIERS[tierAfter].name}\` zurückgesetzt. Grund: \`${reason}\``;
  } else {
    text = `Deine XP wurden auf \`${xpAfter}/${ROLES_TIERS[tierAfter].needed}\` zurückgesetzt. Grund: \`${reason}\``;
  }
  const modData = await getMData("moderation");
  if (!modData.warns) modData.warns = {};
  if (!modData.warns[record.inviterId]) modData.warns[record.inviterId] = [];
  modData.warns[record.inviterId].push({
    reason: `Invite-Missbrauch: ${reason}`,
    by: member.client.user.id,
    date: Date.now(),
    via: "invite",
  });
  await setMData("moderation", modData);
  const inviter = await member.client.users
    .fetch(record.inviterId)
    .catch(returnNull);
  if (inviter) {
    await inviter.send(text).catch(noop);
  }
  console.log(
    `<@${member.id}> hat den Server innerhalb von 24h verlassen. Einlader <@${record.inviterId}> wurden ${record.xp} XP abgezogen und eine Warnung erteilt.`,
  );
}
client.on("guildMemberRemove", handleInviteLeave);

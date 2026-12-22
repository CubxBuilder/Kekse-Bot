import { MessageFlags } from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { noop, returnNull } from "../../core/constants.js";
import { parseDiscordId } from "../moderation/moderation.js";
function clanRankOf(member) {
  const r = member.roles.cache;
  if (r.has(config.roles.admin)) return 4;
  if (r.has(config.roles.team)) return 3;
  if (r.has(config.roles.member)) return 2;
  if (r.has(config.roles.testmember)) return 1;
  return 0;
}
export async function clanChange(client, member, action) {
  const cur = clanRankOf(member);
  const id = member.id;
  const memberCh = await client.channels
    .fetch(config.channels.memberchat)
    .catch(returnNull);
  const teamCh = await client.channels
    .fetch(config.channels.modchat)
    .catch(returnNull);
  const say = (ch, text) => ch?.send(text).catch(noop);
  if (cur === 4) throw new Error("Admins können hier nicht verändert werden.");
  if (action === "promote") {
    if (cur === 0) {
      await member.roles.add(config.roles.testmember);
      await say(
        memberCh,
        `<@${id}> hat den Clan betreten. Herzlich Willkommen :cookie:`,
      );
      return "Neuer Rang: Test Member";
    }
    if (cur === 1) {
      await member.roles.remove(config.roles.testmember);
      await member.roles.add(config.roles.member);
      await say(memberCh, `<@${id}> ist nun ein vollwertiges Mitglied.`);
      return "Neuer Rang: Member";
    }
    if (cur === 2) {
      await member.roles.add([config.roles.team, config.roles.moderator]);
      await say(teamCh, `<@${id}> hat das Team betreten.`);
      return "Neuer Rang: Team";
    }
    throw new Error("Höher als Team ist nicht möglich.");
  }
  if (action === "demote") {
    if (cur === 0) throw new Error("User ist kein Clan-Mitglied.");
    if (cur === 3) {
      await member.roles.remove([config.roles.team, config.roles.moderator]);
      await member.roles.add(config.roles.member);
      await say(teamCh, `<@${id}> hat das Team verlassen.`);
      return "Neuer Rang: Member";
    }
    await member.roles.remove([config.roles.testmember, config.roles.member]);
    await say(memberCh, `<@${id}> hat den Clan verlassen. :wave:`);
    return "Neuer Rang: User";
  }
  if (action === "kick") {
    if (cur === 0) throw new Error("User ist kein Clan-Mitglied.");
    const wasTeam = cur === 3;
    await member.roles.remove([
      config.roles.team,
      config.roles.moderator,
      config.roles.member,
      config.roles.testmember,
    ]);
    if (wasTeam)
      await say(teamCh, `:no_entry: <@${id}> wurde aus dem Team geschmissen.`);
    await say(memberCh, `:no_entry: <@${id}> wurde aus dem Clan geschmissen.`);
    return wasTeam ? "Aus Team und Clan entfernt" : "Aus dem Clan entfernt";
  }
  throw new Error("Unbekannte Aktion.");
}
async function startMemberCommand(ctx) {
  const sub = ctx.sub;
  const targetId = parseDiscordId(ctx.targetArg);
  if (!["add", "promote", "remove", "demote", "kick"].includes(sub)) return;
  if (!targetId) {
    return ctx.say("Nutzung: `!member <add|promote|demote|remove|kick> @User`");
  }
  try {
    const target = await ctx.guild.members.fetch(targetId).catch(returnNull);
    if (!target) return ctx.say("User nicht auf dem Server.");
    const action =
      sub === "add" || sub === "promote"
        ? "promote"
        : sub === "kick"
          ? "kick"
          : "demote";
    if (sub === "add" && clanRankOf(target) !== 0) {
      return ctx.say("User ist bereits im Clan.");
    }
    const result = await clanChange(client, target, action);
    console.log(
      `<@${ctx.userId}> hat "!member ${sub}" für <@${target.id}> genutzt (${result})`,
    );
    await ctx.ok(result);
  } catch (error) {
    await ctx.say(`:x: ${error.message}`);
  }
}
export async function runSlashMember(interaction) {
  await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
  return startMemberCommand({
    sub: interaction.options.getString("aktion"),
    targetArg: interaction.options.getUser("nutzer").id,
    guild: interaction.guild,
    userId: interaction.user.id,
    say: function (text) {
      return interaction.editReply({ content: text }).catch(noop);
    },
    ok: function (result) {
      return interaction.editReply({ content: `✅ ${result}` }).catch(noop);
    },
  });
}
export function initMembers(client) {
  client.on("messageCreate", async function (msg) {
    if (msg.author.bot || !msg.member) return;
    if (!msg.content.startsWith("!member")) return;
    if (!msg.member.roles.cache.has(config.roles.team)) return;
    const args = msg.content.trim().split(/\s+/);
    return startMemberCommand({
      sub: args[1]?.toLowerCase(),
      targetArg: args[2],
      guild: msg.guild,
      userId: msg.author.id,
      say: function (text) {
        return msg.reply(text).catch(noop);
      },
      ok: function () {
        return msg.react("✅").catch(noop);
      },
    });
  });
}

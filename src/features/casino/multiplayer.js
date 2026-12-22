import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType } from "discord.js";
import { config } from "../../core/config.js";
import { noop } from "../../core/constants.js";
import { casinoEmbed } from "./core.js";
import { getEcoData, resolveAccountId } from "../economy/bank.js";
import { tryTransfer } from "../economy/trade.js";
import { replyEphemeral } from "../moderation/moderation.js";
export async function startMultiplayerCoinflip(ctx) {
  const targetUser = ctx.targetUser;
  const betAmount = ctx.bet;
  if (!targetUser || isNaN(betAmount) || betAmount <= 0) {
    return ctx.fail("Nutzung: `!coinflip @User <Einsatz>`");
  }
  if (resolveAccountId(targetUser.id) === resolveAccountId(ctx.userId)) {
    return ctx.fail("Du kannst nicht gegen dich selbst oder deinen Zweitaccount spielen.");
  }
  if (ctx.channelId !== config.channels.casino) {
    return ctx.fail(`Nur in <#${config.channels.casino}> nutzbar.`);
  }
  const challengerData = await getEcoData(ctx.userId);
  const challengedData = await getEcoData(targetUser.id);
  if (challengerData.blocked || challengedData.blocked) {
    return ctx.fail("Eines der Konten ist gesperrt.");
  }
  if ((challengerData.balance || 0) < betAmount) {
    return ctx.fail("Du hast nicht genug Kekse.");
  }
  if ((challengedData.balance || 0) < betAmount) {
    return ctx.fail(`<@${targetUser.id}> hat nicht genug Kekse.`);
  }
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(
        `cf_accept_${ctx.userId}_${targetUser.id}_${betAmount}`,
      )
      .setLabel("Annehmen")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`cf_decline_${ctx.userId}_${targetUser.id}`)
      .setLabel("Ablehnen")
      .setStyle(ButtonStyle.Danger),
  );
  console.log(
    `<@${targetUser.id}> wurde von <@${ctx.userId}> zu einem Coinflip um ${betAmount} Kekse herausgefordert.`,
  );
  const challengeMsg = await ctx.send({
    content: `<@${targetUser.id}>, du wurdest von <@${ctx.userId}> zu einem Coinflip um **${betAmount} Kekse** herausgefordert.`,
    components: [row],
  });
  const collector = challengeMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === targetUser.id,
    componentType: ComponentType.Button,
    time: 30000,
    max: 1,
  });
  collector.on("collect", async (interaction) => {
    if (interaction.customId.startsWith("cf_decline_")) {
      console.log(`<@${targetUser.id}> hat die Herausforderung abgelehnt.`);
      await interaction.update({
        content: `<@${targetUser.id}> hat die Herausforderung abgelehnt.`,
        components: [],
      });
      return collector.stop();
    }
    const freshChallenger = await getEcoData(ctx.userId);
    const freshChallenged = await getEcoData(targetUser.id);
    if (
      freshChallenger.blocked ||
      freshChallenged.blocked ||
      (freshChallenger.balance || 0) < betAmount ||
      (freshChallenged.balance || 0) < betAmount
    ) {
      await interaction.update({
        content:
          "Das Spiel wurde abgebrochen, weil ein Konto gesperrt ist oder nicht genug Kekse hat.",
        components: [],
      });
      return collector.stop();
    }
    const flip = Math.random() < 0.5;
    const winner = flip ? ctx.user : targetUser;
    const loser = flip ? targetUser : ctx.user;
    const paid = await tryTransfer(
      loser.id,
      winner.id,
      betAmount,
      "Multiplayer Coinflip",
    );
    if (!paid) {
      await interaction.update({
        content:
          "Das Spiel wurde abgebrochen, weil ein Konto nicht genug Kekse hat.",
        components: [],
      });
      return collector.stop();
    }
    console.log(
      `<@${winner.id}> hat <@${loser.id}> in einem Coinflip um ${betAmount} besiegt.`,
    );
    const resultEmbed = casinoEmbed({
      title: "Coinflip",
      description: `<@${ctx.userId}> gegen <@${targetUser.id}> | Einsatz: **${betAmount} Kekse**`,
      headline: "**Gewinner**",
      detail: `<@${winner.id}> gewinnt gegen <@${loser.id}>.`,
      outcome: "Gewonnen!",
      amount: `+${betAmount} Kekse`,
      footer: "Kekse Bot | Casino",
    });
    await interaction.update({
      content: "",
      embeds: [resultEmbed],
      components: [],
    });
    collector.stop();
  });
  collector.on("end", (_, reason) => {
    if (reason === "time") {
      console.log(`Herausforderung abgebrochen.`);
      challengeMsg
        .edit({ content: "Die Anfrage ist abgelaufen.", components: [] })
        .catch(noop);
    }
  });
}
export async function startMultiplayerSsp(ctx) {
  const targetUser = ctx.targetUser;
  const betAmount = ctx.bet;
  if (!targetUser || isNaN(betAmount) || betAmount <= 0) {
    return ctx.fail("Nutzung: `!ssp @User <Einsatz>`");
  }
  if (resolveAccountId(targetUser.id) === resolveAccountId(ctx.userId)) {
    return ctx.fail("Du kannst nicht gegen dich selbst oder deinen Zweitaccount spielen.");
  }
  if (ctx.channelId !== config.channels.casino) {
    return ctx.fail(`Nur in <#${config.channels.casino}> nutzbar.`);
  }
  const challengerData = await getEcoData(ctx.userId);
  const challengedData = await getEcoData(targetUser.id);
  if ((challengerData.balance || 0) < betAmount) {
    return ctx.fail("Du hast nicht genug Kekse.");
  }
  if ((challengedData.balance || 0) < betAmount) {
    return ctx.fail(`<@${targetUser.id}> hat nicht genug Kekse.`);
  }
  const SSP_EMOJI = {
    schere: ":scissors:",
    stein: ":rock:",
    papier: ":page_facing_up:",
  };
  const beats = { schere: "papier", stein: "schere", papier: "stein" };
  const makeChoiceRow = (userId) =>
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`ssp_${userId}_schere`)
        .setLabel("Schere")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`ssp_${userId}_stein`)
        .setLabel("Stein")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`ssp_${userId}_papier`)
        .setLabel("Papier")
        .setStyle(ButtonStyle.Primary),
    );
  const inviteRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(
        `ssp_invite_accept_${ctx.userId}_${targetUser.id}_${betAmount}`,
      )
      .setLabel("Annehmen")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`ssp_invite_decline_${ctx.userId}`)
      .setLabel("Ablehnen")
      .setStyle(ButtonStyle.Danger),
  );
  const inviteMsg = await ctx.send({
    content: `<@${targetUser.id}>, du wurdest von <@${ctx.userId}> zu **Schere Stein Papier** um **${betAmount} Kekse** herausgefordert!`,
    components: [inviteRow],
  });
  console.log(
    `<@${ctx.userId}> hat <@${targetUser.id}> zu Schere Stein Papier um ${betAmount} Kekse herausgefordert.`,
  );
  const inviteCollector = inviteMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === targetUser.id,
    componentType: ComponentType.Button,
    time: 30000,
    max: 1,
  });
  inviteCollector.on("collect", async (inviteInt) => {
    if (inviteInt.customId.startsWith("ssp_invite_decline_")) {
      console.log(`<@${targetUser.id}> hat abgelehnt.`);
      return inviteInt.update({
        content: `<@${targetUser.id}> hat abgelehnt.`,
        components: [],
      });
    }
    console.log(`<@${targetUser.id}> hat die Herausforderung angenommen.`);
    await inviteInt.update({
      content: `Herausforderung angenommen! Beide Spieler wählen jetzt per DM.`,
      components: [],
    });
    const choices = {};
    const askChoice = async (playerUser) => {
      try {
        const dm = await playerUser.send({
          content: `Wähle für das Spiel gegen <@${playerUser.id === ctx.userId ? targetUser.id : ctx.userId}> (Einsatz: **${betAmount} Kekse**):`,
          components: [makeChoiceRow(playerUser.id)],
        });
        return new Promise((resolve) => {
          const dmCollector = dm.createMessageComponentCollector({
            filter: (i) => i.user.id === playerUser.id,
            componentType: ComponentType.Button,
            time: 60000,
            max: 1,
          });
          dmCollector.on("collect", async (i) => {
            const choice = i.customId.split("_")[2];
            choices[playerUser.id] = choice;
            console.log(`<@${playerUser.id}> hat gewählt. (${choice})`);
            await i.update({
              content: `Du hast **${SSP_EMOJI[choice]} ${choice}** gewählt. Warte auf deinen Gegner...`,
              components: [],
            });
            resolve(choice);
          });
          dmCollector.on("end", (_, reason) => {
            if (reason === "time") {
              console.log(`Herausforderung abgebrochen.`);
              choices[playerUser.id] = choices[playerUser.id] || null;
              resolve(null);
            }
          });
        });
      } catch {
        choices[playerUser.id] = null;
        return null;
      }
    };
    await Promise.all([askChoice(ctx.user), askChoice(targetUser)]);
    const c1 = choices[ctx.userId];
    const c2 = choices[targetUser.id];
    if (!c1 || !c2) {
      const whoTimeout = !c1 ? ctx.user : targetUser;
      console.log(
        `<@${whoTimeout.id}> hat nicht rechtzeitig gewählt. Herausforderung abgebrochen.`,
      );
      return inviteMsg.channel.send(
        `<@${whoTimeout.id}> hat nicht rechtzeitig gewählt. Das Spiel wurde abgebrochen.`,
      );
    }
    const freshChallenger = await getEcoData(ctx.userId);
    const freshChallenged = await getEcoData(targetUser.id);
    if (
      freshChallenger.blocked ||
      freshChallenged.blocked ||
      (freshChallenger.balance || 0) < betAmount ||
      (freshChallenged.balance || 0) < betAmount
    ) {
      return inviteMsg.channel.send(
        "Das Spiel wurde abgebrochen, weil ein Konto gesperrt ist oder nicht genug Kekse hat.",
      );
    }
    let resultText;
    let winner = null;
    let loser = null;
    if (c1 === c2) {
      resultText = `**Unentschieden!** Beide haben ${c1} gewählt.`;
      console.log(`Herausforderung beendet. Unentschieden.`);
    } else if (beats[c1] === c2) {
      winner = ctx.user;
      loser = targetUser;
      const paidSsp = await tryTransfer(
        loser.id,
        winner.id,
        betAmount,
        "Multiplayer SSP",
      );
      if (!paidSsp) {
        return inviteMsg.channel.send(
          "Das Spiel wurde abgebrochen, weil ein Konto nicht genug Kekse hat.",
        );
      }
      console.log(
        `<@${winner.id}> hat <@${loser.id}> in Schere Stein Papier um ${betAmount} Kekse besiegt.`,
      );
      resultText = `**Gewinner:** <@${winner.id}> ${SSP_EMOJI[c1]} **+${betAmount} Kekse**\n**Verlierer:** <@${loser.id}> ${SSP_EMOJI[c2]} **-${betAmount} Kekse**`;
    } else {
      winner = targetUser;
      loser = ctx.user;
      const paidSsp2 = await tryTransfer(
        loser.id,
        winner.id,
        betAmount,
        "Multiplayer SSP",
      );
      if (!paidSsp2) {
        return inviteMsg.channel.send(
          "Das Spiel wurde abgebrochen, weil ein Konto nicht genug Kekse hat.",
        );
      }
      console.log(
        `<@${winner.id}> hat <@${loser.id}> in Schere Stein Papier um ${betAmount} Kekse besiegt.`,
      );
      resultText = `**Gewinner:** <@${winner.id}> ${SSP_EMOJI[c2]} **+${betAmount} Kekse**\n**Verlierer:** <@${loser.id}> ${SSP_EMOJI[c1]} **-${betAmount} Kekse**`;
    }
    const resultEmbed = casinoEmbed({
      title: "Schere Stein Papier",
      description: `Einsatz: **${betAmount} Kekse**`,
      headline: `**${SSP_EMOJI[c1]} ${c1}  |  ${SSP_EMOJI[c2]} ${c2}**`,
      detail: `<@${ctx.userId}> gegen <@${targetUser.id}>`,
      outcome: winner ? "Gewonnen!" : "Unentschieden",
      amount: winner
        ? `<@${winner.id}> erhält +${betAmount} Kekse`
        : "Einsatz zurück",
      footer: "Kekse Bot | Casino",
    });
    await inviteMsg.channel.send({ embeds: [resultEmbed] });
  });
  inviteCollector.on("end", (collected, reason) => {
    if (reason === "time") {
      console.log(`Herausforderung abgebrochen.`);
      inviteMsg
        .edit({ content: "Die Anfrage ist abgelaufen.", components: [] })
        .catch(noop);
    }
  });
}
export function createTextDuelContext(msg, args) {
  return {
    userId: msg.author.id,
    username: msg.author.username,
    user: msg.author,
    member: msg.member,
    guild: msg.guild,
    channelId: msg.channelId,
    targetUser: msg.mentions.users.first(),
    bet: parseInt(args[2]),
    send: function (payload) {
      return msg.channel.send(payload);
    },
    fail: function (text) {
      console.log(`Reply ${msg.author.username}: ${text}`);
      return msg.reply(text);
    },
  };
}
export function createSlashDuelContext(interaction) {
  return {
    userId: interaction.user.id,
    username: interaction.user.username,
    user: interaction.user,
    member: interaction.member,
    guild: interaction.guild,
    channelId: interaction.channelId,
    targetUser: interaction.options.getUser("gegner"),
    bet: interaction.options.getInteger("einsatz"),
    send: async function (payload) {
      await interaction.reply(payload);
      return interaction.fetchReply();
    },
    fail: function (text) {
      console.log(`Reply ${interaction.user.username}: ${text}`);
      return replyEphemeral(interaction, text);
    },
  };
}

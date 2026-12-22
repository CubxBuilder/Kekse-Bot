        function breakPaths(text) {
            return escapeHTML(text).replace(/([\/\\])/g, "$1<wbr>");
        }
        function mdEscape(value) {
            return String(value === null || value === undefined ? "" : value)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#39;");
        }
        function buildMentionContext(mentions) {
            const users = {};
            for (const u of rawUsersCache) users[u.userId] = u.displayName;
            const fromServer = mentions && mentions.users ? mentions.users : {};
            for (const [id, name] of Object.entries(fromServer)) {
                if (name) users[id] = name;
            }
            return {
                users,
                roles: mentions && mentions.roles ? mentions.roles : {},
                channels: mentions && mentions.channels ? mentions.channels : {},
            };
        }
        function renderDiscordMarkdown(raw, ctx) {
            const slots = [];
            function stash(html) {
                slots.push(html);
                return "\uE000" + (slots.length - 1) + "\uE001";
            }
            function mentionTag(prefix, name, id, color) {
                const known = !!name;
                let style = "";
                if (known && color && /^#[0-9a-f]{6}$/i.test(color)) {
                    style = ' style="color:' + color + ";background:" + color + '33"';
                }
                return stash(
                    '<span class="md-mention' + (known ? "" : " unknown") + '" title="' + id + '"' + style + ">" +
                    mdEscape(prefix + (known ? name : "unbekannt")) +
                    "</span>",
                );
            }
            function emphasis(value) {
                let s = value;
                s = s.replace(/\*\*\*(\S(?:.*?\S)?)\*\*\*/g, "<strong><em>$1</em></strong>");
                s = s.replace(/\*\*(\S(?:.*?\S)?)\*\*/g, "<strong>$1</strong>");
                s = s.replace(/(^|\W)__(\S(?:.*?\S)?)__(?!\w)/g, "$1<u>$2</u>");
                s = s.replace(/\*([^\s*](?:.*?[^\s*])?)\*/g, "<em>$1</em>");
                s = s.replace(/(^|\W)_([^\s_](?:.*?[^\s_])?)_(?!\w)/g, "$1<em>$2</em>");
                s = s.replace(/~~(\S(?:.*?\S)?)~~/g, "<s>$1</s>");
                return s;
            }
            function inline(value) {
                const withLinks = value.replace(
                    /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
                    function (match, label, url) {
                        return stash(
                            '<a class="md-link" href="' + url + '" target="_blank" rel="noopener noreferrer">' + emphasis(label) + "</a>",
                        );
                    },
                );
                return emphasis(withLinks);
            }
            let text = mdEscape(String(raw === null || raw === undefined ? "" : raw).replace(/[\uE000\uE001]/g, ""));
            text = text.replace(/```(?:[a-zA-Z0-9_-]*\n)?([\s\S]*?)```/g, function (match, code) {
                return stash('<pre class="md-pre">' + code.replace(/^\n+|\n+$/g, "") + "</pre>");
            });
            text = text.replace(/`([^`\n]+)`/g, function (match, code) {
                return stash('<code class="md-code">' + code + "</code>");
            });
            text = text.replace(/&lt;@&amp;(\d{17,20})&gt;/g, function (match, id) {
                const role = ctx.roles[id];
                return mentionTag("@", role ? role.name : null, id, role ? role.color : null);
            });
            text = text.replace(/&lt;@!?(\d{17,20})&gt;/g, function (match, id) {
                return mentionTag("@", ctx.users[id], id, null);
            });
            text = text.replace(/&lt;#(\d{17,20})&gt;/g, function (match, id) {
                return mentionTag("#", ctx.channels[id], id, null);
            });
            let out = "";
            let previousPlain = false;
            for (const line of text.split("\n")) {
                const heading = line.match(/^(#{1,3}) +(.+)$/);
                const subtext = line.match(/^-# +(.+)$/);
                if (heading) {
                    out += '<div class="md-h md-h' + heading[1].length + '">' + inline(heading[2]) + "</div>";
                    previousPlain = false;
                } else if (subtext) {
                    out += '<div class="md-sub">' + inline(subtext[1]) + "</div>";
                    previousPlain = false;
                } else {
                    if (previousPlain) out += "<br>";
                    out += inline(line);
                    previousPlain = true;
                }
            }
            for (let pass = 0; pass < 5 && /\uE000\d+\uE001/.test(out); pass++) {
                out = out.replace(/\uE000(\d+)\uE001/g, function (match, index) {
                    return slots[Number(index)];
                });
            }
            return out;
        }
        const logRenderCache = new Map();
        let statsBusy = false;

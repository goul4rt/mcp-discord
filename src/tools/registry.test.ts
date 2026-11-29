// src/tools/registry.test.ts
import { describe, it, expect, vi } from 'vitest';
import { allTools, toolsByName, planChannelRenames, type ToolDefinition } from './registry.js';
import type { DiscordProvider } from '../providers/discord-provider.js';
import { makeServerStubs } from './__test_helpers__/stubs/server.js';
import { makeChannelStubs } from './__test_helpers__/stubs/channels.js';
import { makeMessageStubs } from './__test_helpers__/stubs/messages.js';
import { makeReactionStubs } from './__test_helpers__/stubs/reactions.js';
import { makeMemberStubs } from './__test_helpers__/stubs/members.js';
import { makeRoleStubs } from './__test_helpers__/stubs/roles.js';
import { makeModerationStubs } from './__test_helpers__/stubs/moderation.js';
import { makeMonitoringStubs } from './__test_helpers__/stubs/monitoring.js';
import { makePermissionStubs } from './__test_helpers__/stubs/permissions.js';
import { makeWebhookStubs } from './__test_helpers__/stubs/webhooks.js';
import { makeForumStubs } from './__test_helpers__/stubs/forums.js';
import { makeInviteStubs } from './__test_helpers__/stubs/invites.js';
import { makeDMStubs } from './__test_helpers__/stubs/dms.js';
import { makeScheduledEventStubs } from './__test_helpers__/stubs/scheduledEvents.js';
import { makeScreeningStubs } from './__test_helpers__/stubs/screening.js';

// ─── Stub provider ──────────────────────────────────────────────

function makeStubProvider(): DiscordProvider {
    return {
        name: 'stub',
        connect: vi.fn().mockResolvedValue(undefined),
        disconnect: vi.fn().mockResolvedValue(undefined),
        isReady: vi.fn().mockReturnValue(true),
        getBotUserId: vi.fn().mockReturnValue('1000'),
        ...makeServerStubs(),
        ...makeChannelStubs(),
        ...makeMessageStubs(),
        ...makeReactionStubs(),
        ...makeMemberStubs(),
        ...makeRoleStubs(),
        ...makeModerationStubs(),
        ...makeMonitoringStubs(),
        ...makePermissionStubs(),
        ...makeWebhookStubs(),
        ...makeForumStubs(),
        ...makeInviteStubs(),
        ...makeDMStubs(),
        ...makeScheduledEventStubs(),
        ...makeScreeningStubs(),
    };
}

function findTool(name: string): ToolDefinition {
    const tool = toolsByName.get(name);
    if (!tool) throw new Error(`Tool not found: ${name}`);
    return tool;
}

// ─── Snowflake schema coverage (sanity) ─────────────────────────

describe('snowflake ID schema', () => {
    it('accepts valid 18-digit snowflakes', () => {
        const tool = findTool('get_server_info');
        expect(() => tool.schema.parse({ guild_id: '123456789012345678' })).not.toThrow();
    });

    it('rejects snowflakes with fewer than 17 digits', () => {
        const tool = findTool('get_server_info');
        expect(() => tool.schema.parse({ guild_id: '1234567890123456' })).toThrow();
    });

    it('rejects snowflakes with more than 20 digits', () => {
        const tool = findTool('get_server_info');
        expect(() => tool.schema.parse({ guild_id: '123456789012345678901' })).toThrow();
    });

    it('rejects non-numeric snowflakes', () => {
        const tool = findTool('get_server_info');
        expect(() => tool.schema.parse({ guild_id: 'abc456789012345678' })).toThrow();
    });
});

describe('tool registry', () => {
    it('exposes all tools via allTools', () => {
        expect(allTools).toHaveLength(83);
    });

    it('has a unique name per tool', () => {
        const names = allTools.map(t => t.name);
        expect(new Set(names).size).toBe(names.length);
    });

    it('assigns a category to every tool', () => {
        for (const t of allTools) {
            expect(t.category, `tool ${t.name} is missing category`).toBeDefined();
        }
    });

    it('marks well-known destructive tools as destructive', () => {
        const destructiveExamples = [
            'delete_channel',
            'delete_role',
            'delete_message',
            'delete_messages_bulk',
            'ban_user',
            'kick_user',
            'bulk_ban',
            'prune_members',
            'timeout_user',
            'reset_channel_permissions',
        ];
        for (const name of destructiveExamples) {
            const tool = toolsByName.get(name);
            expect(tool, `tool ${name} must exist`).toBeDefined();
            expect(tool!.isDestructive, `tool ${name} must be marked destructive`).toBe(true);
            expect(tool!.requiresConfirmation).toBe(true);
        }
    });

    it('does not mark read-only tools as destructive', () => {
        const readOnly = ['list_servers', 'get_server_info', 'get_channels', 'list_roles', 'list_members'];
        for (const name of readOnly) {
            const tool = toolsByName.get(name);
            expect(tool, `tool ${name} must exist`).toBeDefined();
            expect(tool!.isDestructive ?? false).toBe(false);
        }
    });
});

describe('server tools', () => {
    it('list_servers calls provider.listGuilds with no arguments', async () => {
        const tool = findTool('list_servers');
        const provider = makeStubProvider();
        await tool.handler({}, provider);
        expect(provider.listGuilds).toHaveBeenCalledTimes(1);
    });

    it('get_server_info calls provider.getGuild with the guild_id', async () => {
        const tool = findTool('get_server_info');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: '123456789012345678' }, provider);
        expect(provider.getGuild).toHaveBeenCalledWith('123456789012345678');
    });

    it('get_server_info schema rejects missing guild_id', () => {
        const tool = findTool('get_server_info');
        expect(() => tool.schema.parse({})).toThrow();
    });
});

describe('channel tools', () => {
    const GUILD = '123456789012345678';
    const CHANNEL = '234567890123456789';
    const PARENT = '345678901234567890';
    const MESSAGE = '456789012345678901';

    it('get_channels calls provider.getChannels', async () => {
        const tool = findTool('get_channels');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD }, provider);
        expect(provider.getChannels).toHaveBeenCalledWith(GUILD);
    });

    it('get_channel calls provider.getChannel', async () => {
        const tool = findTool('get_channel');
        const provider = makeStubProvider();
        await tool.handler({ channel_id: CHANNEL }, provider);
        expect(provider.getChannel).toHaveBeenCalledWith(CHANNEL);
    });

    it('create_channel defaults type to text and transforms snake_case to camelCase', async () => {
        const tool = findTool('create_channel');
        const parsed = tool.schema.parse({ guild_id: GUILD, name: 'general' });
        expect(parsed.type).toBe('text');

        const provider = makeStubProvider();
        await tool.handler(
            {
                guild_id: GUILD,
                name: 'general',
                type: 'text',
                topic: 'hello',
                parent_id: PARENT,
                nsfw: true,
                rate_limit_per_user: 5,
            },
            provider,
        );
        expect(provider.createChannel).toHaveBeenCalledWith({
            guildId: GUILD,
            name: 'general',
            type: 'text',
            topic: 'hello',
            parentId: PARENT,
            nsfw: true,
            rateLimitPerUser: 5,
        });
    });

    it('create_channel schema rejects invalid type', () => {
        const tool = findTool('create_channel');
        expect(() => tool.schema.parse({ guild_id: GUILD, name: 'x', type: 'bogus' })).toThrow();
    });

    it('create_channel forwards user_limit as userLimit for voice channels', async () => {
        const tool = findTool('create_channel');
        const provider = makeStubProvider();
        await tool.handler(
            { guild_id: GUILD, name: 'call', type: 'voice', user_limit: 5 },
            provider,
        );
        expect(provider.createChannel).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'call', type: 'voice', userLimit: 5 }),
        );
    });

    it('create_channel schema rejects user_limit above 99', () => {
        const tool = findTool('create_channel');
        expect(() =>
            tool.schema.parse({ guild_id: GUILD, name: 'call', type: 'voice', user_limit: 100 }),
        ).toThrow();
    });

    it('edit_channel transforms snake_case to camelCase and passes null parent', async () => {
        const tool = findTool('edit_channel');
        const provider = makeStubProvider();
        await tool.handler(
            {
                channel_id: CHANNEL,
                privacy_level: 'GUILD_ONLY',
                name: 'renamed',
                topic: 'new',
                nsfw: false,
                rate_limit_per_user: 10,
                position: 2,
                parent_id: null,
            },
            provider,
        );
        expect(provider.editChannel).toHaveBeenCalledWith({
            channelId: CHANNEL,
            name: 'renamed',
            topic: 'new',
            nsfw: false,
            rateLimitPerUser: 10,
            position: 2,
            parentId: null,
        });
    });

    it('edit_channel forwards user_limit as userLimit', async () => {
        const tool = findTool('edit_channel');
        const provider = makeStubProvider();
        await tool.handler({ channel_id: CHANNEL, user_limit: 0 }, provider);
        expect(provider.editChannel).toHaveBeenCalledWith(
            expect.objectContaining({ channelId: CHANNEL, userLimit: 0 }),
        );
    });

    it('delete_channel returns success payload and calls provider.deleteChannel', async () => {
        const tool = findTool('delete_channel');
        const provider = makeStubProvider();
        const result = await tool.handler({ channel_id: CHANNEL, reason: 'cleanup' }, provider);
        expect(provider.deleteChannel).toHaveBeenCalledWith(CHANNEL, 'cleanup');
        expect(result).toEqual({ success: true, channel_id: CHANNEL });
    });

    it('create_thread converts auto_archive_duration string to number', async () => {
        const tool = findTool('create_thread');
        const provider = makeStubProvider();
        await tool.handler(
            {
                channel_id: CHANNEL,
                privacy_level: 'GUILD_ONLY',
                name: 'thread',
                message_id: MESSAGE,
                auto_archive_duration: '1440',
            },
            provider,
        );
        expect(provider.createThread).toHaveBeenCalledWith({
            channelId: CHANNEL,
            name: 'thread',
            messageId: MESSAGE,
            autoArchiveDuration: 1440,
            reason: undefined,
        });
    });

    it('create_thread schema rejects an invalid auto_archive_duration value', () => {
        const tool = findTool('create_thread');
        expect(() => tool.schema.parse({ channel_id: CHANNEL, name: 'x', auto_archive_duration: '99' })).toThrow();
    });

    it('create_thread forwards private and starter content', async () => {
        const tool = findTool('create_thread');
        const provider = makeStubProvider();
        await tool.handler(
            { channel_id: CHANNEL, name: 'staff', private: true, content: 'bem-vindos' },
            provider,
        );
        expect(provider.createThread).toHaveBeenCalledWith(
            expect.objectContaining({
                channelId: CHANNEL,
                name: 'staff',
                private: true,
                content: 'bem-vindos',
            }),
        );
    });

    it('archive_thread returns success payload and calls provider.archiveThread', async () => {
        const tool = findTool('archive_thread');
        const provider = makeStubProvider();
        const result = await tool.handler({ thread_id: CHANNEL }, provider);
        expect(provider.archiveThread).toHaveBeenCalledWith(CHANNEL);
        expect(result).toEqual({ success: true, thread_id: CHANNEL });
    });
});

describe('message tools', () => {
    const GUILD = '123456789012345678';
    const CHANNEL = '234567890123456789';
    const MESSAGE = '456789012345678901';
    const AUTHOR = '567890123456789012';

    it('send_message renames reply_to to replyToMessageId', async () => {
        const tool = findTool('send_message');
        const provider = makeStubProvider();
        await tool.handler(
            { channel_id: CHANNEL, content: 'hi', reply_to: MESSAGE },
            provider,
        );
        expect(provider.sendMessage).toHaveBeenCalledWith({
            channelId: CHANNEL,
            content: 'hi',
            embeds: undefined,
            replyToMessageId: MESSAGE,
        });
    });

    it('send_message accepts embeds without content', async () => {
        const tool = findTool('send_message');
        const provider = makeStubProvider();
        await tool.handler(
            { channel_id: CHANNEL, embeds: [{ title: 'hi' }] },
            provider,
        );
        expect(provider.sendMessage).toHaveBeenCalledWith({
            channelId: CHANNEL,
            content: undefined,
            embeds: [{ title: 'hi' }],
            replyToMessageId: undefined,
        });
    });

    it('read_messages defaults limit to 50', async () => {
        const tool = findTool('read_messages');
        const parsed = tool.schema.parse({ channel_id: CHANNEL });
        expect(parsed.limit).toBe(50);

        const provider = makeStubProvider();
        await tool.handler({ channel_id: CHANNEL, limit: 50 }, provider);
        expect(provider.readMessages).toHaveBeenCalledWith({
            channelId: CHANNEL,
            limit: 50,
            before: undefined,
            after: undefined,
            around: undefined,
        });
    });

    it('read_messages rejects limit greater than 100', () => {
        const tool = findTool('read_messages');
        expect(() => tool.schema.parse({ channel_id: CHANNEL, limit: 200 })).toThrow();
    });

    it('search_messages defaults limit to 25 and transforms fields', async () => {
        const tool = findTool('search_messages');
        const parsed = tool.schema.parse({ guild_id: GUILD });
        expect(parsed.limit).toBe(25);

        const provider = makeStubProvider();
        await tool.handler(
            {
                guild_id: GUILD,
                query: 'hello',
                author_id: AUTHOR,
                channel_id: CHANNEL,
                privacy_level: 'GUILD_ONLY',
                limit: 10,
            },
            provider,
        );
        expect(provider.searchMessages).toHaveBeenCalledWith({
            guildId: GUILD,
            query: 'hello',
            authorId: AUTHOR,
            channelId: CHANNEL,
            limit: 10,
        });
    });

    it('edit_message calls provider.editMessage', async () => {
        const tool = findTool('edit_message');
        const provider = makeStubProvider();
        await tool.handler(
            { channel_id: CHANNEL, message_id: MESSAGE, content: 'new' },
            provider,
        );
        expect(provider.editMessage).toHaveBeenCalledWith(CHANNEL, MESSAGE, 'new', undefined);
    });

    it('delete_message returns success and passes reason', async () => {
        const tool = findTool('delete_message');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { channel_id: CHANNEL, message_id: MESSAGE, reason: 'spam' },
            provider,
        );
        expect(provider.deleteMessage).toHaveBeenCalledWith(CHANNEL, MESSAGE, 'spam');
        expect(result).toEqual({ success: true });
    });

    it('delete_messages_bulk returns deleted_count from provider', async () => {
        const tool = findTool('delete_messages_bulk');
        const provider = makeStubProvider();
        (provider.deleteMessagesBulk as ReturnType<typeof vi.fn>).mockResolvedValue(3);
        const result = await tool.handler(
            { channel_id: CHANNEL, message_ids: [MESSAGE, MESSAGE, MESSAGE] },
            provider,
        );
        expect(result).toEqual({ success: true, deleted_count: 3 });
    });

    it('delete_messages_bulk schema rejects empty array', () => {
        const tool = findTool('delete_messages_bulk');
        expect(() => tool.schema.parse({ channel_id: CHANNEL, message_ids: [] })).toThrow();
    });

    it('delete_messages_bulk schema rejects more than 100 ids', () => {
        const tool = findTool('delete_messages_bulk');
        const ids = Array.from({ length: 101 }, (_, i) => String(i).padStart(18, '1'));
        expect(() => tool.schema.parse({ channel_id: CHANNEL, message_ids: ids })).toThrow();
    });

    it('pin_message and unpin_message delegate to provider and return success', async () => {
        const pin = findTool('pin_message');
        const unpin = findTool('unpin_message');
        const provider = makeStubProvider();

        const pinResult = await pin.handler({ channel_id: CHANNEL, message_id: MESSAGE }, provider);
        expect(provider.pinMessage).toHaveBeenCalledWith(CHANNEL, MESSAGE);
        expect(pinResult).toEqual({ success: true });

        const unpinResult = await unpin.handler({ channel_id: CHANNEL, message_id: MESSAGE }, provider);
        expect(provider.unpinMessage).toHaveBeenCalledWith(CHANNEL, MESSAGE);
        expect(unpinResult).toEqual({ success: true });
    });
});

describe('reaction tools', () => {
    const CHANNEL = '234567890123456789';
    const MESSAGE = '456789012345678901';
    const USER = '567890123456789012';

    it('add_reaction returns success', async () => {
        const tool = findTool('add_reaction');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { channel_id: CHANNEL, message_id: MESSAGE, emoji: '👍' },
            provider,
        );
        expect(provider.addReaction).toHaveBeenCalledWith(CHANNEL, MESSAGE, '👍');
        expect(result).toEqual({ success: true });
    });

    it('remove_reaction passes optional user_id', async () => {
        const tool = findTool('remove_reaction');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { channel_id: CHANNEL, message_id: MESSAGE, emoji: '👍', user_id: USER },
            provider,
        );
        expect(provider.removeReaction).toHaveBeenCalledWith(CHANNEL, MESSAGE, '👍', USER);
        expect(result).toEqual({ success: true });
    });
});

describe('member tools', () => {
    const GUILD = '123456789012345678';
    const USER = '567890123456789012';

    it('list_members defaults limit to 100', async () => {
        const tool = findTool('list_members');
        const parsed = tool.schema.parse({ guild_id: GUILD });
        expect(parsed.limit).toBe(100);

        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, limit: 50 }, provider);
        expect(provider.listMembers).toHaveBeenCalledWith(GUILD, 50, undefined);
    });

    it('get_member passes guild_id and user_id', async () => {
        const tool = findTool('get_member');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, user_id: USER }, provider);
        expect(provider.getMember).toHaveBeenCalledWith(GUILD, USER);
    });

    it('get_user passes user_id', async () => {
        const tool = findTool('get_user');
        const provider = makeStubProvider();
        await tool.handler({ user_id: USER }, provider);
        expect(provider.getUser).toHaveBeenCalledWith(USER);
    });

    it('search_members defaults limit to 20', async () => {
        const tool = findTool('search_members');
        const parsed = tool.schema.parse({ guild_id: GUILD, query: 'al' });
        expect(parsed.limit).toBe(20);

        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, query: 'al', limit: 5 }, provider);
        expect(provider.searchMembers).toHaveBeenCalledWith(GUILD, 'al', 5);
    });
});

describe('role tools', () => {
    const GUILD = '123456789012345678';
    const USER = '567890123456789012';
    const ROLE = '678901234567890123';

    it('list_roles calls provider.listRoles', async () => {
        const tool = findTool('list_roles');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD }, provider);
        expect(provider.listRoles).toHaveBeenCalledWith(GUILD);
    });

    it('create_role transforms guild_id to guildId', async () => {
        const tool = findTool('create_role');
        const provider = makeStubProvider();
        await tool.handler(
            { guild_id: GUILD, name: 'VIP', color: 0xff00ff, mentionable: true, hoist: true },
            provider,
        );
        expect(provider.createRole).toHaveBeenCalledWith({
            guildId: GUILD,
            name: 'VIP',
            color: 0xff00ff,
            mentionable: true,
            hoist: true,
        });
    });

    it('create_role forwards permission flag names', async () => {
        const tool = findTool('create_role');
        const provider = makeStubProvider();
        await tool.handler(
            {
                guild_id: GUILD,
                name: 'Mod',
                permissions: ['KickMembers', 'ManageMessages'],
            },
            provider,
        );
        expect(provider.createRole).toHaveBeenCalledWith({
            guildId: GUILD,
            name: 'Mod',
            permissions: ['KickMembers', 'ManageMessages'],
        });
    });

    it('add_role returns success and passes arguments', async () => {
        const tool = findTool('add_role');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { guild_id: GUILD, user_id: USER, role_id: ROLE, reason: 'promo' },
            provider,
        );
        expect(provider.addRole).toHaveBeenCalledWith(GUILD, USER, ROLE, 'promo');
        expect(result).toEqual({ success: true });
    });

    it('remove_role returns success and passes arguments', async () => {
        const tool = findTool('remove_role');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { guild_id: GUILD, user_id: USER, role_id: ROLE, reason: 'demo' },
            provider,
        );
        expect(provider.removeRole).toHaveBeenCalledWith(GUILD, USER, ROLE, 'demo');
        expect(result).toEqual({ success: true });
    });
});

describe('moderation tools', () => {
    const GUILD = '123456789012345678';
    const USER = '567890123456789012';

    it('timeout_user converts duration_minutes to durationMs and returns expires_at', async () => {
        const tool = findTool('timeout_user');
        const provider = makeStubProvider();
        const before = Date.now();
        const result = await tool.handler(
            { guild_id: GUILD, user_id: USER, duration_minutes: 10, reason: 'spam' },
            provider,
        );
        expect(provider.timeoutUser).toHaveBeenCalledWith({
            guildId: GUILD,
            userId: USER,
            durationMs: 600_000,
            reason: 'spam',
        });
        expect((result as any).success).toBe(true);
        const expiresAtMs = Date.parse((result as any).expires_at);
        expect(expiresAtMs).toBeGreaterThanOrEqual(before + 600_000);
        expect(expiresAtMs).toBeLessThanOrEqual(Date.now() + 600_000 + 1000);
    });

    it('timeout_user rejects duration above 28 days', () => {
        const tool = findTool('timeout_user');
        expect(() => tool.schema.parse({ guild_id: GUILD, user_id: USER, duration_minutes: 40321 })).toThrow();
    });

    it('kick_user returns success and passes reason', async () => {
        const tool = findTool('kick_user');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { guild_id: GUILD, user_id: USER, reason: 'violation' },
            provider,
        );
        expect(provider.kickUser).toHaveBeenCalledWith({ guildId: GUILD, userId: USER, reason: 'violation' });
        expect(result).toEqual({ success: true });
    });

    it('ban_user converts delete_message_days to deleteMessageSeconds', async () => {
        const tool = findTool('ban_user');
        const provider = makeStubProvider();
        await tool.handler(
            { guild_id: GUILD, user_id: USER, reason: 'abuse', delete_message_days: 7 },
            provider,
        );
        expect(provider.banUser).toHaveBeenCalledWith({
            guildId: GUILD,
            userId: USER,
            reason: 'abuse',
            deleteMessageSeconds: 604_800,
        });
    });

    it('ban_user leaves deleteMessageSeconds undefined when delete_message_days is omitted', async () => {
        const tool = findTool('ban_user');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, user_id: USER, reason: 'abuse' }, provider);
        expect(provider.banUser).toHaveBeenCalledWith({
            guildId: GUILD,
            userId: USER,
            reason: 'abuse',
            deleteMessageSeconds: undefined,
        });
    });

    it('ban_user preserves delete_message_days of 0 as deleteMessageSeconds: 0', async () => {
        const tool = findTool('ban_user');
        const provider = makeStubProvider();
        await tool.handler(
            { guild_id: GUILD, user_id: USER, reason: 'abuse', delete_message_days: 0 },
            provider,
        );
        expect(provider.banUser).toHaveBeenCalledWith({
            guildId: GUILD,
            userId: USER,
            reason: 'abuse',
            deleteMessageSeconds: 0,
        });
    });

    it('ban_user rejects delete_message_days greater than 7', () => {
        const tool = findTool('ban_user');
        expect(() => tool.schema.parse({ guild_id: GUILD, user_id: USER, delete_message_days: 8 })).toThrow();
    });

    it('unban_user returns success and passes reason', async () => {
        const tool = findTool('unban_user');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { guild_id: GUILD, user_id: USER, reason: 'appeal' },
            provider,
        );
        expect(provider.unbanUser).toHaveBeenCalledWith(GUILD, USER, 'appeal');
        expect(result).toEqual({ success: true });
    });
});

describe('screening tools', () => {
    const GUILD = '123456789012345678';
    const CHANNEL = '234567890123456789';
    const EMOJI = '345678901234567890';

    it('get_membership_screening calls provider.getWelcomeScreen with the guild_id', async () => {
        const tool = findTool('get_membership_screening');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD }, provider);
        expect(provider.getWelcomeScreen).toHaveBeenCalledWith(GUILD);
    });

    it('get_membership_screening schema rejects missing guild_id', () => {
        const tool = findTool('get_membership_screening');
        expect(() => tool.schema.parse({})).toThrow();
    });

    it('update_membership_screening transforms snake_case to camelCase', async () => {
        const tool = findTool('update_membership_screening');
        const provider = makeStubProvider();
        await tool.handler(
            {
                guild_id: GUILD,
                enabled: true,
                description: 'Welcome!',
                welcome_channels: [
                    { channel_id: CHANNEL, description: 'General chat', emoji_name: 'wave', emoji_id: EMOJI },
                ],
            },
            provider,
        );
        expect(provider.updateWelcomeScreen).toHaveBeenCalledWith({
            guildId: GUILD,
            enabled: true,
            description: 'Welcome!',
            welcomeChannels: [
                { channelId: CHANNEL, description: 'General chat', emojiName: 'wave', emojiId: EMOJI },
            ],
        });
    });

    it('update_membership_screening omits undefined optional fields', async () => {
        const tool = findTool('update_membership_screening');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, enabled: false }, provider);
        expect(provider.updateWelcomeScreen).toHaveBeenCalledWith({
            guildId: GUILD,
            enabled: false,
            description: undefined,
            welcomeChannels: undefined,
        });
    });

    it('update_membership_screening schema rejects a welcome channel without channel_id', () => {
        const tool = findTool('update_membership_screening');
        expect(() =>
            tool.schema.parse({
                guild_id: GUILD,
                welcome_channels: [{ description: 'missing channel' }],
            }),
        ).toThrow();
    });

    it('update_membership_screening schema allows empty welcome_channels array', () => {
        const tool = findTool('update_membership_screening');
        expect(() => tool.schema.parse({ guild_id: GUILD, welcome_channels: [] })).not.toThrow();
    });
});

describe('monitoring tools', () => {
    const GUILD = '123456789012345678';
    const USER = '567890123456789012';

    it('get_audit_log defaults limit to 50', async () => {
        const tool = findTool('get_audit_log');
        const parsed = tool.schema.parse({ guild_id: GUILD });
        expect(parsed.limit).toBe(50);

        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, limit: 25 }, provider);
        expect(provider.getAuditLog).toHaveBeenCalledWith(GUILD, 25);
    });

    it('check_mentions defaults limit to 25', async () => {
        const tool = findTool('check_mentions');
        const parsed = tool.schema.parse({ guild_id: GUILD });
        expect(parsed.limit).toBe(25);

        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, user_id: USER, limit: 10 }, provider);
        expect(provider.checkMentions).toHaveBeenCalledWith(GUILD, USER, 10);
    });
});

// ═════════════════════════════════════════════════════════════════
// MEMBER ENHANCEMENT TOOLS
// ═════════════════════════════════════════════════════════════════

describe('member enhancement tools', () => {
    const GUILD = '123456789012345678';
    const USER = '567890123456789012';
    const USER2 = '678901234567890123';
    const USER3 = '789012345678901234';

    it('set_nickname calls provider.setNickname and returns success', async () => {
        const tool = findTool('set_nickname');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { guild_id: GUILD, user_id: USER, nickname: 'Cool Nick', reason: 'requested' },
            provider,
        );
        expect(provider.setNickname).toHaveBeenCalledWith(GUILD, USER, 'Cool Nick', 'requested');
        expect(result).toEqual({ success: true });
    });

    it('set_nickname schema rejects missing nickname', () => {
        const tool = findTool('set_nickname');
        expect(() => tool.schema.parse({ guild_id: GUILD, user_id: USER })).toThrow();
    });

    it('set_nickname accepts empty string to clear nickname', () => {
        const tool = findTool('set_nickname');
        expect(() => tool.schema.parse({ guild_id: GUILD, user_id: USER, nickname: '' })).not.toThrow();
    });

    it('bulk_ban calls provider.bulkBan and returns mapped result', async () => {
        const tool = findTool('bulk_ban');
        const provider = makeStubProvider();
        (provider.bulkBan as ReturnType<typeof vi.fn>).mockResolvedValue({ bannedCount: 2, failed: [USER3] });
        const result = await tool.handler(
            { guild_id: GUILD, user_ids: [USER, USER2, USER3], reason: 'raid', delete_message_seconds: 3600 },
            provider,
        );
        expect(provider.bulkBan).toHaveBeenCalledWith(GUILD, [USER, USER2, USER3], 'raid', 3600);
        expect(result).toEqual({ success: true, banned_count: 2, failed: [USER3] });
    });

    it('bulk_ban schema rejects empty user_ids array', () => {
        const tool = findTool('bulk_ban');
        expect(() => tool.schema.parse({ guild_id: GUILD, user_ids: [] })).toThrow();
    });

    it('bulk_ban schema rejects more than 200 user_ids', () => {
        const tool = findTool('bulk_ban');
        const ids = Array.from({ length: 201 }, (_, i) => String(i).padStart(18, '1'));
        expect(() => tool.schema.parse({ guild_id: GUILD, user_ids: ids })).toThrow();
    });

    it('list_bans defaults limit to 100', async () => {
        const tool = findTool('list_bans');
        const parsed = tool.schema.parse({ guild_id: GUILD });
        expect(parsed.limit).toBe(100);

        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, limit: 50 }, provider);
        expect(provider.listBans).toHaveBeenCalledWith(GUILD, 50, undefined);
    });

    it('list_bans passes after parameter for pagination', async () => {
        const tool = findTool('list_bans');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, limit: 10, after: USER }, provider);
        expect(provider.listBans).toHaveBeenCalledWith(GUILD, 10, USER);
    });

    it('prune_members defaults dry_run to false and transforms result fields', async () => {
        const tool = findTool('prune_members');
        const parsed = tool.schema.parse({ guild_id: GUILD, days: 7 });
        expect(parsed.dry_run).toBe(false);

        const provider = makeStubProvider();
        (provider.pruneMembers as ReturnType<typeof vi.fn>).mockResolvedValue({ prunedCount: 5, dryRun: false });
        const result = await tool.handler({ guild_id: GUILD, days: 7, dry_run: false }, provider);
        expect(provider.pruneMembers).toHaveBeenCalledWith(GUILD, 7, undefined, false);
        expect(result).toEqual({ pruned_count: 5, dry_run: false });
    });

    it('prune_members passes include_roles and dry_run', async () => {
        const tool = findTool('prune_members');
        const provider = makeStubProvider();
        (provider.pruneMembers as ReturnType<typeof vi.fn>).mockResolvedValue({ prunedCount: 12, dryRun: true });
        const result = await tool.handler(
            { guild_id: GUILD, days: 14, include_roles: [USER2], dry_run: true },
            provider,
        );
        expect(provider.pruneMembers).toHaveBeenCalledWith(GUILD, 14, [USER2], true);
        expect(result).toEqual({ pruned_count: 12, dry_run: true });
    });

    it('prune_members schema rejects days below 1', () => {
        const tool = findTool('prune_members');
        expect(() => tool.schema.parse({ guild_id: GUILD, days: 0 })).toThrow();
    });

    it('prune_members schema rejects days above 30', () => {
        const tool = findTool('prune_members');
        expect(() => tool.schema.parse({ guild_id: GUILD, days: 31 })).toThrow();
    });

    it('get_member_info calls provider.getMemberInfo', async () => {
        const tool = findTool('get_member_info');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, user_id: USER }, provider);
        expect(provider.getMemberInfo).toHaveBeenCalledWith(GUILD, USER);
    });

    it('get_member_info schema rejects missing user_id', () => {
        const tool = findTool('get_member_info');
        expect(() => tool.schema.parse({ guild_id: GUILD })).toThrow();
    });
});

// ═════════════════════════════════════════════════════════════════
// ROLE ENHANCEMENT TOOLS
// ═════════════════════════════════════════════════════════════════

describe('role enhancement tools', () => {
    const GUILD = '123456789012345678';
    const ROLE = '678901234567890123';

    it('edit_role transforms snake_case inputs and calls provider.editRole', async () => {
        const tool = findTool('edit_role');
        const provider = makeStubProvider();
        await tool.handler(
            {
                guild_id: GUILD,
                role_id: ROLE,
                name: 'Admin',
                color: 0xff0000,
                permissions: ['ADMINISTRATOR', 'MANAGE_GUILD'],
                hoist: true,
                mentionable: false,
            },
            provider,
        );
        expect(provider.editRole).toHaveBeenCalledWith({
            guildId: GUILD,
            roleId: ROLE,
            name: 'Admin',
            color: 0xff0000,
            permissions: ['ADMINISTRATOR', 'MANAGE_GUILD'],
            hoist: true,
            mentionable: false,
        });
    });

    it('edit_role schema rejects invalid permission flag', () => {
        const tool = findTool('edit_role');
        expect(() =>
            tool.schema.parse({ guild_id: GUILD, role_id: ROLE, permissions: ['INVALID_FLAG'] }),
        ).toThrow();
    });

    it('edit_role schema allows no optional fields', () => {
        const tool = findTool('edit_role');
        expect(() => tool.schema.parse({ guild_id: GUILD, role_id: ROLE })).not.toThrow();
    });

    it('delete_role calls provider.deleteRole and returns success with role_id', async () => {
        const tool = findTool('delete_role');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { guild_id: GUILD, role_id: ROLE, reason: 'obsolete' },
            provider,
        );
        expect(provider.deleteRole).toHaveBeenCalledWith(GUILD, ROLE, 'obsolete');
        expect(result).toEqual({ success: true, role_id: ROLE });
    });

    it('delete_role schema rejects missing role_id', () => {
        const tool = findTool('delete_role');
        expect(() => tool.schema.parse({ guild_id: GUILD })).toThrow();
    });

    it('get_role_members calls provider.getRoleMembers', async () => {
        const tool = findTool('get_role_members');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, role_id: ROLE }, provider);
        expect(provider.getRoleMembers).toHaveBeenCalledWith(GUILD, ROLE);
    });

    it('set_role_position calls provider.setRolePosition and returns success', async () => {
        const tool = findTool('set_role_position');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { guild_id: GUILD, role_id: ROLE, position: 5 },
            provider,
        );
        expect(provider.setRolePosition).toHaveBeenCalledWith(GUILD, ROLE, 5);
        expect(result).toEqual({ success: true });
    });

    it('set_role_position schema rejects negative position', () => {
        const tool = findTool('set_role_position');
        expect(() => tool.schema.parse({ guild_id: GUILD, role_id: ROLE, position: -1 })).toThrow();
    });

    it('set_role_position schema rejects missing position', () => {
        const tool = findTool('set_role_position');
        expect(() => tool.schema.parse({ guild_id: GUILD, role_id: ROLE })).toThrow();
    });

    it('set_role_icon calls provider.setRoleIcon and returns success', async () => {
        const tool = findTool('set_role_icon');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { guild_id: GUILD, role_id: ROLE, icon: '🎮' },
            provider,
        );
        expect(provider.setRoleIcon).toHaveBeenCalledWith(GUILD, ROLE, '🎮');
        expect(result).toEqual({ success: true });
    });

    it('set_role_icon accepts a URL', async () => {
        const tool = findTool('set_role_icon');
        const provider = makeStubProvider();
        await tool.handler(
            { guild_id: GUILD, role_id: ROLE, icon: 'https://example.com/icon.png' },
            provider,
        );
        expect(provider.setRoleIcon).toHaveBeenCalledWith(GUILD, ROLE, 'https://example.com/icon.png');
    });

    it('set_role_icon schema rejects missing icon', () => {
        const tool = findTool('set_role_icon');
        expect(() => tool.schema.parse({ guild_id: GUILD, role_id: ROLE })).toThrow();
    });
});

describe('webhook tools', () => {
    const CHANNEL = '234567890123456789';
    const WEBHOOK = '345678901234567890';
    const WEBHOOK_TOKEN = 'abc123token';
    const MESSAGE = '456789012345678901';
    const GUILD = '123456789012345678';

    it('create_webhook transforms snake_case to camelCase', async () => {
        const tool = findTool('create_webhook');
        const provider = makeStubProvider();
        await tool.handler(
            { channel_id: CHANNEL, name: 'my-hook', avatar: 'data:image/png;base64,abc' },
            provider,
        );
        expect(provider.createWebhook).toHaveBeenCalledWith({
            channelId: CHANNEL,
            name: 'my-hook',
            avatar: 'data:image/png;base64,abc',
        });
    });

    it('create_webhook schema rejects missing name', () => {
        const tool = findTool('create_webhook');
        expect(() => tool.schema.parse({ channel_id: CHANNEL })).toThrow();
    });

    it('create_webhook schema rejects name longer than 80 chars', () => {
        const tool = findTool('create_webhook');
        expect(() => tool.schema.parse({ channel_id: CHANNEL, name: 'a'.repeat(81) })).toThrow();
    });

    it('list_webhooks passes scope and id to provider', async () => {
        const tool = findTool('list_webhooks');
        const provider = makeStubProvider();
        await tool.handler({ scope: 'guild', id: GUILD }, provider);
        expect(provider.listWebhooks).toHaveBeenCalledWith('guild', GUILD);
    });

    it('list_webhooks passes channel scope', async () => {
        const tool = findTool('list_webhooks');
        const provider = makeStubProvider();
        await tool.handler({ scope: 'channel', id: CHANNEL }, provider);
        expect(provider.listWebhooks).toHaveBeenCalledWith('channel', CHANNEL);
    });

    it('list_webhooks schema rejects invalid scope', () => {
        const tool = findTool('list_webhooks');
        expect(() => tool.schema.parse({ scope: 'invalid', id: GUILD })).toThrow();
    });

    it('edit_webhook transforms snake_case to camelCase', async () => {
        const tool = findTool('edit_webhook');
        const provider = makeStubProvider();
        await tool.handler(
            { webhook_id: WEBHOOK, name: 'renamed', channel_id: CHANNEL },
            provider,
        );
        expect(provider.editWebhook).toHaveBeenCalledWith({
            webhookId: WEBHOOK,
            name: 'renamed',
            avatar: undefined,
            channelId: CHANNEL,
        });
    });

    it('delete_webhook returns success payload and passes reason', async () => {
        const tool = findTool('delete_webhook');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { webhook_id: WEBHOOK, reason: 'cleanup' },
            provider,
        );
        expect(provider.deleteWebhook).toHaveBeenCalledWith(WEBHOOK, 'cleanup');
        expect(result).toEqual({ success: true, webhook_id: WEBHOOK });
    });

    it('send_webhook_message transforms fields and passes to provider', async () => {
        const tool = findTool('send_webhook_message');
        const provider = makeStubProvider();
        await tool.handler(
            {
                webhook_id: WEBHOOK,
                webhook_token: WEBHOOK_TOKEN,
                content: 'hello',
                username: 'Bot',
                avatar_url: 'https://example.com/avatar.png',
            },
            provider,
        );
        expect(provider.sendWebhookMessage).toHaveBeenCalledWith({
            webhookId: WEBHOOK,
            webhookToken: WEBHOOK_TOKEN,
            content: 'hello',
            embeds: undefined,
            username: 'Bot',
            avatarUrl: 'https://example.com/avatar.png',
        });
    });

    it('send_webhook_message accepts embeds without content', async () => {
        const tool = findTool('send_webhook_message');
        const provider = makeStubProvider();
        await tool.handler(
            {
                webhook_id: WEBHOOK,
                webhook_token: WEBHOOK_TOKEN,
                embeds: [{ title: 'test' }],
            },
            provider,
        );
        expect(provider.sendWebhookMessage).toHaveBeenCalledWith({
            webhookId: WEBHOOK,
            webhookToken: WEBHOOK_TOKEN,
            content: undefined,
            embeds: [{ title: 'test' }],
            username: undefined,
            avatarUrl: undefined,
        });
    });

    it('send_webhook_message schema rejects missing webhook_token', () => {
        const tool = findTool('send_webhook_message');
        expect(() => tool.schema.parse({ webhook_id: WEBHOOK })).toThrow();
    });

    it('edit_webhook_message transforms fields and passes to provider', async () => {
        const tool = findTool('edit_webhook_message');
        const provider = makeStubProvider();
        await tool.handler(
            {
                webhook_id: WEBHOOK,
                webhook_token: WEBHOOK_TOKEN,
                message_id: MESSAGE,
                content: 'edited',
            },
            provider,
        );
        expect(provider.editWebhookMessage).toHaveBeenCalledWith({
            webhookId: WEBHOOK,
            webhookToken: WEBHOOK_TOKEN,
            messageId: MESSAGE,
            content: 'edited',
            embeds: undefined,
        });
    });

    it('delete_webhook_message returns success and calls provider', async () => {
        const tool = findTool('delete_webhook_message');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { webhook_id: WEBHOOK, webhook_token: WEBHOOK_TOKEN, message_id: MESSAGE },
            provider,
        );
        expect(provider.deleteWebhookMessage).toHaveBeenCalledWith(WEBHOOK, WEBHOOK_TOKEN, MESSAGE);
        expect(result).toEqual({ success: true });
    });

    it('fetch_webhook_message calls provider with correct arguments', async () => {
        const tool = findTool('fetch_webhook_message');
        const provider = makeStubProvider();
        await tool.handler(
            { webhook_id: WEBHOOK, webhook_token: WEBHOOK_TOKEN, message_id: MESSAGE },
            provider,
        );
        expect(provider.fetchWebhookMessage).toHaveBeenCalledWith(WEBHOOK, WEBHOOK_TOKEN, MESSAGE);
    });

    it('fetch_webhook_message schema rejects missing message_id', () => {
        const tool = findTool('fetch_webhook_message');
        expect(() => tool.schema.parse({ webhook_id: WEBHOOK, webhook_token: WEBHOOK_TOKEN })).toThrow();
    });
});

describe('permission tools', () => {
    const CHANNEL = '234567890123456789';
    const GUILD = '123456789012345678';
    const ROLE = '678901234567890123';
    const USER = '567890123456789012';
    const SOURCE = '345678901234567890';
    const TARGET = '456789012345678901';

    it('get_channel_permissions calls provider.getChannelPermissions', async () => {
        const tool = findTool('get_channel_permissions');
        const provider = makeStubProvider();
        await tool.handler({ channel_id: CHANNEL }, provider);
        expect(provider.getChannelPermissions).toHaveBeenCalledWith(CHANNEL);
    });

    it('get_channel_permissions schema rejects missing channel_id', () => {
        const tool = findTool('get_channel_permissions');
        expect(() => tool.schema.parse({})).toThrow();
    });

    it('set_role_permission passes allow and deny arrays to provider', async () => {
        const tool = findTool('set_role_permission');
        const provider = makeStubProvider();
        const result = await tool.handler(
            {
                channel_id: CHANNEL,
                role_id: ROLE,
                allow: ['SEND_MESSAGES', 'VIEW_CHANNEL'],
                deny: ['MANAGE_CHANNELS'],
            },
            provider,
        );
        expect(provider.setRolePermission).toHaveBeenCalledWith(
            CHANNEL,
            ROLE,
            ['SEND_MESSAGES', 'VIEW_CHANNEL'],
            ['MANAGE_CHANNELS'],
        );
        expect(result).toEqual({ success: true, channel_id: CHANNEL, role_id: ROLE });
    });

    it('set_role_permission defaults allow and deny to empty arrays', () => {
        const tool = findTool('set_role_permission');
        const parsed = tool.schema.parse({ channel_id: CHANNEL, role_id: ROLE });
        expect(parsed.allow).toEqual([]);
        expect(parsed.deny).toEqual([]);
    });

    it('set_role_permission schema rejects invalid permission flag', () => {
        const tool = findTool('set_role_permission');
        expect(() =>
            tool.schema.parse({ channel_id: CHANNEL, role_id: ROLE, allow: ['BOGUS_FLAG'] }),
        ).toThrow();
    });

    it('set_member_permission passes allow and deny arrays to provider', async () => {
        const tool = findTool('set_member_permission');
        const provider = makeStubProvider();
        const result = await tool.handler(
            {
                channel_id: CHANNEL,
                user_id: USER,
                allow: ['READ_MESSAGE_HISTORY'],
                deny: ['SEND_MESSAGES'],
            },
            provider,
        );
        expect(provider.setMemberPermission).toHaveBeenCalledWith(
            CHANNEL,
            USER,
            ['READ_MESSAGE_HISTORY'],
            ['SEND_MESSAGES'],
        );
        expect(result).toEqual({ success: true, channel_id: CHANNEL, user_id: USER });
    });

    it('set_member_permission defaults allow and deny to empty arrays', () => {
        const tool = findTool('set_member_permission');
        const parsed = tool.schema.parse({ channel_id: CHANNEL, user_id: USER });
        expect(parsed.allow).toEqual([]);
        expect(parsed.deny).toEqual([]);
    });

    it('reset_channel_permissions returns success with channel_id', async () => {
        const tool = findTool('reset_channel_permissions');
        const provider = makeStubProvider();
        const result = await tool.handler({ channel_id: CHANNEL }, provider);
        expect(provider.resetChannelPermissions).toHaveBeenCalledWith(CHANNEL);
        expect(result).toEqual({ success: true, channel_id: CHANNEL });
    });

    it('copy_permissions returns success and passes source and target', async () => {
        const tool = findTool('copy_permissions');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { source_channel_id: SOURCE, target_channel_id: TARGET },
            provider,
        );
        expect(provider.copyPermissions).toHaveBeenCalledWith(SOURCE, TARGET);
        expect(result).toEqual({ success: true, source_channel_id: SOURCE, target_channel_id: TARGET });
    });

    it('copy_permissions schema rejects missing target_channel_id', () => {
        const tool = findTool('copy_permissions');
        expect(() => tool.schema.parse({ source_channel_id: SOURCE })).toThrow();
    });

    it('audit_permissions returns provider result directly', async () => {
        const tool = findTool('audit_permissions');
        const provider = makeStubProvider();
        const mockAudit = [{ channel_id: CHANNEL, overwrites: [] }];
        (provider.auditPermissions as ReturnType<typeof vi.fn>).mockResolvedValue(mockAudit);
        const result = await tool.handler({ guild_id: GUILD }, provider);
        expect(provider.auditPermissions).toHaveBeenCalledWith(GUILD);
        expect(result).toEqual(mockAudit);
    });

    it('audit_permissions schema rejects missing guild_id', () => {
        const tool = findTool('audit_permissions');
        expect(() => tool.schema.parse({})).toThrow();
    });
});

describe('forum tools', () => {
    const GUILD = '123456789012345678';
    const CHANNEL = '234567890123456789';
    const POST = '345678901234567890';
    const TAG_A = '456789012345678901';
    const TAG_B = '567890123456789012';

    it('get_forum_channels calls provider.getForumChannels with guild_id', async () => {
        const tool = findTool('get_forum_channels');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD }, provider);
        expect(provider.getForumChannels).toHaveBeenCalledWith(GUILD);
    });

    it('get_forum_channels schema rejects missing guild_id', () => {
        const tool = findTool('get_forum_channels');
        expect(() => tool.schema.parse({})).toThrow();
    });

    it('create_forum_post transforms snake_case to camelCase and converts auto_archive_duration', async () => {
        const tool = findTool('create_forum_post');
        const provider = makeStubProvider();
        await tool.handler(
            {
                channel_id: CHANNEL,
                name: 'New topic',
                content: 'First post body',
                tag_ids: [TAG_A, TAG_B],
                auto_archive_duration: '1440',
            },
            provider,
        );
        expect(provider.createForumPost).toHaveBeenCalledWith({
            channelId: CHANNEL,
            name: 'New topic',
            content: 'First post body',
            tagIds: [TAG_A, TAG_B],
            autoArchiveDuration: 1440,
        });
    });

    it('create_forum_post schema requires name and content', () => {
        const tool = findTool('create_forum_post');
        expect(() => tool.schema.parse({ channel_id: CHANNEL })).toThrow();
        expect(() => tool.schema.parse({ channel_id: CHANNEL, name: 'x' })).toThrow();
    });

    it('create_forum_post schema rejects invalid auto_archive_duration', () => {
        const tool = findTool('create_forum_post');
        expect(() => tool.schema.parse({
            channel_id: CHANNEL,
            name: 'x',
            content: 'y',
            auto_archive_duration: '99',
        })).toThrow();
    });

    it('get_forum_post calls provider.getForumPost', async () => {
        const tool = findTool('get_forum_post');
        const provider = makeStubProvider();
        await tool.handler({ post_id: POST }, provider);
        expect(provider.getForumPost).toHaveBeenCalledWith(POST);
    });

    it('list_forum_threads passes archived and limit', async () => {
        const tool = findTool('list_forum_threads');
        const provider = makeStubProvider();
        await tool.handler({ channel_id: CHANNEL, archived: true, limit: 10 }, provider);
        expect(provider.listForumThreads).toHaveBeenCalledWith(CHANNEL, true, 10);
    });

    it('list_forum_threads rejects limit greater than 100', () => {
        const tool = findTool('list_forum_threads');
        expect(() => tool.schema.parse({ channel_id: CHANNEL, limit: 101 })).toThrow();
    });

    it('delete_forum_post returns success payload', async () => {
        const tool = findTool('delete_forum_post');
        const provider = makeStubProvider();
        const result = await tool.handler({ post_id: POST, reason: 'spam' }, provider);
        expect(provider.deleteForumPost).toHaveBeenCalledWith(POST, 'spam');
        expect(result).toEqual({ success: true, post_id: POST });
    });

    it('get_forum_tags calls provider.getForumTags', async () => {
        const tool = findTool('get_forum_tags');
        const provider = makeStubProvider();
        await tool.handler({ channel_id: CHANNEL }, provider);
        expect(provider.getForumTags).toHaveBeenCalledWith(CHANNEL);
    });

    it('set_forum_tags passes tags array to provider', async () => {
        const tool = findTool('set_forum_tags');
        const provider = makeStubProvider();
        await tool.handler(
            {
                channel_id: CHANNEL,
                tags: [
                    { name: 'Bug', moderated: true },
                    { name: 'Feature', emoji: { name: '💡' } },
                ],
            },
            provider,
        );
        expect(provider.setForumTags).toHaveBeenCalledWith(CHANNEL, [
            { name: 'Bug', moderated: true },
            { name: 'Feature', emoji: { name: '💡' } },
        ]);
    });

    it('set_forum_tags schema requires tag name', () => {
        const tool = findTool('set_forum_tags');
        expect(() => tool.schema.parse({ channel_id: CHANNEL, tags: [{ moderated: true }] })).toThrow();
    });

    it('update_forum_post transforms applied_tag_ids to appliedTagIds', async () => {
        const tool = findTool('update_forum_post');
        const provider = makeStubProvider();
        await tool.handler(
            {
                post_id: POST,
                name: 'Renamed',
                archived: true,
                locked: false,
                applied_tag_ids: [TAG_A],
            },
            provider,
        );
        expect(provider.updateForumPost).toHaveBeenCalledWith({
            postId: POST,
            name: 'Renamed',
            archived: true,
            locked: false,
            appliedTagIds: [TAG_A],
        });
    });

    it('reply_to_forum transforms content and embeds', async () => {
        const tool = findTool('reply_to_forum');
        const provider = makeStubProvider();
        await tool.handler(
            { post_id: POST, content: 'hello', embeds: [{ title: 'hi' }] },
            provider,
        );
        expect(provider.replyToForum).toHaveBeenCalledWith({
            postId: POST,
            content: 'hello',
            embeds: [{ title: 'hi' }],
        });
    });

    it('create_forum_post leaves autoArchiveDuration undefined when omitted', async () => {
        const tool = findTool('create_forum_post');
        const provider = makeStubProvider();
        await tool.handler({ channel_id: CHANNEL, name: 'x', content: 'y' }, provider);
        expect(provider.createForumPost).toHaveBeenCalledWith({
            channelId: CHANNEL,
            name: 'x',
            content: 'y',
            tagIds: undefined,
            autoArchiveDuration: undefined,
        });
    });

    it('list_forum_threads defaults archived and limit to undefined', async () => {
        const tool = findTool('list_forum_threads');
        const provider = makeStubProvider();
        await tool.handler({ channel_id: CHANNEL }, provider);
        expect(provider.listForumThreads).toHaveBeenCalledWith(CHANNEL, undefined, undefined);
    });

    it('delete_forum_post passes undefined reason when omitted', async () => {
        const tool = findTool('delete_forum_post');
        const provider = makeStubProvider();
        const result = await tool.handler({ post_id: POST }, provider);
        expect(provider.deleteForumPost).toHaveBeenCalledWith(POST, undefined);
        expect(result).toEqual({ success: true, post_id: POST });
    });

    it('set_forum_tags accepts empty tags array', () => {
        const tool = findTool('set_forum_tags');
        expect(() => tool.schema.parse({ channel_id: CHANNEL, tags: [] })).not.toThrow();
    });
});

describe('invite tools', () => {
    const GUILD = '123456789012345678';
    const CHANNEL = '234567890123456789';
    const CODE = 'abc123';

    it('list_invites calls provider.listInvites with the guild_id', async () => {
        const tool = findTool('list_invites');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD }, provider);
        expect(provider.listInvites).toHaveBeenCalledWith(GUILD);
    });

    it('list_invites schema rejects missing guild_id', () => {
        const tool = findTool('list_invites');
        expect(() => tool.schema.parse({})).toThrow();
    });

    it('list_channel_invites calls provider.listChannelInvites with the channel_id', async () => {
        const tool = findTool('list_channel_invites');
        const provider = makeStubProvider();
        await tool.handler({ channel_id: CHANNEL }, provider);
        expect(provider.listChannelInvites).toHaveBeenCalledWith(CHANNEL);
    });

    it('get_invite calls provider.getInvite with the code', async () => {
        const tool = findTool('get_invite');
        const provider = makeStubProvider();
        await tool.handler({ code: CODE }, provider);
        expect(provider.getInvite).toHaveBeenCalledWith(CODE);
    });

    it('get_invite schema rejects missing code', () => {
        const tool = findTool('get_invite');
        expect(() => tool.schema.parse({})).toThrow();
    });

    it('create_invite transforms snake_case to camelCase', async () => {
        const tool = findTool('create_invite');
        const provider = makeStubProvider();
        await tool.handler(
            {
                channel_id: CHANNEL,
                max_uses: 10,
                max_age: 3600,
                temporary: true,
                unique: false,
            },
            provider,
        );
        expect(provider.createInvite).toHaveBeenCalledWith({
            channelId: CHANNEL,
            maxUses: 10,
            maxAge: 3600,
            temporary: true,
            unique: false,
        });
    });

    it('create_invite accepts only channel_id', async () => {
        const tool = findTool('create_invite');
        const provider = makeStubProvider();
        await tool.handler({ channel_id: CHANNEL }, provider);
        expect(provider.createInvite).toHaveBeenCalledWith({
            channelId: CHANNEL,
            maxUses: undefined,
            maxAge: undefined,
            temporary: undefined,
            unique: undefined,
        });
    });

    it('create_invite schema rejects non-number max_uses', () => {
        const tool = findTool('create_invite');
        expect(() => tool.schema.parse({ channel_id: CHANNEL, max_uses: 'lots' })).toThrow();
    });

    it('delete_invite returns success payload and passes reason', async () => {
        const tool = findTool('delete_invite');
        const provider = makeStubProvider();
        const result = await tool.handler({ code: CODE, reason: 'revoked' }, provider);
        expect(provider.deleteInvite).toHaveBeenCalledWith(CODE, 'revoked');
        expect(result).toEqual({ success: true, code: CODE });
    });
});

describe('dm tools', () => {
    const USER = '567890123456789012';

    it('send_dm calls provider.sendDM with camelCase fields', async () => {
        const tool = findTool('send_dm');
        const provider = makeStubProvider();
        await tool.handler({ user_id: USER, content: 'hi' }, provider);
        expect(provider.sendDM).toHaveBeenCalledWith({
            userId: USER,
            content: 'hi',
            embeds: undefined,
        });
    });

    it('send_dm accepts embeds without content', async () => {
        const tool = findTool('send_dm');
        const provider = makeStubProvider();
        await tool.handler({ user_id: USER, embeds: [{ title: 'hi' }] }, provider);
        expect(provider.sendDM).toHaveBeenCalledWith({
            userId: USER,
            content: undefined,
            embeds: [{ title: 'hi' }],
        });
    });

    it('send_dm schema rejects missing user_id', () => {
        const tool = findTool('send_dm');
        expect(() => tool.schema.parse({ content: 'hi' })).toThrow();
    });
});

describe('scheduled event tools', () => {
    const GUILD = '123456789012345678';
    const EVENT = '234567890123456789';
    const CHANNEL = '345678901234567890';
    const START = '2030-01-01T00:00:00Z';
    const END = '2030-01-01T02:00:00Z';

    it('list_scheduled_events calls provider.listScheduledEvents with guild_id', async () => {
        const tool = findTool('list_scheduled_events');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD }, provider);
        expect(provider.listScheduledEvents).toHaveBeenCalledWith(GUILD);
    });

    it('list_scheduled_events schema rejects missing guild_id', () => {
        const tool = findTool('list_scheduled_events');
        expect(() => tool.schema.parse({})).toThrow();
    });

    it('get_scheduled_event passes guild_id and event_id', async () => {
        const tool = findTool('get_scheduled_event');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, event_id: EVENT }, provider);
        expect(provider.getScheduledEvent).toHaveBeenCalledWith(GUILD, EVENT);
    });

    it('create_scheduled_event transforms snake_case to camelCase and maps entity_type to uppercase', async () => {
        const tool = findTool('create_scheduled_event');
        const provider = makeStubProvider();
        await tool.handler(
            {
                guild_id: GUILD,
                name: 'Raid Night',
                entity_type: 'voice',
                scheduled_start_time: START,
                channel_id: CHANNEL,
                privacy_level: 'GUILD_ONLY',
                description: 'Come hang out',
            },
            provider,
        );
        expect(provider.createScheduledEvent).toHaveBeenCalledWith({
            guildId: GUILD,
            name: 'Raid Night',
            entityType: 'VOICE',
            scheduledStartTime: START,
            scheduledEndTime: undefined,
            description: 'Come hang out',
            channelId: CHANNEL,
            location: undefined,
            privacyLevel: 'GUILD_ONLY',
        });
    });

    it('create_scheduled_event accepts external with location and end time', async () => {
        const tool = findTool('create_scheduled_event');
        const provider = makeStubProvider();
        await tool.handler(
            {
                guild_id: GUILD,
                name: 'Meetup',
                entity_type: 'external',
                scheduled_start_time: START,
                scheduled_end_time: END,
                location: 'Central Park',
                privacy_level: 'GUILD_ONLY',
            },
            provider,
        );
        expect(provider.createScheduledEvent).toHaveBeenCalledWith({
            guildId: GUILD,
            name: 'Meetup',
            entityType: 'EXTERNAL',
            scheduledStartTime: START,
            scheduledEndTime: END,
            description: undefined,
            channelId: undefined,
            location: 'Central Park',
            privacyLevel: 'GUILD_ONLY',
        });
    });

    it('create_scheduled_event schema rejects invalid entity_type', () => {
        const tool = findTool('create_scheduled_event');
        expect(() =>
            tool.schema.parse({
                guild_id: GUILD,
                name: 'x',
                entity_type: 'bogus',
                scheduled_start_time: START,
            }),
        ).toThrow();
    });

    it('create_scheduled_event schema rejects voice/stage without channel_id', () => {
        const tool = findTool('create_scheduled_event');
        expect(() =>
            tool.schema.parse({
                guild_id: GUILD,
                name: 'x',
                entity_type: 'voice',
                scheduled_start_time: START,
            }),
        ).toThrow();
    });

    it('create_scheduled_event schema rejects external without location', () => {
        const tool = findTool('create_scheduled_event');
        expect(() =>
            tool.schema.parse({
                guild_id: GUILD,
                name: 'x',
                entity_type: 'external',
                scheduled_start_time: START,
                scheduled_end_time: END,
            }),
        ).toThrow();
    });

    it('create_scheduled_event schema rejects external without scheduled_end_time', () => {
        const tool = findTool('create_scheduled_event');
        expect(() =>
            tool.schema.parse({
                guild_id: GUILD,
                name: 'x',
                entity_type: 'external',
                scheduled_start_time: START,
                location: 'Somewhere',
            }),
        ).toThrow();
    });

    it('edit_scheduled_event forwards only provided fields', async () => {
        const tool = findTool('edit_scheduled_event');
        const provider = makeStubProvider();
        await tool.handler(
            {
                guild_id: GUILD,
                event_id: EVENT,
                name: 'New Name',
                description: 'Updated',
            },
            provider,
        );
        expect(provider.editScheduledEvent).toHaveBeenCalledWith({
            guildId: GUILD,
            eventId: EVENT,
            name: 'New Name',
            description: 'Updated',
            entityType: undefined,
            scheduledStartTime: undefined,
            scheduledEndTime: undefined,
            channelId: undefined,
            location: undefined,
            privacyLevel: undefined,
        });
    });

    it('delete_scheduled_event returns success payload', async () => {
        const tool = findTool('delete_scheduled_event');
        const provider = makeStubProvider();
        const result = await tool.handler({ guild_id: GUILD, event_id: EVENT }, provider);
        expect(provider.deleteScheduledEvent).toHaveBeenCalledWith(GUILD, EVENT);
        expect(result).toEqual({ success: true, event_id: EVENT });
    });

    it('get_event_subscribers passes guild_id, event_id, and optional limit', async () => {
        const tool = findTool('get_event_subscribers');
        const provider = makeStubProvider();
        await tool.handler({ guild_id: GUILD, event_id: EVENT, limit: 50 }, provider);
        expect(provider.getEventSubscribers).toHaveBeenCalledWith(GUILD, EVENT, 50);
    });

    it('get_event_subscribers rejects limit greater than 100', () => {
        const tool = findTool('get_event_subscribers');
        expect(() => tool.schema.parse({ guild_id: GUILD, event_id: EVENT, limit: 101 })).toThrow();
    });

    it('create_event_invite calls provider.createEventInvite with guild/event/channel', async () => {
        const tool = findTool('create_event_invite');
        const provider = makeStubProvider();
        const result = await tool.handler(
            { guild_id: GUILD, event_id: EVENT, channel_id: CHANNEL },
            provider,
        );
        expect(provider.createEventInvite).toHaveBeenCalledWith(GUILD, EVENT, CHANNEL);
        expect(result).toEqual({ code: 'abc', url: 'https://discord.gg/abc?event=ev1', eventId: 'ev1' });
    });
});

// ─── replace_in_channel_names ───────────────────────────────────

describe('planChannelRenames', () => {
    const channels = [
        { id: '1', name: 'ᯓ・geral', parentId: null },
        { id: '2', name: 'ᯓ・avisos', parentId: '10' },
        { id: '3', name: 'regras', parentId: '10' },
        { id: '4', name: 'ᯓ・ᯓ・duplo', parentId: '10' },
    ];

    it('replaces a unicode literal in every matching name (all occurrences)', () => {
        expect(planChannelRenames(channels, { find: 'ᯓ', replace: '〢' })).toEqual([
            { id: '1', oldName: 'ᯓ・geral', newName: '〢・geral' },
            { id: '2', oldName: 'ᯓ・avisos', newName: '〢・avisos' },
            { id: '4', oldName: 'ᯓ・ᯓ・duplo', newName: '〢・〢・duplo' },
        ]);
    });

    it('treats the literal as literal (regex metachars, $ in replace)', () => {
        const out = planChannelRenames([{ id: '1', name: 'a.b|c', parentId: null }], {
            find: '.',
            replace: '$1',
        });
        expect(out).toEqual([{ id: '1', oldName: 'a.b|c', newName: 'a$1b|c' }]);
    });

    it('is case-sensitive and skips names that do not change', () => {
        expect(planChannelRenames(channels, { find: 'GERAL', replace: 'x' })).toEqual([]);
    });

    it('limits to one category when categoryId is set', () => {
        const out = planChannelRenames(channels, { find: 'ᯓ', replace: '〢', categoryId: '10' });
        expect(out.map(r => r.id)).toEqual(['2', '4']);
    });

    it('supports regex with backrefs and the unicode flag (astral emoji as one char)', () => {
        const out = planChannelRenames(
            [
                { id: '1', name: '📢-avisos-01', parentId: null },
                { id: '2', name: 'chat', parentId: null },
            ],
            { find: '^(.)-(\\w+)-\\d+$', replace: '$1・$2', regex: true }
        );
        expect(out).toEqual([{ id: '1', oldName: '📢-avisos-01', newName: '📢・avisos' }]);
    });

    it('rejects empty find, invalid regex and nested quantifiers', () => {
        expect(() => planChannelRenames(channels, { find: '', replace: 'x' })).toThrow();
        expect(() => planChannelRenames(channels, { find: '(', replace: 'x', regex: true })).toThrow();
        expect(() => planChannelRenames(channels, { find: '(a+)+$', replace: 'x', regex: true })).toThrow(/nested/);
    });

    it('rejects nested repetition hidden behind extra groups, keeps ordinary groups', () => {
        const nested = ['^((a+))+$', '(?:a*b)*', '((a)+)*', '(x(a{2,})y){3,}'];
        for (const find of nested) {
            expect(() => planChannelRenames(channels, { find, replace: 'x', regex: true }), find).toThrow(/nested/);
        }
        const ok = ['^(\\w+)-(\\d+)$', '(?:ab)+', '[(a+)]+', '(a+)?', '\\(a+\\)+', '(ᯓ)・(.*)'];
        for (const find of ok) {
            expect(() => planChannelRenames(channels, { find, replace: 'x', regex: true }), find).not.toThrow();
        }
    });

    it('rejects alternation in a repeated group and too many unbounded quantifiers, fast', () => {
        // Each of these took seconds on a 25-100 char name before the guard (event loop frozen).
        const slowName = 'regras-e-informacoes-gerais-' + 'a'.repeat(60);
        const many = Array.from({ length: 500 }, (_, i) => ({ id: String(i), name: slowName, parentId: null }));
        const dangerous = ['(a|a)+$', '(.|.)+!', '(a|aa)*$', '((a|b))+', '(x(a|b)y){2,}', '.*.*.*!', '(.*){3}!', '(a+){10}$', '(.|.){20}!'];
        for (const find of dangerous) {
            const t = performance.now();
            expect(() => planChannelRenames(many, { find, replace: 'x', regex: true }), find).toThrow(/regex rejected/);
            expect(performance.now() - t, find).toBeLessThan(50);
        }
    });

    it('accepts bounded repeats and \\p{…}/\\u{…}/\\k<…> escapes, and runs them fast', () => {
        const ok = ['(\\p{L})+', '(\\u{1F4E2})+', '(\\d+){2}', '(?<n>a)\\k<n>+', '(a|b){3}', '(\\p{Emoji})・(.*)', '(?:ab){2}-\\d+?'];
        const many = Array.from({ length: 500 }, (_, i) => ({ id: String(i), name: 'a'.repeat(100), parentId: null }));
        for (const find of ok) {
            const t = performance.now();
            expect(() => planChannelRenames(many, { find, replace: 'x', regex: true }), find).not.toThrow();
            expect(performance.now() - t, find).toBeLessThan(500);
        }
        const out = planChannelRenames([{ id: '1', name: '📢・avisos', parentId: null }], { find: '\\u{1F4E2}', replace: '〢', regex: true });
        expect(out[0].newName).toBe('〢・avisos');
    });

    it('rejects, on the clock, slow patterns the structural guard lets through', () => {
        // Breaks if the time budget around the regex run is removed. Both patterns pass the
        // structural guard (bounded `{3}` nesting; bounded `{0,100}` in a row) and froze the
        // process on one 20-char name. Names are sized so a regression fails in seconds instead
        // of hanging the runner, and so the unguarded cost stays several times over the budget
        // even after V8 compiles the regex to native code (the second pattern on 60 chars: ~2 s
        // compiled, ~10 s interpreted; on 40 chars it dropped to ~150 ms and slipped under it).
        const slow: [string, string][] = [
            ['(((((a?){3}){3}){3}){3}){3}!', 'aaaa'],
            ['.{0,100}.{0,100}.{0,100}.{0,100}.{0,100}.{0,100}!', 'a'.repeat(60)],
        ];
        for (const [find, name] of slow) {
            const t = performance.now();
            expect(() => planChannelRenames([{ id: '1', name, parentId: null }], { find, replace: 'x', regex: true }), find).toThrow(
                /regex rejected: too slow/
            );
            expect(performance.now() - t, find).toBeLessThan(1000);
        }
    });

    it('shares one time budget across all channels (500 names cannot add up to seconds)', () => {
        // Breaks if the budget is applied per name: one 20-char name costs 2-30 ms (accepted),
        // 1200 of them cost ~2 s once the regex is compiled and more before that.
        const find = '.{0,100}.{0,100}.{0,100}.{0,100}.{0,100}.{0,100}!';
        const many = Array.from({ length: 1200 }, (_, i) => ({ id: String(i), name: 'a'.repeat(20), parentId: null }));
        expect(() => planChannelRenames(many.slice(0, 1), { find, replace: 'x', regex: true })).not.toThrow();
        const t = performance.now();
        expect(() => planChannelRenames(many, { find, replace: 'x', regex: true })).toThrow(/regex rejected: too slow/);
        expect(performance.now() - t).toBeLessThan(1000);
    });
});

describe('replace_in_channel_names tool', () => {
    const guild_id = '123456789012345678';

    it('schema requires find and validates category_id', () => {
        const tool = findTool('replace_in_channel_names');
        expect(() => tool.schema.parse({ guild_id, find: 'ᯓ', replace: '〢' })).not.toThrow();
        expect(() => tool.schema.parse({ guild_id, find: '', replace: '〢' })).toThrow();
        expect(() => tool.schema.parse({ guild_id, replace: '〢' })).toThrow();
        expect(() => tool.schema.parse({ guild_id, find: 'a', replace: 'b', category_id: 'x' })).toThrow();
    });

    it('is a non-destructive channels tool', () => {
        const tool = findTool('replace_in_channel_names');
        expect(tool.category).toBe('channels');
        expect(tool.isDestructive).toBe(false);
    });

    it('renames each match sequentially and reports renamed + failed', async () => {
        const provider = makeStubProvider();
        (provider.getChannels as any).mockResolvedValue([
            { id: '1', name: 'ᯓ・geral', parentId: null },
            { id: '2', name: 'regras', parentId: null },
            { id: '3', name: 'ᯓ・avisos', parentId: null },
            { id: '4', name: 'ᯓ・regras-finais', parentId: null },
        ]);
        (provider.editChannel as any).mockImplementation(async ({ channelId, name }: any) => {
            if (channelId === '3') throw new Error('Missing Permissions');
            return { id: channelId, name };
        });

        const out = await findTool('replace_in_channel_names').handler(
            { guild_id, find: 'ᯓ', replace: '〢' },
            provider
        );

        expect(provider.getChannels).toHaveBeenCalledWith(guild_id);
        expect(provider.editChannel).toHaveBeenCalledTimes(3);
        expect(provider.editChannel).toHaveBeenNthCalledWith(1, { channelId: '1', name: '〢・geral' });
        expect(out).toEqual({
            success: false,
            matched: 3,
            renamed: [
                { id: '1', oldName: 'ᯓ・geral', newName: '〢・geral' },
                { id: '4', oldName: 'ᯓ・regras-finais', newName: '〢・regras-finais' },
            ],
            failed: [
                { id: '3', oldName: 'ᯓ・avisos', newName: '〢・avisos', error: 'Missing Permissions' },
            ],
        });
    });

    it('reports the name Discord actually stored', async () => {
        const provider = makeStubProvider();
        (provider.getChannels as any).mockResolvedValue([{ id: '1', name: 'a', parentId: null }]);
        (provider.editChannel as any).mockResolvedValue({ id: '1', name: 'b-c' });
        const out = await findTool('replace_in_channel_names').handler(
            { guild_id, find: 'a', replace: 'B C' },
            provider
        );
        expect(out.renamed).toEqual([{ id: '1', oldName: 'a', newName: 'b-c' }]);
    });
});

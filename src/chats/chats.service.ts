import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Activity } from '../activities/entities/activity.entity';
import { ActivityParticipant } from '../activities/entities/activity-participant.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { NOTIFICATION_TYPES } from '../notifications/notification.types';
import { User } from '../users/entities/user.entity';
import { ActivityChat } from './entities/activity-chat.entity';
import {
  ChatAccessRequest,
  type ChatAccessRequestStatus,
} from './entities/chat-access-request.entity';
import { ChatMember } from './entities/chat-member.entity';
import { ChatMessage } from './entities/chat-message.entity';

export type ChatListItemDto = {
  id: string;
  activityId: string;
  activityTitle: string;
  lastMessage: string;
  lastAt: string | null;
  unread: number;
  state: string;
  canSend: boolean;
  muted: boolean;
};

export type ChatMessageDto = {
  id: string;
  chatId: string;
  senderId: string | null;
  senderName: string;
  messageType: 'text' | 'image' | 'system';
  message?: string;
  systemEventType?: string | null;
  createdAt: string;
  isMine?: boolean;
  seenByCount?: number;
};

export type ChatMemberDto = {
  id: string;
  userId: string;
  fullName: string;
  username: string | null;
  profilePhoto: string | null;
  role: 'host' | 'member';
  lastReadAt: string | null;
  isMuted: boolean;
};

export type ChatDetailDto = {
  id: string;
  activityId: string;
  activityTitle: string;
  state: string;
  canSend: boolean;
  lastMessage: string | null;
  lastAt: string | null;
  muted: boolean;
  mutedUntil: string | null;
  isHost: boolean;
  memberCount: number;
  meetup: {
    startDatetime: string;
    endDatetime: string | null;
    locationName: string;
    city: string;
    latitude: number | null;
    longitude: number | null;
  };
};

export type ChatAccessStatusDto = {
  activityId: string;
  chatId: string | null;
  isHost: boolean;
  isParticipant: boolean;
  /** none | locked | pending | rejected | approved */
  accessStatus: 'none' | 'locked' | 'pending' | 'rejected' | 'approved';
  canRequest: boolean;
  canOpenChat: boolean;
  pendingRequestCount: number;
  requestId: string | null;
};

export type ChatAccessRequestDto = {
  id: string;
  chatId: string;
  activityId: string;
  activityTitle: string;
  userId: string;
  userName: string;
  userPhoto: string | null;
  status: ChatAccessRequestStatus;
  createdAt: string;
};

@Injectable()
export class ChatsService {
  constructor(
    @InjectRepository(ActivityChat)
    private readonly chatRepo: Repository<ActivityChat>,
    @InjectRepository(ChatMember)
    private readonly memberRepo: Repository<ChatMember>,
    @InjectRepository(ChatMessage)
    private readonly messageRepo: Repository<ChatMessage>,
    @InjectRepository(ChatAccessRequest)
    private readonly accessRequestRepo: Repository<ChatAccessRequest>,
    @InjectRepository(Activity)
    private readonly activityRepo: Repository<Activity>,
    @InjectRepository(ActivityParticipant)
    private readonly participantRepo: Repository<ActivityParticipant>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly notificationsService: NotificationsService,
  ) {}

  /** Create chat + host membership when an activity is created. */
  async ensureChatForActivity(activityId: string, hostUserId: string): Promise<ActivityChat> {
    let chat = await this.chatRepo.findOne({ where: { activityId } });
    if (!chat) {
      chat = await this.chatRepo.save(
        this.chatRepo.create({
          activityId,
          state: 'open',
          lastMessagePreview: null,
          lastMessageAt: null,
        }),
      );
    }
    await this.upsertMember(chat.id, hostUserId, 'host');
    return chat;
  }

  /**
   * Grant chat membership after host approves chat access.
   * Hosts are always members via ensureChatForActivity.
   */
  async grantChatAccess(activityId: string, userId: string): Promise<ActivityChat> {
    const activity = await this.activityRepo.findOne({ where: { id: activityId } });
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }

    const chat = await this.ensureChatForActivity(activityId, activity.creatorId);
    const existing = await this.memberRepo.findOne({
      where: { chatId: chat.id, userId },
    });

    await this.upsertMember(
      chat.id,
      userId,
      userId === activity.creatorId ? 'host' : 'member',
    );

    if (!existing && userId !== activity.creatorId) {
      const user = await this.userRepo.findOne({ where: { id: userId } });
      const name = this.firstName(user?.fullName ?? 'Someone');
      await this.addSystemMessage(chat.id, `${name} joined the circle`, 'user_joined');
    }

    return chat;
  }

  /** @deprecated Prefer grantChatAccess after host approval. Kept for host bootstrap only. */
  async ensureMemberOnJoin(activityId: string, userId: string): Promise<ActivityChat> {
    const activity = await this.activityRepo.findOne({ where: { id: activityId } });
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }
    // Hosts keep immediate access; regular joiners must request chat access.
    if (userId === activity.creatorId) {
      return this.ensureChatForActivity(activityId, userId);
    }
    return this.ensureChatForActivity(activityId, activity.creatorId);
  }

  /** When user leaves / switches to maybe: remove chat membership + cancel pending request. */
  async removeMemberFromActivityChat(activityId: string, userId: string): Promise<void> {
    const chat = await this.chatRepo.findOne({ where: { activityId } });
    if (!chat) {
      return;
    }
    const activity = await this.activityRepo.findOne({ where: { id: activityId } });
    if (activity?.creatorId === userId) {
      return; // host always stays
    }

    const pending = await this.accessRequestRepo.findOne({
      where: { chatId: chat.id, userId, status: 'pending' },
    });
    if (pending) {
      await this.accessRequestRepo.remove(pending);
    }

    const member = await this.memberRepo.findOne({
      where: { chatId: chat.id, userId },
    });
    if (!member) {
      return;
    }

    await this.memberRepo.remove(member);
    const user = await this.userRepo.findOne({ where: { id: userId } });
    const name = this.firstName(user?.fullName ?? 'Someone');
    await this.addSystemMessage(chat.id, `${name} left the circle`, 'user_left');
  }

  async getAccessStatus(activityId: string, userId: string): Promise<ChatAccessStatusDto> {
    const activity = await this.activityRepo.findOne({ where: { id: activityId } });
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }

    const isHost = activity.creatorId === userId;
    const participant = await this.participantRepo.findOne({
      where: { activityId, userId, status: 'joined' },
    });
    const isParticipant = isHost || !!participant;

    let chat = await this.chatRepo.findOne({ where: { activityId } });
    if (isHost) {
      chat = await this.ensureChatForActivity(activityId, userId);
    }

    const pendingRequestCount = chat
      ? await this.accessRequestRepo.count({ where: { chatId: chat.id, status: 'pending' } })
      : 0;

    if (!isParticipant) {
      return {
        activityId,
        chatId: chat?.id ?? null,
        isHost: false,
        isParticipant: false,
        accessStatus: 'none',
        canRequest: false,
        canOpenChat: false,
        pendingRequestCount: 0,
        requestId: null,
      };
    }

    if (isHost) {
      return {
        activityId,
        chatId: chat!.id,
        isHost: true,
        isParticipant: true,
        accessStatus: 'approved',
        canRequest: false,
        canOpenChat: true,
        pendingRequestCount,
        requestId: null,
      };
    }

    const member = chat
      ? await this.memberRepo.findOne({ where: { chatId: chat.id, userId } })
      : null;
    if (member) {
      return {
        activityId,
        chatId: chat!.id,
        isHost: false,
        isParticipant: true,
        accessStatus: 'approved',
        canRequest: false,
        canOpenChat: true,
        pendingRequestCount: 0,
        requestId: null,
      };
    }

    const request = chat
      ? await this.accessRequestRepo.findOne({ where: { chatId: chat.id, userId } })
      : null;

    if (request?.status === 'pending') {
      return {
        activityId,
        chatId: chat!.id,
        isHost: false,
        isParticipant: true,
        accessStatus: 'pending',
        canRequest: false,
        canOpenChat: false,
        pendingRequestCount: 0,
        requestId: request.id,
      };
    }

    if (request?.status === 'rejected') {
      return {
        activityId,
        chatId: chat!.id,
        isHost: false,
        isParticipant: true,
        accessStatus: 'rejected',
        canRequest: true,
        canOpenChat: false,
        pendingRequestCount: 0,
        requestId: request.id,
      };
    }

    return {
      activityId,
      chatId: chat?.id ?? null,
      isHost: false,
      isParticipant: true,
      accessStatus: 'locked',
      canRequest: true,
      canOpenChat: false,
      pendingRequestCount: 0,
      requestId: request?.id ?? null,
    };
  }

  async requestAccess(activityId: string, userId: string): Promise<ChatAccessStatusDto> {
    const activity = await this.activityRepo.findOne({ where: { id: activityId } });
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }
    if (activity.creatorId === userId) {
      throw new BadRequestException('Hosts already have chat access');
    }

    const participant = await this.participantRepo.findOne({
      where: { activityId, userId, status: 'joined' },
    });
    if (!participant) {
      throw new ForbiddenException('Join this plan before requesting chat access');
    }

    const chat = await this.ensureChatForActivity(activityId, activity.creatorId);

    const existingMember = await this.memberRepo.findOne({
      where: { chatId: chat.id, userId },
    });
    if (existingMember) {
      return this.getAccessStatus(activityId, userId);
    }

    let request = await this.accessRequestRepo.findOne({
      where: { chatId: chat.id, userId },
    });

    if (request?.status === 'pending') {
      return this.getAccessStatus(activityId, userId);
    }

    if (request?.status === 'approved') {
      await this.grantChatAccess(activityId, userId);
      return this.getAccessStatus(activityId, userId);
    }

    if (request) {
      request.status = 'pending';
      request.reviewedAt = null;
      request.reviewedByUserId = null;
      await this.accessRequestRepo.save(request);
    } else {
      request = await this.accessRequestRepo.save(
        this.accessRequestRepo.create({
          chatId: chat.id,
          activityId,
          userId,
          status: 'pending',
          reviewedAt: null,
          reviewedByUserId: null,
        }),
      );
    }

    const requester = await this.userRepo.findOne({ where: { id: userId } });
    const requesterName = this.firstName(requester?.fullName ?? 'Someone');

    await this.notificationsService.notifyEvent({
      userId: activity.creatorId,
      type: NOTIFICATION_TYPES.CHAT_ACCESS_REQUESTED,
      activityId,
      chatId: chat.id,
      dedupeKey: `chat_access_req:${request.id}`,
      copyVars: {
        activityTitle: activity.title,
        actorName: requesterName,
      },
      metadata: { requestId: request.id, requesterId: userId },
    });

    return this.getAccessStatus(activityId, userId);
  }

  async listAccessRequests(activityId: string, hostUserId: string): Promise<ChatAccessRequestDto[]> {
    const activity = await this.activityRepo.findOne({ where: { id: activityId } });
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }
    if (activity.creatorId !== hostUserId) {
      throw new ForbiddenException('Only the organizer can review chat requests');
    }

    const chat = await this.ensureChatForActivity(activityId, hostUserId);
    const rows = await this.accessRequestRepo.find({
      where: { chatId: chat.id, status: 'pending' },
      relations: { user: true },
      order: { createdAt: 'ASC' },
    });

    return rows.map(r => ({
      id: r.id,
      chatId: r.chatId,
      activityId: r.activityId,
      activityTitle: activity.title,
      userId: r.userId,
      userName: r.user?.fullName ?? 'Member',
      userPhoto: r.user?.profilePhoto || null,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async approveAccessRequest(requestId: string, hostUserId: string): Promise<ChatAccessStatusDto> {
    const request = await this.accessRequestRepo.findOne({
      where: { id: requestId },
      relations: { chat: true },
    });
    if (!request) {
      throw new NotFoundException('Chat access request not found');
    }

    const activity = await this.activityRepo.findOne({ where: { id: request.activityId } });
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }
    if (activity.creatorId !== hostUserId) {
      throw new ForbiddenException('Only the organizer can approve chat requests');
    }
    if (request.status !== 'pending') {
      throw new BadRequestException('This request was already reviewed');
    }

    const participant = await this.participantRepo.findOne({
      where: { activityId: request.activityId, userId: request.userId, status: 'joined' },
    });
    if (!participant) {
      throw new BadRequestException('User is no longer a participant of this plan');
    }

    request.status = 'approved';
    request.reviewedAt = new Date();
    request.reviewedByUserId = hostUserId;
    await this.accessRequestRepo.save(request);

    await this.grantChatAccess(request.activityId, request.userId);

    await this.notificationsService.notifyEvent({
      userId: request.userId,
      type: NOTIFICATION_TYPES.CHAT_ACCESS_APPROVED,
      activityId: request.activityId,
      chatId: request.chatId,
      dedupeKey: `chat_access_ok:${request.id}`,
      copyVars: { activityTitle: activity.title },
      metadata: { requestId: request.id },
    });

    return this.getAccessStatus(request.activityId, hostUserId);
  }

  async rejectAccessRequest(requestId: string, hostUserId: string): Promise<ChatAccessStatusDto> {
    const request = await this.accessRequestRepo.findOne({ where: { id: requestId } });
    if (!request) {
      throw new NotFoundException('Chat access request not found');
    }

    const activity = await this.activityRepo.findOne({ where: { id: request.activityId } });
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }
    if (activity.creatorId !== hostUserId) {
      throw new ForbiddenException('Only the organizer can reject chat requests');
    }
    if (request.status !== 'pending') {
      throw new BadRequestException('This request was already reviewed');
    }

    request.status = 'rejected';
    request.reviewedAt = new Date();
    request.reviewedByUserId = hostUserId;
    await this.accessRequestRepo.save(request);

    await this.notificationsService.notifyEvent({
      userId: request.userId,
      type: NOTIFICATION_TYPES.CHAT_ACCESS_REJECTED,
      activityId: request.activityId,
      chatId: request.chatId,
      dedupeKey: `chat_access_no:${request.id}`,
      copyVars: { activityTitle: activity.title },
      metadata: { requestId: request.id },
    });

    return this.getAccessStatus(request.activityId, hostUserId);
  }

  async listForUser(userId: string): Promise<ChatListItemDto[]> {
    const memberships = await this.memberRepo.find({
      where: { userId },
      relations: { chat: { activity: true } },
      order: { updatedAt: 'DESC' },
    });

    const items: ChatListItemDto[] = [];
    for (const m of memberships) {
      const chat = m.chat;
      if (!chat?.activity) {
        continue;
      }
      const unread = await this.countUnread(chat.id, m.lastReadAt);
      items.push({
        id: chat.id,
        activityId: chat.activityId,
        activityTitle: chat.activity.title,
        lastMessage: chat.lastMessagePreview ?? 'Say hi to your circle',
        lastAt: chat.lastMessageAt ? chat.lastMessageAt.toISOString() : null,
        unread,
        state: chat.state,
        canSend: chat.state === 'open',
        muted: this.isMuted(m),
      });
    }

    items.sort((a, b) => {
      const at = a.lastAt ? new Date(a.lastAt).getTime() : 0;
      const bt = b.lastAt ? new Date(b.lastAt).getTime() : 0;
      return bt - at;
    });

    return items;
  }

  async getForUser(chatId: string, userId: string): Promise<ChatDetailDto> {
    const { chat, member } = await this.requireMember(chatId, userId);
    const activity = await this.activityRepo.findOne({ where: { id: chat.activityId } });
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }
    const memberCount = await this.memberRepo.count({ where: { chatId } });
    const start =
      activity.startDatetime instanceof Date
        ? activity.startDatetime.toISOString()
        : String(activity.startDatetime);
    const end = activity.endDatetime
      ? activity.endDatetime instanceof Date
        ? activity.endDatetime.toISOString()
        : String(activity.endDatetime)
      : null;
    return {
      id: chat.id,
      activityId: chat.activityId,
      activityTitle: activity.title,
      state: chat.state,
      canSend: this.canSend(chat, member),
      lastMessage: chat.lastMessagePreview,
      lastAt: chat.lastMessageAt?.toISOString() ?? null,
      muted: this.isMuted(member),
      mutedUntil: member.mutedUntil ? member.mutedUntil.toISOString() : null,
      isHost: member.role === 'host' || activity.creatorId === userId,
      memberCount,
      meetup: {
        startDatetime: start,
        endDatetime: end,
        locationName: activity.locationName,
        city: activity.city,
        latitude: activity.latitude ?? null,
        longitude: activity.longitude ?? null,
      },
    };
  }

  async listMembers(chatId: string, userId: string): Promise<ChatMemberDto[]> {
    await this.requireMember(chatId, userId);
    const rows = await this.memberRepo.find({
      where: { chatId },
      relations: { user: true },
      order: { createdAt: 'ASC' },
    });
    return rows.map(m => ({
      id: m.id,
      userId: m.userId,
      fullName: m.user?.fullName ?? 'Member',
      username: m.user?.username ?? null,
      profilePhoto: m.user?.profilePhoto || null,
      role: m.role,
      lastReadAt: m.lastReadAt ? m.lastReadAt.toISOString() : null,
      isMuted: this.isMuted(m),
    }));
  }

  async setMuted(
    chatId: string,
    userId: string,
    muted: boolean,
    durationHours = 8760,
  ): Promise<ChatDetailDto> {
    const { member } = await this.requireMember(chatId, userId);
    if (muted) {
      const hours = Math.min(Math.max(durationHours, 1), 24 * 365);
      member.mutedUntil = new Date(Date.now() + hours * 60 * 60 * 1000);
    } else {
      member.mutedUntil = null;
    }
    await this.memberRepo.save(member);
    return this.getForUser(chatId, userId);
  }

  async leaveChat(chatId: string, userId: string): Promise<{ ok: true }> {
    const { chat, member } = await this.requireMember(chatId, userId);
    if (member.role === 'host') {
      throw new BadRequestException('Hosts cannot leave the circle. Archive the plan instead.');
    }
    await this.memberRepo.remove(member);

    const pending = await this.accessRequestRepo.findOne({
      where: { chatId, userId, status: 'pending' },
    });
    if (pending) {
      await this.accessRequestRepo.remove(pending);
    }

    const user = await this.userRepo.findOne({ where: { id: userId } });
    const name = this.firstName(user?.fullName ?? 'Someone');
    await this.addSystemMessage(chat.id, `${name} left the circle`, 'user_left');
    return { ok: true };
  }

  async removeMember(chatId: string, hostUserId: string, targetUserId: string): Promise<{ ok: true }> {
    const { chat, member: host } = await this.requireMember(chatId, hostUserId);
    const activity = await this.activityRepo.findOne({ where: { id: chat.activityId } });
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }
    const isHost = host.role === 'host' || activity.creatorId === hostUserId;
    if (!isHost) {
      throw new ForbiddenException('Only the organizer can remove members');
    }
    if (targetUserId === hostUserId || targetUserId === activity.creatorId) {
      throw new BadRequestException('Cannot remove the organizer from the circle');
    }

    const target = await this.memberRepo.findOne({ where: { chatId, userId: targetUserId } });
    if (!target) {
      throw new NotFoundException('Member not found');
    }

    await this.memberRepo.remove(target);

    const pending = await this.accessRequestRepo.findOne({
      where: { chatId, userId: targetUserId, status: 'pending' },
    });
    if (pending) {
      await this.accessRequestRepo.remove(pending);
    }

    const user = await this.userRepo.findOne({ where: { id: targetUserId } });
    const name = this.firstName(user?.fullName ?? 'Someone');
    await this.addSystemMessage(chat.id, `${name} was removed from the circle`, 'user_removed');
    return { ok: true };
  }

  /**
   * Open chat only if the user already has membership (approved) or is host.
   * Does not auto-grant access to newly joined participants.
   */
  async openForActivity(activityId: string, userId: string) {
    const status = await this.getAccessStatus(activityId, userId);
    if (!status.canOpenChat || !status.chatId) {
      throw new ForbiddenException(
        status.accessStatus === 'pending'
          ? 'Your chat access request is pending organizer approval'
          : status.accessStatus === 'rejected'
            ? 'Your chat access request was not approved'
            : status.accessStatus === 'locked'
              ? 'Request chat access from the organizer first'
              : 'Join this plan to unlock chat',
      );
    }
    return this.getForUser(status.chatId, userId);
  }

  async listMessages(
    chatId: string,
    userId: string,
    opts: { limit?: number; before?: string } = {},
  ): Promise<ChatMessageDto[]> {
    await this.requireMember(chatId, userId);
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);

    const qb = this.messageRepo
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.sender', 'sender')
      .where('m.chatId = :chatId', { chatId })
      .andWhere('m.deletedAt IS NULL')
      .orderBy('m.createdAt', 'DESC')
      .take(limit);

    if (opts.before) {
      const beforeMsg = await this.messageRepo.findOne({ where: { id: opts.before } });
      if (beforeMsg) {
        qb.andWhere('m.createdAt < :before', { before: beforeMsg.createdAt });
      }
    }

    const rows = await qb.getMany();
    const members = await this.memberRepo.find({ where: { chatId } });
    return rows.reverse().map(m => this.mapMessage(m, userId, members));
  }

  async sendMessage(
    chatId: string,
    userId: string,
    body: string,
    messageType: 'text' | 'image' = 'text',
  ): Promise<ChatMessageDto> {
    const text = body.trim();
    if (!text) {
      throw new BadRequestException('Message cannot be empty');
    }
    if (messageType === 'image' && !/^https?:\/\//i.test(text)) {
      throw new BadRequestException('Image message requires a valid URL');
    }

    const { chat, member } = await this.requireMember(chatId, userId);
    if (!this.canSend(chat, member)) {
      throw new ForbiddenException('You cannot send messages in this chat');
    }

    await this.assertJoinedOrHost(chat.activityId, userId);

    const saved = await this.messageRepo.save(
      this.messageRepo.create({
        chatId,
        senderId: userId,
        messageType,
        body: text,
        systemEventType: null,
      }),
    );

    const preview =
      messageType === 'image'
        ? '📷 Photo'
        : text.length > 120
          ? `${text.slice(0, 117)}...`
          : text;
    chat.lastMessagePreview = preview;
    chat.lastMessageAt = saved.createdAt;
    await this.chatRepo.save(chat);

    member.lastReadAt = saved.createdAt;
    await this.memberRepo.save(member);

    const withSender = await this.messageRepo.findOne({
      where: { id: saved.id },
      relations: { sender: true },
    });

    const activity = await this.activityRepo.findOne({ where: { id: chat.activityId } });
    const sender = withSender?.sender;
    const senderName = this.firstName(sender?.fullName ?? 'Someone');

    const others = await this.memberRepo.find({ where: { chatId } });
    await Promise.all(
      others
        .filter(o => o.userId !== userId && !this.isMuted(o))
        .map(o =>
          this.notificationsService.notifyEvent({
            userId: o.userId,
            type: NOTIFICATION_TYPES.CHAT_MESSAGE,
            activityId: chat.activityId,
            chatId: chat.id,
            dedupeKey: `chat_msg:${saved.id}:${o.userId}`,
            copyVars: {
              activityTitle: activity?.title,
              actorName: senderName,
            },
            metadata: { messageId: saved.id },
          }),
        ),
    );

    return this.mapMessage(withSender!, userId, others);
  }

  async markRead(chatId: string, userId: string): Promise<{ ok: true }> {
    const { member } = await this.requireMember(chatId, userId);
    member.lastReadAt = new Date();
    await this.memberRepo.save(member);
    return { ok: true };
  }

  private async upsertMember(
    chatId: string,
    userId: string,
    role: 'host' | 'member',
  ): Promise<ChatMember> {
    let member = await this.memberRepo.findOne({ where: { chatId, userId } });
    if (member) {
      if (role === 'host' && member.role !== 'host') {
        member.role = 'host';
        await this.memberRepo.save(member);
      }
      return member;
    }
    return this.memberRepo.save(
      this.memberRepo.create({
        chatId,
        userId,
        role,
        lastReadAt: new Date(),
        mutedUntil: null,
      }),
    );
  }

  private async addSystemMessage(
    chatId: string,
    body: string,
    systemEventType: string,
  ): Promise<void> {
    const saved = await this.messageRepo.save(
      this.messageRepo.create({
        chatId,
        senderId: null,
        messageType: 'system',
        body,
        systemEventType,
      }),
    );
    await this.chatRepo.update(chatId, {
      lastMessagePreview: body,
      lastMessageAt: saved.createdAt,
    });
  }

  private async requireMember(chatId: string, userId: string) {
    const chat = await this.chatRepo.findOne({ where: { id: chatId } });
    if (!chat) {
      throw new NotFoundException('Chat not found');
    }
    const member = await this.memberRepo.findOne({ where: { chatId, userId } });
    if (!member) {
      throw new ForbiddenException('Chat access has not been approved yet');
    }
    return { chat, member };
  }

  private async assertJoinedOrHost(activityId: string, userId: string): Promise<void> {
    const activity = await this.activityRepo.findOne({ where: { id: activityId } });
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }
    if (activity.creatorId === userId) {
      return;
    }
    const participant = await this.participantRepo.findOne({
      where: { activityId, userId, status: 'joined' },
    });
    if (!participant) {
      throw new ForbiddenException('Join this plan to unlock chat');
    }
  }

  private canSend(chat: ActivityChat, _member: ChatMember): boolean {
    return chat.state === 'open';
  }

  private isMuted(member: ChatMember): boolean {
    return !!(member.mutedUntil && member.mutedUntil.getTime() > Date.now());
  }

  private async countUnread(chatId: string, lastReadAt: Date | null): Promise<number> {
    const qb = this.messageRepo
      .createQueryBuilder('m')
      .where('m.chatId = :chatId', { chatId })
      .andWhere('m.deletedAt IS NULL')
      .andWhere('m.messageType != :sys', { sys: 'system' });

    if (lastReadAt) {
      qb.andWhere('m.createdAt > :lastReadAt', { lastReadAt });
    }

    return qb.getCount();
  }

  private mapMessage(
    m: ChatMessage,
    viewerId: string,
    members: ChatMember[] = [],
  ): ChatMessageDto {
    if (m.messageType === 'system') {
      return {
        id: m.id,
        chatId: m.chatId,
        senderId: null,
        senderName: 'System',
        messageType: 'system',
        message: m.body,
        systemEventType: m.systemEventType,
        createdAt: m.createdAt.toISOString(),
        isMine: false,
      };
    }

    const isMine = m.senderId === viewerId;
    let seenByCount: number | undefined;
    if (isMine && members.length) {
      const createdAt = m.createdAt.getTime();
      seenByCount = members.filter(
        mem =>
          mem.userId !== viewerId &&
          mem.lastReadAt != null &&
          mem.lastReadAt.getTime() >= createdAt,
      ).length;
    }

    return {
      id: m.id,
      chatId: m.chatId,
      senderId: m.senderId,
      senderName: m.sender?.fullName ?? 'Member',
      messageType: m.messageType as 'text' | 'image',
      message: m.body,
      createdAt: m.createdAt.toISOString(),
      isMine,
      seenByCount,
    };
  }

  private firstName(fullName: string): string {
    return fullName.trim().split(/\s+/)[0] || fullName;
  }
}

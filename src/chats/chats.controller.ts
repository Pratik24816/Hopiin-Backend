import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../common/decorators/get-user.decorator';
import { ChatsService } from './chats.service';
import { MuteChatDto } from './dto/mute-chat.dto';
import { SendChatMessageDto } from './dto/send-chat-message.dto';

@Controller('chats')
@UseGuards(JwtAuthGuard)
export class ChatsController {
  constructor(private readonly chatsService: ChatsService) {}

  @Get()
  list(@GetUser('id') userId: string) {
    return this.chatsService.listForUser(userId);
  }

  /** Must be registered before :chatId routes */
  @Get('access/:activityId')
  getAccessStatus(
    @GetUser('id') userId: string,
    @Param('activityId', ParseUUIDPipe) activityId: string,
  ) {
    return this.chatsService.getAccessStatus(activityId, userId);
  }

  @Post('access/:activityId/request')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  requestAccess(
    @GetUser('id') userId: string,
    @Param('activityId', ParseUUIDPipe) activityId: string,
  ) {
    return this.chatsService.requestAccess(activityId, userId);
  }

  @Get('access/:activityId/requests')
  listAccessRequests(
    @GetUser('id') userId: string,
    @Param('activityId', ParseUUIDPipe) activityId: string,
  ) {
    return this.chatsService.listAccessRequests(activityId, userId);
  }

  @Post('access-requests/:requestId/approve')
  approveAccessRequest(
    @GetUser('id') userId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ) {
    return this.chatsService.approveAccessRequest(requestId, userId);
  }

  @Post('access-requests/:requestId/reject')
  rejectAccessRequest(
    @GetUser('id') userId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ) {
    return this.chatsService.rejectAccessRequest(requestId, userId);
  }

  @Post('for-activity/:activityId')
  openForActivity(
    @GetUser('id') userId: string,
    @Param('activityId', ParseUUIDPipe) activityId: string,
  ) {
    return this.chatsService.openForActivity(activityId, userId);
  }

  @Get(':chatId/messages')
  listMessages(
    @GetUser('id') userId: string,
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Query('limit') limit?: string,
    @Query('before') before?: string,
  ) {
    return this.chatsService.listMessages(chatId, userId, {
      limit: limit ? parseInt(limit, 10) : undefined,
      before,
    });
  }

  @Post(':chatId/messages')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  sendMessage(
    @GetUser('id') userId: string,
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Body() dto: SendChatMessageDto,
  ) {
    return this.chatsService.sendMessage(
      chatId,
      userId,
      dto.body,
      dto.messageType ?? 'text',
    );
  }

  @Get(':chatId/members')
  listMembers(
    @GetUser('id') userId: string,
    @Param('chatId', ParseUUIDPipe) chatId: string,
  ) {
    return this.chatsService.listMembers(chatId, userId);
  }

  @Post(':chatId/mute')
  mute(
    @GetUser('id') userId: string,
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Body() dto: MuteChatDto,
  ) {
    return this.chatsService.setMuted(chatId, userId, dto.muted, dto.durationHours);
  }

  @Post(':chatId/leave')
  leave(
    @GetUser('id') userId: string,
    @Param('chatId', ParseUUIDPipe) chatId: string,
  ) {
    return this.chatsService.leaveChat(chatId, userId);
  }

  @Delete(':chatId/members/:memberUserId')
  removeMember(
    @GetUser('id') userId: string,
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @Param('memberUserId', ParseUUIDPipe) memberUserId: string,
  ) {
    return this.chatsService.removeMember(chatId, userId, memberUserId);
  }

  @Post(':chatId/read')
  markRead(
    @GetUser('id') userId: string,
    @Param('chatId', ParseUUIDPipe) chatId: string,
  ) {
    return this.chatsService.markRead(chatId, userId);
  }

  @Get(':chatId')
  getOne(
    @GetUser('id') userId: string,
    @Param('chatId', ParseUUIDPipe) chatId: string,
  ) {
    return this.chatsService.getForUser(chatId, userId);
  }
}

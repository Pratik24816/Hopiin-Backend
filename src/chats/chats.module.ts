import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Activity } from '../activities/entities/activity.entity';
import { ActivityParticipant } from '../activities/entities/activity-participant.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { User } from '../users/entities/user.entity';
import { ChatsController } from './chats.controller';
import { ChatsService } from './chats.service';
import { ActivityChat } from './entities/activity-chat.entity';
import { ChatAccessRequest } from './entities/chat-access-request.entity';
import { ChatMember } from './entities/chat-member.entity';
import { ChatMessage } from './entities/chat-message.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ActivityChat,
      ChatAccessRequest,
      ChatMember,
      ChatMessage,
      Activity,
      ActivityParticipant,
      User,
    ]),
    NotificationsModule,
  ],
  controllers: [ChatsController],
  providers: [ChatsService],
  exports: [ChatsService],
})
export class ChatsModule {}

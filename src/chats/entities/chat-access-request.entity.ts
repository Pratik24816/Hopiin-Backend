import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { ActivityChat } from './activity-chat.entity';

export type ChatAccessRequestStatus = 'pending' | 'approved' | 'rejected';

@Entity('chat_access_requests')
@Unique(['chatId', 'userId'])
export class ChatAccessRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  chatId: string;

  @ManyToOne(() => ActivityChat, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'chatId' })
  chat: ActivityChat;

  @Index()
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Index()
  @Column({ type: 'uuid' })
  activityId: string;

  @Column({ type: 'varchar', default: 'pending' })
  status: ChatAccessRequestStatus;

  @Column({ type: 'uuid', nullable: true })
  reviewedByUserId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

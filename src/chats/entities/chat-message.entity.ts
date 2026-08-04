import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { ActivityChat } from './activity-chat.entity';

export type ChatMessageType = 'text' | 'system' | 'image';

@Entity('chat_messages')
export class ChatMessage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  chatId: string;

  @ManyToOne(() => ActivityChat, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'chatId' })
  chat: ActivityChat;

  /** Null for system messages */
  @Column({ type: 'uuid', nullable: true })
  senderId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'senderId' })
  sender: User | null;

  @Column({ type: 'varchar', default: 'text' })
  messageType: ChatMessageType;

  @Column({ type: 'text' })
  body: string;

  @Column({ type: 'varchar', nullable: true })
  systemEventType: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}

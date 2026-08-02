import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { Expose, Exclude } from 'class-transformer';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', unique: true })
  email: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', unique: true, nullable: true })
  username: string | null;

  @Column({ type: 'varchar' })
  fullName: string;

  @Column({ nullable: true, type: 'text' })
  bio: string | null;

  @Column({ type: 'varchar', default: 'Ahmedabad' })
  city: string;

  @Column({ type: 'varchar', nullable: true })
  area: string | null;

  @Column({ type: 'double precision', nullable: true })
  latitude: number | null;

  @Column({ type: 'double precision', nullable: true })
  longitude: number | null;

  @Index({ unique: true })
  @Column({ type: 'varchar', nullable: true })
  googleId: string | null;

  @Exclude()
  @Column({ nullable: true, type: 'text' })
  hashedPassword: string | null;

  @Column({ nullable: true, type: 'text' })
  googlePhotoUrl: string | null;

  @Column({ nullable: true, type: 'text' })
  customPhotoUrl: string | null;

  @Exclude()
  @Column({ nullable: true, type: 'text' })
  hashedRefreshToken: string | null;

  @Column({ default: false })
  isProfileCompleted: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  emailVerifiedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @Expose()
  get profilePhoto(): string {
    return this.customPhotoUrl || this.googlePhotoUrl || '';
  }
}

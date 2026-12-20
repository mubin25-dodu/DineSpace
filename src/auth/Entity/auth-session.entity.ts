import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { users } from 'src/user/Entity/users.entity';

@Entity('auth_sessions')
export class AuthSession {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid', nullable: false })
  userId!: string;

  @ManyToOne(() => users, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: users;

  @Column({ type: 'varchar', length: 64, nullable: false })
  refreshTokenHash!: string;

  @Column({ type: 'timestamp', nullable: false })
  expiresAt!: Date;

  @Column({ type: 'timestamp', nullable: true })
  revokedAt?: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  lastUsedAt?: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  userAgent?: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ipHash?: string | null;

  @CreateDateColumn({ type: 'timestamp', nullable: false })
  createdAt!: Date;
}

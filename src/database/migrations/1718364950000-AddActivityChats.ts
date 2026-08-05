import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddActivityChats1718364950000 implements MigrationInterface {
  name = 'AddActivityChats1718364950000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "activity_chats" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "activityId" uuid NOT NULL,
        "state" character varying NOT NULL DEFAULT 'open',
        "lastMessagePreview" text,
        "lastMessageAt" TIMESTAMPTZ,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_activity_chats_activityId" UNIQUE ("activityId"),
        CONSTRAINT "FK_activity_chats_activity" FOREIGN KEY ("activityId")
          REFERENCES "activities"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chat_members" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "chatId" uuid NOT NULL,
        "userId" uuid NOT NULL,
        "role" character varying NOT NULL DEFAULT 'member',
        "lastReadAt" TIMESTAMPTZ,
        "mutedUntil" TIMESTAMPTZ,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_chat_members_chat_user" UNIQUE ("chatId", "userId"),
        CONSTRAINT "FK_chat_members_chat" FOREIGN KEY ("chatId")
          REFERENCES "activity_chats"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_members_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_chat_members_chatId" ON "chat_members" ("chatId")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_chat_members_userId" ON "chat_members" ("userId")`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chat_messages" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "chatId" uuid NOT NULL,
        "senderId" uuid,
        "messageType" character varying NOT NULL DEFAULT 'text',
        "body" text NOT NULL,
        "systemEventType" character varying,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMPTZ,
        CONSTRAINT "FK_chat_messages_chat" FOREIGN KEY ("chatId")
          REFERENCES "activity_chats"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_messages_sender" FOREIGN KEY ("senderId")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_chat_messages_chatId" ON "chat_messages" ("chatId")`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_chat_messages_chat_created" ON "chat_messages" ("chatId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_messages"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_members"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "activity_chats"`);
  }
}

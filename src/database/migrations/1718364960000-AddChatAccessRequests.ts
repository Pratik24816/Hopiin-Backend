import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddChatAccessRequests1718364960000 implements MigrationInterface {
  name = 'AddChatAccessRequests1718364960000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chat_access_requests" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "chatId" uuid NOT NULL,
        "userId" uuid NOT NULL,
        "activityId" uuid NOT NULL,
        "status" character varying NOT NULL DEFAULT 'pending',
        "reviewedByUserId" uuid,
        "reviewedAt" TIMESTAMPTZ,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_chat_access_requests_chat_user" UNIQUE ("chatId", "userId"),
        CONSTRAINT "FK_chat_access_requests_chat" FOREIGN KEY ("chatId")
          REFERENCES "activity_chats"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_access_requests_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_access_requests_activity" FOREIGN KEY ("activityId")
          REFERENCES "activities"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_chat_access_requests_chatId" ON "chat_access_requests" ("chatId")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_chat_access_requests_userId" ON "chat_access_requests" ("userId")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_chat_access_requests_activityId" ON "chat_access_requests" ("activityId")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_chat_access_requests_status" ON "chat_access_requests" ("status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_access_requests"`);
  }
}

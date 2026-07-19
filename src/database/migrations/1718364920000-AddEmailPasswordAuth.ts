import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEmailPasswordAuth1718364920000 implements MigrationInterface {
  name = 'AddEmailPasswordAuth1718364920000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "googleId" DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "hashedPassword" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "hashedPassword"`);

    const rows = await queryRunner.query(
      `SELECT COUNT(*)::int AS count FROM "users" WHERE "googleId" IS NULL`,
    );
    const emailOnlyUsers = Number(rows[0]?.count ?? 0);
    if (emailOnlyUsers > 0) {
      return;
    }

    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "googleId" SET NOT NULL`);
  }
}

import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserLocationFields1718364940000 implements MigrationInterface {
  name = 'AddUserLocationFields1718364940000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "area" character varying`);
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "latitude" double precision`);
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "longitude" double precision`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "longitude"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "latitude"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "area"`);
  }
}

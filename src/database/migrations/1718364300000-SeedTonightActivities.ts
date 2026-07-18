import { MigrationInterface, QueryRunner } from 'typeorm';

const TONIGHT_IDS = {
  football: 'dddddddd-dddd-4ddd-8ddd-dddddddddd01',
  openMic: 'dddddddd-dddd-4ddd-8ddd-dddddddddd02',
  coffee: 'dddddddd-dddd-4ddd-8ddd-dddddddddd03',
  boardGames: 'dddddddd-dddd-4ddd-8ddd-dddddddddd04',
} as const;

export class SeedTonightActivities1718364300000 implements MigrationInterface {
  name = 'SeedTonightActivities1718364300000';

  public async up(_queryRunner: QueryRunner): Promise<void> {
    // Tonight demo activities are seeded by `npm run seed` (see run-seed.ts).
    // Kept as a no-op so fresh installs use seed as the single source of truth.
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "activities" WHERE "id" IN ('${TONIGHT_IDS.football}', '${TONIGHT_IDS.openMic}', '${TONIGHT_IDS.coffee}', '${TONIGHT_IDS.boardGames}')`,
    );
  }
}

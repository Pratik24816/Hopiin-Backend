import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

export class MuteChatDto {
  @IsBoolean()
  muted: boolean;

  /** How long to mute (hours). Default 8760 (~1 year) when muted=true. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24 * 365)
  durationHours?: number;
}

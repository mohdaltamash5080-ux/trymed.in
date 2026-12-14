import { Body, Controller, Delete, Get, NotFoundException, Param, Patch, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsLatitude, IsLongitude, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { DbService } from '../db/db.service';

class AddressDto {
  @IsIn(['home', 'work', 'other']) label: 'home' | 'work' | 'other';
  @IsString() @MinLength(3) @MaxLength(200) line1: string;
  @IsOptional() @IsString() @MaxLength(200) line2?: string;
  @IsOptional() @IsString() @MaxLength(100) locality?: string;
  @IsOptional() @IsString() @MaxLength(60) city?: string;
  @Matches(/^[1-9][0-9]{5}$/, { message: 'Enter a valid 6-digit PIN code' }) pincode: string;
  @IsOptional() @IsLatitude() lat?: number;
  @IsOptional() @IsLongitude() lng?: number;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

const SELECT = `id, label, line1, line2, locality, city, pincode, is_default AS "isDefault",
  ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng`;

@Controller('addresses')
@UseGuards(AuthGuard)
export class AddressesController {
  constructor(private readonly db: DbService) {}

  @Get()
  list(@CurrentUser() u: { id: string }) {
    return this.db.query(`SELECT ${SELECT} FROM addresses WHERE user_id=$1 ORDER BY is_default DESC, created_at DESC`, [u.id]);
  }

  @Post()
  async create(@CurrentUser() u: { id: string }, @Body() d: AddressDto) {
    const count = await this.db.one<{ n: string }>(`SELECT count(*) n FROM addresses WHERE user_id=$1`, [u.id]);
    const makeDefault = d.isDefault || Number(count?.n) === 0;
    if (makeDefault) await this.db.query(`UPDATE addresses SET is_default=false WHERE user_id=$1`, [u.id]);
    const hasPoint = d.lat !== undefined && d.lng !== undefined;
    return this.db.one(
      `INSERT INTO addresses (user_id,label,line1,line2,locality,city,pincode,location,is_default)
       VALUES ($1,$2,$3,$4,$5,COALESCE($6,'New Delhi'),$7,
               CASE WHEN $8::boolean THEN ST_SetSRID(ST_MakePoint($10,$9),4326)::geography END,$11)
       RETURNING ${SELECT}`,
      [u.id, d.label, d.line1, d.line2 ?? null, d.locality ?? null, d.city ?? null, d.pincode, hasPoint, d.lat ?? 0, d.lng ?? 0, makeDefault],
    );
  }

  /** Change a saved address in place. The default flag is changed only through /default. Orders already placed keep the address they were placed with. */
  @Patch(':id')
  async update(@CurrentUser() u: { id: string }, @Param('id', new ParseUUIDPipe()) id: string, @Body() d: AddressDto) {
    const hasPoint = d.lat !== undefined && d.lng !== undefined;
    const row = await this.db.one(
      `UPDATE addresses SET label=$3, line1=$4, line2=$5, locality=$6, city=COALESCE($7, city), pincode=$8,
              location = CASE WHEN $9::boolean THEN ST_SetSRID(ST_MakePoint($11,$10),4326)::geography ELSE location END
        WHERE id=$1 AND user_id=$2 RETURNING ${SELECT}`,
      [id, u.id, d.label, d.line1, d.line2 ?? null, d.locality ?? null, d.city ?? null, d.pincode, hasPoint, d.lat ?? 0, d.lng ?? 0],
    );
    if (!row) throw new NotFoundException();
    return row;
  }

  @Post(':id/default')
  async setDefault(@CurrentUser() u: { id: string }, @Param('id', new ParseUUIDPipe()) id: string) {
    const own = await this.db.one(`SELECT 1 FROM addresses WHERE id=$1 AND user_id=$2`, [id, u.id]);
    if (!own) throw new NotFoundException();
    await this.db.query(`UPDATE addresses SET is_default = (id=$1) WHERE user_id=$2`, [id, u.id]);
    return { ok: true };
  }

  @Delete(':id')
  async remove(@CurrentUser() u: { id: string }, @Param('id', new ParseUUIDPipe()) id: string) {
    const rows = await this.db.query(`DELETE FROM addresses WHERE id=$1 AND user_id=$2 RETURNING id`, [id, u.id]);
    if (!rows.length) throw new NotFoundException();
    return { ok: true };
  }
}
